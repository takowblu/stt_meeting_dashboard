[CmdletBinding()]
param(
    [string]$WorkspaceRoot = "Antigravity_Meetings",
    [ValidateRange(1, 3600)][int]$PollIntervalSec = 30,
    [switch]$Once
)

$ErrorActionPreference = 'Stop'
$workerPath = Join-Path $PSScriptRoot 'agent_worker.ps1'
$contractPath = Join-Path $PSScriptRoot 'state_contract.psm1'
Import-Module $contractPath -Force

if (-not (Test-Path -LiteralPath $WorkspaceRoot -PathType Container)) {
    throw "找不到工作區目錄：$WorkspaceRoot"
}
$resolvedRoot = (Get-Item -LiteralPath $WorkspaceRoot -Force -ErrorAction Stop).FullName
$topicsDirectory = Get-WorkspaceContainedPath -WorkspaceRoot $resolvedRoot -Segments @('topics')
if (-not (Test-Path -LiteralPath $topicsDirectory -PathType Container)) {
    throw "工作區缺少 topics 目錄：$topicsDirectory"
}

# A shared-workspace lock prevents two local consumers from racing the same durable inbox/result files.
# It only coordinates processes using this same filesystem path and Windows file-sharing semantics.
$lockPath = Get-WorkspaceContainedPath -WorkspaceRoot $resolvedRoot -Segments @('.workspace-agent-worker.lock')
$lockStream = $null
try {
    $lockStream = [System.IO.File]::Open(
        $lockPath,
        [System.IO.FileMode]::OpenOrCreate,
        [System.IO.FileAccess]::ReadWrite,
        [System.IO.FileShare]::None
    )
} catch [System.IO.IOException] {
    throw "此工作區已有 Agent Worker 正在輪詢：$resolvedRoot"
}

function Test-SessionHasWork {
    param([Parameter(Mandatory = $true)][string]$SessionDirectory, [Parameter(Mandatory = $true)]$SessionState)

    $inbox = Join-Path $SessionDirectory 'audio\inbox'
    if (Test-Path -LiteralPath $inbox -PathType Container) {
        $audio = Get-ChildItem -LiteralPath $inbox -File -ErrorAction Stop | Where-Object { $_.Extension -match '^\.(webm|wav|mp3|m4a|ogg)$' }
        if (@($audio).Count -gt 0) { return $true }
    }

    $handoffDirectory = Join-Path $SessionDirectory 'transcript_handoff'
    $resultDirectory = Join-Path $SessionDirectory 'analysis_handoff'
    if (-not (Test-Path -LiteralPath $handoffDirectory -PathType Container) -or
        -not (Test-Path -LiteralPath $resultDirectory -PathType Container)) { return $false }

    foreach ($handoffFile in Get-ChildItem -LiteralPath $handoffDirectory -File -Filter '*.r*.json' -ErrorAction Stop) {
        if ($handoffFile.BaseName -notmatch '^(?<segment>[A-Za-z0-9][A-Za-z0-9_-]{0,119})\.r(?<revision>[1-9][0-9]*)$') { continue }
        $segmentId = [string]$Matches.segment
        $revision = [int64]$Matches.revision
        $priorRevision = @($SessionState.analysis_revisions | Where-Object {
            [string]$_.segment_id -ceq $segmentId
        } | Sort-Object transcript_revision | Select-Object -Last 1)
        $publishedRevision = if ($priorRevision.Count -gt 0) { [int64]$priorRevision[0].transcript_revision } else { 0L }
        if ($publishedRevision -eq 0L) {
            $baseSnapshotPath = Join-Path (Join-Path $SessionDirectory 'segments') "$segmentId.json"
            if (Test-Path -LiteralPath $baseSnapshotPath -PathType Leaf) {
                $baseSnapshot = Get-Content -LiteralPath $baseSnapshotPath -Raw -Encoding utf8 -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
                $publishedRevision = [int64]$baseSnapshot.transcript_revision
            }
        }
        if ($revision -le $publishedRevision) { continue }
        $revisionResult = Join-Path $resultDirectory "$segmentId.r$revision.json"
        $legacyResult = Join-Path $resultDirectory "$segmentId.json"
        if ((Test-Path -LiteralPath $revisionResult -PathType Leaf) -or (Test-Path -LiteralPath $legacyResult -PathType Leaf)) {
            return $true
        }
    }
    return $false
}

function Invoke-WorkspacePass {
    $processedSessions = 0
    $deferredSessions = 0
    $failedSessions = 0
    foreach ($topicEntry in Get-ChildItem -LiteralPath $topicsDirectory -Directory -Force -ErrorAction Stop) {
        try {
            $topic = $topicEntry.Name
            $sessionContainer = Get-WorkspaceContainedPath -WorkspaceRoot $resolvedRoot -Segments @('topics', $topic, 'sessions')
            if (-not (Test-Path -LiteralPath $sessionContainer -PathType Container)) { continue }
            foreach ($sessionEntry in Get-ChildItem -LiteralPath $sessionContainer -Directory -Force -ErrorAction Stop) {
                $sessionId = $sessionEntry.Name
                try {
                    $sessionDirectory = Get-WorkspaceContainedPath -WorkspaceRoot $resolvedRoot -Segments @('topics', $topic, 'sessions', $sessionId)
                    $statePath = Join-Path $sessionDirectory 'session_state.json'
                    if (-not (Test-Path -LiteralPath $statePath -PathType Leaf)) { continue }
                    $state = Get-Content -LiteralPath $statePath -Raw -Encoding utf8 -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
                    if ([string]$state.topic_slug -cne $topic -or [string]$state.session_id -cne $sessionId) {
                        throw "session_state.json 與目錄 topic/session 識別不符。"
                    }
                    $pmStatePath = Join-Path $sessionDirectory 'pm_state.json'
                    if (Test-Path -LiteralPath $pmStatePath -PathType Leaf) {
                        $pmState = Get-Content -LiteralPath $pmStatePath -Raw -Encoding utf8 -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
                        if ([string]$pmState.topic_slug -cne $topic -or [string]$pmState.session_id -cne $sessionId) {
                            throw "pm_state.json 與目錄 topic/session 識別不符。"
                        }
                        if ([string]$pmState.status -ceq 'archived') { continue }
                    } elseif ([string]$state.status -ceq 'archived') {
                        continue
                    }
                    if (-not (Test-SessionHasWork -SessionDirectory $sessionDirectory -SessionState $state)) { continue }

                    $resultDirectory = Join-Path $sessionDirectory 'analysis_handoff'
                    $workerOutput = & $workerPath `
                        -WorkspaceRoot $resolvedRoot `
                        -Topic $topic `
                        -SessionId $sessionId `
                        -AgentResultDirectory $resultDirectory *>&1
                    foreach ($line in @($workerOutput)) { Write-Host "[$topic/$sessionId] $line" }
                    if (@($workerOutput | Where-Object { [string]$_ -match '本輪部分完成|等待 transcript' }).Count -gt 0) {
                        $deferredSessions++
                    } else {
                        $processedSessions++
                    }
                } catch {
                    $failedSessions++
                    Write-Warning "場次 $topic/$sessionId 本輪失敗；其他場次繼續掃描：$($_.Exception.Message)"
                }
            }
        } catch {
            $failedSessions++
            Write-Warning "主題 $($topicEntry.Name) 無法安全掃描；其他主題繼續：$($_.Exception.Message)"
        }
    }
    [pscustomobject]@{
        checked_at = (Get-Date).ToString('o')
        processed_sessions = $processedSessions
        deferred_sessions = $deferredSessions
        failed_sessions = $failedSessions
    }
}

try {
    if ($Once) {
        $summary = Invoke-WorkspacePass
        Write-Host "Workspace pass 完成：成功 $($summary.processed_sessions)、等待 $($summary.deferred_sessions)、失敗 $($summary.failed_sessions) 場。"
    } else {
        Write-Host "Workspace Agent Worker 啟動；每 $PollIntervalSec 秒掃描一次：$resolvedRoot" -ForegroundColor Cyan
        Write-Host '輸入 Ctrl+C 可停止。待處理音檔、逐字稿 handoff 與 Agent 結果都由工作區檔案保存，可在重新啟動後續跑。' -ForegroundColor Gray
        while ($true) {
            $summary = Invoke-WorkspacePass
            Write-Host "[$($summary.checked_at)] 成功 $($summary.processed_sessions)、等待 $($summary.deferred_sessions)、失敗 $($summary.failed_sessions) 場。"
            Start-Sleep -Seconds $PollIntervalSec
        }
    }
} finally {
    if ($lockStream) { $lockStream.Dispose() }
}
