[CmdletBinding()]
param([switch]$KeepArtifacts)

$ErrorActionPreference = 'Stop'

$runRoot = Join-Path $env:TEMP ("issue003-synthetic-" + [guid]::NewGuid().ToString('N'))
$expectedPrefix = [System.IO.Path]::GetFullPath((Join-Path $env:TEMP 'issue003-synthetic-'))
$workerPath = Join-Path $PSScriptRoot 'agent_worker.ps1'
$templatePath = Join-Path $PSScriptRoot 'fixtures\issue-003\mock-agent-response.template.json'
$fixtureDirectory = Join-Path $runRoot 'mock-agent-fixtures'
$workspaceRoot = Join-Path $runRoot 'workspace'
$topicDirectory = Join-Path $workspaceRoot 'topics\synthetic-topic'

function Write-TestJson {
    param([Parameter(Mandatory = $true)][string]$Path, [Parameter(Mandatory = $true)]$Value)
    $directory = Split-Path -Parent $Path
    New-Item -ItemType Directory -Path $directory -Force | Out-Null
    $json = ConvertTo-Json -InputObject $Value -Depth 12
    [System.IO.File]::WriteAllText($Path, $json, [System.Text.UTF8Encoding]::new($false))
}

function New-SyntheticSilentWav {
    param([Parameter(Mandatory = $true)][string]$Path)
    $sampleRate = 8000
    $sampleCount = 24000
    $dataSize = $sampleCount * 2
    $stream = [System.IO.MemoryStream]::new()
    $writer = [System.IO.BinaryWriter]::new($stream)
    try {
        $writer.Write([System.Text.Encoding]::ASCII.GetBytes('RIFF'))
        $writer.Write([int](36 + $dataSize))
        $writer.Write([System.Text.Encoding]::ASCII.GetBytes('WAVE'))
        $writer.Write([System.Text.Encoding]::ASCII.GetBytes('fmt '))
        $writer.Write([int]16)
        $writer.Write([short]1)
        $writer.Write([short]1)
        $writer.Write([int]$sampleRate)
        $writer.Write([int]($sampleRate * 2))
        $writer.Write([short]2)
        $writer.Write([short]16)
        $writer.Write([System.Text.Encoding]::ASCII.GetBytes('data'))
        $writer.Write([int]$dataSize)
        for ($i = 0; $i -lt $sampleCount; $i++) { $writer.Write([short]0) }
        $writer.Flush()
        [System.IO.File]::WriteAllBytes($Path, $stream.ToArray())
    } finally {
        $writer.Dispose()
        $stream.Dispose()
    }
}

function New-TestSession {
    param([Parameter(Mandatory = $true)][string]$SessionId)
    $sessionDirectory = Join-Path $topicDirectory "sessions\$SessionId"
    $inboxDirectory = Join-Path $sessionDirectory 'audio\inbox'
    $processedDirectory = Join-Path $sessionDirectory 'audio\processed'
    $segmentsDirectory = Join-Path $sessionDirectory 'segments'
    New-Item -ItemType Directory -Path $inboxDirectory, $processedDirectory, $segmentsDirectory -Force | Out-Null

    Write-TestJson -Path (Join-Path $sessionDirectory 'session_state.json') -Value ([pscustomobject]@{
        schema_version = 2
        session_id = $SessionId
        topic_slug = 'synthetic-topic'
        title = "ISSUE-003 $SessionId"
        status = 'active'
        version = 0
        processed_files = @()
        pending_items = @()
        confirmed_items = @()
    })
    Write-TestJson -Path (Join-Path $sessionDirectory 'pm_state.json') -Value ([pscustomobject]@{
        schema_version = 1
        revision = 3
        session_id = $SessionId
        topic_slug = 'synthetic-topic'
        status = 'active'
        pending_items = @([pscustomobject]@{ id = 'PM-PENDING-01'; title = '既有 PM 待確認事項' })
        confirmed_items = @([pscustomobject]@{ id = 'PM-CONFIRMED-01'; title = '既有 PM 確認事項' })
        speakers = @()
        locked_speakers = @{}
    })
    return [pscustomobject]@{
        session_directory = $sessionDirectory
        inbox_directory = $inboxDirectory
        processed_directory = $processedDirectory
        segments_directory = $segmentsDirectory
    }
}

function Invoke-WorkerExpectingFailure {
    param([Parameter(Mandatory = $true)][hashtable]$Parameters)
    $failed = $false
    try {
        & $workerPath @Parameters
    } catch {
        $failed = $true
        Write-Output "EXPECTED FAIL-CLOSED: $($_.Exception.Message)"
    }
    if (-not $failed) { throw '預期的 Worker 分析失敗沒有發生。' }
}

try {
    New-Item -ItemType Directory -Path $fixtureDirectory, $topicDirectory -Force | Out-Null
    Write-TestJson -Path (Join-Path $topicDirectory 'speakers_directory.json') -Value ([pscustomobject]@{
        speakers = @([pscustomobject]@{ id = 'SPK_01'; name = '不可自動套用的目錄姓名'; role = '參與者'; locked = $false })
    })

    $session = New-TestSession -SessionId 'synthetic-success'
    $audioPath = Join-Path $session.inbox_directory 'seg_001.wav'
    New-SyntheticSilentWav -Path $audioPath
    $audioBytes = [System.IO.File]::ReadAllBytes($audioPath)
    if ([System.Text.Encoding]::ASCII.GetString($audioBytes, 0, 4) -ne 'RIFF' -or
        [System.Text.Encoding]::ASCII.GetString($audioBytes, 8, 4) -ne 'WAVE') {
        throw '生成的合成音訊不是有效 RIFF/WAVE 容器。'
    }
    $audioHash = (Get-FileHash -LiteralPath $audioPath -Algorithm SHA256).Hash.ToLowerInvariant()

    $responseTemplate = Get-Content -LiteralPath $templatePath -Raw -Encoding utf8
    $responseJson = $responseTemplate.Replace('__AUDIO_SHA256__', $audioHash)
    [System.IO.File]::WriteAllText(
        (Join-Path $fixtureDirectory 'seg_001.json'),
        $responseJson,
        [System.Text.UTF8Encoding]::new($false)
    )

    $statePath = Join-Path $session.session_directory 'session_state.json'
    $initialStateRaw = Get-Content -LiteralPath $statePath -Raw -Encoding utf8
    Invoke-WorkerExpectingFailure -Parameters @{
        WorkspaceRoot = $workspaceRoot
        Topic = 'synthetic-topic'
        SessionId = 'synthetic-success'
    }
    $stateAfterMissingAdapter = Get-Content -LiteralPath $statePath -Raw -Encoding utf8
    if ($stateAfterMissingAdapter -cne $initialStateRaw -or
        -not (Test-Path -LiteralPath $audioPath) -or
        (Test-Path -LiteralPath (Join-Path $session.segments_directory 'seg_001.json'))) {
        throw '未設定 adapter 時 Worker 修改了狀態、快照或 inbox 音檔。'
    }

    $emptyFixtureDirectory = Join-Path $runRoot 'empty-mock-agent-fixtures'
    New-Item -ItemType Directory -Path $emptyFixtureDirectory -Force | Out-Null
    Invoke-WorkerExpectingFailure -Parameters @{
        WorkspaceRoot = $workspaceRoot
        Topic = 'synthetic-topic'
        SessionId = 'synthetic-success'
        MockAgentFixtureDirectory = $emptyFixtureDirectory
    }
    $stateAfterMissingFixture = Get-Content -LiteralPath $statePath -Raw -Encoding utf8
    if ($stateAfterMissingFixture -cne $initialStateRaw -or
        -not (Test-Path -LiteralPath $audioPath) -or
        (Test-Path -LiteralPath (Join-Path $session.segments_directory 'seg_001.json'))) {
        throw '找不到 mock agent response 時 Worker 修改了狀態、快照或 inbox 音檔。'
    }

    & $workerPath -WorkspaceRoot $workspaceRoot -Topic 'synthetic-topic' -SessionId 'synthetic-success' -MockAgentFixtureDirectory $fixtureDirectory
    $stateAfterSuccess = Get-Content -LiteralPath $statePath -Raw -Encoding utf8 | ConvertFrom-Json
    $segmentPath = Join-Path $session.segments_directory 'seg_001.json'
    $originalSegmentRaw = Get-Content -LiteralPath $segmentPath -Raw -Encoding utf8
    $segment = $originalSegmentRaw | ConvertFrom-Json
    $processedPath = Join-Path $session.processed_directory 'seg_001.wav'
    if (-not (Test-Path -LiteralPath $processedPath) -or (Test-Path -LiteralPath $audioPath)) {
        throw '成功的 mock 分析沒有完成 inbox → processed 歸檔。'
    }
    if (@($stateAfterSuccess.processed_files).Count -ne 1 -or
        $stateAfterSuccess.processed_files[0].file_sha256 -ne $audioHash -or
        $segment.audio_sha256 -ne $audioHash) {
        throw 'Worker state／segment snapshot 未保存相同的音檔 SHA-256。'
    }
    $segmentHash = (Get-FileHash -LiteralPath $segmentPath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($stateAfterSuccess.processed_files[0].snapshot_sha256 -ne $segmentHash) {
        throw 'Worker state 未保存不可變 segment snapshot 的 SHA-256。'
    }
    if ($segment.analysis_source -ne 'mock_agent_fixture' -or
        $segment.fixture_id -ne 'issue-003-synthetic-pending-action-v1' -or
        $segment.transcripts[0].speaker -ne 'SPK_01' -or
        $segment.transcripts[0].speaker_id -ne 'SPK_01') {
        throw 'segment snapshot 未標示 mock 來源，或錯把 speaker ID 映射成姓名。'
    }
    if ([int]$segment.transcripts[0].end_ms -gt 3000) {
        throw 'mock transcript 時間超出合成 WAV 的 3 秒長度。'
    }
    if (@($segment.extracted_actions).Count -ne 1 -or
        $segment.extracted_actions[0].source_quote -ne $segment.transcripts[0].text) {
        throw 'mock action 缺少可回查逐字稿來源。'
    }
    if (@($stateAfterSuccess.pending_items).Count -ne 1 -or
        $stateAfterSuccess.pending_items[0].analysis_source -ne 'mock_agent_fixture' -or
        $stateAfterSuccess.pending_items[0].source_segment_id -ne 'seg_001') {
        throw 'Worker state 沒有持久化含來源的 mock pending action。'
    }

    $dashboardPath = Join-Path $session.session_directory 'dashboard_data.js'
    $dashboardJs = Get-Content -LiteralPath $dashboardPath -Raw -Encoding utf8
    if ($dashboardJs -notmatch '(?s)window\.__SESSION_DATA\s*=\s*(\{.*\});\s*$') {
        throw 'Worker 未發布可解析的 dashboard_data.js。'
    }
    $dashboard = $Matches[1] | ConvertFrom-Json
    $publishedPendingIds = @($dashboard.pending_items | ForEach-Object { [string]$_.id })
    if ($publishedPendingIds -notcontains 'PM-PENDING-01' -or $publishedPendingIds -notcontains 'AI-seg_001-PEND_01' -or
        @($dashboard.confirmed_items | Where-Object { $_.id -eq 'PM-CONFIRMED-01' }).Count -ne 1) {
        throw '發布快照未合併 PM 狀態與 mock pending action。'
    }
    if ($dashboard.live_transcripts[0].speaker -ne 'SPK_01') {
        throw '發布時未保留未識別 speaker ID。'
    }

    $versionAfterSuccess = [int]$stateAfterSuccess.version
    & $workerPath -WorkspaceRoot $workspaceRoot -Topic 'synthetic-topic' -SessionId 'synthetic-success' -MockAgentFixtureDirectory $fixtureDirectory
    $stateAfterRerun = Get-Content -LiteralPath $statePath -Raw -Encoding utf8 | ConvertFrom-Json
    if (@($stateAfterRerun.processed_files).Count -ne 1 -or
        @($stateAfterRerun.pending_items).Count -ne 1 -or
        [int]$stateAfterRerun.version -ne $versionAfterSuccess) {
        throw '重跑重複建立處理記錄／pending action，或錯誤遞增 Worker 版本。'
    }

    $postCommitTamperAudioPath = Join-Path $session.inbox_directory 'seg_001.wav'
    [System.IO.File]::WriteAllBytes($postCommitTamperAudioPath, [System.IO.File]::ReadAllBytes($processedPath))
    $tamperedSnapshot = Get-Content -LiteralPath $segmentPath -Raw -Encoding utf8 | ConvertFrom-Json
    $tamperedSnapshot.extracted_actions[0].source_quote = '已提交後遭修改的來源引文'
    Write-TestJson -Path $segmentPath -Value $tamperedSnapshot
    $stateBeforePostCommitTamper = Get-Content -LiteralPath $statePath -Raw -Encoding utf8
    Invoke-WorkerExpectingFailure -Parameters @{
        WorkspaceRoot = $workspaceRoot
        Topic = 'synthetic-topic'
        SessionId = 'synthetic-success'
    }
    $stateAfterPostCommitTamper = Get-Content -LiteralPath $statePath -Raw -Encoding utf8
    if ($stateAfterPostCommitTamper -cne $stateBeforePostCommitTamper -or
        -not (Test-Path -LiteralPath $postCommitTamperAudioPath) -or
        -not (Test-Path -LiteralPath $processedPath)) {
        throw 'Worker 未依 snapshot SHA-256 拒絕已提交後遭竄改的快照。'
    }
    [System.IO.File]::Delete($postCommitTamperAudioPath)
    & $workerPath -WorkspaceRoot $workspaceRoot -Topic 'synthetic-topic' -SessionId 'synthetic-success'
    $dashboardAfterTamper = Get-Content -LiteralPath $dashboardPath -Raw -Encoding utf8
    if ($dashboardAfterTamper.Contains('已提交後遭修改的來源引文')) {
        throw '無 inbox 重發布仍公開了 snapshot SHA-256 不符的竄改逐字稿。'
    }

    $failureSession = New-TestSession -SessionId 'synthetic-failure'
    $failureAudioPath = Join-Path $failureSession.inbox_directory 'seg_001.wav'
    New-SyntheticSilentWav -Path $failureAudioPath
    $badResponse = $responseTemplate.Replace('__AUDIO_SHA256__', ('0' * 64))
    $badFixtureDirectory = Join-Path $runRoot 'bad-mock-agent-fixtures'
    New-Item -ItemType Directory -Path $badFixtureDirectory -Force | Out-Null
    [System.IO.File]::WriteAllText(
        (Join-Path $badFixtureDirectory 'seg_001.json'),
        $badResponse,
        [System.Text.UTF8Encoding]::new($false)
    )
    $failureStatePath = Join-Path $failureSession.session_directory 'session_state.json'
    $failureStateRaw = Get-Content -LiteralPath $failureStatePath -Raw -Encoding utf8
    Invoke-WorkerExpectingFailure -Parameters @{
        WorkspaceRoot = $workspaceRoot
        Topic = 'synthetic-topic'
        SessionId = 'synthetic-failure'
        MockAgentFixtureDirectory = $badFixtureDirectory
    }
    $failureStateAfter = Get-Content -LiteralPath $failureStatePath -Raw -Encoding utf8
    if ($failureStateAfter -cne $failureStateRaw -or
        -not (Test-Path -LiteralPath $failureAudioPath) -or
        (Test-Path -LiteralPath (Join-Path $failureSession.processed_directory 'seg_001.wav')) -or
        (Test-Path -LiteralPath (Join-Path $failureSession.segments_directory 'seg_001.json'))) {
        throw 'mock fixture 失敗時 Worker 提交了狀態、快照或歸檔音檔。'
    }

    $corruptSession = New-TestSession -SessionId 'synthetic-corrupt-snapshot'
    $corruptAudioPath = Join-Path $corruptSession.inbox_directory 'seg_001.wav'
    New-SyntheticSilentWav -Path $corruptAudioPath
    $corruptHash = (Get-FileHash -LiteralPath $corruptAudioPath -Algorithm SHA256).Hash.ToLowerInvariant()
    $corruptResponse = $responseTemplate.Replace('__AUDIO_SHA256__', $corruptHash) | ConvertFrom-Json
    $corruptResponse.extracted_actions[0].source_quote = '被竄改但 segment id 與音檔雜湊仍相符的引文'
    $corruptResponse | Add-Member -MemberType NoteProperty -Name analysis_source -Value 'mock_agent_fixture'
    $corruptResponse | Add-Member -MemberType NoteProperty -Name analysis_schema_version -Value 1
    $corruptResponse | Add-Member -MemberType NoteProperty -Name audio_file -Value 'audio/processed/seg_001.wav'
    $corruptSnapshotPath = Join-Path $corruptSession.segments_directory 'seg_001.json'
    Write-TestJson -Path $corruptSnapshotPath -Value $corruptResponse
    $corruptSnapshotBefore = Get-Content -LiteralPath $corruptSnapshotPath -Raw -Encoding utf8
    $corruptStatePath = Join-Path $corruptSession.session_directory 'session_state.json'
    $corruptStateBefore = Get-Content -LiteralPath $corruptStatePath -Raw -Encoding utf8
    Invoke-WorkerExpectingFailure -Parameters @{
        WorkspaceRoot = $workspaceRoot
        Topic = 'synthetic-topic'
        SessionId = 'synthetic-corrupt-snapshot'
    }
    $corruptStateAfter = Get-Content -LiteralPath $corruptStatePath -Raw -Encoding utf8
    if ($corruptStateAfter -cne $corruptStateBefore -or
        (Get-Content -LiteralPath $corruptSnapshotPath -Raw -Encoding utf8) -cne $corruptSnapshotBefore -or
        -not (Test-Path -LiteralPath $corruptAudioPath) -or
        (Test-Path -LiteralPath (Join-Path $corruptSession.processed_directory 'seg_001.wav')) -or
        (Test-Path -LiteralPath (Join-Path $corruptSession.session_directory 'dashboard_data.js'))) {
        throw '來源引文遭竄改的既有 snapshot 仍被用來提交 state 或歸檔音檔。'
    }

    $recoverySession = New-TestSession -SessionId 'synthetic-recovery'
    $recoveryAudioPath = Join-Path $recoverySession.inbox_directory 'seg_001.wav'
    New-SyntheticSilentWav -Path $recoveryAudioPath
    $recoveryHash = (Get-FileHash -LiteralPath $recoveryAudioPath -Algorithm SHA256).Hash.ToLowerInvariant()
    $recoverySnapshot = $originalSegmentRaw | ConvertFrom-Json
    $recoverySnapshot.created_at = '2026-11-24T00:00:00Z'
    Write-TestJson -Path (Join-Path $recoverySession.segments_directory 'seg_001.json') -Value $recoverySnapshot
    $recoveryStatePath = Join-Path $recoverySession.session_directory 'session_state.json'
    $recoveryState = Get-Content -LiteralPath $recoveryStatePath -Raw -Encoding utf8 | ConvertFrom-Json
    $recoveryState.pending_items = @()
    Write-TestJson -Path $recoveryStatePath -Value $recoveryState
    $snapshotRawBeforeRecovery = Get-Content -LiteralPath (Join-Path $recoverySession.segments_directory 'seg_001.json') -Raw -Encoding utf8

    & $workerPath -WorkspaceRoot $workspaceRoot -Topic 'synthetic-topic' -SessionId 'synthetic-recovery'
    $recoveryStateAfter = Get-Content -LiteralPath $recoveryStatePath -Raw -Encoding utf8 | ConvertFrom-Json
    $snapshotRawAfterRecovery = Get-Content -LiteralPath (Join-Path $recoverySession.segments_directory 'seg_001.json') -Raw -Encoding utf8
    if (-not (Test-Path -LiteralPath (Join-Path $recoverySession.processed_directory 'seg_001.wav')) -or
        (Test-Path -LiteralPath $recoveryAudioPath) -or
        @($recoveryStateAfter.processed_files).Count -ne 1 -or
        $recoveryStateAfter.processed_files[0].file_sha256 -ne $recoveryHash -or
        @($recoveryStateAfter.pending_items).Count -ne 1 -or
        $snapshotRawAfterRecovery -cne $snapshotRawBeforeRecovery) {
        throw 'Worker 未從既有不可變 snapshot 恢復 state/action/歸檔，或重寫 snapshot。'
    }

    Write-Output 'PASS: generated WAV is a valid deterministic synthetic RIFF/WAVE fixture.'
    Write-Output 'PASS: missing adapter fails closed without modifying state, snapshot, or inbox audio.'
    Write-Output 'PASS: missing mock response leaves state, snapshot, and inbox audio untouched.'
    Write-Output 'PASS: hash-bound mock response creates traceable transcript/action and preserves speaker ID.'
    Write-Output 'PASS: Worker state and dashboard publication merge mock pending output with PM state.'
    Write-Output 'PASS: rerunning with no inbox work does not duplicate state or actions.'
    Write-Output 'PASS: a post-commit snapshot mutation fails closed against the stored snapshot SHA-256.'
    Write-Output 'PASS: no-inbox dashboard republish excludes a snapshot that fails its stored SHA-256.'
    Write-Output 'PASS: adapter hash mismatch leaves the audio and state untouched.'
    Write-Output 'PASS: corrupted snapshot source is rejected while matching audio hash and segment ID are retained.'
    Write-Output 'PASS: a committed snapshot recovers pending action/state/archive without rerunning the adapter.'
    $reportPath = Join-Path $runRoot 'VERIFICATION_REPORT.md'
    $report = @'
# ISSUE-003 Synthetic Worker Verification

- Scope: generated silent PCM WAV plus a hash-bound mock agent response.
- No external service, credential, real meeting audio, or actual STT was used.
- Verified: fail-closed without adapter or response; source-linked transcript and pending action; PM merge and dashboard publish; idempotent rerun; snapshot hash and evidence validation; recovery without re-analysis.
- Re-run: `pwsh -NoProfile -File .\agent_pipeline\verify_issue003_synthetic_pipeline.ps1`
'@
    [System.IO.File]::WriteAllText($reportPath, $report, [System.Text.UTF8Encoding]::new($false))
} finally {
    $resolvedRun = [System.IO.Path]::GetFullPath($runRoot)
    if (-not $resolvedRun.StartsWith($expectedPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "清理目標超出 TEMP 目錄，拒絕刪除：$resolvedRun"
    }
    if (Test-Path -LiteralPath $resolvedRun) {
        Get-ChildItem -LiteralPath $resolvedRun -Filter '.worker.lock' -File -Recurse | ForEach-Object {
            Remove-Item -LiteralPath $_.FullName -Force
        }
        if ($KeepArtifacts) {
            $evidenceRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\docs\evidence\issue-003'))
            New-Item -ItemType Directory -Path $evidenceRoot -Force | Out-Null
            $evidencePrefix = $evidenceRoot.TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar
            $evidenceDestination = [System.IO.Path]::GetFullPath((Join-Path $evidenceRoot ("run-" + [guid]::NewGuid().ToString('N'))))
            if (-not $evidenceDestination.StartsWith($evidencePrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
                throw "證據目標超出 ISSUE-003 evidence 目錄，拒絕複製：$evidenceDestination"
            }
            Copy-Item -LiteralPath $resolvedRun -Destination $evidenceDestination -Recurse
            Write-Output "Synthetic evidence saved: $evidenceDestination"
        }
        Remove-Item -LiteralPath $resolvedRun -Recurse -Force
    }
}
