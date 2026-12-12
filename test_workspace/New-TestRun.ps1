[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$')]
    [string]$RunId
)

$ErrorActionPreference = 'Stop'

$workspaceRoot = (Resolve-Path -LiteralPath $PSScriptRoot).Path
$repoRoot = [System.IO.Path]::GetFullPath((Join-Path $workspaceRoot '..'))
$currentAppRoot = Join-Path $repoRoot 'Antigravity_Meetings'
$seedPath = Join-Path $workspaceRoot 'seed\Antigravity_Meetings'
$currentDashboardPath = Join-Path $repoRoot 'Antigravity_Meetings\dashboard.html'
$runtimeDependencyNames = @(
    'workspace_storage_port.js'
    'case_state_store.js'
    'local_stt_session_state.js'
    'local_stt_queue_policy.js'
    'local_stt_transcript_recovery.js'
    'local_stt_agent_srt_package.js'
    'local_stt_stream.js'
    'local_stt_microphone_capture.js'
    'm4a_stream_decoder.js'
)
$currentVendorPath = Join-Path $currentAppRoot 'vendor'
$runsRoot = Join-Path $workspaceRoot 'runs'
$profilesRoot = Join-Path $workspaceRoot 'profiles'

if (-not (Test-Path -LiteralPath $seedPath -PathType Container)) {
    throw "測試 seed 不存在：$seedPath"
}
if (-not (Test-Path -LiteralPath $currentDashboardPath -PathType Leaf)) {
    throw "目前專案看板不存在：$currentDashboardPath"
}
foreach ($dependencyName in $runtimeDependencyNames) {
    $dependencyPath = Join-Path $currentAppRoot $dependencyName
    if (-not (Test-Path -LiteralPath $dependencyPath -PathType Leaf)) {
        throw "目前 Dashboard runtime 依賴不存在：$dependencyPath"
    }
}
if (-not (Test-Path -LiteralPath $currentVendorPath -PathType Container)) {
    throw "目前 Dashboard vendor 依賴不存在：$currentVendorPath"
}

if (-not (Test-Path -LiteralPath $runsRoot)) { New-Item -ItemType Directory -Path $runsRoot | Out-Null }
if (-not (Test-Path -LiteralPath $profilesRoot)) { New-Item -ItemType Directory -Path $profilesRoot | Out-Null }
$runRoot = [System.IO.Path]::GetFullPath((Join-Path $runsRoot $RunId))
$profilePath = [System.IO.Path]::GetFullPath((Join-Path $profilesRoot $RunId))
$runsRootResolved = (Resolve-Path -LiteralPath $runsRoot).Path
$profilesRootResolved = (Resolve-Path -LiteralPath $profilesRoot).Path
$expectedPrefix = $runsRootResolved.TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar
$expectedProfilePrefix = $profilesRootResolved.TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar

if (-not $runRoot.StartsWith($expectedPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw 'RunId 解析後超出 test_workspace/runs；停止建立。'
}
if (-not $profilePath.StartsWith($expectedProfilePrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw 'RunId 解析後超出 test_workspace/profiles；停止建立。'
}

if ((Test-Path -LiteralPath $runRoot) -or (Test-Path -LiteralPath $profilePath)) {
    throw "執行副本或 Chrome profile 已存在，不會覆寫：$RunId"
}

New-Item -ItemType Directory -Path $runRoot | Out-Null
New-Item -ItemType Directory -Path $profilePath | Out-Null
Copy-Item -LiteralPath $seedPath -Destination $runRoot -Recurse

$dashboardPath = Join-Path $runRoot 'Antigravity_Meetings\dashboard.html'
Copy-Item -LiteralPath $currentDashboardPath -Destination $dashboardPath -Force
$runAppRoot = Join-Path $runRoot 'Antigravity_Meetings'
foreach ($dependencyName in $runtimeDependencyNames) {
    $sourcePath = Join-Path $currentAppRoot $dependencyName
    $destinationPath = Join-Path $runAppRoot $dependencyName
    Copy-Item -LiteralPath $sourcePath -Destination $destinationPath -Force
}
Copy-Item -LiteralPath $currentVendorPath -Destination $runAppRoot -Recurse
Write-Output "測試看板：$dashboardPath"
Write-Output "工作區授權根目錄：$runRoot"
Write-Output "Chrome 隔離 profile：$profilePath"
