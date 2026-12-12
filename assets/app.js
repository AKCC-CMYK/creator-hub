/* 创作雷达 — 纯前端，无依赖 */
const STORE_ITEMS = 'creatorhub.items.v2'
const STORE_PREFS = 'creatorhub.prefs.v1'

const FALLBACK_CATEGORIES = [
  { id: 'news', name: '国家重大新闻', icon: '🏛️' },
  { id: 'ai', name: 'AI 教程', icon: '🤖' },
  { id: 'gaming', name: '游戏攻略', icon: '🎮' },
  { id: 'travel', name: '旅游推荐', icon: '🧭' },
  { id: 'video', name: '短视频创作', icon: '🎬' },
]
const STATUSES = [
  { id: 'idea', name: '灵感' },
  { id: 'doing', name: '进行中' },
  { id: 'done', name: '已完成' },
  { id: 'published', name: '已发布' },
]

const state = {
  feed: null,
  feedError: null,
  items: loadItems(),
  prefs: loadPrefs(),
  tab: 'feed',
  category: 'all',
  query: '',
  editingId: null,
}

const el = {
  subtitle: document.getElementById('subtitle'),
  search: document.getElementById('search'),
  clearSearch: document.getElementById('clear-search'),
  chips: document.getElementById('chips'),
  tabs: Array.from(document.querySelectorAll('.tab')),
  list: document.getElementById('list'),
  empty: document.getElementById('empty'),
  emptyTitle: document.getElementById('empty-title'),
  emptyDesc: document.getElementById('empty-desc'),
  fab: document.getElementById('fab'),
  sheet: document.getElementById('sheet'),
  sheetTitle: document.getElementById('sheet-title'),
  sheetClose: document.getElementById('sheet-close'),
  fTitle: document.getElementById('f-title'),
  fUrl: document.getElementById('f-url'),
  fCategory: document.getElementById('f-category'),
  fStatus: document.getElementById('f-status'),
  fTags: document.getElementById('f-tags'),
  fNotes: document.getElementById('f-notes'),
  fSave: document.getElementById('f-save'),
  fCancel: document.getElementById('f-cancel'),
  fDelete: document.getElementById('f-delete'),
  menu: document.getElementById('menu'),
  menuBtn: document.getElementById('menu-btn'),
  importFile: document.getElementById('import-file'),
  toast: document.getElementById('toast'),
}

/* ---------- 存储 ---------- */
function loadItems() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_ITEMS) || '[]')
    return Array.isArray(raw) ? raw : []
  } catch {
    return []
  }
}
function saveItems() {
  try {
    localStorage.setItem(STORE_ITEMS, JSON.stringify(state.items))
  } catch (error) {
    toast('保存失败：浏览器存储空间可能已满')
    console.error(error)
  }
}
function loadPrefs() {
  try {
    return JSON.parse(localStorage.getItem(STORE_PREFS) || '{}')
  } catch {
    return {}
  }
}
function savePrefs() {
  try {
    localStorage.setItem(STORE_PREFS, JSON.stringify(state.prefs))
  } catch { /* ignore */ }
}

/* ---------- 工具 ---------- */
function icon(categoryId) {
  return categories().find(c => c.id === categoryId)?.icon ?? '📄'
}
function categoryName(categoryId) {
  return categories().find(c => c.id === categoryId)?.name ?? categoryId
}
function categories() {
  const fromFeed = state.feed?.categories
  return Array.isArray(fromFeed) && fromFeed.length ? fromFeed : FALLBACK_CATEGORIES
}
function statusName(id) {
  return STATUSES.find(s => s.id === id)?.name ?? id
}
function uid() {
  if (crypto.randomUUID) return crypto.randomUUID()
  return 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
}
function timeAgo(iso) {
  if (!iso) return ''
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return ''
  const diff = Date.now() - then
  if (diff < 0) return '刚刚'
  const minute = 60000
  const hour = 60 * minute
  const day = 24 * hour
  if (diff < minute) return '刚刚'
  if (diff < hour) return `${Math.floor(diff / minute)} 分钟前`
  if (diff < day) return `${Math.floor(diff / hour)} 小时前`
  if (diff < 2 * day) return '昨天'
  if (diff < 7 * day) return `${Math.floor(diff / day)} 天前`
  const d = new Date(then)
  return `${d.getMonth() + 1}-${String(d.getDate()).padStart(2, '0')}`
}
let toastTimer = null
function toast(message) {
  el.toast.textContent = message
  el.toast.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { el.toast.hidden = true }, 2200)
}

/* ---------- 数据加载 ---------- */
async function loadFeed() {
  el.subtitle.textContent = '正在加载聚合内容…'
  try {
    const res = await fetch('data/feed.json', { cache: 'no-store' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const feed = await res.json()
    state.feed = feed
    state.feedError = null
    const when = feed.generatedAt ? new Date(feed.generatedAt) : null
    const stamp = when ? `${when.getMonth() + 1}月${when.getDate()}日 ${String(when.getHours()).padStart(2, '0')}:${String(when.getMinutes()).padStart(2, '0')}` : '未知'
    const okSources = (feed.sources || []).filter(s => s.ok).length
    el.subtitle.textContent = `${feed.items?.length ?? 0} 条 · ${okSources} 个源 · 更新于 ${stamp}`
  } catch (error) {
    state.feedError = String(error.message || error)
    el.subtitle.textContent = '聚合内容加载失败'
    toast('聚合内容加载失败，仍可手动记录')
  }
  render()
}

/* ---------- 过滤 ---------- */
function currentList() {
  const q = state.query.trim().toLowerCase()
  if (state.tab === 'mine') {
    return state.items
      .filter(item => state.category === 'all' || item.category === state.category)
      .filter(item => !q || matches(item, q))
      .sort((a, b) => (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || ''))
  }
  const items = state.feed?.items ?? []
  return items
    .filter(item => state.category === 'all' || item.category === state.category)
    .filter(item => !q || matches(item, q))
}
function matches(item, q) {
  return [item.title, item.summary, item.notes, item.source, (item.tags || []).join(' ')]
    .filter(Boolean)
    .some(text => String(text).toLowerCase().includes(q))
}

/* ---------- 渲染 ---------- */
function render() {
  el.tabs.forEach(tab => tab.classList.toggle('active', tab.dataset.tab === state.tab))
  renderChips()
  const list = currentList()
  el.list.textContent = ''

  if (state.tab === 'feed' && state.feedError) {
    const box = document.createElement('div')
    box.className = 'empty'
    box.innerHTML = `<div class="empty-art">📡</div><h2>聚合内容没拉到</h2><p>${escapeHtml(state.feedError)}<br/>点右上角 ⋯ → 重新加载试试。</p>`
    el.list.append(box)
    el.empty.hidden = true
    return
  }

  if (!list.length) {
    el.empty.hidden = false
    if (state.query) {
      el.emptyTitle.textContent = '没有匹配的结果'
      el.emptyDesc.textContent = `换个关键词试试，或清空搜索。`
    } else if (state.tab === 'mine') {
      el.emptyTitle.textContent = '还没有自己的条目'
      el.emptyDesc.textContent = '点右下角 ＋ 记录选题；在「聚合」里点 ☆ 也能收藏进来。'
    } else {
      el.emptyTitle.textContent = '这个分类暂时没有内容'
      el.emptyDesc.textContent = '换个分类，或在「我的」里手动添加。'
    }
    return
  }

  el.empty.hidden = true
  const fragment = document.createDocumentFragment()
  for (const item of list) {
    fragment.append(state.tab === 'mine' ? mineCard(item) : feedCard(item))
  }
  el.list.append(fragment)
}

function renderChips() {
  const all = [{ id: 'all', name: '全部', icon: '✨' }, ...categories()]
  el.chips.textContent = ''
  for (const cat of all) {
    const button = document.createElement('button')
    button.className = 'chip' + (state.category === cat.id ? ' active' : '')
    button.textContent = cat.id === 'all' ? `${cat.icon} 全部` : `${cat.icon} ${cat.name}`
    button.addEventListener('click', () => {
      state.category = cat.id
      render()
    })
    el.chips.append(button)
  }
}

function feedCard(item) {
  const card = document.createElement('article')
  card.className = 'card'

  const badge = document.createElement('div')
  badge.className = 'card-icon'
  badge.textContent = icon(item.category)

  const body = document.createElement('div')
  body.className = 'card-body'

  const title = document.createElement('h3')
  title.className = 'card-title'
  const link = document.createElement('a')
  link.href = item.url
  link.target = '_blank'
  link.rel = 'noopener noreferrer'
  link.textContent = item.title
  title.append(link)

  const meta = document.createElement('div')
  meta.className = 'card-meta'
  meta.append(span(item.source, 'tag'))
  if (item.publishedAt) {
    meta.append(span('·', 'dot'))
    meta.append(span(timeAgo(item.publishedAt)))
  }
  body.append(title, meta)

  if (item.summary) {
    const summary = document.createElement('p')
    summary.className = 'meta-summary'
    summary.textContent = item.summary
    body.append(summary)
  }

  const actions = document.createElement('div')
  actions.className = 'card-actions'
  const saved = state.items.some(entry => entry.fromFeedId === item.id)
  const star = document.createElement('button')
  star.className = 'star' + (saved ? ' on' : '')
  star.textContent = saved ? '★' : '☆'
  star.title = saved ? '取消收藏' : '收藏到「我的」'
  star.addEventListener('click', (event) => {
    event.stopPropagation()
    toggleFavorite(item)
  })
  actions.append(star)

  card.append(badge, body, actions)
  return card
}

function mineCard(item) {
  const card = document.createElement('article')
  card.className = 'card'

  const badge = document.createElement('div')
  badge.className = 'card-icon'
  badge.textContent = icon(item.category)

  const body = document.createElement('div')
  body.className = 'card-body'

  const title = document.createElement('h3')
  title.className = 'card-title'
  if (item.url) {
    const link = document.createElement('a')
    link.href = item.url
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
    link.textContent = item.title
    title.append(link)
  } else {
    title.textContent = item.title
  }

  const meta = document.createElement('div')
  meta.className = 'card-meta'
  meta.append(statusPill(item.status))
  meta.append(span('·', 'dot'))
  meta.append(span(categoryName(item.category)))
  for (const tag of (item.tags || []).slice(0, 3)) meta.append(span(`#${tag}`, 'tag'))

  body.append(title, meta)

  if (item.notes) {
    const note = document.createElement('p')
    note.className = 'card-note'
    note.textContent = item.notes
    body.append(note)
  }

  const actions = document.createElement('div')
  actions.className = 'card-actions'
  const edit = document.createElement('button')
  edit.className = 'star'
  edit.textContent = '✎'
  edit.title = '编辑'
  edit.addEventListener('click', (event) => {
    event.stopPropagation()
    openEditor(item.id)
  })
  actions.append(edit)

  card.append(badge, body, actions)
  card.addEventListener('click', () => openEditor(item.id))
  return card
}

function span(text, className) {
  const node = document.createElement('span')
  if (className) node.className = className
  node.textContent = text
  return node
}
function statusPill(status) {
  const node = document.createElement('span')
  node.className = `pill status-${status || 'idea'}`
  node.textContent = statusName(status || 'idea')
  return node
}
function escapeHtml(text) {
  const div = document.createElement('div')
  div.textContent = String(text ?? '')
  return div.innerHTML
}

/* ---------- 收藏 ---------- */
function toggleFavorite(feedItem) {
  const index = state.items.findIndex(entry => entry.fromFeedId === feedItem.id)
  if (index >= 0) {
    state.items.splice(index, 1)
    toast('已取消收藏')
  } else {
    const now = new Date().toISOString()
    state.items.unshift({
      id: uid(),
      fromFeedId: feedItem.id,
      title: feedItem.title,
      url: feedItem.url,
      category: feedItem.category,
      source: feedItem.source,
      status: 'idea',
      tags: [],
      notes: '',
      createdAt: now,
      updatedAt: now,
    })
    toast('已收藏到「我的」')
  }
  saveItems()
  render()
}

/* ---------- 编辑器 ---------- */
function fillCategoryOptions() {
  el.fCategory.textContent = ''
  for (const cat of categories()) {
    const option = document.createElement('option')
    option.value = cat.id
    option.textContent = `${cat.icon} ${cat.name}`
    el.fCategory.append(option)
  }
}
function fillStatusOptions() {
  el.fStatus.textContent = ''
  for (const status of STATUSES) {
    const option = document.createElement('option')
    option.value = status.id
    option.textContent = status.name
    el.fStatus.append(option)
  }
}

function openEditor(id) {
  fillCategoryOptions()
  fillStatusOptions()
  state.editingId = id ?? null
  const item = id ? state.items.find(entry => entry.id === id) : null
  el.sheetTitle.textContent = item ? '编辑条目' : '新建条目'
  el.fTitle.value = item?.title ?? ''
  el.fUrl.value = item?.url ?? ''
  el.fCategory.value = item?.category ?? (state.category === 'all' ? 'gaming' : state.category)
  el.fStatus.value = item?.status ?? 'idea'
  el.fTags.value = (item?.tags ?? []).join(', ')
  el.fNotes.value = item?.notes ?? ''
  el.fDelete.hidden = !item
  el.sheet.hidden = false
  document.body.classList.add('sheet-open')
  setTimeout(() => el.fTitle.focus(), 60)
}
function closeEditor() {
  el.sheet.hidden = true
  document.body.classList.remove('sheet-open')
  state.editingId = null
}
function saveEditor() {
  const title = el.fTitle.value.trim()
  if (!title) {
    toast('标题不能为空')
    el.fTitle.focus()
    return
  }
  const now = new Date().toISOString()
  const payload = {
    title,
    url: el.fUrl.value.trim(),
    category: el.fCategory.value,
    status: el.fStatus.value,
    tags: el.fTags.value.split(/[,，]/).map(tag => tag.trim()).filter(Boolean),
    notes: el.fNotes.value.trim(),
    updatedAt: now,
  }
  if (state.editingId) {
    const item = state.items.find(entry => entry.id === state.editingId)
    if (item) Object.assign(item, payload)
    toast('已保存')
  } else {
    state.items.unshift({ id: uid(), createdAt: now, ...payload })
    toast('已添加')
  }
  saveItems()
  closeEditor()
  render()
}
function deleteCurrent() {
  if (!state.editingId) return
  state.items = state.items.filter(entry => entry.id !== state.editingId)
  saveItems()
  closeEditor()
  render()
  toast('已删除')
}

/* ---------- 导入导出 ---------- */
function exportData() {
  const data = {
    app: 'creator-hub',
    version: 1,
    exportedAt: new Date().toISOString(),
    items: state.items,
  }
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `creator-hub-${new Date().toISOString().slice(0, 10)}.json`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  toast(`已导出 ${state.items.length} 条`)
}
async function importData(file) {
  try {
    const text = await file.text()
    const data = JSON.parse(text)
    const incoming = Array.isArray(data) ? data : data.items
    if (!Array.isArray(incoming)) throw new Error('格式不对：缺少 items 数组')
    let added = 0
    for (const raw of incoming) {
      if (!raw || !raw.title) continue
      const exists = raw.id && state.items.some(entry => entry.id === raw.id)
      if (exists) continue
      state.items.push({
        id: raw.id || uid(),
        fromFeedId: raw.fromFeedId,
        title: String(raw.title),
        url: raw.url || '',
        category: raw.category || 'video',
        status: raw.status || 'idea',
        tags: Array.isArray(raw.tags) ? raw.tags : [],
        notes: raw.notes || '',
        createdAt: raw.createdAt || new Date().toISOString(),
        updatedAt: raw.updatedAt || new Date().toISOString(),
      })
      added++
    }
    saveItems()
    render()
    toast(`导入完成，新增 ${added} 条`)
  } catch (error) {
    toast(`导入失败：${error.message}`)
  }
}

/* ---------- 事件 ---------- */
function bindEvents() {
  el.tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      state.tab = tab.dataset.tab
      state.prefs.tab = state.tab
      savePrefs()
      render()
    })
  })

  el.search.addEventListener('input', () => {
    state.query = el.search.value
    el.clearSearch.hidden = !state.query
    render()
  })
  el.clearSearch.addEventListener('click', () => {
    state.query = ''
    el.search.value = ''
    el.clearSearch.hidden = true
    render()
  })

  el.fab.addEventListener('click', () => openEditor())
  el.sheetClose.addEventListener('click', closeEditor)
  el.fCancel.addEventListener('click', closeEditor)
  el.fSave.addEventListener('click', saveEditor)
  el.fDelete.addEventListener('click', deleteCurrent)
  el.sheet.addEventListener('click', (event) => {
    if (event.target === el.sheet) closeEditor()
  })

  el.menuBtn.addEventListener('click', () => { el.menu.hidden = !el.menu.hidden })
  document.addEventListener('click', (event) => {
    if (!el.menu.hidden && !el.menu.contains(event.target) && event.target !== el.menuBtn) {
      el.menu.hidden = true
    }
  })
  el.menu.addEventListener('click', (event) => {
    const action = event.target.closest('button')?.dataset.action
    if (!action) return
    el.menu.hidden = true
    if (action === 'refresh') loadFeed()
    if (action === 'export') exportData()
    if (action === 'import') el.importFile.click()
    if (action === 'stats') showStats()
    if (action === 'about') showAbout()
  })
  el.importFile.addEventListener('change', async () => {
    const file = el.importFile.files?.[0]
    if (file) await importData(file)
    el.importFile.value = ''
  })
}

function showStats() {
  const byStatus = STATUSES.map(status => `${status.name}：${state.items.filter(item => item.status === status.id).length}`).join('　')
  const byCategory = categories().map(cat => `${cat.name}：${state.items.filter(item => item.category === cat.id).length}`).join('\n')
  alert(`我的条目 ${state.items.length} 条\n\n${byStatus}\n\n按分类：\n${byCategory}`)
}

function showAbout() {
  const sources = state.feed?.sources || []
  const lines = sources.map(source => `${source.ok ? '✅' : '❌'} ${source.name}（${source.category}）${source.ok ? source.count + ' 条' : source.error || ''}`)
  alert(
    '创作雷达 v1\n\n' +
    '聚合内容在构建时抓取并生成为静态 JSON，手机打开即读，不需要服务端。\n\n' +
    '当前数据源：\n' + (lines.length ? lines.join('\n') : '尚未生成 feed.json') +
    '\n\n「我的」条目保存在本机浏览器（localStorage），导出 JSON 可备份。'
  )
}

/* ---------- 启动 ---------- */
function init() {
  bindEvents()
  fillCategoryOptions()
  fillStatusOptions()
  if (state.prefs.tab === 'mine') state.tab = 'mine'
  render()
  loadFeed()
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {})
  }
}

init()
