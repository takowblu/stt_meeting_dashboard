[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'state_contract.psm1') -Force

function Get-TreeSignature {
    param([string]$Path)
    $root = [System.IO.Path]::GetFullPath($Path).TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar
    $entries = @(Get-ChildItem -LiteralPath $Path -Force -Recurse | ForEach-Object {
        $relative = $_.FullName.Substring($root.Length)
        if ($_.PSIsContainer) { "D:$relative" }
        else { "F:${relative}:$((Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash)" }
    } | Sort-Object)
    return ($entries -join "`n")
}

function Assert-SessionCreationRejected {
    param([string]$Topic, [string]$SessionId, [string]$Description)
    $rejected = $false
    try {
        & $manageScript -Action New-Session -WorkspaceRoot $workspace -Topic $Topic -SessionId $SessionId -SessionTitle '不可覆寫'
    } catch {
        if ($_.Exception.Message -notmatch '拒絕覆寫既有資料') {
            throw "場次建立因非既存路徑拒絕而失敗（$Description）：$($_.Exception.Message)"
        }
        $rejected = $true
    }
    if (-not $rejected) { throw "New-Session 未拒絕既存目標：$Description" }
}

$tempRoot = [System.IO.Path]::GetFullPath($env:TEMP)
$runRoot = Join-Path $tempRoot "issue-028-$([guid]::NewGuid().ToString('N'))"
$expectedPrefix = $tempRoot.TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar
if (-not $runRoot.StartsWith($expectedPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "驗證副本超出 TEMP 目錄，停止執行：$runRoot"
}

$workspace = Join-Path $runRoot 'workspace'
$manageScript = Join-Path $PSScriptRoot '..\manage_session.ps1'
$topicSessions = Join-Path $workspace 'topics\synthetic-topic\sessions'
$priorSession = Join-Path $topicSessions '2026-11-23_previous'
$partialSession = Join-Path $topicSessions '2026-11-22_partial'
$fileCollision = Join-Path $topicSessions '2026-11-21_file'
$newSessionId = '2026-11-24_kickoff'
$newSession = Join-Path $topicSessions $newSessionId
$jobs = @()
try {
New-Item -ItemType Directory -Path (Join-Path $priorSession 'audio\inbox'), (Join-Path $priorSession 'segments'), $partialSession -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $partialSession 'audio\inbox') -Force | Out-Null

$workerState = @{
    schema_version = 2; session_id = '2026-11-23_previous'; topic_slug = 'synthetic-topic'; title = '前次合成場次';
    status = 'active'; version = 7; processed_files = @(@{ file_name = 'seg_001.webm'; segment_id = 'seg_001' })
} | ConvertTo-Json -Depth 8
$pmState = @{
    schema_version = 1; revision = 9; session_id = '2026-11-23_previous'; topic_slug = 'synthetic-topic';
    status = 'active'; archived_at = $null;
    pending_items = @(@{ id = 'PEND-KEEP'; title = '保留的待辦'; owner = 'PM'; due = '2026-11-30'; issue_reasons = @(); prompt = '合成問句' });
    confirmed_items = @(@{ id = 'CONF-KEEP'; title = '保留的確認事項' });
    speakers = @(@{ id = 'SPK-KEEP'; name = '鎖定講者'; role = '主持人'; locked = $true });
    locked_speakers = @{ 'SPK-KEEP' = '鎖定講者' }
} | ConvertTo-Json -Depth 8
[System.IO.File]::WriteAllText((Join-Path $priorSession 'session_state.json'), $workerState, [System.Text.Encoding]::UTF8)
[System.IO.File]::WriteAllText((Join-Path $priorSession 'pm_state.json'), $pmState, [System.Text.Encoding]::UTF8)
[System.IO.File]::WriteAllBytes((Join-Path $priorSession 'audio\inbox\seg_001.webm'), [byte[]](1, 3, 5, 7))
[System.IO.File]::WriteAllText((Join-Path $priorSession 'segments\seg_001.json'), '{"synthetic":"snapshot"}')
[System.IO.File]::WriteAllText((Join-Path $priorSession 'dashboard_data.js'), 'window.__SESSION_DATA = {"synthetic":"published"};')
[System.IO.File]::WriteAllBytes((Join-Path $partialSession 'audio\inbox\partial-canary.webm'), [byte[]](2, 4, 6, 8))
[System.IO.File]::WriteAllText($fileCollision, 'synthetic-file-collision')

    $priorBefore = Get-TreeSignature -Path $priorSession
    Assert-SessionCreationRejected -Topic 'synthetic-topic' -SessionId '2026-11-23_previous' -Description 'complete existing session'
    if ((Get-TreeSignature -Path $priorSession) -ne $priorBefore) { throw '重複建立改變既存場次檔案或目錄。' }

    $partialBefore = Get-TreeSignature -Path $partialSession
    Assert-SessionCreationRejected -Topic 'synthetic-topic' -SessionId '2026-11-22_partial' -Description 'partial existing session'
    if ((Get-TreeSignature -Path $partialSession) -ne $partialBefore) { throw '拒絕半初始化目錄時仍改變了其內容。' }

    $fileBefore = (Get-FileHash -LiteralPath $fileCollision -Algorithm SHA256).Hash
    Assert-SessionCreationRejected -Topic 'synthetic-topic' -SessionId '2026-11-21_file' -Description 'file at the target path'
    if ((Get-FileHash -LiteralPath $fileCollision -Algorithm SHA256).Hash -ne $fileBefore) { throw '拒絕同名檔案目標時改變了檔案。' }

    & $manageScript -Action New-Session -WorkspaceRoot $workspace -Topic 'synthetic-topic' -SessionId $newSessionId -SessionTitle '新合成場次'
    $newWorkerState = Get-Content -LiteralPath (Join-Path $newSession 'session_state.json') -Raw -Encoding utf8 | ConvertFrom-Json
    $newPmState = Get-Content -LiteralPath (Join-Path $newSession 'pm_state.json') -Raw -Encoding utf8 | ConvertFrom-Json
    if ($newWorkerState.session_id -ne $newSessionId -or $newWorkerState.version -ne 1) { throw '全新場次 Worker 初始狀態不正確。' }
    if ($newPmState.session_id -ne $newSessionId -or $newPmState.revision -ne 0) { throw '全新場次 PM 初始狀態不正確。' }
    if (@($newPmState.pending_items).Count -ne 1 -or $newPmState.pending_items[0].id -ne 'CARRY_PEND-KEEP') {
        throw '全新場次未保留既有前次待辦承接流程。'
    }

    $newBefore = Get-TreeSignature -Path $newSession
    Assert-SessionCreationRejected -Topic 'synthetic-topic' -SessionId $newSessionId -Description 'repeat newly created session'
    if ((Get-TreeSignature -Path $newSession) -ne $newBefore) { throw '第二次建立剛建立的場次時改變了其內容。' }

    $raceTopicSessions = Join-Path $workspace 'topics\race-topic\sessions'
    New-Item -ItemType Directory -Path $raceTopicSessions -Force | Out-Null
    $raceGate = Join-Path $runRoot 'race-start.gate'
    $readyFiles = 1..8 | ForEach-Object { Join-Path $runRoot "race-ready-$_.txt" }
    for ($index = 0; $index -lt 8; $index++) {
        $readyFile = $readyFiles[$index]
        $jobs += Start-Job -ArgumentList $manageScript, $workspace, $raceGate, $readyFile, $index -ScriptBlock {
            param($ScriptPath, $WorkspacePath, $GatePath, $ReadyPath, $WorkerIndex)
            $ErrorActionPreference = 'Stop'
            [System.IO.File]::WriteAllText($ReadyPath, 'ready')
            while (-not (Test-Path -LiteralPath $GatePath)) { Start-Sleep -Milliseconds 10 }
            try {
                & $ScriptPath -Action New-Session -WorkspaceRoot $WorkspacePath -Topic 'race-topic' -SessionId 'same-new-id' -SessionTitle "競態勝者 $WorkerIndex"
                'SUCCESS'
            } catch {
                "REJECTED: $($_.Exception.Message)"
            }
        }
    }
    $readyDeadline = [datetime]::UtcNow.AddSeconds(30)
    while (@($readyFiles | Where-Object { Test-Path -LiteralPath $_ }).Count -lt $readyFiles.Count -and [datetime]::UtcNow -lt $readyDeadline) {
        Start-Sleep -Milliseconds 25
    }
    if (@($readyFiles | Where-Object { Test-Path -LiteralPath $_ }).Count -ne $readyFiles.Count) {
        throw '並行建立 job 未能全部到達同步起跑點。'
    }
    [System.IO.File]::WriteAllText($raceGate, 'start')
    Wait-Job -Job $jobs | Out-Null
    $raceResults = @($jobs | Receive-Job)
    Remove-Job -Job $jobs -Force
    $raceSuccesses = @($raceResults | Where-Object { $_ -eq 'SUCCESS' })
    if ($raceSuccesses.Count -ne 1) { throw "相同 ID 的並行建立成功數應為 1，實際為 $($raceSuccesses.Count)：$($raceResults -join ' | ')" }
    $raceSession = Join-Path $raceTopicSessions 'same-new-id'
    $raceState = Get-Content -LiteralPath (Join-Path $raceSession 'session_state.json') -Raw -Encoding utf8 | ConvertFrom-Json
    $racePmState = Get-Content -LiteralPath (Join-Path $raceSession 'pm_state.json') -Raw -Encoding utf8 | ConvertFrom-Json
    if ($raceState.session_id -ne 'same-new-id' -or $racePmState.session_id -ne 'same-new-id') { throw '競態建立留下不一致或損壞的狀態檔。' }
    $raceLockPath = Join-Path $raceTopicSessions '.new-session.lock'
    if (-not (Test-Path -LiteralPath $raceLockPath -PathType Leaf)) { throw '場次建立的 topic lock file 未保留供後續互斥使用。' }

    Write-Output 'PASS: complete, partial, and file-collision targets are rejected without changing any existing tree bytes.'
    Write-Output 'PASS: unique session creation still creates separate state files and carries forward pending items.'
    Write-Output 'PASS: a repeated create of the new ID is rejected, preserving the new session tree.'
    Write-Output 'PASS: eight concurrent processes racing on one new ID yield exactly one successful initializer and valid state sidecars.'
}
finally {
    if ($jobs.Count -gt 0) {
        if (-not (Test-Path -LiteralPath $raceGate)) { [System.IO.File]::WriteAllText($raceGate, 'cleanup') }
        $activeJobs = @($jobs | Where-Object { $_.State -in @('NotStarted', 'Running') })
        if ($activeJobs.Count -gt 0) { Stop-Job -Job $activeJobs -ErrorAction SilentlyContinue }
        $remainingJobs = @($jobs | ForEach-Object { Get-Job -Id $_.Id -ErrorAction SilentlyContinue })
        if ($remainingJobs.Count -gt 0) { Remove-Job -Job $remainingJobs -Force -ErrorAction SilentlyContinue }
    }
    $resolvedRun = [System.IO.Path]::GetFullPath($runRoot)
    if (-not $resolvedRun.StartsWith($expectedPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "清理目標超出 TEMP 目錄，拒絕刪除：$resolvedRun"
    }
    if (Test-Path -LiteralPath $resolvedRun) { Remove-Item -LiteralPath $resolvedRun -Recurse -Force }
}
