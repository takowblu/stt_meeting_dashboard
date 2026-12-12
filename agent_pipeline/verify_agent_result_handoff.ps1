$ErrorActionPreference = 'Stop'

$runRoot = Join-Path $env:TEMP ("issue040-agent-result-" + [guid]::NewGuid().ToString('N'))
$expectedPrefix = [System.IO.Path]::GetFullPath((Join-Path $env:TEMP 'issue040-agent-result-'))
$workerPath = Join-Path $PSScriptRoot 'agent_worker.ps1'
$sourceHash = 'a1' * 32

function Write-TestJson {
    param([Parameter(Mandatory = $true)][string]$Path, [Parameter(Mandatory = $true)]$Value)
    $json = ConvertTo-Json -InputObject $Value -Depth 12
    [System.IO.File]::WriteAllText($Path, $json, [System.Text.UTF8Encoding]::new($false))
}

function New-ValidResult {
    param([Parameter(Mandatory = $true)][string]$AudioHash)
    return [pscustomobject]@{
        schema_version = 1
        adapter = 'agent-session-result'
        segment_id = 'seg_001'
        audio_sha256 = $AudioHash
        transcript_id = 'seg_001-r2'
        transcript_revision = 2
        source_audio = [pscustomobject]@{
            schema_version = 1; segment_id = 'seg_001'; file_name = 'seg_001.webm'
            source_file_name = 'source.m4a'; source_sha256 = ('a1' * 32)
            source_start_ms = 60000; source_end_ms = 120000; source_duration_ms = 120000
        }
        transcripts = @([pscustomobject]@{
            id = 'seg_001-t0001'; time = '00:01:05'; start_ms = 5000; end_ms = 9000
            speaker_id = 'unknown'; speaker = 'unknown'; text = 'Synthetic local transcript.'
        })
        stage_summary = [pscustomobject]@{ stage = 'Synthetic review'; bullets = @('Synthetic timeline discussion') }
        case_progress = [pscustomobject]@{ summary = 'Synthetic internal improvement progress.'; bullets = @('Synthetic: dashboard persistence is under review.') }
        extracted_actions = @([pscustomobject]@{
            type = 'PENDING'; id_hint = 'PEND_01'; title = 'Synthetic review action'; owner = '未定'; due = '未定'
            issue_reasons = @('MISSING_OWNER'); prompt = '請確認合成事項負責人。'
            source_transcript_id = 'seg_001-t0001'; source_time = '00:01:05'; source_speaker_id = 'unknown'
            source_quote = 'Synthetic local transcript.'
        })
        case_task_closure_candidates = @([pscustomobject]@{
            task_id = 'task_synthetic_001'; rationale = 'Synthetic explicit completion evidence.'
            source_transcript_id = 'seg_001-t0001'; source_quote = 'Synthetic local transcript.'
        })
    }
}

function New-TestSession {
    param(
        [Parameter(Mandatory = $true)][string]$Name,
        [Parameter(Mandatory = $true)]$Response,
        [switch]$OmitResult,
        [switch]$LegacyWithoutTranscriptHandoff
    )

    $workspace = Join-Path (Join-Path $runRoot $Name) 'workspace'
    $topicDirectory = Join-Path $workspace 'topics\synthetic-topic'
    $sessionDirectory = Join-Path $topicDirectory 'sessions\synthetic-session'
    $inboxDirectory = Join-Path $sessionDirectory 'audio\inbox'
    $processedDirectory = Join-Path $sessionDirectory 'audio\processed'
    $segmentsDirectory = Join-Path $sessionDirectory 'segments'
    $handoffDirectory = Join-Path $sessionDirectory 'transcript_handoff'
    $resultDirectory = Join-Path (Join-Path $runRoot $Name) 'analysis_handoff'
    New-Item -ItemType Directory -Path $inboxDirectory, $processedDirectory, $segmentsDirectory, $resultDirectory | Out-Null
    if (-not $LegacyWithoutTranscriptHandoff) { New-Item -ItemType Directory -Path $handoffDirectory | Out-Null }
    Write-TestJson -Path (Join-Path $topicDirectory 'speakers_directory.json') -Value ([pscustomobject]@{ speakers = @() })
    Write-TestJson -Path (Join-Path $sessionDirectory 'session_state.json') -Value ([pscustomobject]@{
        schema_version = 2; session_id = 'synthetic-session'; topic_slug = 'synthetic-topic'; title = 'ISSUE-040 synthetic session'
        status = 'active'; version = 0; processed_files = @(); pending_items = @(); confirmed_items = @()
    })
    Write-TestJson -Path (Join-Path $sessionDirectory 'pm_state.json') -Value ([pscustomobject]@{
        schema_version = 1; revision = 0; session_id = 'synthetic-session'; topic_slug = 'synthetic-topic';
        status = 'active'; pending_items = @(); confirmed_items = @(); speakers = @(); locked_speakers = @{}
    })
    $audioPath = Join-Path $inboxDirectory 'seg_001.webm'
    [System.IO.File]::WriteAllBytes($audioPath, [byte[]](0x10, 0x20, 0x30, 0x40, 0x50))
    $audioHash = (Get-FileHash -LiteralPath $audioPath -Algorithm SHA256).Hash.ToLowerInvariant()
    if (-not $LegacyWithoutTranscriptHandoff) {
        Write-TestJson -Path (Join-Path $handoffDirectory 'seg_001.r2.json') -Value ([pscustomobject]@{
            schema_version = 1; adapter = 'local-stt-transcript'; segment_id = 'seg_001'
            audio_sha256 = $audioHash; transcript_id = 'seg_001-r2'; transcript_revision = 2
            source_audio = [pscustomobject]@{
                schema_version = 1; segment_id = 'seg_001'; file_name = 'seg_001.webm'; source_file_name = 'source.m4a'
                source_sha256 = $sourceHash; source_start_ms = 60000; source_end_ms = 120000; source_duration_ms = 120000
            }
            transcript_text = @([pscustomobject]@{ transcript_id = 'seg_001-t0001'; start_ms = 5000; end_ms = 9000; speaker_id = 'unknown'; text = 'Synthetic local transcript.' })
            case_task_context = [pscustomobject]@{
                schema_version = 1; status = 'ready'; topic_slug = 'synthetic-topic'; case_state_revision = 4
                open_tasks = @([pscustomobject]@{ task_id = 'task_synthetic_001'; title = 'Synthetic task'; closure_target = 'Confirm completion'; completion_conditions = @('Synthetic condition') })
            }
        })
    }
    Write-TestJson -Path (Join-Path $inboxDirectory 'seg_001.webm.source.json') -Value ([pscustomobject]@{
        schema_version = 1; segment_id = 'seg_001'; file_name = 'seg_001.webm'; source_file_name = 'source.m4a'
        source_sha256 = $sourceHash; source_start_ms = 60000; source_end_ms = 120000; source_duration_ms = 120000
    })
    if (-not $OmitResult) {
        if ([string]$Response.audio_sha256 -eq '__SET_AUDIO_HASH__') { $Response.audio_sha256 = $audioHash }
        Write-TestJson -Path (Join-Path $resultDirectory 'seg_001.json') -Value $Response
    }
    return [pscustomobject]@{
        name = $Name; workspace = $workspace; root = (Join-Path $runRoot $Name); session = $sessionDirectory
        inbox = $inboxDirectory; processed = $processedDirectory; segments = $segmentsDirectory; results = $resultDirectory
        audioPath = $audioPath; audioHash = $audioHash
    }
}

function Invoke-Worker {
    param([Parameter(Mandatory = $true)]$TestSession, [switch]$WithoutAdapter)
    if ($WithoutAdapter) {
        & $workerPath -WorkspaceRoot $TestSession.workspace -Topic 'synthetic-topic' -SessionId 'synthetic-session'
    } else {
        & $workerPath -WorkspaceRoot $TestSession.workspace -Topic 'synthetic-topic' -SessionId 'synthetic-session' -AgentResultDirectory $TestSession.results
    }
}

function Assert-WorkerRejectsWithoutSideEffects {
    param([Parameter(Mandatory = $true)]$TestSession, [string]$Label)
    $statePath = Join-Path $TestSession.session 'session_state.json'
    $stateBefore = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($statePath))
    $workerOutput = Invoke-Worker -TestSession $TestSession *>&1 | Out-String
    if (-not $workerOutput.Contains('本輪部分完成') -or -not $workerOutput.Contains('seg_001.webm')) {
        throw "Worker did not defer and report the invalid Agent result: $Label"
    }
    if (-not (Test-Path -LiteralPath $TestSession.audioPath -PathType Leaf) -or
        -not (Test-Path -LiteralPath (Join-Path $TestSession.inbox 'seg_001.webm.source.json') -PathType Leaf)) {
        throw "Invalid agent result moved audio or sidecar out of inbox: $Label"
    }
    if ((Test-Path -LiteralPath (Join-Path $TestSession.segments 'seg_001.json')) -or
        @((Get-ChildItem -LiteralPath $TestSession.processed -File)).Count -ne 0) {
        throw "Invalid agent result created a snapshot or archived files: $Label"
    }
    $stateAfter = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($statePath))
    if ($stateBefore -cne $stateAfter) { throw "Invalid agent result changed session_state: $Label" }
}

try {
    $validResponse = New-ValidResult -AudioHash '__SET_AUDIO_HASH__'
    $valid = New-TestSession -Name 'valid' -Response $validResponse
    Invoke-Worker -TestSession $valid
    $snapshotPath = Join-Path $valid.segments 'seg_001.json'
    $snapshot = Get-Content -LiteralPath $snapshotPath -Raw -Encoding utf8 | ConvertFrom-Json
    $statePath = Join-Path $valid.session 'session_state.json'
    $state = Get-Content -LiteralPath $statePath -Raw -Encoding utf8 | ConvertFrom-Json
    if ($snapshot.analysis_source -cne 'agent_session_result' -or $snapshot.transcript_id -cne 'seg_001-r2' -or
        [int]$snapshot.transcript_revision -ne 2 -or $snapshot.PSObject.Properties['fixture_id']) {
        throw 'Real session handoff was mislabeled as mock or includes a mock fixture ID.'
    }
    if ($snapshot.stage_summary.stage -cne 'Synthetic review' -or
        [string]$snapshot.source_audio.source_sha256 -cne $sourceHash -or
        [int64]$snapshot.source_audio.source_start_ms -ne 60000 -or
        @($snapshot.case_task_closure_candidates).Count -ne 1 -or
        $snapshot.case_task_closure_candidates[0].task_id -cne 'task_synthetic_001' -or
        $snapshot.case_task_closure_candidates[0].source_ref.session_id -cne 'synthetic-session' -or
        [int64]$snapshot.case_task_closure_candidates[0].source_ref.case_state_revision -ne 4) {
        throw 'Agent snapshot did not retain stage summary or validated source metadata.'
    }
    if (@($state.processed_files).Count -ne 1 -or
        $state.processed_files[0].analysis_source -cne 'agent_session_result' -or
        @($state.pending_items).Count -ne 1 -or
        $state.pending_items[0].analysis_source -cne 'agent_session_result' -or
        $state.pending_items[0].source_time -cne '00:01:05') {
        throw 'Worker did not persist one source-bound processed result and PENDING action.'
    }
    if (-not (Test-Path -LiteralPath (Join-Path $valid.processed 'seg_001.webm') -PathType Leaf) -or
        -not (Test-Path -LiteralPath (Join-Path $valid.processed 'seg_001.webm.source.json') -PathType Leaf) -or
        @((Get-ChildItem -LiteralPath $valid.inbox -File)).Count -ne 0) {
        throw 'Valid handoff did not archive the audio and source manifest together.'
    }
    $dashboardPath = Join-Path $valid.session 'dashboard_data.js'
    $dashboardText = Get-Content -LiteralPath $dashboardPath -Raw -Encoding utf8
    if (-not $dashboardText.Contains('Synthetic review action') -or -not $dashboardText.Contains('Synthetic local transcript.')) {
        throw 'Published dashboard does not contain the valid agent transcript and pending action.'
    }
    $projected = Get-Content -LiteralPath $dashboardPath -Raw -Encoding utf8
    if (-not $projected.Contains('case_task_closure_updates') -or -not $projected.Contains('task_synthetic_001') -or
        -not $projected.Contains('Synthetic explicit completion evidence.')) {
        throw 'Published dashboard does not expose the validated case task closure candidate.'
    }

    # Simulate a crash after Worker state/snapshot commit but before inbox move, then verify recovery.
    Move-Item -LiteralPath (Join-Path $valid.processed 'seg_001.webm') -Destination (Join-Path $valid.inbox 'seg_001.webm')
    Move-Item -LiteralPath (Join-Path $valid.processed 'seg_001.webm.source.json') -Destination (Join-Path $valid.inbox 'seg_001.webm.source.json')
    Invoke-Worker -TestSession $valid -WithoutAdapter
    if (-not (Test-Path -LiteralPath (Join-Path $valid.processed 'seg_001.webm') -PathType Leaf) -or
        @((Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json).processed_files).Count -ne 1) {
        throw 'Verified agent snapshot did not recover its interrupted archive without duplicate records.'
    }

    $badHashResponse = New-ValidResult -AudioHash ('0' * 64)
    $badHash = New-TestSession -Name 'bad-hash' -Response $badHashResponse
    Assert-WorkerRejectsWithoutSideEffects -TestSession $badHash -Label 'wrong audio hash'

    $badIdentityResponse = New-ValidResult -AudioHash '__SET_AUDIO_HASH__'
    $badIdentityResponse.segment_id = 'seg_002'
    $badIdentity = New-TestSession -Name 'bad-identity' -Response $badIdentityResponse
    Assert-WorkerRejectsWithoutSideEffects -TestSession $badIdentity -Label 'wrong segment ID'

    $badSchemaResponse = New-ValidResult -AudioHash '__SET_AUDIO_HASH__'
    $badSchemaResponse.adapter = 'mock-agent-fixture'
    $badSchema = New-TestSession -Name 'bad-schema' -Response $badSchemaResponse
    Assert-WorkerRejectsWithoutSideEffects -TestSession $badSchema -Label 'wrong adapter'

    $badRangeResponse = New-ValidResult -AudioHash '__SET_AUDIO_HASH__'
    $badRangeResponse.transcripts[0].end_ms = 60001
    $badRangeResponse.transcripts[0].time = '00:01:05'
    $badRange = New-TestSession -Name 'bad-range' -Response $badRangeResponse
    Assert-WorkerRejectsWithoutSideEffects -TestSession $badRange -Label 'out-of-range timestamp'

    $badQuoteResponse = New-ValidResult -AudioHash '__SET_AUDIO_HASH__'
    $badQuoteResponse.extracted_actions[0].source_quote = 'fabricated quote'
    $badQuote = New-TestSession -Name 'bad-quote' -Response $badQuoteResponse
    Assert-WorkerRejectsWithoutSideEffects -TestSession $badQuote -Label 'unresolved source quote'

    $badCaseTaskResponse = New-ValidResult -AudioHash '__SET_AUDIO_HASH__'
    $badCaseTaskResponse.case_task_closure_candidates[0].task_id = 'task_from_another_case'
    $badCaseTask = New-TestSession -Name 'bad-case-task' -Response $badCaseTaskResponse
    Assert-WorkerRejectsWithoutSideEffects -TestSession $badCaseTask -Label 'task ID absent from same-case context'

    $wrongCaseResponse = New-ValidResult -AudioHash '__SET_AUDIO_HASH__'
    $wrongCase = New-TestSession -Name 'wrong-case-context' -Response $wrongCaseResponse
    $wrongCaseHandoffPath = Join-Path $wrongCase.session 'transcript_handoff\seg_001.r2.json'
    $wrongCaseHandoff = Get-Content -LiteralPath $wrongCaseHandoffPath -Raw -Encoding utf8 | ConvertFrom-Json
    $wrongCaseHandoff.case_task_context.topic_slug = 'another-synthetic-case'
    Write-TestJson -Path $wrongCaseHandoffPath -Value $wrongCaseHandoff
    Assert-WorkerRejectsWithoutSideEffects -TestSession $wrongCase -Label 'cross-case handoff context'

    $badClosureQuoteResponse = New-ValidResult -AudioHash '__SET_AUDIO_HASH__'
    $badClosureQuoteResponse.case_task_closure_candidates[0].source_quote = 'fabricated closure evidence'
    $badClosureQuote = New-TestSession -Name 'bad-closure-quote' -Response $badClosureQuoteResponse
    Assert-WorkerRejectsWithoutSideEffects -TestSession $badClosureQuote -Label 'unresolved closure quote'

    $badBulletResponse = New-ValidResult -AudioHash '__SET_AUDIO_HASH__'
    $badBulletResponse.stage_summary.bullets = @('Synthetic timeline discussion', 42)
    $badBullet = New-TestSession -Name 'bad-summary-bullet' -Response $badBulletResponse
    Assert-WorkerRejectsWithoutSideEffects -TestSession $badBullet -Label 'non-string stage summary bullet'

    $missingProgressResponse = New-ValidResult -AudioHash '__SET_AUDIO_HASH__'
    $missingProgressResponse.PSObject.Properties.Remove('case_progress')
    $missingProgress = New-TestSession -Name 'missing-case-progress' -Response $missingProgressResponse
    Assert-WorkerRejectsWithoutSideEffects -TestSession $missingProgress -Label 'missing case progress output'

    $nullProgressResponse = New-ValidResult -AudioHash '__SET_AUDIO_HASH__'
    $nullProgressResponse.case_progress = $null
    $nullProgress = New-TestSession -Name 'null-case-progress' -Response $nullProgressResponse
    Assert-WorkerRejectsWithoutSideEffects -TestSession $nullProgress -Label 'null case progress output'

    $staleRevisionResponse = New-ValidResult -AudioHash '__SET_AUDIO_HASH__'
    $staleRevisionResponse.transcript_id = 'seg_001-r1'
    $staleRevisionResponse.transcript_revision = 1
    $staleRevision = New-TestSession -Name 'stale-transcript-revision' -Response $staleRevisionResponse
    Assert-WorkerRejectsWithoutSideEffects -TestSession $staleRevision -Label 'stale transcript revision'

    $alteredTranscriptResponse = New-ValidResult -AudioHash '__SET_AUDIO_HASH__'
    $alteredTranscriptResponse.transcripts[0].text = 'Agent fabricated replacement text.'
    $alteredTranscriptResponse.extracted_actions[0].source_quote = 'Agent fabricated replacement text.'
    $alteredTranscript = New-TestSession -Name 'altered-local-transcript' -Response $alteredTranscriptResponse
    Assert-WorkerRejectsWithoutSideEffects -TestSession $alteredTranscript -Label 'altered local STT transcript row'

    $legacyResponse = New-ValidResult -AudioHash '__SET_AUDIO_HASH__'
    $legacyResponse.case_task_closure_candidates = @()
    $legacy = New-TestSession -Name 'legacy-without-handoff' -Response $legacyResponse -LegacyWithoutTranscriptHandoff
    Invoke-Worker -TestSession $legacy
    if (-not (Test-Path -LiteralPath (Join-Path $legacy.processed 'seg_001.webm') -PathType Leaf)) {
        throw 'Legacy Agent result without a local STT handoff was not preserved.'
    }

    $noAdapter = New-TestSession -Name 'no-adapter' -Response ([pscustomobject]@{}) -OmitResult
    $noAdapterRejected = $false
    try { Invoke-Worker -TestSession $noAdapter -WithoutAdapter } catch { $noAdapterRejected = $true }
    if (-not $noAdapterRejected -or -not (Test-Path -LiteralPath $noAdapter.audioPath -PathType Leaf)) {
        throw 'Worker without an adapter did not fail closed and preserve its inbox audio.'
    }

    $exclusive = New-TestSession -Name 'exclusive' -Response ([pscustomobject]@{}) -OmitResult
    $exclusiveStatePath = Join-Path $exclusive.session 'session_state.json'
    $exclusiveStateBefore = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($exclusiveStatePath))
    $exclusiveRejected = $false
    try {
        & $workerPath -WorkspaceRoot $exclusive.workspace -Topic 'synthetic-topic' -SessionId 'synthetic-session' `
            -MockAgentFixtureDirectory $exclusive.results -AgentResultDirectory $exclusive.results
    } catch { $exclusiveRejected = $true }
    $exclusiveStateAfter = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($exclusiveStatePath))
    if (-not $exclusiveRejected -or $exclusiveStateBefore -cne $exclusiveStateAfter -or
        (Test-Path -LiteralPath (Join-Path $exclusive.session '.worker.lock'))) {
        throw 'Worker did not reject simultaneous adapters before acquiring its lock or writing state.'
    }

    Write-Output 'PASS: a synthetic agent-session result is bound to segment ID, audio SHA-256, validated source range, transcript timestamps, speakers, action quotations, and same-case closure evidence.'
    Write-Output 'PASS: Worker persists a distinct agent_session_result snapshot, PENDING action, dashboard publication, and archives audio plus manifest.'
    Write-Output 'PASS: interrupted archive recovery reuses the validated immutable snapshot without a new result or duplicate processed record.'
    Write-Output 'PASS: wrong hash, segment ID, adapter schema, timestamp range, source quote, invalid summary/progress output, missing adapter, or simultaneous adapters fail closed; inbox/state remain protected.'
    Write-Output 'LIMIT: verifier uses synthetic bytes and JSON; it does not verify any model transcript or audio accuracy.'
} finally {
    $resolvedRunRoot = [System.IO.Path]::GetFullPath($runRoot)
    if (-not $resolvedRunRoot.StartsWith($expectedPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "Refusing to clean unexpected test path: $resolvedRunRoot"
    }
    if (Test-Path -LiteralPath $resolvedRunRoot) { Remove-Item -LiteralPath $resolvedRunRoot -Recurse -Force }
}
