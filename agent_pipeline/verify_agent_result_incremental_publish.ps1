$ErrorActionPreference = 'Stop'

$testWorkspaceRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\test_workspace'))
$runRoot = Join-Path (Join-Path $testWorkspaceRoot 'runs') ("issue041-incremental-agent-" + [guid]::NewGuid().ToString('N'))
$expectedPrefix = [System.IO.Path]::GetFullPath((Join-Path (Join-Path $testWorkspaceRoot 'runs') 'issue041-incremental-agent-'))
$workerPath = Join-Path $PSScriptRoot 'agent_worker.ps1'
$sourceHash = 'b2' * 32

function Write-TestJson {
    param([Parameter(Mandatory = $true)][string]$Path, [Parameter(Mandatory = $true)]$Value)
    $json = ConvertTo-Json -InputObject $Value -Depth 12
    [System.IO.File]::WriteAllText($Path, $json, [System.Text.UTF8Encoding]::new($false))
}

function Get-TestSourceTime {
    param([int64]$Milliseconds)
    $seconds = [int64][Math]::Floor($Milliseconds / 1000)
    return ('{0:D2}:{1:D2}:{2:D2}' -f [int][Math]::Floor($seconds / 3600), [int][Math]::Floor(($seconds % 3600) / 60), [int]($seconds % 60))
}

function New-TestResult {
    param(
        [Parameter(Mandatory = $true)][string]$SegmentId,
        [Parameter(Mandatory = $true)][string]$AudioHash,
        [Parameter(Mandatory = $true)][int64]$SourceStartMs,
        [switch]$WrongAudioHash
    )
    $transcriptId = "TR_$($SegmentId.Substring(4))"
    $text = "Synthetic transcript for $SegmentId"
    $quote = "transcript for $SegmentId"
    return [pscustomobject]@{
        schema_version = 1
        adapter = 'agent-session-result'
        segment_id = $SegmentId
        transcript_id = $transcriptId
        transcript_revision = 1
        audio_sha256 = if ($WrongAudioHash) { '0' * 64 } else { $AudioHash }
        source_audio = [pscustomobject]@{
            schema_version = 1; segment_id = $SegmentId; file_name = "$SegmentId.webm"
            source_file_name = 'synthetic-source.m4a'; source_sha256 = $sourceHash
            source_start_ms = $SourceStartMs; source_end_ms = ($SourceStartMs + 60000); source_duration_ms = 120000
        }
        transcripts = @([pscustomobject]@{
            id = $transcriptId; time = (Get-TestSourceTime -Milliseconds ($SourceStartMs + 5000))
            start_ms = 5000; end_ms = 9000; speaker_id = 'SPK_01'; speaker = 'SPK_01'; text = $text
        })
        stage_summary = [pscustomobject]@{ stage = "Synthetic stage $SegmentId"; bullets = @("Synthetic bullet $SegmentId") }
        case_progress = [pscustomobject]@{ summary = "Synthetic progress update for $SegmentId"; bullets = @('Synthetic progress evidence') }
        extracted_actions = @([pscustomobject]@{
            type = 'PENDING'; id_hint = "PEND_$($SegmentId.Substring(4))"; title = "Synthetic action $SegmentId"
            owner = '未定'; due = '未定'; issue_reasons = @('MISSING_OWNER'); prompt = "確認 $SegmentId 合成事項負責人。"
            source_transcript_id = $transcriptId; source_time = (Get-TestSourceTime -Milliseconds ($SourceStartMs + 5000))
            source_speaker_id = 'SPK_01'; source_quote = $quote
        })
    }
}

function New-TestSession {
    param([Parameter(Mandatory = $true)][string]$Name)
    $workspace = Join-Path (Join-Path $runRoot $Name) 'workspace'
    $topicDirectory = Join-Path $workspace 'topics\synthetic-topic'
    $sessionDirectory = Join-Path $topicDirectory 'sessions\synthetic-session'
    $inboxDirectory = Join-Path $sessionDirectory 'audio\inbox'
    $processedDirectory = Join-Path $sessionDirectory 'audio\processed'
    $segmentsDirectory = Join-Path $sessionDirectory 'segments'
    $transcriptHandoffDirectory = Join-Path $sessionDirectory 'transcript_handoff'
    $resultDirectory = Join-Path (Join-Path $runRoot $Name) 'analysis_handoff'
    New-Item -ItemType Directory -Path $inboxDirectory, $processedDirectory, $segmentsDirectory, $transcriptHandoffDirectory, $resultDirectory | Out-Null
    Write-TestJson -Path (Join-Path $topicDirectory 'speakers_directory.json') -Value ([pscustomobject]@{ speakers = @() })
    Write-TestJson -Path (Join-Path $sessionDirectory 'session_state.json') -Value ([pscustomobject]@{
        schema_version = 2; session_id = 'synthetic-session'; topic_slug = 'synthetic-topic'; title = 'ISSUE-041 synthetic session'
        status = 'active'; version = 0; processed_files = @(); pending_items = @(); confirmed_items = @()
    })
    Write-TestJson -Path (Join-Path $sessionDirectory 'pm_state.json') -Value ([pscustomobject]@{
        schema_version = 1; revision = 0; session_id = 'synthetic-session'; topic_slug = 'synthetic-topic'
        status = 'active'; pending_items = @(); confirmed_items = @(); speakers = @(); locked_speakers = @{}
    })

    $segments = @()
    foreach ($entry in @(@{ id = 'seg_001'; start = 0 }, @{ id = 'seg_002'; start = 60000 })) {
        $audioPath = Join-Path $inboxDirectory "$($entry.id).webm"
        [System.IO.File]::WriteAllBytes($audioPath, [byte[]]@(0x11, [byte]($entry.start / 1000), 0x33, 0x44))
        $audioHash = (Get-FileHash -LiteralPath $audioPath -Algorithm SHA256).Hash.ToLowerInvariant()
        Write-TestJson -Path (Join-Path $inboxDirectory "$($entry.id).webm.source.json") -Value ([pscustomobject]@{
            schema_version = 1; segment_id = $entry.id; file_name = "$($entry.id).webm"
            source_file_name = 'synthetic-source.m4a'; source_sha256 = $sourceHash
            source_start_ms = $entry.start; source_end_ms = ($entry.start + 60000); source_duration_ms = 120000
        })
        $segments += [pscustomobject]@{ id = $entry.id; start = $entry.start; audioHash = $audioHash; audioPath = $audioPath }
    }
    return [pscustomobject]@{
        workspace = $workspace; session = $sessionDirectory; inbox = $inboxDirectory
        processed = $processedDirectory; snapshots = $segmentsDirectory; results = $resultDirectory; inputSegments = $segments
    }
}

function Invoke-TestWorker {
    param([Parameter(Mandatory = $true)]$TestSession)
    $output = & $workerPath -WorkspaceRoot $TestSession.workspace -Topic 'synthetic-topic' -SessionId 'synthetic-session' `
        -AgentResultDirectory $TestSession.results *>&1 | Out-String
    return $output
}

function Assert-PublishedTranscript {
    param([string]$SessionPath, [string]$Text, [string]$Action)
    $dashboard = Get-Content -LiteralPath (Join-Path $SessionPath 'dashboard_data.js') -Raw -Encoding utf8
    if (-not $dashboard.Contains($Text) -or -not $dashboard.Contains($Action)) {
        throw "Published dashboard does not contain expected transcript/action: $Text"
    }
}

function Read-PublishedSessionData {
    param([Parameter(Mandatory = $true)][string]$SessionPath)
    $dashboard = Get-Content -LiteralPath (Join-Path $SessionPath 'dashboard_data.js') -Raw -Encoding utf8
    $match = [regex]::Match($dashboard, 'window\.__SESSION_DATA\s*=\s*(\{[\s\S]*\});\s*$')
    if (-not $match.Success) { throw "Could not parse published session data: $SessionPath" }
    return $match.Groups[1].Value | ConvertFrom-Json -ErrorAction Stop
}

try {
    # First result is available; the later result is absent. The first segment must publish now.
    $incremental = New-TestSession -Name 'incremental'
    $firstResult = New-TestResult -SegmentId 'seg_001' -AudioHash $incremental.inputSegments[0].audioHash -SourceStartMs 0
    Write-TestJson -Path (Join-Path $incremental.results 'seg_001.json') -Value $firstResult
    $seg001Source = Get-Content -LiteralPath (Join-Path $incremental.inbox 'seg_001.webm.source.json') -Raw -Encoding utf8 | ConvertFrom-Json
    Write-TestJson -Path (Join-Path $incremental.session 'transcript_handoff\seg_001.r1.json') -Value ([pscustomobject]@{
        schema_version = 1; adapter = 'local-stt-transcript'; segment_id = 'seg_001'; audio_sha256 = $incremental.inputSegments[0].audioHash
        transcript_id = $firstResult.transcript_id; transcript_revision = 1; source_audio = $seg001Source
        transcript_text = @([pscustomobject]@{ transcript_id = $firstResult.transcripts[0].id; start_ms = 5000; end_ms = 9000; speaker_id = 'SPK_01'; text = $firstResult.transcripts[0].text })
    })
    $firstOutput = Invoke-TestWorker -TestSession $incremental
    if (-not $firstOutput.Contains('本輪部分完成') -or -not $firstOutput.Contains('seg_002.webm')) {
        throw 'Worker did not clearly report that seg_002 is deferred after partial publication.'
    }
    $statePath = Join-Path $incremental.session 'session_state.json'
    $firstState = Get-Content -LiteralPath $statePath -Raw -Encoding utf8 | ConvertFrom-Json
    if (@($firstState.processed_files).Count -ne 1 -or $firstState.processed_files[0].segment_id -cne 'seg_001' -or
        @($firstState.pending_items).Count -ne 1) {
        throw "First partial run did not persist exactly one verified segment and its PENDING action. processed=$(@($firstState.processed_files).Count); pending=$(@($firstState.pending_items).Count); output=$firstOutput"
    }
    if (-not (Test-Path -LiteralPath (Join-Path $incremental.processed 'seg_001.webm') -PathType Leaf) -or
        -not (Test-Path -LiteralPath (Join-Path $incremental.processed 'seg_001.webm.source.json') -PathType Leaf) -or
        -not (Test-Path -LiteralPath (Join-Path $incremental.inbox 'seg_002.webm') -PathType Leaf) -or
        -not (Test-Path -LiteralPath (Join-Path $incremental.inbox 'seg_002.webm.source.json') -PathType Leaf) -or
        (Test-Path -LiteralPath (Join-Path $incremental.snapshots 'seg_002.json'))) {
        throw 'Partial run did not archive only the successful segment while retaining the missing result segment.'
    }
    Assert-PublishedTranscript -SessionPath $incremental.session -Text 'Synthetic transcript for seg_001' -Action 'Synthetic action seg_001'
    $publishedObject = Read-PublishedSessionData -SessionPath $incremental.session
    $progressOne = @($publishedObject.case_progress_updates | Where-Object { $_.segment_id -ceq 'seg_001' })
    if ($progressOne.Count -ne 1 -or $progressOne[0].summary -cne 'Synthetic progress update for seg_001' -or
        [int]$progressOne[0].transcript_revision -ne 1) {
        throw 'Dashboard projection omitted the verified Agent case progress output and its transcript revision.'
    }

    # The next result arrives; rerunning must append only seg_002, without duplicating seg_001.
    $secondResult = New-TestResult -SegmentId 'seg_002' -AudioHash $incremental.inputSegments[1].audioHash -SourceStartMs 60000
    Write-TestJson -Path (Join-Path $incremental.results 'seg_002.json') -Value $secondResult
    $seg002Source = Get-Content -LiteralPath (Join-Path $incremental.inbox 'seg_002.webm.source.json') -Raw -Encoding utf8 | ConvertFrom-Json
    Write-TestJson -Path (Join-Path $incremental.session 'transcript_handoff\seg_002.r1.json') -Value ([pscustomobject]@{
        schema_version = 1; adapter = 'local-stt-transcript'; segment_id = 'seg_002'; audio_sha256 = $incremental.inputSegments[1].audioHash
        transcript_id = $secondResult.transcript_id; transcript_revision = 1; source_audio = $seg002Source
        transcript_text = @([pscustomobject]@{ transcript_id = $secondResult.transcripts[0].id; start_ms = 5000; end_ms = 9000; speaker_id = 'SPK_01'; text = $secondResult.transcripts[0].text })
    })
    $secondOutput = Invoke-TestWorker -TestSession $incremental
    if (-not $secondOutput.Contains('分析發布完成')) { throw 'Worker did not report completion after all results became available.' }
    $finalState = Get-Content -LiteralPath $statePath -Raw -Encoding utf8 | ConvertFrom-Json
    $recordIds = @($finalState.processed_files | ForEach-Object { [string]$_.segment_id })
    $pendingIds = @($finalState.pending_items | ForEach-Object { [string]$_.id })
    if (@($recordIds | Select-Object -Unique).Count -ne 2 -or @($recordIds).Count -ne 2 -or
        @($pendingIds | Select-Object -Unique).Count -ne 2 -or @($pendingIds).Count -ne 2) {
        throw 'Rerunning after adding seg_002 duplicated processed records or PENDING items.'
    }
    Assert-PublishedTranscript -SessionPath $incremental.session -Text 'Synthetic transcript for seg_001' -Action 'Synthetic action seg_001'
    Assert-PublishedTranscript -SessionPath $incremental.session -Text 'Synthetic transcript for seg_002' -Action 'Synthetic action seg_002'

    # A corrected transcript revision on an archived segment creates an immutable newer analysis
    # while keeping the PM-owned state file untouched and surfacing an edited stale PM item.
    $statePath = Join-Path $incremental.session 'session_state.json'
    $revisionOneSnapshot = Join-Path $incremental.snapshots 'seg_001.json'
    $revisionOneHash = (Get-FileHash -LiteralPath $revisionOneSnapshot -Algorithm SHA256).Hash
    $pmStatePath = Join-Path $incremental.session 'pm_state.json'
    $pmState = Get-Content -LiteralPath $pmStatePath -Raw -Encoding utf8 | ConvertFrom-Json
    $oldCandidateId = 'AI-seg_001-PEND_001'
    $pmState.pending_items = @([pscustomobject]@{
        id = $oldCandidateId; title = 'PM 修訂後的舊候選'; owner = 'PM 指定負責人'; due = '未定'
        pm_changes = @([pscustomobject]@{ field = 'title'; ai_original = 'Synthetic action seg_001'; pm_value = 'PM 修訂後的舊候選'; changed_at = 'synthetic-time' })
    })
    Write-TestJson -Path $pmStatePath -Value $pmState
    $pmStateBeforeReanalysis = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($pmStatePath))
    $sourceSidecar = Get-Content -LiteralPath (Join-Path $incremental.processed 'seg_001.webm.source.json') -Raw -Encoding utf8 | ConvertFrom-Json
    $correctedTranscriptId = 'seg_001-r2'
    $correctedRowId = 'seg_001-t0001-r2'
    Write-TestJson -Path (Join-Path $incremental.session 'transcript_handoff\seg_001.r2.json') -Value ([pscustomobject]@{
        schema_version = 1; adapter = 'local-stt-transcript'; segment_id = 'seg_001'; audio_sha256 = $incremental.inputSegments[0].audioHash
        transcript_id = $correctedTranscriptId; transcript_revision = 2; source_audio = $sourceSidecar
        transcript_text = @([pscustomobject]@{ transcript_id = $correctedRowId; start_ms = 5000; end_ms = 9000; speaker_id = 'SPK_01'; text = 'Corrected synthetic transcript for seg_001' })
    })
    $revisedResult = New-TestResult -SegmentId 'seg_001' -AudioHash $incremental.inputSegments[0].audioHash -SourceStartMs 0
    $revisedResult.transcript_id = $correctedTranscriptId
    $revisedResult.transcript_revision = 2
    $revisedResult.transcripts[0].id = $correctedRowId
    $revisedResult.transcripts[0].text = 'Corrected synthetic transcript for seg_001'
    $revisedResult.extracted_actions[0].source_transcript_id = $correctedRowId
    $revisedResult.extracted_actions[0].source_quote = 'Corrected synthetic transcript'
    $revisionResultPath = Join-Path $incremental.results 'seg_001.r2.json'
    $badRevisionResult = $revisedResult | ConvertTo-Json -Depth 12 | ConvertFrom-Json
    $badRevisionResult.transcript_revision = 1
    Write-TestJson -Path $revisionResultPath -Value $badRevisionResult
    $stateBeforeBadRevision = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($statePath))
    $badRevisionOutput = Invoke-TestWorker -TestSession $incremental
    $badRevisionProjection = Read-PublishedSessionData -SessionPath $incremental.session
    if (-not $badRevisionOutput.Contains('尚未就緒或驗證失敗') -or
        [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($statePath)) -cne $stateBeforeBadRevision -or
        (Test-Path -LiteralPath (Join-Path $incremental.snapshots 'seg_001.r2.json')) -or
        @($badRevisionProjection.live_transcripts | Where-Object { $_.text -ceq 'Synthetic transcript for seg_001' }).Count -ne 1 -or
        -not (Test-Path -LiteralPath $revisionResultPath -PathType Leaf)) {
        throw 'A stale Agent result changed the current publication/state or was not retained for retry.'
    }
    Write-TestJson -Path $revisionResultPath -Value $revisedResult
    $reanalysisOutput = Invoke-TestWorker -TestSession $incremental
    if (-not $reanalysisOutput.Contains('已保存 transcript r2 的不可變分析版本')) {
        throw 'Worker did not process a newer transcript handoff for an archived segment.'
    }
    $revisionTwoSnapshot = Join-Path $incremental.snapshots 'seg_001.r2.json'
    if (-not (Test-Path -LiteralPath $revisionTwoSnapshot -PathType Leaf) -or
        (Get-FileHash -LiteralPath $revisionOneSnapshot -Algorithm SHA256).Hash -cne $revisionOneHash) {
        throw 'Reanalysis overwrote the prior immutable snapshot or failed to persist the newer snapshot.'
    }
    $reanalysisState = Get-Content -LiteralPath $statePath -Raw -Encoding utf8 | ConvertFrom-Json
    if (@($reanalysisState.analysis_revisions).Count -ne 3 -or
        [string]$reanalysisState.analysis_revisions[-1].snapshot_file -cne 'segments/seg_001.r2.json' -or
        @($reanalysisState.superseded_agent_candidate_ids) -notcontains $oldCandidateId) {
        throw "Revision history or old candidate supersession record was not persisted: $($reanalysisState | ConvertTo-Json -Depth 8 -Compress)"
    }
    $publishedAfterReanalysis = Get-Content -LiteralPath (Join-Path $incremental.session 'dashboard_data.js') -Raw -Encoding utf8
    if (-not $publishedAfterReanalysis.Contains('Corrected synthetic transcript for seg_001') -or
        $publishedAfterReanalysis.Contains('Synthetic transcript for seg_001') -or
        -not $publishedAfterReanalysis.Contains('needs_revision_review') -or
        -not $publishedAfterReanalysis.Contains($oldCandidateId)) {
        throw 'Dashboard projection did not select the new transcript and keep the PM-edited stale candidate visible for review.'
    }
    if ([Convert]::ToBase64String([System.IO.File]::ReadAllBytes($pmStatePath)) -cne $pmStateBeforeReanalysis) {
        throw 'Worker changed the PM-owned state file during transcript reanalysis.'
    }
    $publishedObject = Read-PublishedSessionData -SessionPath $incremental.session
    $progressOne = @($publishedObject.case_progress_updates | Where-Object { $_.segment_id -ceq 'seg_001' })
    if ($progressOne.Count -ne 1 -or [int]$progressOne[0].transcript_revision -ne 2 -or
        $progressOne[0].summary -cne 'Synthetic progress update for seg_001') {
        throw 'Dashboard projection retained a stale Agent case progress revision after reanalysis.'
    }
    $preservedEdited = @($publishedObject.pending_items | Where-Object { [string]$_.id -ceq $oldCandidateId })
    if ($preservedEdited.Count -ne 1 -or -not $preservedEdited[0].needs_revision_review) {
        throw 'PM-edited old candidate was not preserved for review in the active pending projection.'
    }
    $pmState.pending_items = @()
    Write-TestJson -Path $pmStatePath -Value $pmState
    $unmodifiedRebuildOutput = Invoke-TestWorker -TestSession $incremental
    $unmodifiedProjection = Read-PublishedSessionData -SessionPath $incremental.session
    if (@($unmodifiedProjection.pending_items | Where-Object { [string]$_.id -ceq $oldCandidateId }).Count -ne 0 -or
        @($unmodifiedProjection.analysis_revision_notices | Where-Object { [string]$_.pending_id -ceq $oldCandidateId }).Count -ne 1) {
        throw 'Unedited superseded Agent candidate remained active or lost its revision history notice.'
    }
    $pmState.pending_items = @()
    $pmState.confirmed_items = @([pscustomobject]@{
        id = 'CONFIRMED_OLD_REVISION'; source_pending_id = $oldCandidateId; title = 'PM 已確認的舊版本決議'
        owner = 'PM 指定負責人'; due = '未定'; status = 'confirmed'
    })
    Write-TestJson -Path $pmStatePath -Value $pmState
    $pmConfirmedBeforeRebuild = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($pmStatePath))
    $confirmedRebuildOutput = Invoke-TestWorker -TestSession $incremental
    $confirmedRebuild = Get-Content -LiteralPath (Join-Path $incremental.session 'dashboard_data.js') -Raw -Encoding utf8
    if (-not $confirmedRebuild.Contains('CONFIRMED_OLD_REVISION') -or
        -not $confirmedRebuild.Contains('needs_revision_review') -or
        [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($pmStatePath)) -cne $pmConfirmedBeforeRebuild) {
        throw 'Worker failed to retain and flag the PM-confirmed decision without writing pm_state.json.'
    }
    $versionBeforeNoop = [int]$reanalysisState.version
    $noopOutput = Invoke-TestWorker -TestSession $incremental
    $afterNoop = Get-Content -LiteralPath $statePath -Raw -Encoding utf8 | ConvertFrom-Json
    if ([int]$afterNoop.version -ne $versionBeforeNoop -or @($afterNoop.analysis_revisions).Count -ne 3) {
        throw 'A repeated Worker poll duplicated an already published transcript revision.'
    }

    # A malformed earlier result is deferred; a later valid result still publishes and archives.
    $invalid = New-TestSession -Name 'invalid'
    $badResult = New-TestResult -SegmentId 'seg_001' -AudioHash $invalid.inputSegments[0].audioHash -SourceStartMs 0 -WrongAudioHash
    $laterValid = New-TestResult -SegmentId 'seg_002' -AudioHash $invalid.inputSegments[1].audioHash -SourceStartMs 60000
    Write-TestJson -Path (Join-Path $invalid.results 'seg_001.json') -Value $badResult
    Write-TestJson -Path (Join-Path $invalid.results 'seg_002.json') -Value $laterValid
    $invalidOutput = Invoke-TestWorker -TestSession $invalid
    if (-not $invalidOutput.Contains('本輪部分完成') -or -not $invalidOutput.Contains('seg_001.webm')) {
        throw 'Worker did not report the invalid seg_001 result as deferred.'
    }
    $invalidState = Get-Content -LiteralPath (Join-Path $invalid.session 'session_state.json') -Raw -Encoding utf8 | ConvertFrom-Json
    if (@($invalidState.processed_files).Count -ne 1 -or $invalidState.processed_files[0].segment_id -cne 'seg_002' -or
        @($invalidState.pending_items).Count -ne 1 -or
        -not (Test-Path -LiteralPath (Join-Path $invalid.inbox 'seg_001.webm') -PathType Leaf) -or
        -not (Test-Path -LiteralPath (Join-Path $invalid.inbox 'seg_001.webm.source.json') -PathType Leaf) -or
        (Test-Path -LiteralPath (Join-Path $invalid.snapshots 'seg_001.json')) -or
        -not (Test-Path -LiteralPath (Join-Path $invalid.processed 'seg_002.webm') -PathType Leaf)) {
        throw 'Invalid result was marked processed or prevented a later valid segment from processing.'
    }
    Assert-PublishedTranscript -SessionPath $invalid.session -Text 'Synthetic transcript for seg_002' -Action 'Synthetic action seg_002'

    # File read I/O errors are not recoverable result validation; they must abort the run.
    $ioFailure = New-TestSession -Name 'io-failure'
    $ioResult = New-TestResult -SegmentId 'seg_001' -AudioHash $ioFailure.inputSegments[0].audioHash -SourceStartMs 0
    $ioResultPath = Join-Path $ioFailure.results 'seg_001.json'
    Write-TestJson -Path $ioResultPath -Value $ioResult
    $ioStatePath = Join-Path $ioFailure.session 'session_state.json'
    $stateBeforeIoFailure = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($ioStatePath))
    $dashboardPath = Join-Path $ioFailure.session 'dashboard_data.js'
    $dashboardBeforeIoFailure = if (Test-Path -LiteralPath $dashboardPath -PathType Leaf) {
        (Get-FileHash -LiteralPath $dashboardPath -Algorithm SHA256).Hash
    } else { $null }
    $lockedResult = [System.IO.File]::Open($ioResultPath, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::None)
    $workerFailedOnIo = $false
    $ioFailureOutput = ''
    try {
        $ioFailureOutput = Invoke-TestWorker -TestSession $ioFailure
    } catch {
        $workerFailedOnIo = $true
        $ioFailureOutput += $_.Exception.Message
    } finally {
        $lockedResult.Dispose()
    }
    $stateAfterIoFailure = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($ioStatePath))
    $inboxAfterIoFailure = @(Get-ChildItem -LiteralPath $ioFailure.inbox -File)
    $dashboardUnchanged = if ($null -eq $dashboardBeforeIoFailure) {
        -not (Test-Path -LiteralPath $dashboardPath -PathType Leaf)
    } else {
        (Test-Path -LiteralPath $dashboardPath -PathType Leaf) -and
        (Get-FileHash -LiteralPath $dashboardPath -Algorithm SHA256).Hash -ceq $dashboardBeforeIoFailure
    }
    if (-not $workerFailedOnIo -or $ioFailureOutput.Contains('本輪部分完成') -or
        $stateBeforeIoFailure -cne $stateAfterIoFailure -or
        @($inboxAfterIoFailure | Where-Object { $_.Extension -eq '.webm' }).Count -ne 2 -or
        @((Get-ChildItem -LiteralPath $ioFailure.processed -File)).Count -ne 0 -or
        @((Get-ChildItem -LiteralPath $ioFailure.snapshots -File)).Count -ne 0 -or
        -not $dashboardUnchanged) {
        throw 'Agent result file I/O failure was deferred or caused a partial state, snapshot, archive, or publish change.'
    }

    # Missing adapter mode retains its original fail-closed behavior.
    $noAdapter = New-TestSession -Name 'no-adapter'
    $noAdapterFailed = $false
    try { & $workerPath -WorkspaceRoot $noAdapter.workspace -Topic 'synthetic-topic' -SessionId 'synthetic-session' } catch { $noAdapterFailed = $true }
    if (-not $noAdapterFailed -or -not (Test-Path -LiteralPath $noAdapter.inputSegments[0].audioPath -PathType Leaf) -or
        (Test-Path -LiteralPath (Join-Path $noAdapter.snapshots 'seg_001.json'))) {
        throw 'Missing adapter no longer fails closed without changing the first segment.'
    }

    Write-Output 'PASS: a valid seg_001 result is published and archived even while seg_002 has no result; seg_002 remains in inbox.'
    Write-Output 'PASS: after seg_002 result arrives, rerun processes it once and republishes both transcripts/actions without duplicates.'
    Write-Output 'PASS: a newer transcript for an archived segment creates an immutable analysis revision and supersedes stale candidates.'
    Write-Output 'PASS: a stale reanalysis result leaves the current state/snapshot/transcript unchanged and remains available for retry.'
    Write-Output 'PASS: PM-edited pending items and PM-confirmed decisions remain visible with a revision-review marker; Worker never writes pm_state.json.'
    Write-Output 'PASS: repeated polling does not duplicate a published analysis revision.'
    Write-Output 'PASS: invalid seg_001 result is deferred without state/snapshot/archive changes and does not block valid seg_002.'
    Write-Output 'PASS: an exclusive result-file read lock aborts the Worker without partial-success reporting or state/audio/snapshot/dashboard changes.'
    Write-Output 'PASS: no-adapter mode retains its original fail-closed behavior.'
    Write-Output 'LIMIT: this verifier uses synthetic bytes and JSON; it does not verify model output, real audio, or browser behavior.'
} finally {
    $resolvedRunRoot = [System.IO.Path]::GetFullPath($runRoot)
    if (-not $resolvedRunRoot.StartsWith($expectedPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "Refusing to clean unexpected test path: $resolvedRunRoot"
    }
    if (Test-Path -LiteralPath $resolvedRunRoot) { Remove-Item -LiteralPath $resolvedRunRoot -Recurse -Force }
}
