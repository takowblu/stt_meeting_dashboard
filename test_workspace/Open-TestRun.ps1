[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$')]
    [string]$RunId,
    [string]$ChromePath = ''
)

$ErrorActionPreference = 'Stop'
$workspaceRoot = (Resolve-Path -LiteralPath $PSScriptRoot).Path
$dashboardPath = Join-Path $workspaceRoot "runs\$RunId\Antigravity_Meetings\dashboard.html"
$profilePath = Join-Path $workspaceRoot "profiles\$RunId"

if (-not (Test-Path -LiteralPath $dashboardPath -PathType Leaf)) {
    throw "測試看板不存在，請先執行 New-TestRun.ps1：$dashboardPath"
}
if (-not (Test-Path -LiteralPath $profilePath -PathType Container)) {
    throw "隔離 Chrome profile 不存在，請先執行 New-TestRun.ps1：$profilePath"
}

if (-not $ChromePath) {
    $chromeCommand = Get-Command 'chrome.exe' -ErrorAction SilentlyContinue
    if ($chromeCommand) { $ChromePath = $chromeCommand.Source }
}
if (-not $ChromePath) {
    $candidates = @(
        (Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'),
        (Join-Path ${env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe'),
        (Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe')
    )
    $ChromePath = $candidates | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
}
if (-not $ChromePath -or -not (Test-Path -LiteralPath $ChromePath -PathType Leaf)) {
    throw '找不到 Google Chrome；可用 -ChromePath 指定 chrome.exe。'
}

$dashboardUri = ([System.Uri]$dashboardPath).AbsoluteUri
$arguments = @(
    "--user-data-dir=`"$profilePath`"",
    '--no-first-run',
    '--no-default-browser-check',
    $dashboardUri
)
Start-Process -FilePath $ChromePath -ArgumentList $arguments
