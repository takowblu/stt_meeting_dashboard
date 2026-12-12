# ==============================================================================
# 智慧會議即時看板與待確認追蹤系統 — 專案環境初始化腳本
# ==============================================================================

[CmdletBinding()]
param(
    [string]$WorkspaceRoot = "Antigravity_Meetings",
    [string]$DefaultTopic = "product-strategy",
    [string]$DefaultTopicName = "產品核心策略與架構研討",
    [string]$DefaultSessionId = "2026-11-24_kickoff",
    [string]$DefaultSessionTitle = "專案啟動暨即時看板定版會議"
)

Write-Host ">>> 正在初始化「智慧會議即時看板與待確認追蹤系統」工作區..." -ForegroundColor Cyan

# 1. 建立標準儲存階層目錄
$sessionDir = Join-Path $WorkspaceRoot "topics\$DefaultTopic\sessions\$DefaultSessionId"
$folders = @(
    $WorkspaceRoot,
    (Join-Path $WorkspaceRoot "topics"),
    (Join-Path $WorkspaceRoot "topics\$DefaultTopic"),
    (Join-Path $WorkspaceRoot "topics\$DefaultTopic\sessions"),
    $sessionDir,
    (Join-Path $sessionDir "audio\inbox"),
    (Join-Path $sessionDir "audio\processed"),
    (Join-Path $sessionDir "segments"),
    (Join-Path $sessionDir "_conflicts")
)

foreach ($f in $folders) {
    if (-not (Test-Path $f)) {
        New-Item -ItemType Directory -Path $f -Force | Out-Null
        Write-Host "  [+] 建立目錄: $f" -ForegroundColor Green
    }
}

# 確保 git 追蹤空目錄
$keepFiles = @(
    (Join-Path $sessionDir "audio\inbox\.gitkeep"),
    (Join-Path $sessionDir "audio\processed\.gitkeep"),
    (Join-Path $sessionDir "_conflicts\.gitkeep")
)
foreach ($k in $keepFiles) {
    if (-not (Test-Path $k)) {
        New-Item -ItemType File -Path $k -Force | Out-Null
    }
}

Write-Host ">>> 標準儲存階層目錄結構初始化完成！" -ForegroundColor Green
