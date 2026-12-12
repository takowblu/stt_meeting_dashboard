function Get-AgentSourceTime {
    param([Parameter(Mandatory = $true)][int64]$Milliseconds)

    $seconds = [int64][Math]::Floor($Milliseconds / 1000)
    $hours = [int][Math]::Floor($seconds / 3600)
    $minutes = [int][Math]::Floor(($seconds % 3600) / 60)
    $remainingSeconds = [int]($seconds % 60)
    return ('{0:D2}:{1:D2}:{2:D2}' -f $hours, $minutes, $remainingSeconds)
}

function Assert-AgentSessionPayload {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory = $true)][string]$SegmentId,
        [Parameter(Mandatory = $true)][string]$AudioSha256,
        [Parameter(Mandatory = $true)][AllowNull()]$SourceAudio,
        [Parameter(Mandatory = $true)][AllowNull()]$ClaimedSourceAudio,
        [Parameter(Mandatory = $true)][object[]]$Transcripts,
        [Parameter(Mandatory = $true)][AllowEmptyCollection()][object[]]$ExtractedActions,
        [Parameter(Mandatory = $true)]$StageSummary,
        [AllowNull()]$CaseProgress,
        [AllowNull()]$CaseTaskContext,
        [AllowEmptyCollection()][object[]]$CaseTaskClosureCandidates = @(),
        [string]$TopicSlug
    )

    $sourceStart = 0L
    $sourceEnd = [int64]::MaxValue
    if ($SourceAudio) {
        if ($null -eq $SourceAudio.PSObject.Properties['source_start_ms'] -or
            $null -eq $SourceAudio.PSObject.Properties['source_end_ms'] -or
            -not [int64]::TryParse([string]$SourceAudio.source_start_ms, [ref]$sourceStart) -or
            -not [int64]::TryParse([string]$SourceAudio.source_end_ms, [ref]$sourceEnd) -or
            $sourceStart -lt 0 -or $sourceEnd -le $sourceStart) {
            throw 'Agent source audio range is invalid.'
        }
        $segmentDuration = $sourceEnd - $sourceStart
        if ($AudioSha256 -notmatch '^[0-9a-f]{64}$') { throw 'Agent source audio SHA-256 is invalid.' }
        if (-not $ClaimedSourceAudio -or
            [int]$ClaimedSourceAudio.schema_version -ne 1 -or
            [string]$ClaimedSourceAudio.segment_id -cne $SegmentId -or
            [string]$ClaimedSourceAudio.file_name -cne [string]$SourceAudio.file_name -or
            [string]$ClaimedSourceAudio.source_file_name -cne [string]$SourceAudio.source_file_name -or
            [string]$ClaimedSourceAudio.source_sha256 -cne [string]$SourceAudio.source_sha256 -or
            [int64]$ClaimedSourceAudio.source_start_ms -ne $sourceStart -or
            [int64]$ClaimedSourceAudio.source_end_ms -ne $sourceEnd -or
            [int64]$ClaimedSourceAudio.source_duration_ms -ne [int64]$SourceAudio.source_duration_ms) {
            throw 'Agent session result source manifest does not match the Worker-validated sidecar.'
        }
    } else {
        if ($ClaimedSourceAudio) { throw 'Agent result claims a source manifest that the Worker did not validate.' }
        $segmentDuration = [int64]::MaxValue
    }
    if (-not $Transcripts -or @($Transcripts).Count -eq 0) { throw 'Agent result has no transcripts.' }
    if (-not $StageSummary -or [string]::IsNullOrWhiteSpace([string]$StageSummary.stage) -or
        $StageSummary.bullets -isnot [array]) {
        throw 'Agent stage_summary must include a stage and bullets array.'
    }
    foreach ($bullet in $StageSummary.bullets) {
        if ($bullet -isnot [string]) {
            throw 'Agent stage_summary bullets must contain only strings.'
        }
    }
    if ($null -eq $CaseProgress) {
        throw 'Agent case_progress is required and cannot be null.'
    }
    $caseProgressSummary = [string]$CaseProgress.summary
    $caseProgressBullets = @($CaseProgress.bullets)
    if ([string]::IsNullOrWhiteSpace($caseProgressSummary) -or $caseProgressSummary -cne $caseProgressSummary.Trim() -or $caseProgressBullets.Count -eq 0) {
        throw 'Agent case_progress must include a non-empty summary and bullets array.'
    }
    if ($caseProgressSummary.Length -gt 2000 -or $caseProgressBullets.Count -gt 20) {
        throw 'Agent case_progress exceeds the supported size.'
    }
    foreach ($bullet in $caseProgressBullets) {
        if ($bullet -isnot [string] -or [string]::IsNullOrWhiteSpace($bullet) -or $bullet.Length -gt 1000) {
            throw 'Agent case_progress bullets must be non-empty strings up to 1000 characters.'
        }
    }

    $transcriptById = @{}
    foreach ($transcript in @($Transcripts)) {
        if ($null -eq $transcript -or $transcript -is [array] -or
            [string]::IsNullOrWhiteSpace([string]$transcript.id) -or
            [string]::IsNullOrWhiteSpace([string]$transcript.speaker_id) -or
            [string]$transcript.speaker -cne [string]$transcript.speaker_id -or
            [string]::IsNullOrWhiteSpace([string]$transcript.text)) {
            throw 'Agent transcript is incomplete or attempts to map a speaker ID to a name.'
        }
        $startMs = 0L
        $endMs = 0L
        if (-not [int64]::TryParse([string]$transcript.start_ms, [ref]$startMs) -or
            -not [int64]::TryParse([string]$transcript.end_ms, [ref]$endMs) -or
            $startMs -lt 0 -or $endMs -le $startMs -or $endMs -gt $segmentDuration) {
            throw "Agent transcript time range is outside its source segment: $($transcript.id)"
        }
        $expectedTime = Get-AgentSourceTime -Milliseconds ($sourceStart + $startMs)
        if ([string]$transcript.time -cne $expectedTime) {
            throw "Agent transcript source time does not match its segment-local start_ms: $($transcript.id)"
        }
        $transcriptId = [string]$transcript.id
        if ($transcriptById.ContainsKey($transcriptId)) { throw "Duplicate agent transcript ID: $transcriptId" }
        $transcriptById[$transcriptId] = $transcript
    }

    $actionIds = @{}
    foreach ($action in @($ExtractedActions)) {
        if ($null -eq $action -or [string]$action.type -cne 'PENDING') {
            throw 'Agent result may contain only PENDING actions; formal confirmation is PM-owned.'
        }
        if ([string]::IsNullOrWhiteSpace([string]$action.id_hint) -or
            [string]::IsNullOrWhiteSpace([string]$action.title) -or
            [string]::IsNullOrWhiteSpace([string]$action.prompt) -or
            [string]::IsNullOrWhiteSpace([string]$action.source_transcript_id) -or
            [string]::IsNullOrWhiteSpace([string]$action.source_quote)) {
            throw 'Agent pending action is missing required source fields.'
        }
        $actionId = [string]$action.id_hint
        if ($actionIds.ContainsKey($actionId)) { throw "Duplicate agent action id_hint: $actionId" }
        $actionIds[$actionId] = $true
        $sourceTranscript = $transcriptById[[string]$action.source_transcript_id]
        if (-not $sourceTranscript -or
            [string]$action.source_time -cne [string]$sourceTranscript.time -or
            [string]$action.source_speaker_id -cne [string]$sourceTranscript.speaker_id -or
            -not ([string]$sourceTranscript.text).Contains([string]$action.source_quote)) {
            throw "Agent pending action citation does not resolve to its transcript: $actionId"
        }
    }
    $openTaskIds = @{}
    if ($CaseTaskContext) {
        if ([int]$CaseTaskContext.schema_version -ne 1 -or [string]$CaseTaskContext.status -cne 'ready' -or
            ($TopicSlug -and [string]$CaseTaskContext.topic_slug -cne $TopicSlug) -or
            $CaseTaskContext.open_tasks -isnot [array]) {
            throw 'Transcript handoff case_task_context is invalid.'
        }
        foreach ($task in @($CaseTaskContext.open_tasks)) {
            if ([string]::IsNullOrWhiteSpace([string]$task.task_id) -or [string]::IsNullOrWhiteSpace([string]$task.title)) {
                throw 'Transcript handoff contains an invalid open task.'
            }
            $openTaskIds[[string]$task.task_id] = $true
        }
    }
    $closureTaskIds = @{}
    foreach ($candidate in @($CaseTaskClosureCandidates | Where-Object { $null -ne $_ })) {
        $taskId = [string]$candidate.task_id
        $transcriptId = if ($candidate.PSObject.Properties['source_ref']) { [string]$candidate.source_ref.transcript_id } else { [string]$candidate.source_transcript_id }
        $quote = if ($candidate.PSObject.Properties['source_ref']) { [string]$candidate.source_ref.quote } else { [string]$candidate.source_quote }
        $rationale = [string]$candidate.rationale
        $sourceTranscript = $transcriptById[$transcriptId]
        if (-not $CaseTaskContext -or -not $openTaskIds.ContainsKey($taskId) -or
            $closureTaskIds.ContainsKey($taskId) -or
            [string]::IsNullOrWhiteSpace($rationale) -or $rationale.Length -gt 2000 -or
            -not $sourceTranscript -or [string]::IsNullOrWhiteSpace($quote) -or $quote.Length -gt 1000 -or
            -not ([string]$sourceTranscript.text).Contains($quote)) {
            throw "Agent case-task closure candidate is invalid or lacks exact open-task transcript evidence: $taskId"
        }
        $closureTaskIds[$taskId] = $true
    }
    return $true
}

function Read-AgentSessionResult {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory = $true)][string]$AudioPath,
        [Parameter(Mandatory = $true)][string]$ResultDirectory,
        [Parameter(Mandatory = $true)][string]$SegmentId,
        [string]$SessionId,
        [string]$TopicSlug,
        [Parameter(Mandatory = $true)][AllowNull()]$SourceAudio,
        [string]$TranscriptHandoffDirectory,
        [string]$ResultPath
    )

    if (-not $ResultPath) { $ResultPath = Join-Path $ResultDirectory "$SegmentId.json" }
    $resultPath = [System.IO.Path]::GetFullPath($ResultPath)
    $resultRoot = [System.IO.Path]::GetFullPath($ResultDirectory).TrimEnd([System.IO.Path]::DirectorySeparatorChar, [System.IO.Path]::AltDirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar
    if (-not $resultPath.StartsWith($resultRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw [System.IO.InvalidDataException]::new("Agent session 結果路徑超出指定結果目錄：$resultPath")
    }
    if (-not (Test-Path -LiteralPath $resultPath -PathType Leaf -ErrorAction Stop)) {
        throw [System.IO.InvalidDataException]::new("找不到另一個 Agent session 的結果 JSON；音檔保留在 inbox：$resultPath")
    }

    # Keep file-system reads outside the recoverable validation catch. Sharing violations,
    # access denial, and other I/O failures must abort the Worker run instead of being deferred.
    $jsonText = Get-Content -LiteralPath $resultPath -Raw -Encoding utf8 -ErrorAction Stop
    try {
        $result = $jsonText | ConvertFrom-Json -ErrorAction Stop
    } catch {
        throw [System.IO.InvalidDataException]::new("Agent session 結果 JSON 無法解析；音檔保留在 inbox：$resultPath；$($_.Exception.Message)", $_.Exception)
    }

    try {
        if ($null -eq $result -or $result -is [array] -or
            [int]$result.schema_version -ne 1 -or
            [string]$result.adapter -cne 'agent-session-result' -or
            [string]$result.segment_id -cne $SegmentId) {
            throw 'Agent session 結果 schema／adapter／segment ID 不符。'
        }
    } catch {
        throw [System.IO.InvalidDataException]::new("Agent session 結果 schema／adapter／segment ID 無效；音檔保留在 inbox：$resultPath；$($_.Exception.Message)", $_.Exception)
    }

    $audioHash = (Get-FileHash -LiteralPath $AudioPath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ([string]$result.audio_sha256 -cne $audioHash) {
        throw [System.IO.InvalidDataException]::new("Agent session 結果音檔 SHA-256 不符；音檔保留在 inbox：$resultPath")
    }
    $transcriptId = $null
    $transcriptRevision = $null
    $caseTaskContext = $null
    if (-not $SourceAudio -and -not $TranscriptHandoffDirectory) {
        throw [System.IO.InvalidDataException]::new("沒有來源 sidecar 的 segment 必須提供 Dashboard transcript handoff；音檔保留在 inbox：$AudioPath")
    }
    if ($TranscriptHandoffDirectory -and (Test-Path -LiteralPath $TranscriptHandoffDirectory -PathType Container)) {
        $handoffFiles = @(Get-ChildItem -LiteralPath $TranscriptHandoffDirectory -File -Filter "$SegmentId.r*.json" -ErrorAction Stop | ForEach-Object {
            if ($_.BaseName -match '^.+\.r([1-9][0-9]*)$') {
                [pscustomobject]@{ File = $_; Revision = [int64]$Matches[1] }
            }
        } | Sort-Object Revision -Descending)
        if ($handoffFiles.Count -gt 0) {
            $handoff = Get-Content -LiteralPath $handoffFiles[0].File.FullName -Raw -Encoding utf8 -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
            if ([int]$handoff.schema_version -ne 1 -or
                [string]$handoff.segment_id -cne $SegmentId -or
                [string]$handoff.audio_sha256 -cne $audioHash -or
                [int64]$handoff.transcript_revision -ne $handoffFiles[0].Revision -or
                [string]::IsNullOrWhiteSpace([string]$handoff.transcript_id) -or
                (($null -eq $SourceAudio) -ne ($null -eq $handoff.source_audio)) -or
                ($SourceAudio -and (
                    [string]$handoff.source_audio.segment_id -cne $SegmentId -or
                    [string]$handoff.source_audio.file_name -cne [string]$SourceAudio.file_name -or
                    [string]$handoff.source_audio.source_file_name -cne [string]$SourceAudio.source_file_name -or
                    [string]$handoff.source_audio.source_sha256 -cne [string]$SourceAudio.source_sha256 -or
                    [int64]$handoff.source_audio.source_start_ms -ne [int64]$SourceAudio.source_start_ms -or
                    [int64]$handoff.source_audio.source_end_ms -ne [int64]$SourceAudio.source_end_ms -or
                    [int64]$handoff.source_audio.source_duration_ms -ne [int64]$SourceAudio.source_duration_ms))) {
                throw [System.IO.InvalidDataException]::new("Dashboard transcript handoff 無效或音檔 SHA-256 不符；保留 inbox：$($handoffFiles[0].File.FullName)")
            }
            $resultRevision = 0L
            if (-not [int64]::TryParse([string]$result.transcript_revision, [ref]$resultRevision) -or
                $resultRevision -ne [int64]$handoff.transcript_revision -or
                [string]$result.transcript_id -cne [string]$handoff.transcript_id) {
                throw [System.IO.InvalidDataException]::new("Agent result transcript_id/revision 過期或不符；音檔保留於 inbox：$resultPath")
            }
            $transcriptId = [string]$handoff.transcript_id
            $transcriptRevision = [int64]$handoff.transcript_revision
            $caseTaskContext = $handoff.case_task_context
            $handedSegments = @($handoff.transcript_text)
            $resultTranscripts = @($result.transcripts)
            if ($handedSegments.Count -eq 0 -or $resultTranscripts.Count -ne $handedSegments.Count) {
                throw [System.IO.InvalidDataException]::new("Agent result transcript rows do not match the Dashboard transcript revision; audio remains in inbox: $resultPath")
            }
            $resultTranscriptById = @{}
            foreach ($row in $resultTranscripts) { $resultTranscriptById[[string]$row.id] = $row }
            foreach ($handed in $handedSegments) {
                $row = $resultTranscriptById[[string]$handed.transcript_id]
                $offset = if ($SourceAudio) { [int64]$SourceAudio.source_start_ms } else { 0L }
                $expectedTime = Get-AgentSourceTime -Milliseconds ($offset + [int64]$handed.start_ms)
                if (-not $row -or
                    [int64]$row.start_ms -ne [int64]$handed.start_ms -or
                    [int64]$row.end_ms -ne [int64]$handed.end_ms -or
                    [string]$row.speaker_id -cne [string]$handed.speaker_id -or
                    [string]$row.speaker -cne [string]$handed.speaker_id -or
                    [string]$row.text -cne [string]$handed.text -or
                    [string]$row.time -cne $expectedTime) {
                    throw [System.IO.InvalidDataException]::new("Agent result altered local STT transcript row $($handed.transcript_id); audio remains in inbox: $resultPath")
                }
            }
        } elseif (-not $SourceAudio) {
            throw [System.IO.InvalidDataException]::new("沒有來源 sidecar 的 segment 找不到 transcript handoff；音檔保留在 inbox：$SegmentId")
        }
    }
    $validatedClosureCandidates = @()
    $rawClosureCandidates = @($result.case_task_closure_candidates | Where-Object { $null -ne $_ })
    try {
        if ($null -eq $result.PSObject.Properties['case_progress']) {
            throw 'Agent result is missing required case_progress output.'
        }
        Assert-AgentSessionPayload `
            -SegmentId $SegmentId `
            -AudioSha256 $audioHash `
            -SourceAudio $SourceAudio `
            -ClaimedSourceAudio $result.source_audio `
            -Transcripts @($result.transcripts) `
            -ExtractedActions @($result.extracted_actions) `
            -StageSummary $result.stage_summary `
            -CaseProgress $result.case_progress `
            -CaseTaskContext $caseTaskContext `
            -CaseTaskClosureCandidates $rawClosureCandidates `
            -TopicSlug $TopicSlug | Out-Null
        foreach ($candidate in $rawClosureCandidates) {
            $sourceTranscript = @($result.transcripts | Where-Object { [string]$_.id -ceq [string]$candidate.source_transcript_id } | Select-Object -First 1)[0]
            $candidateTranscriptId = [string]$candidate.source_transcript_id
            $suggestionId = "$SegmentId`:$candidateTranscriptId`:r$transcriptRevision"
            $validatedClosureCandidates += [pscustomobject]@{
                task_id = [string]$candidate.task_id
                suggestion_id = $suggestionId
                rationale = [string]$candidate.rationale
                source_ref = [pscustomobject]@{
                    session_id = $SessionId
                    segment_id = $SegmentId
                    transcript_id = $candidateTranscriptId
                    transcript_revision = $transcriptRevision
                    case_state_revision = [int64]$caseTaskContext.case_state_revision
                    start_ms = [int64]$sourceTranscript.start_ms
                    end_ms = [int64]$sourceTranscript.end_ms
                    quote = [string]$candidate.source_quote
                }
            }
        }
    } catch {
        throw [System.IO.InvalidDataException]::new("Agent session 結果內容不符；音檔保留在 inbox：$resultPath；$($_.Exception.Message)", $_.Exception)
    }

    return [pscustomobject]@{
        analysis_source = 'agent_session_result'
        analysis_schema_version = 1
        result_file_name = [System.IO.Path]::GetFileName($resultPath)
        audio_sha256 = $audioHash
        transcript_id = $transcriptId
        transcript_revision = $transcriptRevision
        transcripts = @($result.transcripts)
        stage_summary = $result.stage_summary
        case_progress = $result.case_progress
        extracted_actions = @($result.extracted_actions)
        case_task_context = $caseTaskContext
        case_task_closure_candidates = @($validatedClosureCandidates)
    }
}

Export-ModuleMember -Function Get-AgentSourceTime, Assert-AgentSessionPayload, Read-AgentSessionResult
