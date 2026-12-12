# 创作雷达：定时同步 + 双站部署
# 每 6 小时执行：拉取仓库最新 → 重新抓取聚合内容 → 有变化就提交推送 → 部署到 Cloudflare Pages
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)

$repo = 'C:\Users\l1516\Documents\deepseek-harness\default-workspace\creator-hub'
$logDir = Join-Path $env:LOCALAPPDATA 'creator-hub-sync'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$log = Join-Path $logDir ("sync-{0:yyyyMMdd}.log" -f (Get-Date))

function Log([string]$message) {
  $line = "[{0:yyyy-MM-dd HH:mm:ss}] {1}" -f (Get-Date), $message
  Add-Content -Path $log -Value $line -Encoding UTF8
}

$git = 'C:\Program Files\Git\cmd\git.exe'
$nodeDir = 'C:\Users\l1516\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin'
$node = Join-Path $nodeDir 'node.exe'
$wrangler = Join-Path $env:LOCALAPPDATA 'creator-hub-tools\node_modules\wrangler\bin\wrangler.js'
$env:PATH = "$nodeDir;$env:PATH"
$env:GIT_TERMINAL_PROMPT = '0'

Log '=== sync start ==='
try {
  Set-Location $repo

  # 1) 拉取远端（GitHub Action 可能刚提交过；冲突时退回本地内容继续）
  $pull = & $git -c http.version=HTTP/1.1 -c http.schannelCheckRevoke=false pull --rebase origin main 2>&1
  $pull | ForEach-Object { Log "git: $_" }
  if ($LASTEXITCODE -ne 0) {
    Log 'pull failed, aborting rebase and continuing with local content'
    & $git rebase --abort 2>&1 | ForEach-Object { Log "abort: $_" }
  }

  # 2) 重新抓取聚合内容
  $collect = & $node 'scripts\collect.mjs' 2>&1
  $collect | ForEach-Object { Log "collect: $_" }

  # 3) 有变化就提交并推送（GitHub Pages 会自动重建）
  $dirty = & $git status --porcelain
  if ($dirty) {
    & $git add -A | Out-Null
    $msg = 'chore: auto update feed ' + (Get-Date -Format 'yyyy-MM-dd HH:mm')
    & $git -c user.name='AKCC-CMYK' -c user.email='AKCC-CMYK@users.noreply.github.com' commit -m $msg 2>&1 | ForEach-Object { Log "commit: $_" }
    & $git -c http.version=HTTP/1.1 -c http.schannelCheckRevoke=false push origin main 2>&1 | ForEach-Object { Log "push: $_" }
    Log 'pushed to GitHub'
  } else {
    Log 'no changes, skip push'
  }

  # 4) 部署到 Cloudflare Pages（使用本机安装的 wrangler，避免 dlx 在无窗口环境卡住）
  if (Test-Path 'dist') { Remove-Item 'dist' -Recurse -Force }
  New-Item -ItemType Directory 'dist' | Out-Null
  Copy-Item 'index.html', 'manifest.webmanifest', 'sw.js' -Destination 'dist'
  Copy-Item 'assets', 'data' -Destination 'dist' -Recurse
  $deploy = & $node $wrangler pages deploy dist --project-name creator-hub --branch main 2>&1
  $deploy | ForEach-Object { Log "deploy: $_" }
  Log 'deploy finished'
} catch {
  Log "ERROR: $($_.Exception.Message)"
}
Log '=== sync end ==='
