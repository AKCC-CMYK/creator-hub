# 创作雷达 · Creator Hub

一个手机优先的单页应用，把「游戏攻略、摄影/短视频创作、AI 教程、旅游推荐、国家重大新闻」五类内容放在一起：
**构建时自动聚合**（RSS / B 站接口）+ **手动收藏与选题管理**（标签、状态、笔记）。

- 纯静态：无框架、无依赖、无服务端，任何静态托管都能跑
- 手机优先：单列卡片、底部安全区、支持「添加到主屏幕」离线打开
- 数据本地：手动条目存在浏览器 `localStorage`，可导出 / 导入 JSON 备份
- 自动更新：GitHub Actions 或托管平台的构建命令每天重抓一次

## 目录结构

```
creator-hub/
├── index.html               # 页面骨架
├── assets/
│   ├── app.css              # 样式（深浅色自适应）
│   ├── app.js               # 全部逻辑（约 500 行，无依赖）
│   └── icon.svg             # 图标
├── data/feed.json           # 聚合结果（构建产物，已提交一份）
├── sources.json             # 数据源配置（分类 + 源）
├── scripts/collect.mjs      # 抓取器（Node 18+，无依赖）
├── manifest.webmanifest     # PWA 清单
├── sw.js                    # Service Worker（离线壳）
└── .github/workflows/collect.yml
```

## 本地预览

```bash
cd creator-hub
python -m http.server 8080
# 浏览器打开 http://localhost:8080
```

手机与电脑连同一 Wi-Fi，访问 `http://<电脑局域网IP>:8080`。

重新抓数据：

```bash
node scripts/collect.mjs
```

## 部署到公网静态托管

### Cloudflare Pages（已部署）

本项目已在 Cloudflare Pages 上线：

- 生产地址：https://creator-hub-ell.pages.dev
- 项目名：`creator-hub`

更新内容（重新抓数据 + 发布）：

```bash
node scripts/collect.mjs
# 只打包静态资源
mkdir dist && cp index.html manifest.webmanifest sw.js dist/ && cp -r assets data dist/
# 发布（需先 wrangler login 一次）
npx wrangler pages deploy dist --project-name creator-hub --branch main
```

Windows PowerShell 下等价命令：

```powershell
node scripts\collect.mjs
Remove-Item dist -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory dist | Out-Null
Copy-Item index.html,manifest.webmanifest,sw.js dist
Copy-Item assets,data dist -Recurse
npx wrangler pages deploy dist --project-name creator-hub --branch main
```

### 手动上传（无命令行）

1. 本地跑一次 `node scripts/collect.mjs`；
2. Cloudflare → Workers & Pages → `creator-hub` → Create deployment → 上传 `dist` 目录内容。

### Netlify / Vercel

同理，把 `dist` 目录作为发布目录即可；构建命令 `node scripts/collect.mjs`。

### GitHub Pages

1. 仓库 Settings → Pages → Source 选 **GitHub Actions**；
2. 加一个 Pages 部署工作流（或用 `actions/upload-pages-artifact` + `actions/deploy-pages`）；
3. `.github/workflows/collect.yml` 已配好每天 4 次抓取并提交 `data/feed.json`。

## 每日自动更新

`collect.yml` 用 cron 在北京时间 00:00 / 06:00 / 12:00 / 18:00 抓取并提交数据。
也可以手动触发（Actions → 聚合内容 → Run workflow）。

## 数据源（`sources.json`）

当前 11 个源，全部实测可用：

| 分类 | 源 | 类型 |
|---|---|---|
| 国家重大新闻 | 中国新闻网 / 新华网·时政 / 人民网·时政 | RSS |
| AI 教程 | 量子位 / 少数派 | RSS |
| 游戏攻略 | 机核 / B 站游戏区排行 | RSS / B 站接口 |
| 旅游推荐 | 人民网·旅游 / 品橙旅游 | RSS |
| 短视频创作 | IT之家 / B 站热门 | RSS / B 站接口 |

新增源只需要往 `sources.json` 的 `sources` 里加一条：

```json
{ "id": "my-feed", "name": "我的源", "category": "ai", "type": "rss", "url": "https://example.com/feed", "limit": 10 }
```

支持的 `type`：`rss`、`bilibili_ranking`、`bilibili_popular`（后两者走 B 站公开接口，需要 `headers` 里的 referer 时可自行补充）。

## 数据与隐私

- 聚合内容在构建时抓取，页面只读取静态 JSON；
- 「我的」条目只存在你自己的浏览器里，不上传任何服务器；
- 换手机 / 清缓存前，用右上角 ⋯ → **导出数据** 备份。

## 已知限制

- 静态托管不能实时抓取，内容新鲜度 = 最近一次构建；
- B 站接口偶发 `412`（风控），抓取失败会跳过该源并记录在 `data/feed.json` 的 `sources` 里；
- 部分站点（虎嗅、游民星空、马蜂窝）没有可用 RSS，已排除。

## 手机安装

iOS Safari / Android Chrome 打开页面 → 分享 / 菜单 → **添加到主屏幕**，之后可全屏离线打开。
