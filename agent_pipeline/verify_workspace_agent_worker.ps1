$ErrorActionPreference = 'Stop'

$workspaceBase = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\test_workspace\runs'))
$runRoot = Join-Path $workspaceBase ("issue043-workspace-agent-" + [guid]::NewGuid().ToString('N'))
$expectedPrefix = [System.IO.Path]::GetFullPath((Join-Path $workspaceBase 'issue043-workspace-agent-'))
$workspace = Join-Path $runRoot 'workspace'
$poller = Join-Path $PSScriptRoot 'workspace_agent_worker.ps1'
$sourceAudioPath = $null

function Write-TestJson {
    param([Parameter(Mandatory = $true)][string]$Path, [Parameter(Mandatory = $true)]$Value)
    [System.IO.File]::WriteAllText($Path, (ConvertTo-Json -InputObject $Value -Depth 12), [System.Text.UTF8Encoding]::new($false))
}

function New-SyntheticSession {
    param(
        [Parameter(Mandatory = $true)][string]$Topic,
        [Parameter(Mandatory = $true)][string]$SessionId,
        [switch]$Archived,
        [switch]$CreateAudio
    )
    $topicDirectory = Join-Path (Join-Path $workspace 'topics') $Topic
    $sessionDirectory = Join-Path (Join-Path $topicDirectory 'sessions') $SessionId
    $inbox = Join-Path $sessionDirectory 'audio\inbox'
    $processed = Join-Path $sessionDirectory 'audio\processed'
    $segments = Join-Path $sessionDirectory 'segments'
    $handoff = Join-Path $sessionDirectory 'transcript_handoff'
    $results = Join-Path $sessionDirectory 'analysis_handoff'
    New-Item -ItemType Directory -Path $inbox, $processed, $segments, $handoff, $results -Force | Out-Null
    $status = if ($Archived) { 'archived' } else { 'active' }
    Write-TestJson -Path (Join-Path $topicDirectory 'speakers_directory.json') -Value ([pscustomobject]@{ speakers = @() })
    Write-TestJson -Path (Join-Path $sessionDirectory 'session_state.json') -Value ([pscustomobject]@{
        schema_version = 2; session_id = $SessionId; topic_slug = $Topic; title = "Synthetic $SessionId"
        status = $status; version = 0; processed_files = @(); pending_items = @(); confirmed_items = @()
    })
    Write-TestJson -Path (Join-Path $sessionDirectory 'pm_state.json') -Value ([pscustomobject]@{
        schema_version = 1; revision = 0; session_id = $SessionId; topic_slug = $Topic; status = $status
        pending_items = @(); confirmed_items = @(); speakers = @(); locked_speakers = @{}
    })
    $audioPath = Join-Path $inbox 'seg_001.webm'
    if ($CreateAudio) { [System.IO.File]::WriteAllBytes($audioPath, [byte[]]@(0x41, 0x42, 0x43, 0x44)) }
    return [pscustomobject]@{
        topic = $Topic; session_id = $SessionId; directory = $sessionDirectory; inbox = $inbox
        processed = $processed; segments = $segments; handoff = $handoff; results = $results
        audio_path = $audioPath; audio_hash = if (Test-Path -LiteralPath $audioPath) { (Get-FileHash -LiteralPath $audioPath -Algorithm SHA256).Hash.ToLowerInvariant() } else { $null }
    }
}

function Add-SyntheticHandoffAndResult {
    param([Parameter(Mandatory = $true)]$Session)
    $transcriptId = "TR_$($Session.session_id)"
    $text = "Synthetic handoff for $($Session.session_id)"
    Write-TestJson -Path (Join-Path $Session.handoff 'seg_001.r1.json') -Value ([pscustomobject]@{
        schema_version = 1; adapter = 'local-stt-transcript'; segment_id = 'seg_001'; audio_sha256 = $Session.audio_hash
        transcript_id = "seg_001-r1"; transcript_revision = 1; source_audio = $null
        transcript_text = @([pscustomobject]@{ transcript_id = $transcriptId; start_ms = 1000; end_ms = 2500; speaker_id = 'SPK_01'; text = $text })
    })
    Write-TestJson -Path (Join-Path $Session.results 'seg_001.json') -Value ([pscustomobject]@{
        schema_version = 1; adapter = 'agent-session-result'; segment_id = 'seg_001'; audio_sha256 = $Session.audio_hash
        transcript_id = 'seg_001-r1'; transcript_revision = 1; source_audio = $null
        transcripts = @([pscustomobject]@{
            id = $transcriptId; time = '00:00:01'; start_ms = 1000; end_ms = 2500
            speaker_id = 'SPK_01'; speaker = 'SPK_01'; text = $text
        })
        stage_summary = [pscustomobject]@{ stage = "Stage $($Session.session_id)"; bullets = @('Synthetic result') }
        case_progress = [pscustomobject]@{ summary = 'Synthetic case progress'; bullets = @('Synthetic bullet') }
        extracted_actions = @()
    })
}

try {
    New-Item -ItemType Directory -Path (Join-Path $workspace 'topics') -Force | Out-Null
    $deferred = New-SyntheticSession -Topic 'topic-one' -SessionId 'session-waiting' -CreateAudio
    $ready = New-SyntheticSession -Topic 'topic-two' -SessionId 'session-ready' -CreateAudio
    $archived = New-SyntheticSession -Topic 'topic-three' -SessionId 'session-archived' -CreateAudio -Archived
    Add-SyntheticHandoffAndResult -Session $ready
    Add-SyntheticHandoffAndResult -Session $archived

    $firstPass = & $poller -WorkspaceRoot $workspace -Once *>&1 | Out-String
    $readyStatePath = Join-Path $ready.directory 'session_state.json'
    $readyState = Get-Content -LiteralPath $readyStatePath -Raw -Encoding utf8 | ConvertFrom-Json
    $deferredStatePath = Join-Path $deferred.directory 'session_state.json'
    $deferredState = Get-Content -LiteralPath $deferredStatePath -Raw -Encoding utf8 | ConvertFrom-Json
    $archivedStatePath = Join-Path $archived.directory 'session_state.json'
    $archivedState = Get-Content -LiteralPath $archivedStatePath -Raw -Encoding utf8 | ConvertFrom-Json
    if (@($readyState.processed_files).Count -ne 1 -or
        -not (Test-Path -LiteralPath (Join-Path $ready.processed 'seg_001.webm') -PathType Leaf) -or
        @($deferredState.processed_files).Count -ne 0 -or
        -not (Test-Path -LiteralPath $deferred.audio_path -PathType Leaf) -or
        @($archivedState.processed_files).Count -ne 0 -or
        -not (Test-Path -LiteralPath $archived.audio_path -PathType Leaf)) {
        throw "Workspace pass did not process ready work, defer missing results, or skip archived sessions correctly. firstPass=$firstPass readyCount=$(@($readyState.processed_files).Count) readyProcessed=$(Test-Path -LiteralPath (Join-Path $ready.processed 'seg_001.webm')) deferredCount=$(@($deferredState.processed_files).Count) deferredInbox=$(Test-Path -LiteralPath $deferred.audio_path) archivedCount=$(@($archivedState.processed_files).Count) archivedInbox=$(Test-Path -LiteralPath $archived.audio_path)"
    }
    if (-not $firstPass.Contains('本輪部分完成') -or -not (Test-Path -LiteralPath (Join-Path $ready.directory 'dashboard_data.js') -PathType Leaf)) {
        throw 'Workspace pass did not publish ready sessions while reporting deferred sessions.'
    }

    # The inbox and handoff/result files are durable; a later process start resumes the waiting session.
    Add-SyntheticHandoffAndResult -Session $deferred
    $secondPass = & $poller -WorkspaceRoot $workspace -Once *>&1 | Out-String
    $deferredState = Get-Content -LiteralPath $deferredStatePath -Raw -Encoding utf8 | ConvertFrom-Json
    if (@($deferredState.processed_files).Count -ne 1 -or
        -not (Test-Path -LiteralPath (Join-Path $deferred.processed 'seg_001.webm') -PathType Leaf) -or
        -not (Test-Path -LiteralPath (Join-Path $deferred.directory 'dashboard_data.js') -PathType Leaf)) {
        throw 'Workspace pass did not resume and publish durable work after the result arrived.'
    }

    # Lock contention must fail closed before any session is touched.
    $lockPath = Join-Path $workspace '.workspace-agent-worker.lock'
    $heldLock = [System.IO.File]::Open($lockPath, [System.IO.FileMode]::OpenOrCreate, [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::None)
    $beforeLock = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($readyStatePath))
    $lockRejected = $false
    try { & $poller -WorkspaceRoot $workspace -Once *> $null } catch { $lockRejected = $true }
    finally { $heldLock.Dispose() }
    $afterLock = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($readyStatePath))
    if (-not $lockRejected -or $beforeLock -cne $afterLock) {
        throw 'A second workspace consumer was not rejected without side effects.'
    }

    Write-Output 'PASS: one workspace pass scans multiple topics, publishes ready sessions, defers missing results, and skips archived sessions.'
    Write-Output 'PASS: durable inbox/handoff/result files allow a later pass to resume work without an in-memory queue.'
    Write-Output 'PASS: an exclusive workspace lock rejects a second consumer before any state change.'
    Write-Output 'LIMIT: synthetic JSON/audio bytes only; this does not start a model Agent or verify browser/FSA behavior.'
} finally {
    $resolvedRunRoot = [System.IO.Path]::GetFullPath($runRoot)
    if (-not $resolvedRunRoot.StartsWith($expectedPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "Refusing to clean unexpected test path: $resolvedRunRoot"
    }
    if (Test-Path -LiteralPath $resolvedRunRoot) { Remove-Item -LiteralPath $resolvedRunRoot -Recurse -Force }
}
