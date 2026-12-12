[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$manageScript = Join-Path $PSScriptRoot '..\manage_session.ps1'
$tempRoot = [System.IO.Path]::GetFullPath($env:TEMP)
$runRoot = Join-Path $tempRoot "issue-030-$([guid]::NewGuid().ToString('N'))"
$expectedPrefix = $tempRoot.TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar
if (-not $runRoot.StartsWith($expectedPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "驗證副本超出 TEMP 目錄，停止執行：$runRoot"
}

function New-SyntheticSession {
    param([string]$Workspace, [string]$Id, [object[]]$Pending = @(), [switch]$Legacy, [switch]$OmitPm)
    $directory = Join-Path $Workspace "topics\synthetic-topic\sessions\$Id"
    New-Item -ItemType Directory -Path $directory -Force | Out-Null
    $schema = if ($Legacy) { 1 } else { 2 }
    $worker = @{ schema_version = $schema; session_id = $Id; topic_slug = 'synthetic-topic'; version = 1; processed_files = @() }
    if ($Legacy) { $worker.pending_items = $Pending }
    $worker | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $directory 'session_state.json') -Encoding utf8
    if (-not $OmitPm -and -not $Legacy) {
        $pm = @{ schema_version = 1; session_id = $Id; topic_slug = 'synthetic-topic'; revision = 0; pending_items = $Pending; confirmed_items = @(); speakers = @(); locked_speakers = @{} }
        $pm | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $directory 'pm_state.json') -Encoding utf8
    }
    return $directory
}

function Invoke-NewSyntheticSession {
    param([string]$Workspace, [string]$Id)
    & $manageScript -Action New-Session -WorkspaceRoot $Workspace -Topic 'synthetic-topic' -SessionId $Id -SessionTitle '合成驗證場次'
}

function Assert-RejectedBeforeTarget {
    param([string]$Workspace, [string]$Id, [string]$Description)
    $target = Join-Path $Workspace "topics\synthetic-topic\sessions\$Id"
    $rejected = $false
    try { Invoke-NewSyntheticSession -Workspace $Workspace -Id $Id } catch { $rejected = $true }
    if (-not $rejected) { throw "未拒絕損壞來源：$Description" }
    if (Test-Path -LiteralPath $target) { throw "拒絕 $Description 後仍建立新場次目標：$target" }
}

try {
    # A newer empty directory skeleton must not hide the nearest valid state.
    $workspace = Join-Path $runRoot 'fallback'
    $pending = @(@{ id = 'P-1'; title = '合成待辦'; owner = ''; due = ''; issue_reasons = @(); prompt = '合成來源' })
    $valid = New-SyntheticSession -Workspace $workspace -Id '2026-11-23_valid' -Pending $pending
    New-Item -ItemType Directory -Path (Join-Path $workspace 'topics\synthetic-topic\sessions\2026-11-24_partial\audio\inbox') -Force | Out-Null
    $validBefore = (Get-FileHash -LiteralPath (Join-Path $valid 'pm_state.json') -Algorithm SHA256).Hash
    Invoke-NewSyntheticSession -Workspace $workspace -Id '2026-11-25_new'
    $newPm = Get-Content -LiteralPath (Join-Path $workspace 'topics\synthetic-topic\sessions\2026-11-25_new\pm_state.json') -Raw -Encoding utf8 | ConvertFrom-Json
    if (@($newPm.pending_items).Count -ne 1 -or $newPm.pending_items[0].source_session -ne '2026-11-23_valid') { throw '略過空骨架後沒有從最近有效場次承接待辦及來源。' }
    if ((Get-FileHash -LiteralPath (Join-Path $valid 'pm_state.json') -Algorithm SHA256).Hash -ne $validBefore) { throw '承接流程改變了舊來源 PM 狀態。' }

    # A valid latest state with no pending items must prevent resurrection from older sessions.
    $workspace = Join-Path $runRoot 'no-resurrection'
    New-SyntheticSession -Workspace $workspace -Id '2026-11-22_older' -Pending $pending | Out-Null
    New-SyntheticSession -Workspace $workspace -Id '2026-11-24_latest' -Pending @() | Out-Null
    Invoke-NewSyntheticSession -Workspace $workspace -Id '2026-11-25_new'
    $newPm = Get-Content -LiteralPath (Join-Path $workspace 'topics\synthetic-topic\sessions\2026-11-25_new\pm_state.json') -Raw -Encoding utf8 | ConvertFrom-Json
    if (@($newPm.pending_items).Count -ne 0) { throw '最近有效場次沒有 pending，卻復活更舊待辦。' }

    # Corrupt state, missing v2 sidecar, and any state-less persisted files fail closed.
    $workspace = Join-Path $runRoot 'corrupt'
    $valid = New-SyntheticSession -Workspace $workspace -Id '2026-11-22_valid' -Pending $pending
    $corrupt = Join-Path $workspace 'topics\synthetic-topic\sessions\2026-11-24_corrupt'
    New-Item -ItemType Directory -Path $corrupt -Force | Out-Null
    Set-Content -LiteralPath (Join-Path $corrupt 'session_state.json') -Value '{not json' -Encoding utf8
    $corruptBefore = (Get-FileHash -LiteralPath (Join-Path $corrupt 'session_state.json') -Algorithm SHA256).Hash
    Assert-RejectedBeforeTarget -Workspace $workspace -Id '2026-11-25_new' -Description '損壞的 Worker JSON'
    if ((Get-FileHash -LiteralPath (Join-Path $corrupt 'session_state.json') -Algorithm SHA256).Hash -ne $corruptBefore) { throw '拒絕損壞 Worker JSON 時改變了來源。' }

    $workspace = Join-Path $runRoot 'missing-sidecar'
    New-SyntheticSession -Workspace $workspace -Id '2026-11-24_latest' -OmitPm | Out-Null
    Assert-RejectedBeforeTarget -Workspace $workspace -Id '2026-11-25_new' -Description '新格式缺少 PM sidecar'

    $workspace = Join-Path $runRoot 'identity-mismatch'
    $mismatched = New-SyntheticSession -Workspace $workspace -Id '2026-11-24_latest' -Pending $pending
    $workerPath = Join-Path $mismatched 'session_state.json'
    $worker = Get-Content -LiteralPath $workerPath -Raw -Encoding utf8 | ConvertFrom-Json
    $worker.session_id = 'other-session'
    $worker | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $workerPath -Encoding utf8
    Assert-RejectedBeforeTarget -Workspace $workspace -Id '2026-11-25_new' -Description 'Worker state 身分不符'

    foreach ($pmCase in @('malformed', 'identity-mismatch')) {
        $workspace = Join-Path $runRoot "pm-$pmCase"
        $source = New-SyntheticSession -Workspace $workspace -Id '2026-11-24_latest' -Pending $pending
        $pmPath = Join-Path $source 'pm_state.json'
        if ($pmCase -eq 'malformed') {
            Set-Content -LiteralPath $pmPath -Value '{not json' -Encoding utf8
        } else {
            $pm = Get-Content -LiteralPath $pmPath -Raw -Encoding utf8 | ConvertFrom-Json
            $pm.topic_slug = 'other-topic'
            $pm | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $pmPath -Encoding utf8
        }
        Assert-RejectedBeforeTarget -Workspace $workspace -Id '2026-11-25_new' -Description "PM sidecar $pmCase"
    }

    $workspace = Join-Path $runRoot 'worker-state-is-directory'
    $source = Join-Path $workspace 'topics\synthetic-topic\sessions\2026-11-24_latest'
    New-Item -ItemType Directory -Path (Join-Path $source 'session_state.json') -Force | Out-Null
    Assert-RejectedBeforeTarget -Workspace $workspace -Id '2026-11-25_new' -Description 'Worker state 路徑是目錄'

    $workspace = Join-Path $runRoot 'pm-state-is-directory'
    $source = New-SyntheticSession -Workspace $workspace -Id '2026-11-24_latest' -Pending $pending
    Remove-Item -LiteralPath (Join-Path $source 'pm_state.json') -Force
    New-Item -ItemType Directory -Path (Join-Path $source 'pm_state.json') -Force | Out-Null
    Assert-RejectedBeforeTarget -Workspace $workspace -Id '2026-11-25_new' -Description 'PM sidecar 路徑是目錄'

    foreach ($orphanName in @('pm_state.json', 'audio\inbox\seg_001.webm')) {
        $caseName = if ($orphanName -eq 'pm_state.json') { 'orphan-pm' } else { 'orphan-audio' }
        $workspace = Join-Path $runRoot $caseName
        $orphan = Join-Path $workspace 'topics\synthetic-topic\sessions\2026-11-24_orphan'
        $orphanFile = Join-Path $orphan $orphanName
        New-Item -ItemType Directory -Path (Split-Path -Parent $orphanFile) -Force | Out-Null
        Set-Content -LiteralPath $orphanFile -Value 'synthetic persisted data' -Encoding utf8
        Assert-RejectedBeforeTarget -Workspace $workspace -Id '2026-11-25_new' -Description "無 Worker state 的持久化檔案 $orphanName"
    }

    # Empty-only skeletons and valid legacy sessions remain supported.
    $workspace = Join-Path $runRoot 'empty-only'
    New-Item -ItemType Directory -Path (Join-Path $workspace 'topics\synthetic-topic\sessions\2026-11-24_partial\audio\inbox') -Force | Out-Null
    Invoke-NewSyntheticSession -Workspace $workspace -Id '2026-11-25_new'
    $newPm = Get-Content -LiteralPath (Join-Path $workspace 'topics\synthetic-topic\sessions\2026-11-25_new\pm_state.json') -Raw -Encoding utf8 | ConvertFrom-Json
    if (@($newPm.pending_items).Count -ne 0) { throw '只有空骨架時新場次應維持空承接。' }

    $workspace = Join-Path $runRoot 'legacy'
    New-SyntheticSession -Workspace $workspace -Id '2026-11-24_legacy' -Pending $pending -Legacy | Out-Null
    Invoke-NewSyntheticSession -Workspace $workspace -Id '2026-11-25_new'
    $newPm = Get-Content -LiteralPath (Join-Path $workspace 'topics\synthetic-topic\sessions\2026-11-25_new\pm_state.json') -Raw -Encoding utf8 | ConvertFrom-Json
    if (@($newPm.pending_items).Count -ne 1 -or $newPm.pending_items[0].source_session -ne '2026-11-24_legacy') { throw '合法 legacy 場次未透過相容路徑承接。' }

    Write-Output 'PASS: pending items carry across newer empty directory skeletons with source_session preserved and source bytes unchanged.'
    Write-Output 'PASS: an empty nearest valid state prevents resurrection; corrupt/mismatched state, corrupt/missing PM sidecars, and orphan persisted state fail before target creation.'
    Write-Output 'PASS: empty-only skeletons and legacy sessions preserve existing behavior.'
} finally {
    if (Test-Path -LiteralPath $runRoot) { Remove-Item -LiteralPath $runRoot -Recurse -Force }
}
