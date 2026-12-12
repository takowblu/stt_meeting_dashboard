# ==============================================================================
# 通用 Agent 背景分析工作節點 (Agent Pipeline Worker)
# 供 Antigravity / Claude Code / Codex 或本機排程執行
# ==============================================================================

[CmdletBinding()]
param(
    [string]$WorkspaceRoot = "Antigravity_Meetings",
    [string]$Topic = "product-strategy",
    [string]$SessionId = "2026-11-24_kickoff",
    [string]$MockAgentFixtureDirectory,
    [string]$AgentResultDirectory,
    [switch]$Loop,
    [int]$PollIntervalSec = 5
)

$ErrorActionPreference = "Stop"
Import-Module (Join-Path $PSScriptRoot 'state_contract.psm1') -Force
Import-Module (Join-Path $PSScriptRoot 'mock_agent_adapter.psm1') -Force
Import-Module (Join-Path $PSScriptRoot 'agent_result_adapter.psm1') -Force

if ($MockAgentFixtureDirectory -and $AgentResultDirectory) {
    throw 'MockAgentFixtureDirectory 與 AgentResultDirectory 互斥；請只指定一種 adapter。'
}

function Read-VerifiedSegmentSnapshot {
    param(
        [Parameter(Mandatory = $true)][string]$Path,
        [Parameter(Mandatory = $true)][string]$ExpectedSegmentId,
        [Parameter(Mandatory = $true)][string]$ExpectedAudioHash,
        [string]$TopicSlug,
        $ProcessedRecord
    )

    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
        throw "找不到既有 segment snapshot：$Path"
    }

    $snapshot = Get-Content -LiteralPath $Path -Raw -Encoding utf8 | ConvertFrom-Json
    if ([string]$snapshot.segment_id -ne $ExpectedSegmentId -or
        [string]$snapshot.audio_sha256 -ne $ExpectedAudioHash) {
        throw "既有 snapshot 的 segment ID／音檔 SHA-256 不符：$Path"
    }

    if ($ProcessedRecord -and $ProcessedRecord.PSObject.Properties['source_sha256']) {
        $sourceAudio = $snapshot.source_audio
        $sourceRecordFields = @('source_file_name', 'source_start_ms', 'source_end_ms')
        $missingSourceRecordField = @($sourceRecordFields | Where-Object { -not $ProcessedRecord.PSObject.Properties[$_] }).Count -gt 0
        if ($missingSourceRecordField -or -not $sourceAudio -or
            [string]$sourceAudio.source_sha256 -cne [string]$ProcessedRecord.source_sha256 -or
            [string]$sourceAudio.source_file_name -cne [string]$ProcessedRecord.source_file_name -or
            [int64]$sourceAudio.source_start_ms -ne [int64]$ProcessedRecord.source_start_ms -or
            [int64]$sourceAudio.source_end_ms -ne [int64]$ProcessedRecord.source_end_ms) {
            throw "既有 snapshot 的來源錄音識別／時間範圍與 Worker 處理記錄不符：$Path"
        }
    }

    $snapshotHash = (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($ProcessedRecord -and $ProcessedRecord.snapshot_sha256 -and
        [string]$ProcessedRecord.snapshot_sha256 -ne $snapshotHash) {
        throw "既有 snapshot SHA-256 與 Worker 處理記錄不符：$Path"
    }

    $analysisSourceProperty = $snapshot.PSObject.Properties['analysis_source']
    if ($analysisSourceProperty) {
        if ([int]$snapshot.analysis_schema_version -ne 1) {
            throw "既有 snapshot 的分析來源／schema 不受支援：$Path"
        }
        if ([string]$snapshot.analysis_source -eq 'mock_agent_fixture') {
            Assert-MockAgentPayload `
                -FixtureId ([string]$snapshot.fixture_id) `
                -Transcripts @($snapshot.transcripts) `
                -ExtractedActions @($snapshot.extracted_actions) | Out-Null
        } elseif ([string]$snapshot.analysis_source -eq 'agent_session_result') {
            Assert-AgentSessionPayload `
                -SegmentId ([string]$snapshot.segment_id) `
                -AudioSha256 ([string]$snapshot.audio_sha256) `
                -SourceAudio $snapshot.source_audio `
                -ClaimedSourceAudio $snapshot.source_audio `
                -Transcripts @($snapshot.transcripts) `
                -ExtractedActions @($snapshot.extracted_actions) `
                -StageSummary $snapshot.stage_summary `
                -CaseProgress $snapshot.case_progress `
                -CaseTaskContext $snapshot.case_task_context `
                -CaseTaskClosureCandidates @($snapshot.case_task_closure_candidates) `
                -TopicSlug $TopicSlug | Out-Null
        } else {
            throw "既有 snapshot 的分析來源不受支援：$Path"
        }
    } else {
        if (-not $ProcessedRecord) {
            throw "尚未提交 Worker 處理記錄的 legacy snapshot 無法驗證分析來源：$Path"
        }
        if (@($snapshot.extracted_actions | Where-Object { $null -ne $_ }).Count -gt 0) {
            throw "legacy snapshot 沒有可驗證的 action 來源：$Path"
        }
    }

    return $snapshot
}

function Read-AudioSourceManifest {
    param(
        [Parameter(Mandatory = $true)][string]$InboxDirectory,
        [Parameter(Mandatory = $true)][string]$ProcessedDirectory,
        [Parameter(Mandatory = $true)][string]$AudioFileName,
        [Parameter(Mandatory = $true)][string]$SegmentId,
        $ProcessedRecord
    )

    $manifestName = "$AudioFileName.source.json"
    $inboxPath = Join-Path $InboxDirectory $manifestName
    $processedPath = Join-Path $ProcessedDirectory $manifestName
    $manifestPath = if (Test-Path -LiteralPath $inboxPath -PathType Leaf) { $inboxPath }
        elseif (Test-Path -LiteralPath $processedPath -PathType Leaf) { $processedPath }
        else { $null }
    $recordHasSource = $ProcessedRecord -and $ProcessedRecord.PSObject.Properties['source_sha256']
    if ($recordHasSource) {
        $requiredRecordFields = @('source_file_name', 'source_start_ms', 'source_end_ms')
        if (@($requiredRecordFields | Where-Object { -not $ProcessedRecord.PSObject.Properties[$_] }).Count -gt 0) {
            throw "Worker 處理記錄的來源錄音欄位不完整：$AudioFileName"
        }
    }
    if (-not $manifestPath) {
        if ($recordHasSource) { throw "Worker 處理記錄有來源錄音，但缺少來源 sidecar：$manifestName" }
        return $null
    }

    try {
        $manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding utf8 | ConvertFrom-Json
    } catch {
        throw "來源 sidecar JSON 無法解析，保留 inbox 音檔：$manifestPath；$($_.Exception.Message)"
    }
    if (-not $manifest -or $manifest -is [System.Array] -or
        [int]$manifest.schema_version -ne 1 -or
        [string]$manifest.segment_id -cne $SegmentId -or
        [string]$manifest.file_name -cne $AudioFileName -or
        [string]::IsNullOrWhiteSpace([string]$manifest.source_file_name) -or
        [string]$manifest.source_sha256 -notmatch '^[0-9a-f]{64}$') {
        throw "來源 sidecar 欄位／識別不符，保留 inbox 音檔：$manifestPath"
    }
    $startMs = 0L
    $endMs = 0L
    if (-not [int64]::TryParse([string]$manifest.source_start_ms, [ref]$startMs) -or
        -not [int64]::TryParse([string]$manifest.source_end_ms, [ref]$endMs) -or
        $startMs -lt 0 -or $endMs -le $startMs) {
        throw "來源 sidecar 分段起訖時間無效，保留 inbox 音檔：$manifestPath"
    }
    $durationMs = $null
    if ($null -ne $manifest.source_duration_ms) {
        $parsedDuration = 0L
        if (-not [int64]::TryParse([string]$manifest.source_duration_ms, [ref]$parsedDuration) -or
            $parsedDuration -lt $endMs) {
            throw "來源 sidecar 錄音總長度無效，保留 inbox 音檔：$manifestPath"
        }
        $durationMs = $parsedDuration
    }

    if ($recordHasSource -and (
        [string]$ProcessedRecord.source_sha256 -cne [string]$manifest.source_sha256 -or
        [string]$ProcessedRecord.source_file_name -cne [string]$manifest.source_file_name -or
        [int64]$ProcessedRecord.source_start_ms -ne $startMs -or
        [int64]$ProcessedRecord.source_end_ms -ne $endMs)) {
        throw "來源 sidecar 與 Worker 處理記錄不符，保留 inbox 音檔：$manifestPath"
    }

    return [pscustomobject]@{
        schema_version = 1
        segment_id = $SegmentId
        file_name = $AudioFileName
        source_file_name = [string]$manifest.source_file_name
        source_sha256 = [string]$manifest.source_sha256
        source_start_ms = $startMs
        source_end_ms = $endMs
        source_duration_ms = $durationMs
    }
}

function Move-AudioAndSourceManifestToProcessed {
    param(
        [Parameter(Mandatory = $true)][string]$AudioPath,
        [Parameter(Mandatory = $true)][string]$ProcessedAudioPath,
        [Parameter(Mandatory = $true)][string]$InboxDirectory,
        [Parameter(Mandatory = $true)][string]$ProcessedDirectory
    )

    $manifestName = "$(Split-Path -Leaf $AudioPath).source.json"
    $manifestInboxPath = Join-Path $InboxDirectory $manifestName
    $manifestProcessedPath = Join-Path $ProcessedDirectory $manifestName
    if (Test-Path -LiteralPath $manifestInboxPath -PathType Leaf) {
        if (Test-Path -LiteralPath $manifestProcessedPath) {
            throw "processed 已有同名來源 sidecar，拒絕覆蓋：$manifestProcessedPath"
        }
        Move-Item -LiteralPath $manifestInboxPath -Destination $manifestProcessedPath
    }
    if (Test-Path -LiteralPath $AudioPath -PathType Leaf) {
        if (Test-Path -LiteralPath $ProcessedAudioPath) {
            throw "processed 已有同名音檔，拒絕覆蓋：$ProcessedAudioPath"
        }
        Move-Item -LiteralPath $AudioPath -Destination $ProcessedAudioPath
    }
}

function Update-PublishedTranscriptRevisions {
    param([string]$targetSessionDir, $stateJson)

    if (-not $AgentResultDirectory) { return }
    if ($null -eq $stateJson.PSObject.Properties['analysis_revisions']) {
        Add-Member -InputObject $stateJson -MemberType NoteProperty -Name analysis_revisions -Value @()
    }
    if ($null -eq $stateJson.PSObject.Properties['superseded_agent_candidate_ids']) {
        Add-Member -InputObject $stateJson -MemberType NoteProperty -Name superseded_agent_candidate_ids -Value @()
    }
    if ($null -eq $stateJson.PSObject.Properties['pending_items']) {
        Add-Member -InputObject $stateJson -MemberType NoteProperty -Name pending_items -Value @()
    }

    $sessionRoot = $targetSessionDir
    $processedDir = Join-Path $sessionRoot 'audio\processed'
    $inboxDir = Join-Path $sessionRoot 'audio\inbox'
    $handoffDir = Join-Path $sessionRoot 'transcript_handoff'
    $segmentsDir = Join-Path $sessionRoot 'segments'
    if (-not (Test-Path -LiteralPath $processedDir -PathType Container) -or
        -not (Test-Path -LiteralPath $handoffDir -PathType Container)) { return }

    $latestProcessedBySegment = [ordered]@{}
    foreach ($record in @($stateJson.processed_files)) {
        if ($record.segment_id -and $record.file_name) { $latestProcessedBySegment[[string]$record.segment_id] = $record }
    }

    foreach ($segmentId in $latestProcessedBySegment.Keys) {
        if ([string]$segmentId -notmatch '^[A-Za-z0-9][A-Za-z0-9_-]{0,119}$') {
            throw "Worker 處理記錄的 segment_id 格式無效，停止 revision 重新分析：$segmentId"
        }
        $record = $latestProcessedBySegment[$segmentId]
        $audioPath = Join-Path $processedDir ([string]$record.file_name)
        if (-not (Test-Path -LiteralPath $audioPath -PathType Leaf)) { continue }
        $audioHash = (Get-FileHash -LiteralPath $audioPath -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($audioHash -cne [string]$record.file_sha256) {
            throw "已處理音檔 SHA-256 與 Worker 記錄不符，停止 revision 重新分析：$audioPath"
        }

        $handoffFiles = @(Get-ChildItem -LiteralPath $handoffDir -File -Filter "$segmentId.r*.json" -ErrorAction Stop | ForEach-Object {
            if ($_.BaseName -match '^.+\.r([1-9][0-9]*)$') {
                [pscustomobject]@{ File = $_; Revision = [int64]$Matches[1] }
            }
        } | Sort-Object Revision -Descending)
        if ($handoffFiles.Count -eq 0) { continue }
        $handoffRevision = [int64]$handoffFiles[0].Revision
        $handoff = Get-Content -LiteralPath $handoffFiles[0].File.FullName -Raw -Encoding utf8 -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
        if ([int]$handoff.schema_version -ne 1 -or
            [string]$handoff.adapter -cne 'local-stt-transcript' -or
            [int64]$handoff.transcript_revision -ne $handoffRevision -or
            [string]$handoff.segment_id -cne [string]$segmentId -or
            [string]$handoff.audio_sha256 -cne $audioHash -or
            [string]::IsNullOrWhiteSpace([string]$handoff.transcript_id) -or
            @($handoff.transcript_text).Count -eq 0) {
            throw "最新 transcript handoff 身分、revision 或音檔雜湊不符：$($handoffFiles[0].File.FullName)"
        }

        $priorRevision = 0L
        $priorAnalysis = @($stateJson.analysis_revisions | Where-Object { [string]$_.segment_id -ceq [string]$segmentId } | Sort-Object transcript_revision | Select-Object -Last 1)
        $baseSnapshot = Join-Path $segmentsDir "$segmentId.json"
        if ($priorAnalysis.Count -gt 0) {
            $priorRevision = [int64]$priorAnalysis[0].transcript_revision
        } elseif (Test-Path -LiteralPath $baseSnapshot -PathType Leaf) {
            $baseData = Get-Content -LiteralPath $baseSnapshot -Raw -Encoding utf8 -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
            $priorRevision = [int64]$baseData.transcript_revision
        }
        if ($handoffRevision -le $priorRevision) { continue }

        $revisionResultPath = Join-Path $AgentResultDirectory "$segmentId.r$handoffRevision.json"
        if (-not (Test-Path -LiteralPath $revisionResultPath -PathType Leaf)) {
            $legacyResultPath = Join-Path $AgentResultDirectory "$segmentId.json"
            if (Test-Path -LiteralPath $legacyResultPath -PathType Leaf) {
                $revisionResultPath = $legacyResultPath
            } else {
                Write-Warning "已發布分段等待 transcript r$handoffRevision 的 Agent 結果：$segmentId"
                continue
            }
        }

        $sourceMetadata = Read-AudioSourceManifest `
            -InboxDirectory $inboxDir `
            -ProcessedDirectory $processedDir `
            -AudioFileName ([string]$record.file_name) `
            -SegmentId ([string]$segmentId) `
            -ProcessedRecord $record
        try {
            $agentResult = Read-AgentSessionResult `
                -AudioPath $audioPath `
                -ResultDirectory $AgentResultDirectory `
                -ResultPath $revisionResultPath `
                -SegmentId ([string]$segmentId) `
                -SessionId ([string]$stateJson.session_id) `
                -TopicSlug ([string]$stateJson.topic_slug) `
                -SourceAudio $sourceMetadata `
                -TranscriptHandoffDirectory $handoffDir
        } catch [System.IO.InvalidDataException] {
            Write-Warning "已發布分段的 Agent revision 尚未就緒或驗證失敗；保留新結果供修正後重試：$segmentId；$($_.Exception.Message)"
            continue
        }

        $snapshotPath = Join-Path $segmentsDir "$segmentId.r$handoffRevision.json"
        $snapshot = @{
            segment_id = [string]$segmentId
            audio_file = "audio/processed/$($record.file_name)"
            audio_sha256 = $audioHash
            created_at = (Get-Date).ToString('o')
            source_audio = $sourceMetadata
            analysis_source = $agentResult.analysis_source
            analysis_schema_version = $agentResult.analysis_schema_version
            transcript_id = $agentResult.transcript_id
            transcript_revision = $agentResult.transcript_revision
            transcripts = @($agentResult.transcripts)
            stage_summary = $agentResult.stage_summary
            case_progress = $agentResult.case_progress
            extracted_actions = @($agentResult.extracted_actions)
            case_task_context = $agentResult.case_task_context
            case_task_closure_candidates = @($agentResult.case_task_closure_candidates)
            result_file_name = $agentResult.result_file_name
        }
        if (Test-Path -LiteralPath $snapshotPath -PathType Leaf) {
            $existingRevision = Get-Content -LiteralPath $snapshotPath -Raw -Encoding utf8 -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
            if ([string]$existingRevision.segment_id -cne [string]$segmentId -or
                [string]$existingRevision.audio_sha256 -cne $audioHash -or
                [int64]$existingRevision.transcript_revision -ne $handoffRevision -or
                [string]$existingRevision.transcript_id -cne [string]$agentResult.transcript_id -or
                [string]$existingRevision.analysis_source -cne 'agent_session_result') {
                throw "不可變分析 revision snapshot 已存在但內容識別不符：$snapshotPath"
            }
            Assert-AgentSessionPayload `
                -SegmentId ([string]$segmentId) `
                -AudioSha256 $audioHash `
                -SourceAudio $sourceMetadata `
                -ClaimedSourceAudio $existingRevision.source_audio `
                -Transcripts @($existingRevision.transcripts) `
                -ExtractedActions @($existingRevision.extracted_actions) `
                -StageSummary $existingRevision.stage_summary `
                -CaseProgress $existingRevision.case_progress `
                -CaseTaskContext $existingRevision.case_task_context `
                -CaseTaskClosureCandidates @($existingRevision.case_task_closure_candidates) `
                -TopicSlug ([string]$stateJson.topic_slug) | Out-Null
            foreach ($field in @('transcripts', 'extracted_actions', 'stage_summary', 'case_progress', 'case_task_context', 'case_task_closure_candidates')) {
                $savedJson = ConvertTo-Json -InputObject $existingRevision.$field -Depth 10 -Compress
                $expectedJson = ConvertTo-Json -InputObject $agentResult.$field -Depth 10 -Compress
                if ($savedJson -cne $expectedJson) {
                    throw "不可變分析 revision snapshot 與目前通過驗證的 Agent 結果不一致：$snapshotPath"
                }
            }
            $snapshot = $existingRevision
        } else {
            Write-JsonAtomically -Path $snapshotPath -Value $snapshot -Depth 10
        }

        $oldPending = @($stateJson.pending_items | Where-Object {
            [string]$_.source_segment_id -ceq [string]$segmentId -and
            [string]$_.analysis_source -ceq 'agent_session_result' -and
            [string]$_.id -notin @($stateJson.superseded_agent_candidate_ids)
        })
        foreach ($oldItem in $oldPending) {
            $stateJson.superseded_agent_candidate_ids += [string]$oldItem.id
        }
        if ($oldPending.Count -gt 0) {
            $stateJson.superseded_agent_candidate_ids = @($stateJson.superseded_agent_candidate_ids | Select-Object -Unique)
        }

        foreach ($action in @($snapshot.extracted_actions)) {
            if ([string]$action.type -cne 'PENDING') { continue }
            $actionId = "AI-$segmentId-r$handoffRevision-$($action.id_hint)"
            if (@($stateJson.pending_items | Where-Object { [string]$_.id -ceq $actionId }).Count -gt 0) { continue }
            $stateJson.pending_items += @{
                id = $actionId
                title = [string]$action.title
                owner = if ($action.owner) { [string]$action.owner } else { '未定' }
                due = if ($action.due) { [string]$action.due } else { '未定' }
                status = 'pending'
                issue_reasons = @($action.issue_reasons)
                prompt = [string]$action.prompt
                source_segment_id = [string]$segmentId
                source_transcript_id = [string]$action.source_transcript_id
                source_time = [string]$action.source_time
                source_speaker_id = [string]$action.source_speaker_id
                source_quote = [string]$action.source_quote
                analysis_source = [string]$snapshot.analysis_source
                analysis_revision = $handoffRevision
            }
        }

        $snapshotHash = (Get-FileHash -LiteralPath $snapshotPath -Algorithm SHA256).Hash.ToLowerInvariant()
        $stateJson.analysis_revisions += @{
            segment_id = [string]$segmentId
            transcript_id = [string]$agentResult.transcript_id
            transcript_revision = $handoffRevision
            snapshot_file = "segments/$segmentId.r$handoffRevision.json"
            snapshot_sha256 = $snapshotHash
            superseded_candidate_ids = @($oldPending | ForEach-Object { [string]$_.id })
            processed_at = (Get-Date).ToString('o')
        }
        $stateJson.version = [int]$stateJson.version + 1
        Write-JsonAtomically -Path (Join-Path $sessionRoot 'session_state.json') -Value $stateJson -Depth 12
        Write-Host "  [↻] 已保存 transcript r$handoffRevision 的不可變分析版本：$segmentId" -ForegroundColor Cyan
    }
}

function Process-SessionInboxUnlocked {
    param([string]$targetSessionDir)

    $inboxDir = Join-Path $targetSessionDir "audio\inbox"
    $processedDir = Join-Path $targetSessionDir "audio\processed"
    $segmentsDir = Join-Path $targetSessionDir "segments"
    $stateFile = Join-Path $targetSessionDir "session_state.json"
    $dashboardDataFile = Join-Path $targetSessionDir "dashboard_data.js"
    $conflictDir = Join-Path $targetSessionDir "_conflicts"

    if (-not (Test-Path $inboxDir)) { return }

    # 重新讀取最新的狀態真值 (Human-in-the-Loop Precedence)
    if (-not (Test-Path $stateFile)) {
        Write-Error "找不到狀態真值檔案: $stateFile"
        return
    }
    $stateJson = Get-Content -LiteralPath $stateFile -Raw -Encoding utf8 | ConvertFrom-Json
    $pmState = Get-EffectivePmState -SessionDirectory $targetSessionDir -LegacyState $stateJson
    if ($pmState.status -eq 'archived') {
        Write-Host "場次已封存，略過 Worker 處理: $targetSessionDir" -ForegroundColor Yellow
        return
    }

    # 封存場次已在上方返回；非封存場次才可整理或搬動 inbox 檔案。
    # 1. 隔離衝突副本
    $conflicts = Get-ChildItem -Path $inboxDir -File | Where-Object { $_.Name -match '(\(\d+\)|conflict|\.tmp)' }
    foreach ($c in $conflicts) {
        $dest = Join-Path $conflictDir ($c.Name + "_" + [guid]::NewGuid().ToString('N'))
        New-Item -ItemType Directory -Path $conflictDir -Force | Out-Null
        Move-Item -LiteralPath $c.FullName -Destination $dest
        Write-Host "  [!] 衝突副本已隔離: $($c.Name)" -ForegroundColor Yellow
    }

    # 2. 獲取待處理音檔
    $audioFiles = Get-ChildItem -Path $inboxDir -File | Where-Object { $_.Extension -match '\.(webm|wav|mp3|m4a|ogg)$' } | Sort-Object Name

    # 確保資料結構完整
    if (-not $stateJson.processed_files) { $stateJson.processed_files = @() }

    $topicDir = Split-Path (Split-Path $targetSessionDir -Parent) -Parent
    $speakersFile = Join-Path $topicDir "speakers_directory.json"
    $speakersJson = @{ speakers = @() }
    if (Test-Path $speakersFile) {
        $speakersJson = Get-Content -LiteralPath $speakersFile -Raw -Encoding utf8 | ConvertFrom-Json
    }

    Update-PublishedTranscriptRevisions -targetSessionDir $targetSessionDir -stateJson $stateJson

    if ($audioFiles.Count -eq 0) {
        # 也重建發布快照，修復前一次在狀態提交後、看板發布前中斷的情況。
        Publish-DashboardData -targetSessionDir $targetSessionDir -stateJson $stateJson -speakersJson $speakersJson
        return
    }

    Write-Host ">>> 偵測到 $($audioFiles.Count) 個 inbox 音檔，檢查新處理與中斷恢復..." -ForegroundColor Cyan

    $deferredAgentResults = [System.Collections.Generic.List[string]]::new()
    foreach ($audio in $audioFiles) {
        $baseName = [System.IO.Path]::GetFileNameWithoutExtension($audio.Name)
        $seqId = $baseName
        $audioHash = (Get-FileHash -LiteralPath $audio.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
        $existingRecord = @($stateJson.processed_files | Where-Object { $_.file_name -eq $audio.Name } | Select-Object -Last 1)
        $processedDest = Join-Path $processedDir $audio.Name
        $recordForSource = if ($existingRecord.Count -gt 0) { $existingRecord[0] } else { $null }
        $sourceMetadata = Read-AudioSourceManifest `
            -InboxDirectory $inboxDir `
            -ProcessedDirectory $processedDir `
            -AudioFileName $audio.Name `
            -SegmentId $seqId `
            -ProcessedRecord $recordForSource
        $segmentSnapshotPath = Join-Path $segmentsDir "$seqId.json"
        $existingSegment = $null

        if ($existingRecord.Count -gt 0) {
            $recordedHash = [string]$existingRecord[0].file_sha256
            if (-not $recordedHash -or $recordedHash -ne $audioHash) {
                $conflictName = "$($audio.Name)_unverified_$([guid]::NewGuid().ToString('N'))"
                New-Item -ItemType Directory -Path $conflictDir -Force | Out-Null
                Move-Item -LiteralPath $audio.FullName -Destination (Join-Path $conflictDir $conflictName)
                $sourceManifestPath = Join-Path $inboxDir "$($audio.Name).source.json"
                if (Test-Path -LiteralPath $sourceManifestPath -PathType Leaf) {
                    Move-Item -LiteralPath $sourceManifestPath -Destination (Join-Path $conflictDir "$conflictName.source.json")
                }
                Write-Warning "已有同名處理記錄但無法確認音檔雜湊，已隔離副本：$($audio.Name)"
                continue
            }
        }

        if (Test-Path -LiteralPath $segmentSnapshotPath -PathType Leaf) {
            try {
                $recordForSnapshot = if ($existingRecord.Count -gt 0) { $existingRecord[0] } else { $null }
                $existingSegment = Read-VerifiedSegmentSnapshot `
                    -Path $segmentSnapshotPath `
                    -ExpectedSegmentId $seqId `
                    -ExpectedAudioHash $audioHash `
                    -TopicSlug $Topic `
                    -ProcessedRecord $recordForSnapshot
                $snapshotHasSource = $null -ne $existingSegment.source_audio
                if ($snapshotHasSource -ne ($null -ne $sourceMetadata)) {
                    throw '既有 snapshot 與來源 sidecar 的存在狀態不一致'
                }
                if ($sourceMetadata -and (
                    [string]$existingSegment.source_audio.source_sha256 -cne [string]$sourceMetadata.source_sha256 -or
                    [int64]$existingSegment.source_audio.source_start_ms -ne [int64]$sourceMetadata.source_start_ms -or
                    [int64]$existingSegment.source_audio.source_end_ms -ne [int64]$sourceMetadata.source_end_ms)) {
                    throw '既有 snapshot 與來源 sidecar 的錄音身分／時間範圍不一致'
                }
            } catch {
                throw "既有 segment snapshot 無法驗證；保留 inbox 音檔且不提交處理狀態：$($audio.Name)；$($_.Exception.Message)"
            }
        } elseif ($existingRecord.Count -gt 0) {
            Write-Warning "已有 Worker 處理記錄但缺少 segment snapshot，保留 inbox 音檔且不提交狀態：$($audio.Name)"
            continue
        }

        if ($existingRecord.Count -gt 0) {
            $recordedHash = [string]$existingRecord[0].file_sha256
            if ($recordedHash -and $recordedHash -eq $audioHash) {
                if (Test-Path -LiteralPath $processedDest) {
                    $processedHash = (Get-FileHash -LiteralPath $processedDest -Algorithm SHA256).Hash.ToLowerInvariant()
                    if ($processedHash -ne $audioHash) {
                        $conflictName = "$($audio.Name)_$([guid]::NewGuid().ToString('N'))"
                        New-Item -ItemType Directory -Path $conflictDir -Force | Out-Null
                        Move-Item -LiteralPath $audio.FullName -Destination (Join-Path $conflictDir $conflictName)
                        $sourceManifestPath = Join-Path $inboxDir "$($audio.Name).source.json"
                        if (Test-Path -LiteralPath $sourceManifestPath -PathType Leaf) {
                            Move-Item -LiteralPath $sourceManifestPath -Destination (Join-Path $conflictDir "$conflictName.source.json")
                        }
                        Write-Warning "處理記錄與 processed 同名檔雜湊不同，已隔離 inbox 副本：$($audio.Name)"
                    } else {
                        $conflictName = "$($audio.Name)_duplicate_$([guid]::NewGuid().ToString('N'))"
                        New-Item -ItemType Directory -Path $conflictDir -Force | Out-Null
                        Move-Item -LiteralPath $audio.FullName -Destination (Join-Path $conflictDir $conflictName)
                        $sourceManifestPath = Join-Path $inboxDir "$($audio.Name).source.json"
                        if (Test-Path -LiteralPath $sourceManifestPath -PathType Leaf) {
                            Move-Item -LiteralPath $sourceManifestPath -Destination (Join-Path $conflictDir "$conflictName.source.json")
                        }
                        Write-Warning "已處理音檔再次出現在 inbox；保留重複副本於 _conflicts：$($audio.Name)"
                    }
                } else {
                    Move-AudioAndSourceManifestToProcessed `
                        -AudioPath $audio.FullName `
                        -ProcessedAudioPath $processedDest `
                        -InboxDirectory $inboxDir `
                        -ProcessedDirectory $processedDir
                    Write-Host "  [↻] 已完成處理，恢復歸檔: $($audio.Name)" -ForegroundColor Yellow
                }
            } else {
                $conflictName = "$($audio.Name)_unverified_$([guid]::NewGuid().ToString('N'))"
                New-Item -ItemType Directory -Path $conflictDir -Force | Out-Null
                Move-Item -LiteralPath $audio.FullName -Destination (Join-Path $conflictDir $conflictName)
                Write-Warning "已有同名處理記錄但無法確認音檔雜湊，已隔離副本：$($audio.Name)"
            }
            continue
        }

        if (Test-Path -LiteralPath $processedDest) {
            $conflictName = "$($audio.Name)_untracked_$([guid]::NewGuid().ToString('N'))"
            New-Item -ItemType Directory -Path $conflictDir -Force | Out-Null
            Move-Item -LiteralPath $audio.FullName -Destination (Join-Path $conflictDir $conflictName)
            Write-Warning "processed 已存在同名但無 Worker 處理記錄；已隔離 inbox 副本：$($audio.Name)"
            continue
        }

        Write-Host "  [+] 處理分段: $($audio.Name)" -ForegroundColor Green

        # 產出該段之分析快照 (segments/seg_xxx.json)
        if ($existingSegment) {
            $segmentData = $existingSegment
            } else {
                if (-not $MockAgentFixtureDirectory -and -not $AgentResultDirectory) {
                    throw "尚未設定可用的分析 adapter；真實 agent 音訊 adapter 尚未實作。音檔保留在 inbox：$($audio.FullName)"
                }

                if ($AgentResultDirectory) {
                    try {
                        $agentResult = Read-AgentSessionResult `
                            -AudioPath $audio.FullName `
                            -ResultDirectory $AgentResultDirectory `
                            -SegmentId $seqId `
                        -SessionId ([string]$stateJson.session_id) `
                        -TopicSlug ([string]$stateJson.topic_slug) `
                            -SourceAudio $sourceMetadata `
                            -TranscriptHandoffDirectory (Join-Path $targetSessionDir 'transcript_handoff')
                    } catch [System.IO.InvalidDataException] {
                        $deferredAgentResults.Add($audio.Name)
                        Write-Warning "Agent result 尚未就緒或未通過驗證，分段延後處理並保留於 inbox：$($audio.Name)；$($_.Exception.Message)"
                        continue
                    }
                } else {
                    $agentResult = Read-MockAgentResponse -AudioPath $audio.FullName -FixtureDirectory $MockAgentFixtureDirectory -SegmentId $seqId
                }
                $segmentData = @{
                    segment_id = $seqId
                    audio_file = "audio/processed/$($audio.Name)"
                    audio_sha256 = $audioHash
                    created_at = (Get-Date).ToString("o")
                    source_audio = $sourceMetadata
                    analysis_source = $agentResult.analysis_source
                    analysis_schema_version = $agentResult.analysis_schema_version
                    transcripts = @($agentResult.transcripts)
                    stage_summary = $agentResult.stage_summary
                    case_progress = $agentResult.case_progress
                    extracted_actions = @($agentResult.extracted_actions)
                    case_task_context = $agentResult.case_task_context
                    case_task_closure_candidates = @($agentResult.case_task_closure_candidates)
                }
                if ($agentResult.transcript_id) { $segmentData.transcript_id = $agentResult.transcript_id }
                if ($agentResult.transcript_revision) { $segmentData.transcript_revision = $agentResult.transcript_revision }
                if ($agentResult.fixture_id) { $segmentData.fixture_id = $agentResult.fixture_id }
                if ($agentResult.result_file_name) { $segmentData.result_file_name = $agentResult.result_file_name }

                Write-JsonAtomically -Path $segmentSnapshotPath -Value $segmentData -Depth 8
            }

        # 從不可變快照恢復待確認 action，避免快照提交後中斷時重複呼叫分析器。
        if ([string]$segmentData.analysis_source -in @('mock_agent_fixture', 'agent_session_result')) {
            if ($null -eq $stateJson.PSObject.Properties['pending_items']) {
                Add-Member -InputObject $stateJson -MemberType NoteProperty -Name pending_items -Value @()
            }
            foreach ($action in @($segmentData.extracted_actions)) {
                if ([string]$action.type -ne 'PENDING') { continue }
                $actionId = "AI-$seqId-$($action.id_hint)"
                $alreadySaved = @($stateJson.pending_items | Where-Object { [string]$_.id -eq $actionId }).Count -gt 0
                if ($alreadySaved) { continue }

                $stateJson.pending_items += @{
                    id = $actionId
                    title = [string]$action.title
                    owner = if ($action.owner) { [string]$action.owner } else { '未定' }
                    due = if ($action.due) { [string]$action.due } else { '未定' }
                    status = 'pending'
                    issue_reasons = @($action.issue_reasons)
                    prompt = [string]$action.prompt
                    source_segment_id = $seqId
                    source_transcript_id = [string]$action.source_transcript_id
                    source_time = [string]$action.source_time
                    source_speaker_id = [string]$action.source_speaker_id
                    source_quote = [string]$action.source_quote
                    analysis_source = [string]$segmentData.analysis_source
                    analysis_revision = if ($segmentData.transcript_revision) { [int64]$segmentData.transcript_revision } else { $null }
                }
            }
        }

        $snapshotHash = (Get-FileHash -LiteralPath $segmentSnapshotPath -Algorithm SHA256).Hash.ToLowerInvariant()

        if ($segmentData.transcript_id -and $segmentData.transcript_revision) {
            if ($null -eq $stateJson.PSObject.Properties['analysis_revisions']) {
                Add-Member -InputObject $stateJson -MemberType NoteProperty -Name analysis_revisions -Value @()
            }
            $knownAnalysis = @($stateJson.analysis_revisions | Where-Object {
                [string]$_.segment_id -ceq [string]$seqId -and [int64]$_.transcript_revision -eq [int64]$segmentData.transcript_revision
            })
            if ($knownAnalysis.Count -eq 0) {
                $stateJson.analysis_revisions += @{
                    segment_id = [string]$seqId
                    transcript_id = [string]$segmentData.transcript_id
                    transcript_revision = [int64]$segmentData.transcript_revision
                    snapshot_file = "segments/$seqId.json"
                    snapshot_sha256 = $snapshotHash
                    superseded_candidate_ids = @()
                    processed_at = (Get-Date).ToString('o')
                }
            }
        }

        # 先持久化處理記錄，再歸檔音檔。崩潰後可依雜湊安全恢復 Move。
        $stateJson.version = [int]$stateJson.version + 1
        $processedRecord = @{
            file_name = $audio.Name
            file_sha256 = $audioHash
            snapshot_sha256 = $snapshotHash
            processed_at = (Get-Date).ToString("o")
            segment_id = $seqId
            analysis_source = [string]$segmentData.analysis_source
        }
        if ($sourceMetadata) {
            $processedRecord.source_file_name = $sourceMetadata.source_file_name
            $processedRecord.source_sha256 = $sourceMetadata.source_sha256
            $processedRecord.source_start_ms = $sourceMetadata.source_start_ms
            $processedRecord.source_end_ms = $sourceMetadata.source_end_ms
            $processedRecord.source_duration_ms = $sourceMetadata.source_duration_ms
        }
        $stateJson.processed_files += $processedRecord
        Write-JsonAtomically -Path $stateFile -Value $stateJson -Depth 8

        # 將已記錄且可驗證的音檔移入 processed/；不覆蓋同名檔案。
        Move-AudioAndSourceManifestToProcessed `
            -AudioPath $audio.FullName `
            -ProcessedAudioPath $processedDest `
            -InboxDirectory $inboxDir `
            -ProcessedDirectory $processedDir
    }

    # 原子發布更新 dashboard_data.js
    Publish-DashboardData -targetSessionDir $targetSessionDir -stateJson $stateJson -speakersJson $speakersJson

    if ($deferredAgentResults.Count -gt 0) {
        $deferredList = $deferredAgentResults -join ', '
        Write-Warning "本輪部分完成：dashboard_data.js 已發布已驗證分段（version $($stateJson.version)）；$($deferredAgentResults.Count) 段仍在 inbox 等待有效 Agent result：$deferredList"
    } else {
        Write-Host ">>> 分析發布完成！dashboard_data.js 已更新至 v$($stateJson.version)" -ForegroundColor Green
    }
}

function Process-SessionInbox {
    param([string]$targetSessionDir)

    if (-not (Test-Path -LiteralPath $targetSessionDir -PathType Container)) { return }
    $lockPath = Join-Path $targetSessionDir ".worker.lock"
    $lockStream = $null
    try {
        $lockStream = [System.IO.File]::Open(
            $lockPath,
            [System.IO.FileMode]::OpenOrCreate,
            [System.IO.FileAccess]::ReadWrite,
            [System.IO.FileShare]::None
        )
    } catch [System.IO.IOException] {
        Write-Host "另一個 Worker 正在處理此場次，略過本輪：$targetSessionDir" -ForegroundColor Yellow
        return
    }

    try {
        Process-SessionInboxUnlocked -targetSessionDir $targetSessionDir
    } finally {
        if ($lockStream) { $lockStream.Dispose() }
    }
}

function Publish-DashboardData {
    param($targetSessionDir, $stateJson, $speakersJson)

    $dashboardDataFile = Join-Path $targetSessionDir "dashboard_data.js"
    $tmpFile = Join-Path $targetSessionDir "dashboard_data.js.tmp"
    $segmentsDir = Join-Path $targetSessionDir "segments"

    # 聚合所有 segments 的即時逐字稿
    $allTranscripts = @()
    $caseProgressUpdates = @()
    $caseTaskClosureUpdates = @()
    if (Test-Path $segmentsDir) {
        $latestRevisionBySegment = @{}
        foreach ($analysis in @($stateJson.analysis_revisions | Sort-Object transcript_revision)) {
            if ($analysis.segment_id) { $latestRevisionBySegment[[string]$analysis.segment_id] = $analysis }
        }
        $segFiles = Get-ChildItem -Path $segmentsDir -Filter "*.json" | Sort-Object Name
        foreach ($sf in $segFiles) {
            try {
                $fileBase = [System.IO.Path]::GetFileNameWithoutExtension($sf.Name)
                $revisionSnapshot = $false
                if ($fileBase -match '^(?<segment>.+)\.r(?<revision>[1-9][0-9]*)$') {
                    $segmentId = [string]$Matches.segment
                    $revisionSnapshot = $true
                } else {
                    $segmentId = $fileBase
                }
                $latestRevision = $latestRevisionBySegment[$segmentId]
                if ($latestRevision) {
                    $expectedLatestFile = [System.IO.Path]::GetFileName([string]$latestRevision.snapshot_file)
                    if ($sf.Name -cne $expectedLatestFile) { continue }
                } elseif ($revisionSnapshot) {
                    continue
                }
                $processedRecord = @($stateJson.processed_files | Where-Object { [string]$_.segment_id -eq $segmentId } | Select-Object -Last 1)
                if ($processedRecord.Count -gt 0) {
                    $recordForSnapshot = $processedRecord[0]
                    if ($latestRevision) {
                        $recordForSnapshot = @{ file_sha256 = [string]$processedRecord[0].file_sha256 }
                        if ($processedRecord[0].PSObject.Properties['source_sha256']) {
                            $recordForSnapshot.source_sha256 = $processedRecord[0].source_sha256
                            $recordForSnapshot.source_file_name = $processedRecord[0].source_file_name
                            $recordForSnapshot.source_start_ms = $processedRecord[0].source_start_ms
                            $recordForSnapshot.source_end_ms = $processedRecord[0].source_end_ms
                        }
                        $recordForSnapshot = [pscustomobject]$recordForSnapshot
                        $revisionHash = (Get-FileHash -LiteralPath $sf.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
                        if ($revisionHash -cne [string]$latestRevision.snapshot_sha256) {
                            throw "latest analysis revision snapshot SHA-256 不符：$($sf.Name)"
                        }
                    }
                    $sData = Read-VerifiedSegmentSnapshot `
                        -Path $sf.FullName `
                        -ExpectedSegmentId $segmentId `
                        -ExpectedAudioHash ([string]$processedRecord[0].file_sha256) `
                        -TopicSlug $Topic `
                        -ProcessedRecord $recordForSnapshot
                    if ($latestRevision -and (
                        [string]$sData.transcript_id -cne [string]$latestRevision.transcript_id -or
                        [int64]$sData.transcript_revision -ne [int64]$latestRevision.transcript_revision)) {
                        throw "analysis_revisions metadata 與最新 snapshot transcript ID/revision 不符：$($sf.Name)"
                    }
                } else {
                    $sData = Get-Content -LiteralPath $sf.FullName -Raw -Encoding utf8 | ConvertFrom-Json
                    if ($sData.PSObject.Properties['analysis_source']) {
                        throw "mock snapshot 缺少 Worker 處理記錄：$($sf.FullName)"
                    }
                }
                if ($sData.transcripts) {
                    foreach ($t in $sData.transcripts) {
                        $allTranscripts += $t
                    }
                }
                if ($sData.case_progress -and $sData.transcript_id -and $sData.transcript_revision) {
                    $caseProgressUpdates += [pscustomobject]@{
                        output_id = "$($sData.segment_id):$($sData.transcript_id):r$($sData.transcript_revision)"
                        session_id = [string]$stateJson.session_id
                        segment_id = [string]$sData.segment_id
                        transcript_id = [string]$sData.transcript_id
                        transcript_revision = [int64]$sData.transcript_revision
                        summary = [string]$sData.case_progress.summary
                        bullets = @($sData.case_progress.bullets)
                        generated_at = [string]$sData.created_at
                    }
                }
                if ($sData.case_task_context -and $sData.transcript_id -and $sData.transcript_revision) {
                    $caseTaskClosureUpdates += [pscustomobject]@{
                        output_id = "$($sData.segment_id):$($sData.transcript_id):r$($sData.transcript_revision)"
                        session_id = [string]$stateJson.session_id
                        segment_id = [string]$sData.segment_id
                        transcript_id = [string]$sData.transcript_id
                        transcript_revision = [int64]$sData.transcript_revision
                        case_task_context = $sData.case_task_context
                        candidates = @($sData.case_task_closure_candidates)
                        generated_at = [string]$sData.created_at
                    }
                }
            } catch {
                Write-Warning "略過無法驗證的 segment snapshot：$($sf.Name)；$($_.Exception.Message)"
            }
        }
    }

    if ($allTranscripts.Count -eq 0) {
        $allTranscripts += @{
            time = (Get-Date).ToString("HH:mm")
            speaker = "系統"
            text = "會議音訊接收監聽中..."
            tags = @("待命中")
        }
    }

    # 於發布前重讀 PM 側資料和講者目錄，避免使用處理開始時的過期快照。
    $topicDirectory = Split-Path (Split-Path $targetSessionDir -Parent) -Parent
    $latestSpeakersPath = Join-Path $topicDirectory "speakers_directory.json"
    if (Test-Path -LiteralPath $latestSpeakersPath) {
        $speakersJson = Get-Content -LiteralPath $latestSpeakersPath -Raw -Encoding utf8 | ConvertFrom-Json
    }
    $pmState = Get-EffectivePmState -SessionDirectory $targetSessionDir -LegacyState $stateJson
    $sessionData = Merge-SessionSnapshot -WorkerState $stateJson -PmState $pmState -SpeakersState $speakersJson -LiveTranscripts $allTranscripts -CaseProgressUpdates $caseProgressUpdates -CaseTaskClosureUpdates $caseTaskClosureUpdates

    $jsonStr = $sessionData | ConvertTo-Json -Depth 8
    $jsContent = "/** 自動發布 (v$($stateJson.version)) */`nwindow.__SESSION_DATA = $jsonStr;`n"

    [System.IO.File]::WriteAllText($tmpFile, $jsContent, [System.Text.Encoding]::UTF8)
    Move-Item -LiteralPath $tmpFile -Destination $dashboardDataFile -Force
}

# 進入主輪詢或單次執行
$targetSession = Get-WorkspaceContainedPath -WorkspaceRoot $WorkspaceRoot -Segments @('topics', $Topic, 'sessions', $SessionId)

if ($Loop) {
    Write-Host "=== Antigravity Agent Pipeline 啟動監聽模式 (每 $PollIntervalSec 秒輪詢) ===" -ForegroundColor Cyan
    Write-Host "監聽目標: $targetSession" -ForegroundColor Gray
    Write-Host "按 Ctrl+C 可停止監聽`n" -ForegroundColor DarkGray
    while ($true) {
        Process-SessionInbox -targetSessionDir $targetSession
        Start-Sleep -Seconds $PollIntervalSec
    }
} else {
    Write-Host "=== Antigravity Agent Pipeline 執行單次分析週期 ===" -ForegroundColor Cyan
    Process-SessionInbox -targetSessionDir $targetSession
}
