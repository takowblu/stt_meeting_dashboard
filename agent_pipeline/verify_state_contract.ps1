[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'state_contract.psm1') -Force

$tempRoot = (Resolve-Path -LiteralPath $env:TEMP).Path
$runRoot = [System.IO.Path]::GetFullPath((Join-Path $tempRoot "issue-005-$([guid]::NewGuid().ToString('N'))"))
$expectedPrefix = $tempRoot.TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar
if (-not $runRoot.StartsWith($expectedPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "驗證副本超出 TEMP 目錄，停止執行：$runRoot"
}

$workspaceRoot = Join-Path $runRoot 'Antigravity_Meetings'
$topicDirectory = Join-Path $workspaceRoot 'topics\synthetic-topic'
$sessionDirectory = Join-Path $topicDirectory 'sessions\synthetic-session'
$inboxDirectory = Join-Path $sessionDirectory 'audio\inbox'
$processedDirectory = Join-Path $sessionDirectory 'audio\processed'
$segmentsDirectory = Join-Path $sessionDirectory 'segments'
New-Item -ItemType Directory -Path $inboxDirectory, $processedDirectory, $segmentsDirectory -Force | Out-Null

try {
    $legacyState = [pscustomobject]@{
        session_id = 'synthetic-session'
        topic_slug = 'synthetic-topic'
        title = '合成交錯更新驗證'
        status = 'active'
        version = 7
        processed_files = @([pscustomobject]@{ file_name = 'seg_001.webm'; segment_id = 'seg_001' })
        pending_items = @([pscustomobject]@{ id = 'PEND-01'; title = '舊待確認項目' })
        confirmed_items = @()
        pm_locked_speakers = [pscustomobject]@{ SPK_01 = '舊姓名' }
    }
    $statePath = Join-Path $sessionDirectory 'session_state.json'
    Write-JsonAtomically -Path $statePath -Value $legacyState -Depth 8

    # Worker 已讀取舊快照；在 Worker 寫回前，PM 另寫自己的檔案。
    $workerSnapshot = Get-Content -LiteralPath $statePath -Raw -Encoding utf8 | ConvertFrom-Json
    $pmState = [pscustomobject]@{
        schema_version = 1
        revision = 1
        session_id = 'synthetic-session'
        topic_slug = 'synthetic-topic'
        status = 'active'
        archived_at = $null
        pending_items = @()
        confirmed_items = @([pscustomobject]@{ id = 'CONF-01'; source_pending_id = 'PEND-01'; title = 'PM 已確認項目' })
        formal_risks = @([pscustomobject]@{ id = 'RISK-01'; title = '合成正式風險'; status = 'active'; source_prompt_id = 'PROMPT-01' })
        escalations = @([pscustomobject]@{ id = 'ESC-01'; title = '合成待升級'; status = 'pending'; source_type = 'pending_item'; source_id = 'PEND-01' })
        pm_audit_history = @([pscustomobject]@{ id = 'AUDIT-01'; action = 'risk_promoted'; record_type = 'risk_prompt'; source_id = 'PROMPT-01'; actor = '合成 PM' })
        speakers = @([pscustomobject]@{ id = 'SPK_01'; name = '新姓名'; role = '主持人'; locked = $true })
        locked_speakers = [pscustomobject]@{ SPK_01 = '新姓名' }
    }
    Write-JsonAtomically -Path (Join-Path $sessionDirectory 'pm_state.json') -Value $pmState -Depth 8
    Write-JsonAtomically -Path (Join-Path $topicDirectory 'speakers_directory.json') -Value ([pscustomobject]@{
        speakers = @([pscustomobject]@{ id = 'SPK_01'; name = '舊姓名'; role = '主持人'; locked = $false })
    }) -Depth 8

    # Worker 更新舊快照並只寫 session_state.json。
    $workerSnapshot.version = 8
    $workerSnapshot.processed_files += [pscustomobject]@{ file_name = 'seg_002.webm'; segment_id = 'seg_002' }
    Write-JsonAtomically -Path $statePath -Value $workerSnapshot -Depth 8

    $stateAfterWorker = Get-Content -LiteralPath $statePath -Raw -Encoding utf8 | ConvertFrom-Json
    if (@($stateAfterWorker.processed_files).Count -ne 2) { throw 'Worker 處理記錄遺失或未追加。' }

    $effectivePmState = Get-EffectivePmState -SessionDirectory $sessionDirectory -LegacyState $stateAfterWorker
    $speakerState = [pscustomobject]@{ speakers = @([pscustomobject]@{ id = 'SPK_01'; name = '舊姓名'; role = '主持人'; locked = $false }) }
    $transcripts = @([pscustomobject]@{ time = '09:00'; speaker = '舊姓名'; speaker_id = 'SPK_01'; text = '合成發言'; tags = @() })
    $published = Merge-SessionSnapshot -WorkerState $stateAfterWorker -PmState $effectivePmState -SpeakersState $speakerState -LiveTranscripts $transcripts

    if (@($published.pending_items).Count -ne 0) { throw '已確認事項仍被發布為待確認。' }
    if (@($published.confirmed_items).Count -ne 1) { throw 'PM 確認內容未進入發布快照。' }
    if ($published.formal_risks[0].id -ne 'RISK-01' -or $published.escalations[0].id -ne 'ESC-01' -or $published.pm_audit_history[0].id -ne 'AUDIT-01') {
        throw 'PM 正式風險、待升級或決策歷程未由 PM 側檔合併發布。'
    }
    if ($stateAfterWorker.PSObject.Properties.Name -contains 'formal_risks' -or
        $stateAfterWorker.PSObject.Properties.Name -contains 'escalations' -or
        $stateAfterWorker.PSObject.Properties.Name -contains 'pm_audit_history') {
        throw 'Worker 越權將 PM 專有風險／升級／稽核欄位寫入 session_state.json。'
    }
    if ($published.speakers[0].name -ne '新姓名' -or -not $published.speakers[0].locked) { throw 'PM 鎖定的講者姓名未保留。' }
    if ($published.live_transcripts[0].speaker -ne '新姓名') { throw '逐字稿未使用最新鎖定講者姓名。' }
    if ($published.key_summaries[0].bullets[0] -notmatch '2 個錄音分段') { throw '發布摘要未包含 Worker 最新處理數量。' }

    $categorizedPmState = [pscustomobject]@{
        pending_items = @([pscustomobject]@{ id = 'PEND-CAT'; title = 'PM 已分類'; pm_category = 'decision'; pm_category_history = @([pscustomobject]@{ category = 'decision'; actor = '合成 PM' }) })
        confirmed_items = @(); formal_risks = @(); escalations = @(); pm_audit_history = @(); speakers = @(); locked_speakers = @{}
        status = 'active'; revision = 2
    }
    $categoryWorkerState = $stateAfterWorker | ConvertTo-Json -Depth 8 | ConvertFrom-Json
    $categoryPublished = Merge-SessionSnapshot -WorkerState $categoryWorkerState -PmState $categorizedPmState -SpeakersState $speakerState -LiveTranscripts @([pscustomobject]@{ time = '00:00'; speaker = 'Synthetic'; speaker_id = $null; text = 'category test'; tags = @() })
    $publishedCategorizedItem = @($categoryPublished.pending_items | Where-Object { $_.id -eq 'PEND-CAT' })[0]
    if (-not $publishedCategorizedItem -or $publishedCategorizedItem.pm_category -ne 'decision' -or $publishedCategorizedItem.pm_category_history[0].actor -ne '合成 PM') {
        throw 'PM 待確認分類或其歷程未透過 PM 側檔合併發布。'
    }
    $riskSourceWorkerState = $stateAfterWorker | ConvertTo-Json -Depth 8 | ConvertFrom-Json
    $riskSourceWorkerState.pending_items = @([pscustomobject]@{ id = 'PEND-RISK'; title = '待升格候選' })
    $riskSourcePmState = [pscustomobject]@{
        pending_items = @(); confirmed_items = @()
        formal_risks = @([pscustomobject]@{ id = 'RISK-FROM-PENDING'; title = '正式風險'; source_pending_id = 'PEND-RISK' })
        escalations = @(); pm_audit_history = @(); speakers = @(); locked_speakers = @{}; status = 'active'; revision = 3
    }
    $riskSourcePublished = Merge-SessionSnapshot -WorkerState $riskSourceWorkerState -PmState $riskSourcePmState -SpeakersState $speakerState -LiveTranscripts @([pscustomobject]@{ time = '00:00'; speaker = 'Synthetic'; speaker_id = $null; text = 'risk resolution test'; tags = @() })
    if (@($riskSourcePublished.pending_items).Count -ne 0 -or $riskSourcePublished.formal_risks[0].source_pending_id -ne 'PEND-RISK') {
        throw '正式風險來源待確認事項仍被重複發布，或來源連結遺失。'
    }

    $legacyOnlyDirectory = Join-Path $runRoot 'legacy-session'
    New-Item -ItemType Directory -Path $legacyOnlyDirectory | Out-Null
    $legacyWithRiskLikeData = $stateAfterWorker | ConvertTo-Json -Depth 8 | ConvertFrom-Json
    $legacyWithRiskLikeData | Add-Member -NotePropertyName risk_prompts -NotePropertyValue @([pscustomobject]@{ id = 'PROMPT-LEGACY'; title = '舊 AI 風險提示' }) -Force
    $legacyWithRiskLikeData | Add-Member -NotePropertyName confirmed_items -NotePropertyValue @([pscustomobject]@{ id = 'CONF-LEGACY'; title = '舊已確認且像風險的文字'; type = 'risk' }) -Force
    $legacyFallback = Get-EffectivePmState -SessionDirectory $legacyOnlyDirectory -LegacyState $legacyWithRiskLikeData
    if (@($legacyFallback.pending_items).Count -ne 1 -or $legacyFallback.locked_speakers.SPK_01 -ne '舊姓名') {
        throw '舊場次缺少 pm_state.json 時的相容讀取失敗。'
    }
    if (@($legacyFallback.formal_risks).Count -ne 0 -or @($legacyFallback.escalations).Count -ne 0 -or @($legacyFallback.pm_audit_history).Count -ne 0) {
        throw 'Legacy fallback 不得從舊 risk_prompts 或 confirmed_items 推定 PM 正式風險／升級。'
    }

    $oldSidecarDirectory = Join-Path $runRoot 'old-pm-sidecar-session'
    New-Item -ItemType Directory -Path $oldSidecarDirectory | Out-Null
    $oldSidecarPath = Join-Path $oldSidecarDirectory 'pm_state.json'
    $oldPmSidecar = [pscustomobject]@{
        schema_version = 1
        revision = 4
        session_id = 'synthetic-session'
        topic_slug = 'synthetic-topic'
        status = 'active'
        pending_items = @()
        confirmed_items = @([pscustomobject]@{ id = 'CONF-OLD'; title = '舊 sidecar 中看似風險的事項'; type = 'risk' })
        speakers = @()
        locked_speakers = @{}
    }
    Write-JsonAtomically -Path $oldSidecarPath -Value $oldPmSidecar -Depth 8
    $oldSidecarHash = (Get-FileHash -LiteralPath $oldSidecarPath -Algorithm SHA256).Hash
    $normalizedOldPmState = Get-EffectivePmState -SessionDirectory $oldSidecarDirectory -LegacyState $stateAfterWorker
    if (@($normalizedOldPmState.formal_risks).Count -ne 0 -or @($normalizedOldPmState.escalations).Count -ne 0 -or @($normalizedOldPmState.pm_audit_history).Count -ne 0) {
        throw '舊但身分有效的 PM sidecar 未在記憶體中正規化為空集合。'
    }
    $oldSidecarPublished = Merge-SessionSnapshot -WorkerState $stateAfterWorker -PmState $normalizedOldPmState -SpeakersState $speakerState -LiveTranscripts @([pscustomobject]@{ time = '00:00:00'; speaker = 'Synthetic'; speaker_id = $null; text = 'old-sidecar contract'; tags = @() })
    if (@($oldSidecarPublished.formal_risks).Count -ne 0 -or @($oldSidecarPublished.escalations).Count -ne 0 -or @($oldSidecarPublished.pm_audit_history).Count -ne 0) {
        throw '舊 sidecar 合併發布未安全提供空風險／升級／歷程集合。'
    }
    if ((Get-FileHash -LiteralPath $oldSidecarPath -Algorithm SHA256).Hash -ne $oldSidecarHash) {
        throw '相容讀取舊 PM sidecar 時不應寫回或遷移原檔。'
    }

    [System.IO.File]::WriteAllBytes((Join-Path $inboxDirectory 'seg_003.webm'), [byte[]](1, 2, 3, 4))
    $mockFixtureDirectory = Join-Path $runRoot 'mock-agent-fixtures'
    New-Item -ItemType Directory -Path $mockFixtureDirectory -Force | Out-Null
    $mockAudioPath = Join-Path $inboxDirectory 'seg_003.webm'
    $mockAudioHash = (Get-FileHash -LiteralPath $mockAudioPath -Algorithm SHA256).Hash.ToLowerInvariant()
    [pscustomobject]@{
        schema_version = 1
        adapter = 'mock-agent-fixture'
        fixture_id = 'issue-005-state-contract-mock'
        segment_id = 'seg_003'
        audio_sha256 = $mockAudioHash
        transcripts = @([pscustomobject]@{
            id = 'transcript-003'
            time = '00:00:03'
            start_ms = 3000
            end_ms = 4000
            speaker_id = 'SPK_01'
            speaker = 'SPK_01'
            text = '合成逐字稿來源驗證'
            tags = @('mock', 'synthetic')
        })
        extracted_actions = @()
    } | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $mockFixtureDirectory 'seg_003.json') -Encoding utf8
    $lockPath = Join-Path $sessionDirectory '.worker.lock'
    $heldWorkerLock = [System.IO.File]::Open(
        $lockPath,
        [System.IO.FileMode]::OpenOrCreate,
        [System.IO.FileAccess]::ReadWrite,
        [System.IO.FileShare]::None
    )
    try {
        & (Join-Path $PSScriptRoot 'agent_worker.ps1') -WorkspaceRoot $workspaceRoot -Topic 'synthetic-topic' -SessionId 'synthetic-session'
        if (-not (Test-Path -LiteralPath (Join-Path $inboxDirectory 'seg_003.webm'))) {
            throw 'Worker 在同場次鎖已被持有時仍處理了 inbox 音檔。'
        }
    } finally {
        $heldWorkerLock.Dispose()
    }

    & (Join-Path $PSScriptRoot 'agent_worker.ps1') -WorkspaceRoot $workspaceRoot -Topic 'synthetic-topic' -SessionId 'synthetic-session' -MockAgentFixtureDirectory $mockFixtureDirectory
    if ($LASTEXITCODE -and $LASTEXITCODE -ne 0) { throw "Worker 執行失敗，exit code $LASTEXITCODE" }

    $stateAfterActualWorker = Get-Content -LiteralPath $statePath -Raw -Encoding utf8 | ConvertFrom-Json
    if (@($stateAfterActualWorker.processed_files).Count -ne 3) { throw '實際 Worker 沒有保留並追加 processed_files。' }
    $actualProcessedRecord = @($stateAfterActualWorker.processed_files | Where-Object { $_.file_name -eq 'seg_003.webm' })[0]
    $actualSegment = Get-Content -LiteralPath (Join-Path $segmentsDirectory 'seg_003.json') -Raw -Encoding utf8 | ConvertFrom-Json
    if ($actualProcessedRecord.file_sha256 -ne $actualSegment.audio_sha256) {
        throw 'Worker 處理記錄與不可變 segment snapshot 的音檔雜湊不一致。'
    }
    $publishedPath = Join-Path $sessionDirectory 'dashboard_data.js'
    $publishedJs = Get-Content -LiteralPath $publishedPath -Raw -Encoding utf8
    if ($publishedJs -notmatch '(?s)window\.__SESSION_DATA\s*=\s*(\{.*\});\s*$') { throw 'Worker 未原子發布可解析的 dashboard_data.js。' }
    $actualPublished = $Matches[1] | ConvertFrom-Json
    if (@($actualPublished.pending_items).Count -ne 0 -or @($actualPublished.confirmed_items).Count -ne 1) {
        throw '實際 Worker 發布時覆蓋了 PM 確認狀態。'
    }
    if ($actualPublished.live_transcripts[0].speaker -ne '新姓名') {
        throw '實際 Worker 發布未套用最新的 PM 鎖定講者姓名。'
    }

    $recoverySessionDirectory = Join-Path $topicDirectory 'sessions\synthetic-recovery-session'
    $recoveryInbox = Join-Path $recoverySessionDirectory 'audio\inbox'
    $recoveryProcessed = Join-Path $recoverySessionDirectory 'audio\processed'
    $recoverySegments = Join-Path $recoverySessionDirectory 'segments'
    New-Item -ItemType Directory -Path $recoveryInbox, $recoveryProcessed, $recoverySegments -Force | Out-Null
    $recoveryAudio = Join-Path $recoveryInbox 'seg_900.webm'
    [System.IO.File]::WriteAllBytes($recoveryAudio, [byte[]](9, 8, 7, 6))
    $recoveryHash = (Get-FileHash -LiteralPath $recoveryAudio -Algorithm SHA256).Hash.ToLowerInvariant()
    Write-JsonAtomically -Path (Join-Path $recoverySessionDirectory 'session_state.json') -Value ([pscustomobject]@{
        schema_version = 2
        session_id = 'synthetic-recovery-session'
        topic_slug = 'synthetic-topic'
        title = '提交後歸檔中斷恢復'
        status = 'active'
        version = 6
        processed_files = @([pscustomobject]@{
            file_name = 'seg_900.webm'
            file_sha256 = $recoveryHash
            processed_at = '2026-11-24T00:00:00Z'
            segment_id = 'seg_900'
        })
    }) -Depth 8
    Write-JsonAtomically -Path (Join-Path $recoverySessionDirectory 'pm_state.json') -Value ([pscustomobject]@{
        schema_version = 1
        revision = 0
        session_id = 'synthetic-recovery-session'
        topic_slug = 'synthetic-topic'
        status = 'active'
        pending_items = @()
        confirmed_items = @()
        speakers = @()
        locked_speakers = @{}
    }) -Depth 8
    Write-JsonAtomically -Path (Join-Path $recoverySegments 'seg_900.json') -Value ([pscustomobject]@{
        segment_id = 'seg_900'
        audio_file = 'audio/processed/seg_900.webm'
        audio_sha256 = $recoveryHash
        created_at = '2026-11-24T00:00:00Z'
        transcripts = @([pscustomobject]@{ time = '00:00:01'; speaker = '合成講者'; speaker_id = $null; text = '不可重複分析的既有快照'; tags = @() })
        extracted_actions = @()
    }) -Depth 8

    & (Join-Path $PSScriptRoot 'agent_worker.ps1') -WorkspaceRoot $workspaceRoot -Topic 'synthetic-topic' -SessionId 'synthetic-recovery-session'
    if (-not (Test-Path -LiteralPath (Join-Path $recoveryProcessed 'seg_900.webm')) -or (Test-Path -LiteralPath $recoveryAudio)) {
        throw 'Worker 未依既有處理記錄與雜湊恢復音檔歸檔。'
    }
    $recoveredState = Get-Content -LiteralPath (Join-Path $recoverySessionDirectory 'session_state.json') -Raw -Encoding utf8 | ConvertFrom-Json
    $recoveredSegment = Get-Content -LiteralPath (Join-Path $recoverySegments 'seg_900.json') -Raw -Encoding utf8 | ConvertFrom-Json
    $expectedSnapshotTime = [datetime]::Parse('2026-11-24T00:00:00Z').ToUniversalTime()
    $actualSnapshotTime = ([datetime]$recoveredSegment.created_at).ToUniversalTime()
    if (@($recoveredState.processed_files).Count -ne 1 -or $actualSnapshotTime -ne $expectedSnapshotTime) {
        throw "歸檔恢復重複追加處理記錄或重寫既有 segment snapshot：count=$(@($recoveredState.processed_files).Count), created_at=$actualSnapshotTime"
    }
    Remove-Item -LiteralPath (Join-Path $recoverySessionDirectory 'dashboard_data.js') -Force
    & (Join-Path $PSScriptRoot 'agent_worker.ps1') -WorkspaceRoot $workspaceRoot -Topic 'synthetic-topic' -SessionId 'synthetic-recovery-session'
    if (-not (Test-Path -LiteralPath (Join-Path $recoverySessionDirectory 'dashboard_data.js'))) {
        throw '沒有 inbox 音檔時，Worker 未恢復缺失的 dashboard 發布快照。'
    }

    $manageSessionPath = Join-Path $PSScriptRoot '..\manage_session.ps1'
    & $manageSessionPath -Action New-Session -WorkspaceRoot $workspaceRoot -Topic 'synthetic-topic' -SessionId 'synthetic-new-session' -SessionTitle '新場次契約驗證'
    $newSessionDirectory = Join-Path $topicDirectory 'sessions\synthetic-new-session'
    $newWorkerState = Get-Content -LiteralPath (Join-Path $newSessionDirectory 'session_state.json') -Raw -Encoding utf8 | ConvertFrom-Json
    $newPmState = Get-Content -LiteralPath (Join-Path $newSessionDirectory 'pm_state.json') -Raw -Encoding utf8 | ConvertFrom-Json
    if ($newWorkerState.processed_files.Count -ne 0 -or $newPmState.status -ne 'active') {
        throw '新場次未建立分離的 Worker 與 PM 狀態檔。'
    }
    $incompleteDirectory = Join-Path $runRoot 'incomplete-v2-session'
    New-Item -ItemType Directory -Path $incompleteDirectory | Out-Null
    Write-JsonAtomically -Path (Join-Path $incompleteDirectory 'session_state.json') -Value $newWorkerState -Depth 8
    $missingPairRejected = $false
    try {
        Get-EffectivePmState -SessionDirectory $incompleteDirectory -LegacyState $newWorkerState | Out-Null
    } catch {
        $missingPairRejected = $_.Exception.Message -match 'requires its paired pm_state.json'
    }
    if (-not $missingPairRejected) { throw '缺少配對 PM 側檔的新格式場次未被拒絕。' }

    $newPmStatePath = Join-Path $newSessionDirectory 'pm_state.json'
    $newWorkerLockPath = Join-Path $newSessionDirectory '.worker.lock'
    $archiveCanary = Join-Path $newSessionDirectory 'audio\inbox\archive-canary.webm'
    [System.IO.File]::WriteAllBytes($archiveCanary, [byte[]](6, 2, 6, 4))
    $pmBytesBeforeBusyArchive = (Get-FileHash -LiteralPath $newPmStatePath -Algorithm SHA256).Hash
    $audioHashBeforeBusyArchive = (Get-FileHash -LiteralPath $archiveCanary -Algorithm SHA256).Hash
    $workerLock = [System.IO.File]::Open($newWorkerLockPath, [System.IO.FileMode]::OpenOrCreate, [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::None)
    try {
        $archiveRejected = $false
        try {
            & $manageSessionPath -Action Archive-Session -WorkspaceRoot $workspaceRoot -Topic 'synthetic-topic' -SessionId 'synthetic-new-session'
        } catch {
            $archiveRejected = $_.Exception.Message -match 'Worker 正在處理此場次'
            if (-not $archiveRejected) { throw }
        }
        if (-not $archiveRejected) { throw 'Worker 持鎖時 Archive-Session 未 fail closed。' }
        if ((Get-FileHash -LiteralPath $newPmStatePath -Algorithm SHA256).Hash -ne $pmBytesBeforeBusyArchive) {
            throw 'Worker 持鎖時 Archive-Session 仍修改了 pm_state.json。'
        }
        if ((Get-FileHash -LiteralPath $archiveCanary -Algorithm SHA256).Hash -ne $audioHashBeforeBusyArchive) {
            throw 'Worker 持鎖時 Archive-Session 仍修改了 inbox 音檔。'
        }
    } finally {
        $workerLock.Dispose()
    }

    # Archive also holds the shared lock, so a Worker cannot start during its state transition.
    $archiveLock = [System.IO.File]::Open($newWorkerLockPath, [System.IO.FileMode]::OpenOrCreate, [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::None)
    try {
        & (Join-Path $PSScriptRoot 'agent_worker.ps1') -WorkspaceRoot $workspaceRoot -Topic 'synthetic-topic' -SessionId 'synthetic-new-session'
        if (-not (Test-Path -LiteralPath $archiveCanary)) { throw 'Archive 持鎖期間 Worker 移動了 inbox 音檔。' }
    } finally {
        $archiveLock.Dispose()
    }

    & $manageSessionPath -Action Archive-Session -WorkspaceRoot $workspaceRoot -Topic 'synthetic-topic' -SessionId 'synthetic-new-session'
    $archivedPmState = Get-Content -LiteralPath $newPmStatePath -Raw -Encoding utf8 | ConvertFrom-Json
    if ($archivedPmState.status -ne 'archived') { throw '管理工具未將封存狀態寫入 pm_state.json。' }
    if ([int]$archivedPmState.revision -ne 1) { throw '成功封存沒有恰好增加一次 PM revision。' }
    if ((Get-FileHash -LiteralPath $archiveCanary -Algorithm SHA256).Hash -ne $audioHashBeforeBusyArchive) { throw '封存操作修改了 inbox canary。' }
    [System.IO.File]::WriteAllBytes((Join-Path $newSessionDirectory 'audio\inbox\seg_004.webm'), [byte[]](5, 6, 7, 8))
    [System.IO.File]::WriteAllBytes((Join-Path $newSessionDirectory 'audio\inbox\seg_004 (1).webm'), [byte[]](4, 3, 2, 1))
    & (Join-Path $PSScriptRoot 'agent_worker.ps1') -WorkspaceRoot $workspaceRoot -Topic 'synthetic-topic' -SessionId 'synthetic-new-session'
    if (-not (Test-Path -LiteralPath (Join-Path $newSessionDirectory 'audio\inbox\seg_004.webm')) -or
        -not (Test-Path -LiteralPath (Join-Path $newSessionDirectory 'audio\inbox\seg_004 (1).webm'))) {
        throw '已封存場次的普通或衝突音檔被 Worker 移出 inbox。'
    }
    $archivedConflictFiles = @(Get-ChildItem -LiteralPath (Join-Path $newSessionDirectory '_conflicts') -File -ErrorAction SilentlyContinue)
    if ($archivedConflictFiles.Count -gt 0) {
        throw '已封存場次的衝突音檔被 Worker 搬入 _conflicts。'
    }

    Write-Output 'PASS: Worker processed_files survives an interleaved PM update.'
    Write-Output 'PASS: PM confirmation removes the item from published pending items.'
    Write-Output 'PASS: PM locked speaker name survives Worker publication.'
    Write-Output 'PASS: legacy session state remains readable without automatic migration.'
    Write-Output 'PASS: actual Worker processing publishes the latest PM state and preserves prior processing records.'
    Write-Output 'PASS: per-session Worker lock prevents concurrent processing on the shared filesystem.'
    Write-Output 'PASS: Archive fails closed while Worker holds the shared lock; the PM sidecar and inbox remain byte-identical.'
    Write-Output 'PASS: Worker skips processing while the Archive lock is held; successful archive increments PM revision exactly once.'
    Write-Output 'PASS: Worker recovers archive and dashboard publication after an interrupted run without reprocessing snapshots.'
    Write-Output 'PASS: session management creates separate state files and archived sessions leave ordinary and conflict inbox files untouched.'
    Write-Output 'PASS: new-schema sessions fail closed when their paired PM state is missing.'
}
finally {
    $resolvedRun = [System.IO.Path]::GetFullPath($runRoot)
    if (-not $resolvedRun.StartsWith($expectedPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "清理目標超出 TEMP 目錄，拒絕刪除：$resolvedRun"
    }
    if (Test-Path -LiteralPath $resolvedRun) {
        Remove-Item -LiteralPath $resolvedRun -Recurse -Force
    }
}
