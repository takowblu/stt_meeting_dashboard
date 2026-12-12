[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$tempRoot = [System.IO.Path]::GetFullPath($env:TEMP)
$verificationRoot = Join-Path $tempRoot "issue-031-$([guid]::NewGuid().ToString('N'))"
$expectedPrefix = $tempRoot.TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar
if (-not [System.IO.Path]::GetFullPath($verificationRoot).StartsWith($expectedPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "驗證副本超出 TEMP 目錄，停止執行：$verificationRoot"
}

$repoRoot = Join-Path $verificationRoot 'repo'
$testWorkspace = Join-Path $repoRoot 'test_workspace'
$seedSource = Join-Path $PSScriptRoot 'seed\Antigravity_Meetings'
$currentAppRoot = Join-Path $PSScriptRoot '..\Antigravity_Meetings'
$canonicalSource = Join-Path $currentAppRoot 'dashboard.html'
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
$vendorSource = Join-Path $currentAppRoot 'vendor'
$seedClone = Join-Path $testWorkspace 'seed\Antigravity_Meetings'
$canonicalClone = Join-Path $repoRoot 'Antigravity_Meetings\dashboard.html'
$newTestRunSource = Join-Path $PSScriptRoot 'New-TestRun.ps1'
$newTestRunClone = Join-Path $testWorkspace 'New-TestRun.ps1'
$runId = "i031_$([guid]::NewGuid().ToString('N'))"
$runPath = Join-Path $testWorkspace "runs\$runId"
$profilePath = Join-Path $testWorkspace "profiles\$runId"

function Assert-ChildPath {
    param([string]$Parent, [string]$Candidate)
    $prefix = [System.IO.Path]::GetFullPath($Parent).TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar
    if (-not [System.IO.Path]::GetFullPath($Candidate).StartsWith($prefix, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "驗證副本路徑超出允許根目錄：$Candidate"
    }
}

Assert-ChildPath -Parent $tempRoot -Candidate $verificationRoot
try {
    New-Item -ItemType Directory -Path (Join-Path $testWorkspace 'seed'), (Split-Path -Parent $canonicalClone) -Force | Out-Null
    Copy-Item -LiteralPath $seedSource -Destination (Join-Path $testWorkspace 'seed') -Recurse
    Copy-Item -LiteralPath $newTestRunSource -Destination $newTestRunClone
    Copy-Item -LiteralPath $canonicalSource -Destination $canonicalClone
    foreach ($dependencyName in $runtimeDependencyNames) {
        $sourcePath = Join-Path $currentAppRoot $dependencyName
        if (-not (Test-Path -LiteralPath $sourcePath -PathType Leaf)) { throw "目前 Dashboard runtime 依賴不存在：$sourcePath" }
        Copy-Item -LiteralPath $sourcePath -Destination (Join-Path (Split-Path -Parent $canonicalClone) $dependencyName)
    }
    if (-not (Test-Path -LiteralPath $vendorSource -PathType Container)) { throw "目前 Dashboard vendor 依賴不存在：$vendorSource" }
    Copy-Item -LiteralPath $vendorSource -Destination (Split-Path -Parent $canonicalClone) -Recurse

    $sourceHash = (Get-FileHash -LiteralPath $canonicalSource -Algorithm SHA256).Hash
    $runtimeHashes = @{}
    foreach ($dependencyName in $runtimeDependencyNames) {
        $runtimePath = Join-Path $currentAppRoot $dependencyName
        $runtimeHashes[$dependencyName] = (Get-FileHash -LiteralPath $runtimePath -Algorithm SHA256).Hash
    }
    Get-ChildItem -LiteralPath $vendorSource -File -Recurse -Force | ForEach-Object {
        $relative = $_.FullName.Substring(([System.IO.Path]::GetFullPath($currentAppRoot).TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar).Length)
        $runtimeHashes[$relative] = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash
    }
    $seedFileHashes = @{}
    Get-ChildItem -LiteralPath $seedSource -File -Recurse -Force | ForEach-Object {
        $relative = $_.FullName.Substring(([System.IO.Path]::GetFullPath($seedSource).TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar).Length)
        if ($relative -eq 'dashboard.html') { return }
        $seedFileHashes[$relative] = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash
    }
    $seedDashboardPath = Join-Path $seedSource 'dashboard.html'
    $seedDashboardHashBefore = (Get-FileHash -LiteralPath $seedDashboardPath -Algorithm SHA256).Hash
    $seedHashBefore = (Get-FileHash -LiteralPath (Join-Path $seedSource 'workspace_index.js') -Algorithm SHA256).Hash

    Push-Location $tempRoot
    try { & $newTestRunClone -RunId $runId | Out-Null } finally { Pop-Location }

    $clonedDashboard = Join-Path $runPath 'Antigravity_Meetings\dashboard.html'
    if ((Get-FileHash -LiteralPath $clonedDashboard -Algorithm SHA256).Hash -ne $sourceHash) {
        throw 'new run 的 dashboard.html 未與目前專案看板 byte-for-byte 同步。'
    }
    foreach ($relative in $runtimeHashes.Keys) {
        $cloneFile = Join-Path (Join-Path $runPath 'Antigravity_Meetings') $relative
        if (-not (Test-Path -LiteralPath $cloneFile -PathType Leaf)) { throw "new run 缺少 Dashboard runtime 依賴：$relative" }
        if ((Get-FileHash -LiteralPath $cloneFile -Algorithm SHA256).Hash -ne $runtimeHashes[$relative]) {
            throw "new run 的 Dashboard runtime 依賴未與目前專案 byte-for-byte 同步：$relative"
        }
    }
    foreach ($relative in $seedFileHashes.Keys) {
        $cloneFile = Join-Path (Join-Path $runPath 'Antigravity_Meetings') $relative
        if (-not (Test-Path -LiteralPath $cloneFile -PathType Leaf)) { throw "new run 缺少 seed fixture：$relative" }
        if ((Get-FileHash -LiteralPath $cloneFile -Algorithm SHA256).Hash -ne $seedFileHashes[$relative]) {
            throw "new run 改變了 seed fixture：$relative"
        }
    }
    $clonedState = Get-Content -LiteralPath (Join-Path (Join-Path $runPath 'Antigravity_Meetings') 'topics\usability-test\sessions\2026-11-24_synthetic_kickoff\session_state.json') -Raw -Encoding utf8 | ConvertFrom-Json
    if ($clonedState.session_id -ne '2026-11-24_synthetic_kickoff' -or $clonedState.title -notmatch '合成資料') {
        throw 'new run 未保留預期的合成 session fixture。'
    }

    $dashboardBeforeCollision = (Get-FileHash -LiteralPath $clonedDashboard -Algorithm SHA256).Hash
    $collisionRejected = $false
    try { & $newTestRunClone -RunId $runId | Out-Null } catch { $collisionRejected = $true }
    if (-not $collisionRejected) { throw 'New-TestRun 未拒絕重用既存 RunId。' }
    if ((Get-FileHash -LiteralPath $clonedDashboard -Algorithm SHA256).Hash -ne $dashboardBeforeCollision) {
        throw '拒絕重用 RunId 後，既存看板 bytes 改變。'
    }
    if ((Get-FileHash -LiteralPath (Join-Path $seedSource 'workspace_index.js') -Algorithm SHA256).Hash -ne $seedHashBefore) {
        throw '驗證過程改變了來源 seed。'
    }
    if ((Get-FileHash -LiteralPath $seedDashboardPath -Algorithm SHA256).Hash -ne $seedDashboardHashBefore) {
        throw '驗證過程改變了來源 seed dashboard。'
    }
    if ((Get-FileHash -LiteralPath $canonicalSource -Algorithm SHA256).Hash -ne $sourceHash) {
        throw '驗證過程改變了 canonical dashboard。'
    }
    foreach ($relative in $runtimeHashes.Keys) {
        $sourcePath = Join-Path $currentAppRoot $relative
        if ((Get-FileHash -LiteralPath $sourcePath -Algorithm SHA256).Hash -ne $runtimeHashes[$relative]) {
            throw "驗證過程改變了來源 Dashboard runtime 依賴：$relative"
        }
    }

    Write-Output 'PASS: New-TestRun resolves the canonical dashboard and all case/STT runtime dependencies independently of the current working directory.'
    Write-Output 'PASS: every synthetic seed and app runtime file, including vendor assets, remains byte-identical in the new run; source files are unchanged.'
    Write-Output 'PASS: reusing an existing RunId is rejected without changing its dashboard.'
} finally {
    if (Test-Path -LiteralPath $verificationRoot) {
        Assert-ChildPath -Parent $tempRoot -Candidate $verificationRoot
        Remove-Item -LiteralPath $verificationRoot -Recurse -Force
    }
}
