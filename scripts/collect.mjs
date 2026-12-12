#!/usr/bin/env node
/**
 * 构建期聚合器：抓取 sources.json 中定义的数据源，生成 data/feed.json。
 * 无第三方依赖（Node 18+ 内置 fetch）。单个源失败不影响整体，失败会打印并在
 * data/feed.json 的 sources 字段里记录状态。
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
const TIMEOUT_MS = 20000
const PER_CATEGORY_CAP = 40
const TOTAL_CAP = 240

function stripTags(s = '') {
  return s.replace(/<[^>]*>/g, ' ')
}
function decodeEntities(s = '') {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, k) => named[k.toLowerCase()] ?? m)
}
function clean(s = '') {
  return decodeEntities(stripTags(s)).replace(/\s+/g, ' ').trim()
}
function firstTag(xml, name) {
  const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'))
  if (!m) return ''
  return clean(m[1].replace(/^<!\[CDATA\[/, '').replace(/\]\]>$/, ''))
}
function linkOf(xml) {
  const direct = firstTag(xml, 'link')
  if (direct) return direct
  const m = xml.match(/<link[^>]*href="([^"]+)"/i)
  return m ? m[1] : ''
}
function isoOf(value) {
  if (value == null) return null
  if (/^\d+$/.test(String(value))) {
    const n = Number(value)
    const ms = n > 1e12 ? n : n * 1000
    const d = new Date(ms)
    return Number.isNaN(d.getTime()) ? null : d.toISOString()
  }
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

async function fetchText(url, extraHeaders = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'user-agent': UA,
        accept: '*/*',
        'accept-language': 'zh-CN,zh;q=0.9',
        ...extraHeaders,
      },
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.text()
  } finally {
    clearTimeout(timer)
  }
}

function parseRss(xml, source) {
  const blocks = [...xml.matchAll(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi)].map(m => m[0])
  const items = []
  for (const block of blocks) {
    const title = firstTag(block, 'title')
    const url = linkOf(block)
    if (!title || !url) continue
    const published = isoOf(firstTag(block, 'pubDate') || firstTag(block, 'published') || firstTag(block, 'updated') || firstTag(block, 'dc:date'))
    const summary = clean(firstTag(block, 'description') || firstTag(block, 'summary') || firstTag(block, 'content')).slice(0, 140)
    items.push({ title, url, publishedAt: published, summary, source: source.name, category: source.category })
  }
  return items.slice(0, source.limit ?? 20)
}

function biliItem(v, source) {
  const bvid = v.bvid || v.bv_id
  const title = clean(v.title || '')
  if (!bvid || !title) return null
  const stat = v.stat || {}
  return {
    title,
    url: `https://www.bilibili.com/video/${bvid}`,
    publishedAt: isoOf(v.pubdate || v.ctime),
    summary: [v.owner?.name ? `UP：${v.owner.name}` : '', stat.view ? `${stat.view} 播放` : ''].filter(Boolean).join(' · '),
    source: source.name,
    category: source.category,
  }
}

function parseBilibili(json, source, kind) {
  let data
  try {
    data = JSON.parse(json)
  } catch {
    throw new Error('返回不是 JSON')
  }
  if (data.code !== 0) throw new Error(`B站返回 code=${data.code}`)
  const list = kind === 'search' ? data.data?.result ?? [] : data.data?.list ?? []
  return list.map(v => biliItem(v, source)).filter(Boolean).slice(0, source.limit ?? 20)
}

async function collectOne(source) {
  const raw = await fetchText(source.url, source.headers ?? {})
  switch (source.type) {
    case 'rss':
      return parseRss(raw, source)
    case 'bilibili_ranking':
    case 'bilibili_popular':
      return parseBilibili(raw, source, 'list')
    case 'bilibili_search':
      return parseBilibili(raw, source, 'search')
    default:
      throw new Error(`未知类型 ${source.type}`)
  }
}

async function pool(tasks, concurrency) {
  const results = new Array(tasks.length)
  let next = 0
  const workers = Array.from({ length: Math.min(concurrency, tasks.length) }, async () => {
    while (next < tasks.length) {
      const index = next++
      results[index] = await tasks[index]()
    }
  })
  await Promise.all(workers)
  return results
}

function itemId(item) {
  return Buffer.from(item.url).toString('base64url').slice(0, 24)
}

async function main() {
  const config = JSON.parse(await readFile(join(ROOT, 'sources.json'), 'utf8'))
  const sources = config.sources ?? []
  const status = []
  const collected = []

  const tasks = sources.map(source => async () => {
    try {
      const items = await collectOne(source)
      status.push({ id: source.id, name: source.name, category: source.category, ok: true, count: items.length })
      collected.push(...items)
      console.log(`✓ ${source.name} (${source.category}) ${items.length} 条`)
    } catch (error) {
      status.push({ id: source.id, name: source.name, category: source.category, ok: false, count: 0, error: String(error.message || error) })
      console.warn(`✗ ${source.name} (${source.category}) ${error.message || error}`)
    }
  })

  await pool(tasks, 4)

  const seen = new Set()
  const deduped = []
  for (const item of collected.sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''))) {
    const key = item.url.split('#')[0]
    if (seen.has(key)) continue
    seen.add(key)
    deduped.push({ ...item, id: itemId(item) })
  }

  const perCategory = new Map()
  const items = []
  for (const item of deduped) {
    const count = perCategory.get(item.category) ?? 0
    if (count >= PER_CATEGORY_CAP) continue
    perCategory.set(item.category, count + 1)
    items.push(item)
    if (items.length >= TOTAL_CAP) break
  }

  const output = {
    generatedAt: new Date().toISOString(),
    categories: config.categories ?? [],
    sources: status,
    counts: Object.fromEntries([...perCategory.entries()].sort()),
    items,
  }

  await mkdir(join(ROOT, 'data'), { recursive: true })
  await writeFile(join(ROOT, 'data', 'feed.json'), JSON.stringify(output, null, 2) + '\n', 'utf8')
  console.log(`\n共 ${items.length} 条 → data/feed.json（${status.filter(s => s.ok).length}/${sources.length} 个源成功）`)
}

main().catch(error => {
  console.error('聚合失败：', error)
  process.exitCode = 1
})
