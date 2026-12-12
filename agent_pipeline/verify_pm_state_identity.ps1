$ErrorActionPreference = 'Stop'

$runRoot = Join-Path $env:TEMP ("issue034-pm-identity-" + [guid]::NewGuid().ToString('N'))
$expectedPrefix = [System.IO.Path]::GetFullPath((Join-Path $env:TEMP 'issue034-pm-identity-'))
$workspaceRoot = Join-Path $runRoot 'workspace'
$modulePath = Join-Path $PSScriptRoot 'state_contract.psm1'
$workerPath = Join-Path $PSScriptRoot 'agent_worker.ps1'
Import-Module $modulePath -Force

function Write-TestJson {
    param([Parameter(Mandatory = $true)][string]$Path, [Parameter(Mandatory = $true)]$Value)
    $parent = Split-Path -Parent $Path
    New-Item -ItemType Directory -Path $parent -Force | Out-Null
    [System.IO.File]::WriteAllText($Path, (ConvertTo-Json -InputObject $Value -Depth 12), [System.Text.UTF8Encoding]::new($false))
}

function New-WorkerState {
    param([string]$Topic, [string]$Session, [int]$SchemaVersion = 2)
    return [pscustomobject]@{
        schema_version = $SchemaVersion
        topic_slug = $Topic
        session_id = $Session
        title = "ISSUE-034 $Session"
        status = 'active'
        version = 0
        processed_files = @()
        pending_items = @([pscustomobject]@{ id = 'PEND-CURRENT'; title = 'Current session action' })
        confirmed_items = @()
    }
}

function New-PmState {
    param([string]$Topic, [string]$Session, [string]$Status = 'active', [string]$DecisionId = 'CONF-CURRENT')
    return [pscustomobject]@{
        schema_version = 1
        revision = 3
        topic_slug = $Topic
        session_id = $Session
        status = $Status
        archived_at = $null
        pending_items = @()
        confirmed_items = @([pscustomobject]@{ id = $DecisionId; title = 'Synthetic decision' })
        speakers = @()
        locked_speakers = @{}
    }
}

function Assert-PmStateRejected {
    param([string]$SessionDirectory, $WorkerState, [string]$Label)
    $pmPath = Join-Path $SessionDirectory 'pm_state.json'
    $before = if (Test-Path -LiteralPath $pmPath) { (Get-FileHash -LiteralPath $pmPath -Algorithm SHA256).Hash } else { $null }
    $rejected = $false
    try {
        Get-EffectivePmState -SessionDirectory $SessionDirectory -LegacyState $WorkerState | Out-Null
    } catch {
        $rejected = $true
    }
    if (-not $rejected) { throw "${Label}: PM sidecar identity was not rejected." }
    if ($before -and (Get-FileHash -LiteralPath $pmPath -Algorithm SHA256).Hash -ne $before) {
        throw "${Label}: rejecting PM sidecar changed its original bytes."
    }
}

try {
    $topicDirectory = Join-Path $workspaceRoot 'topics\green-topic'
    $sessionsDirectory = Join-Path $topicDirectory 'sessions'
    $currentSessionDirectory = Join-Path $sessionsDirectory 'today'
    New-Item -ItemType Directory -Path $currentSessionDirectory -Force | Out-Null
    $workerState = New-WorkerState -Topic 'green-topic' -Session 'today'

    $matchedPath = Join-Path $currentSessionDirectory 'pm_state.json'
    Write-TestJson -Path $matchedPath -Value (New-PmState -Topic 'green-topic' -Session 'today')
    $matched = Get-EffectivePmState -SessionDirectory $currentSessionDirectory -LegacyState $workerState
    if ($matched.confirmed_items[0].id -ne 'CONF-CURRENT') { throw 'Matching PM sidecar did not load.' }

    Write-TestJson -Path $matchedPath -Value (New-PmState -Topic 'blue-topic' -Session 'today' -Status 'archived' -DecisionId 'CONF-OTHER-TOPIC')
    Assert-PmStateRejected -SessionDirectory $currentSessionDirectory -WorkerState $workerState -Label 'different topic'
    Write-TestJson -Path $matchedPath -Value (New-PmState -Topic 'green-topic' -Session 'yesterday' -Status 'archived' -DecisionId 'CONF-OTHER-SESSION')
    Assert-PmStateRejected -SessionDirectory $currentSessionDirectory -WorkerState $workerState -Label 'different session'
    [System.IO.File]::WriteAllText($matchedPath, '{"schema_version":1,"revision":3,"topic_slug":"green-topic","session_id":123,"status":"archived"}', [System.Text.UTF8Encoding]::new($false))
    Assert-PmStateRejected -SessionDirectory $currentSessionDirectory -WorkerState (New-WorkerState -Topic 'green-topic' -Session '123') -Label 'numeric session identity'
    [System.IO.File]::WriteAllText($matchedPath, '{"schema_version":1,"revision":3,"topic_slug":"green-topic","session_id":["today"],"status":"archived"}', [System.Text.UTF8Encoding]::new($false))
    Assert-PmStateRejected -SessionDirectory $currentSessionDirectory -WorkerState $workerState -Label 'array session identity'
    [System.IO.File]::WriteAllText($matchedPath, '{"schema_version":1,"revision":3,"TOPIC_SLUG":"green-topic","SESSION_ID":"today","status":"archived"}', [System.Text.UTF8Encoding]::new($false))
    Assert-PmStateRejected -SessionDirectory $currentSessionDirectory -WorkerState $workerState -Label 'case-mismatched identity field names'
    $unicodeWorker = New-WorkerState -Topic "café" -Session 'today'
    [System.IO.File]::WriteAllText($matchedPath, (ConvertTo-Json -InputObject (New-PmState -Topic "café" -Session 'today') -Depth 8), [System.Text.UTF8Encoding]::new($false))
    Assert-PmStateRejected -SessionDirectory $currentSessionDirectory -WorkerState $unicodeWorker -Label 'ordinal Unicode identity mismatch'
    [System.IO.File]::WriteAllText($matchedPath, '{"revision":3,"status":"archived"}', [System.Text.UTF8Encoding]::new($false))
    Assert-PmStateRejected -SessionDirectory $currentSessionDirectory -WorkerState $workerState -Label 'missing identity'
    [System.IO.File]::WriteAllText($matchedPath, '[]', [System.Text.UTF8Encoding]::new($false))
    Assert-PmStateRejected -SessionDirectory $currentSessionDirectory -WorkerState $workerState -Label 'non-object JSON'
    [System.IO.File]::WriteAllText($matchedPath, '{broken json', [System.Text.UTF8Encoding]::new($false))
    Assert-PmStateRejected -SessionDirectory $currentSessionDirectory -WorkerState $workerState -Label 'malformed JSON'

    $legacyDirectory = Join-Path $sessionsDirectory 'legacy-session'
    New-Item -ItemType Directory -Path $legacyDirectory -Force | Out-Null
    $legacyState = New-WorkerState -Topic 'green-topic' -Session 'legacy-session' -SchemaVersion 1
    $legacy = Get-EffectivePmState -SessionDirectory $legacyDirectory -LegacyState $legacyState
    if (@($legacy.pending_items).Count -ne 1) { throw 'Legacy no-sidecar fallback changed.' }

    $legacyArchiveDirectory = Join-Path $sessionsDirectory 'legacy-archive'
    New-Item -ItemType Directory -Path $legacyArchiveDirectory -Force | Out-Null
    $legacyArchiveState = New-WorkerState -Topic 'green-topic' -Session 'legacy-archive' -SchemaVersion 1
    Write-TestJson -Path (Join-Path $legacyArchiveDirectory 'session_state.json') -Value $legacyArchiveState
    & (Join-Path $PSScriptRoot '..\manage_session.ps1') -Action Archive-Session -WorkspaceRoot $workspaceRoot -Topic 'green-topic' -SessionId 'legacy-archive' | Out-Null
    $archivedLegacy = Get-EffectivePmState -SessionDirectory $legacyArchiveDirectory -LegacyState $legacyArchiveState
    if ($archivedLegacy.topic_slug -ne 'green-topic' -or $archivedLegacy.session_id -ne 'legacy-archive' -or $archivedLegacy.status -ne 'archived') {
        throw 'Legacy Archive-Session did not write an identity-bearing sidecar readable by Worker.'
    }
    $invalidLegacyArchiveDirectory = Join-Path $sessionsDirectory 'invalid-legacy-archive'
    New-Item -ItemType Directory -Path $invalidLegacyArchiveDirectory -Force | Out-Null
    Write-TestJson -Path (Join-Path $invalidLegacyArchiveDirectory 'session_state.json') -Value ([pscustomobject]@{
        schema_version = 1
        status = 'active'
        pending_items = @()
        confirmed_items = @()
    })
    $invalidArchiveRejected = $false
    try {
        & (Join-Path $PSScriptRoot '..\manage_session.ps1') -Action Archive-Session -WorkspaceRoot $workspaceRoot -Topic 'green-topic' -SessionId 'invalid-legacy-archive' | Out-Null
    } catch { $invalidArchiveRejected = $true }
    if (-not $invalidArchiveRejected -or (Test-Path -LiteralPath (Join-Path $invalidLegacyArchiveDirectory 'pm_state.json'))) {
        throw 'Archive-Session accepted a legacy Worker state without verifiable identity or wrote a PM sidecar.'
    }

    Remove-Item -LiteralPath $matchedPath
    $missingNewSidecarRejected = $false
    try {
        Get-EffectivePmState -SessionDirectory $currentSessionDirectory -LegacyState $workerState | Out-Null
    } catch { $missingNewSidecarRejected = $true }
    if (-not $missingNewSidecarRejected) { throw 'New-schema worker state without paired PM sidecar was accepted.' }

    $workerSession = Join-Path $sessionsDirectory 'worker-session'
    $workerInbox = Join-Path $workerSession 'audio\inbox'
    New-Item -ItemType Directory -Path $workerInbox -Force | Out-Null
    $workerSessionStatePath = Join-Path $workerSession 'session_state.json'
    $workerPmStatePath = Join-Path $workerSession 'pm_state.json'
    $dashboardPath = Join-Path $workerSession 'dashboard_data.js'
    Write-TestJson -Path $workerSessionStatePath -Value (New-WorkerState -Topic 'green-topic' -Session 'worker-session')
    Write-TestJson -Path $workerPmStatePath -Value (New-PmState -Topic 'blue-topic' -Session 'worker-session' -Status 'archived' -DecisionId 'CONF-FOREIGN')
    [System.IO.File]::WriteAllText($dashboardPath, 'CANARY: current dashboard', [System.Text.UTF8Encoding]::new($false))
    $audioPath = Join-Path $workerInbox 'seg_001.webm'
    [System.IO.File]::WriteAllBytes($audioPath, [byte[]](3, 1, 4, 1, 5, 9))
    $stateHashBefore = (Get-FileHash -LiteralPath $workerSessionStatePath -Algorithm SHA256).Hash
    $pmHashBefore = (Get-FileHash -LiteralPath $workerPmStatePath -Algorithm SHA256).Hash
    $dashboardHashBefore = (Get-FileHash -LiteralPath $dashboardPath -Algorithm SHA256).Hash
    $audioHashBefore = (Get-FileHash -LiteralPath $audioPath -Algorithm SHA256).Hash
    $workerRejected = $false
    try {
        & $workerPath -WorkspaceRoot $workspaceRoot -Topic 'green-topic' -SessionId 'worker-session'
    } catch { $workerRejected = $true }
    if (-not $workerRejected) { throw 'Worker published using a PM sidecar from another topic.' }
    if ((Get-FileHash -LiteralPath $workerSessionStatePath -Algorithm SHA256).Hash -ne $stateHashBefore -or
        (Get-FileHash -LiteralPath $workerPmStatePath -Algorithm SHA256).Hash -ne $pmHashBefore -or
        (Get-FileHash -LiteralPath $dashboardPath -Algorithm SHA256).Hash -ne $dashboardHashBefore -or
        (Get-FileHash -LiteralPath $audioPath -Algorithm SHA256).Hash -ne $audioHashBefore -or
        (Test-Path -LiteralPath (Join-Path $workerSession 'audio\processed\seg_001.webm')) -or
        (Test-Path -LiteralPath (Join-Path $workerSession 'segments\seg_001.json'))) {
        throw 'Worker changed state, dashboard, audio, archive, or snapshot after rejecting mismatched PM sidecar.'
    }

    Write-Output 'PASS: PowerShell rejects topic/session mismatches, non-string identities, case-mismatched fields, missing identity, arrays, and malformed PM sidecars without modifying bytes.'
    Write-Output 'PASS: legacy sessions retain read-only fallback; Archive-Session verifies Worker identity before writing a matching sidecar; new schema still requires its sidecar.'
    Write-Output 'PASS: Worker rejects a mismatched sidecar before publishing or moving inbox audio; canary bytes remain unchanged.'
} finally {
    $resolvedRunRoot = [System.IO.Path]::GetFullPath($runRoot)
    if (-not $resolvedRunRoot.StartsWith($expectedPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "Refusing to clean unexpected test path: $resolvedRunRoot"
    }
    if (Test-Path -LiteralPath $resolvedRunRoot) { Remove-Item -LiteralPath $resolvedRunRoot -Recurse -Force }
}
