# ==============================================================================
# 智慧會議即時看板與待確認追蹤系統 — 會場與狀態管理工具
# ==============================================================================

[CmdletBinding()]
param(
    [Parameter(Mandatory=$false)]
    [ValidateSet("New-Topic", "New-Session", "Scan-Conflicts", "Archive-Session", "Status")]
    [string]$Action = "Status",

    [string]$Topic = "product-strategy",
    [string]$TopicName = "產品核心策略研討",
    [string]$SessionId = "",
    [string]$SessionTitle = "新場次會議",
    [string]$WorkspaceRoot = "Antigravity_Meetings"
)

Import-Module (Join-Path $PSScriptRoot 'agent_pipeline\state_contract.psm1') -Force

function Get-ConflictFiles([string]$rootPath) {
    # 掃描 (1), (2), conflict, .tmp 等異常檔名
    $pattern = '(\(\d+\)|conflict|\.tmp)'
    Get-ChildItem -Path $rootPath -Recurse -File | Where-Object { $_.Name -match $pattern }
}

function Isolate-Conflicts([string]$sessionPath) {
    $conflictDir = Join-Path $sessionPath "_conflicts"
    if (-not (Test-Path $conflictDir)) {
        New-Item -ItemType Directory -Path $conflictDir -Force | Out-Null
    }
    $conflicts = Get-ConflictFiles -rootPath $sessionPath | Where-Object { $_.DirectoryName -ne $conflictDir }
    foreach ($file in $conflicts) {
        $dest = Join-Path $conflictDir ($file.Name + "_" + (Get-Date -Format "yyyyMMddHHmmss"))
        Move-Item -Path $file.FullName -Destination $dest -Force
        Write-Host "  [!] 已隔離衝突副本: $($file.Name) -> $dest" -ForegroundColor Yellow
    }
    return $conflicts.Count
}

switch ($Action) {
    "Status" {
        Write-Host "=== Antigravity Meetings 工作區狀態檢視 ===" -ForegroundColor Cyan
        $indexPath = Join-Path $WorkspaceRoot "workspace_index.js"
        if (Test-Path $indexPath) {
            Write-Host "  [OK] workspace_index.js 存在" -ForegroundColor Green
        } else {
            Write-Host "  [X] 未找到 workspace_index.js" -ForegroundColor Red
        }

        $topicsDir = Join-Path $WorkspaceRoot "topics"
        if (Test-Path $topicsDir) {
            $topics = Get-ChildItem -Path $topicsDir -Directory
            Write-Host "  目前主題清單 ($($topics.Count) 個):" -ForegroundColor White
            foreach ($t in $topics) {
                $sessionsDir = Join-Path $t.FullName "sessions"
                $sessionsCount = 0
                if (Test-Path $sessionsDir) {
                    $sessionsCount = (Get-ChildItem -Path $sessionsDir -Directory).Count
                }
                Write-Host "    - $($t.Name) ($sessionsCount 個場次)" -ForegroundColor Gray
            }
        }
    }

    "Scan-Conflicts" {
        Write-Host "=== 掃描 Google Drive 衝突副本 ===" -ForegroundColor Cyan
        $conflicts = Get-ConflictFiles -rootPath $WorkspaceRoot
        Write-Host "偵測到 $($conflicts.Count) 個衝突檔案。" -ForegroundColor $(if ($conflicts.Count -gt 0) { "Yellow" } else { "Green" })
        foreach ($c in $conflicts) {
            Write-Host "  - $($c.FullName)" -ForegroundColor Gray
        }
    }

    "New-Topic" {
        Write-Host "=== 建立新主題: $Topic ($TopicName) ===" -ForegroundColor Cyan
        $topicPath = Get-WorkspaceContainedPath -WorkspaceRoot $WorkspaceRoot -Segments @('topics', $Topic)
        $sessionsPath = Join-Path $topicPath "sessions"
        New-Item -ItemType Directory -Path $sessionsPath -Force | Out-Null
        
        $speakerFile = Join-Path $topicPath "speakers_directory.json"
        if (-not (Test-Path $speakerFile)) {
            $initialSpeakers = @{
                topic_slug = $Topic
                version = "1.0.0"
                updated_at = (Get-Date).ToString("o")
                speakers = @()
            } | ConvertTo-Json -Depth 5
            $initialSpeakers | Out-File -FilePath $speakerFile -Encoding utf8
            Write-Host "  [+] 建立專屬角色庫: $speakerFile" -ForegroundColor Green
        }
        Write-Host "主題建立完成！" -ForegroundColor Green
    }

    "New-Session" {
        if (-not $SessionId) {
            $SessionId = (Get-Date -Format "yyyy-MM-dd") + "_session"
        }
        Write-Host "=== 建立新會議場次: $SessionId ($SessionTitle) ===" -ForegroundColor Cyan
        $sessionPath = Get-WorkspaceContainedPath -WorkspaceRoot $WorkspaceRoot -Segments @('topics', $Topic, 'sessions', $SessionId)
        $topicSessionsPath = Get-WorkspaceContainedPath -WorkspaceRoot $WorkspaceRoot -Segments @('topics', $Topic, 'sessions')
        New-Item -ItemType Directory -Path $topicSessionsPath -Force | Out-Null
        $creationLockPath = Join-Path $topicSessionsPath '.new-session.lock'
        $creationLock = $null
        try {
            # The persistent lock file is harmless; FileShare.None serializes every New-Session writer for this topic.
            $creationLock = [System.IO.File]::Open(
                $creationLockPath,
                [System.IO.FileMode]::OpenOrCreate,
                [System.IO.FileAccess]::ReadWrite,
                [System.IO.FileShare]::None
            )
            if (Test-Path -LiteralPath $sessionPath) {
                throw "場次路徑已存在，拒絕覆寫既有資料：$sessionPath"
            }

        # Find the nearest valid prior session before creating any part of the target session.
        $previousSessions = @(Get-ChildItem -LiteralPath $topicSessionsPath -Directory | Where-Object { $_.Name -ne $SessionId } | Sort-Object Name -Descending)
        $carriedOverItems = @()
        foreach ($previousSession in $previousSessions) {
            $latestPrevState = Join-Path $previousSession.FullName 'session_state.json'
            if (Test-Path -LiteralPath $latestPrevState) {
                if (-not (Test-Path -LiteralPath $latestPrevState -PathType Leaf)) {
                    throw "前次場次 session_state.json 路徑不是檔案，拒絕略過：$latestPrevState"
                }
            } else {
                $persistedFiles = @(Get-ChildItem -LiteralPath $previousSession.FullName -File -Recurse -Force -ErrorAction Stop)
                if ($persistedFiles.Count -gt 0) {
                    throw "前次場次含持久化檔案但缺少 session_state.json，拒絕略過以免遺失資料：$($previousSession.FullName)"
                }
                continue
            }

            $prevStateJson = Get-Content -LiteralPath $latestPrevState -Raw -Encoding utf8 -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
            if (-not $prevStateJson.session_id -or -not $prevStateJson.topic_slug -or
                $prevStateJson.session_id -ne $previousSession.Name -or $prevStateJson.topic_slug -ne $Topic) {
                throw "前次場次 session_state.json 識別資料不符，拒絕建立新場次：$latestPrevState"
            }
            $previousPmPath = Join-Path $previousSession.FullName 'pm_state.json'
            if ((Test-Path -LiteralPath $previousPmPath) -and -not (Test-Path -LiteralPath $previousPmPath -PathType Leaf)) {
                throw "前次場次 pm_state.json 路徑不是檔案，拒絕建立新場次：$previousPmPath"
            }
            $prevPmState = Get-EffectivePmState -SessionDirectory $previousSession.FullName -LegacyState $prevStateJson
            if ($prevPmState.session_id -and $prevPmState.session_id -ne $previousSession.Name) {
                throw "前次場次 pm_state.json 的 session_id 不符，拒絕建立新場次：$(Join-Path $previousSession.FullName 'pm_state.json')"
            }
            if ($prevPmState.topic_slug -and $prevPmState.topic_slug -ne $Topic) {
                throw "前次場次 pm_state.json 的 topic_slug 不符，拒絕建立新場次：$(Join-Path $previousSession.FullName 'pm_state.json')"
            }
            if (Test-Path -LiteralPath $previousPmPath -PathType Leaf) {
                if (-not $prevPmState.session_id -or -not $prevPmState.topic_slug) {
                    throw "前次場次 pm_state.json 缺少識別資料，拒絕建立新場次：$(Join-Path $previousSession.FullName 'pm_state.json')"
                }
            }
            if ($prevPmState.pending_items) {
                foreach ($p in $prevPmState.pending_items) {
                    $carriedOverItems += @{
                        id = "CARRY_" + $p.id
                        title = $p.title
                        owner = $p.owner
                        due = $p.due
                        issue_reasons = $p.issue_reasons
                        source_session = $previousSession.Name
                        is_carried_over = $true
                        prompt = $p.prompt
                        clarified = $false
                        pm_confirmed = $false
                    }
                }
            }
            # Preserve latest-session-only semantics even when this valid session has no pending items.
            break
        }

        New-Item -ItemType Directory -Path $sessionPath -ErrorAction Stop | Out-Null
        $subDirs = @("audio\inbox", "audio\processed", "segments", "_conflicts")
        foreach ($sd in $subDirs) {
            $target = Join-Path $sessionPath $sd
            New-Item -ItemType Directory -Path $target -Force | Out-Null
        }

        Write-Host "  [i] 自動從前次會議承接未結案項目: $($carriedOverItems.Count) 項" -ForegroundColor Yellow

        $initialState = @{
            schema_version = 2
            session_id = $SessionId
            topic_slug = $Topic
            title = $SessionTitle
            created_at = (Get-Date).ToString("o")
            version = 1
            processed_files = @()
        }

        $stateFile = Join-Path $sessionPath "session_state.json"
        Write-JsonAtomically -Path $stateFile -Value $initialState -Depth 6

        $pmStateFile = Join-Path $sessionPath "pm_state.json"
        $initialPmState = @{
            schema_version = 1
            revision = 0
            session_id = $SessionId
            topic_slug = $Topic
            status = "active"
            archived_at = $null
            pending_items = $carriedOverItems
            confirmed_items = @()
            formal_risks = @()
            escalations = @()
            pm_audit_history = @()
            speakers = @()
            locked_speakers = @{}
        }
        Write-JsonAtomically -Path $pmStateFile -Value $initialPmState -Depth 6
        Write-Host "  [+] 建立 Worker 狀態: $stateFile" -ForegroundColor Green
        Write-Host "  [+] 建立 PM 狀態: $pmStateFile" -ForegroundColor Green

        Write-Host "場次建立完成！" -ForegroundColor Green
        } finally {
            if ($creationLock) { $creationLock.Dispose() }
        }
    }

    "Archive-Session" {
        if (-not $SessionId) {
            Write-Error "請指定要封存的 -SessionId"
            return
        }
        $sessionPath = Get-WorkspaceContainedPath -WorkspaceRoot $WorkspaceRoot -Segments @('topics', $Topic, 'sessions', $SessionId)
        $stateFile = Join-Path $sessionPath "session_state.json"
        $workerLockPath = Join-Path $sessionPath '.worker.lock'
        $workerLock = $null
        try {
            try {
                $workerLock = [System.IO.File]::Open(
                    $workerLockPath,
                    [System.IO.FileMode]::OpenOrCreate,
                    [System.IO.FileAccess]::ReadWrite,
                    [System.IO.FileShare]::None
                )
            } catch [System.IO.IOException] {
                throw "Worker 正在處理此場次或目前無法取得獨占鎖；未封存任何資料，請稍後重試：$sessionPath"
            }

            if (-not (Test-Path -LiteralPath $stateFile -PathType Leaf)) {
                Write-Error "找不到場次狀態檔: $stateFile"
                return
            }

            $legacyState = Get-Content -LiteralPath $stateFile -Raw -Encoding utf8 | ConvertFrom-Json
            if ($legacyState.session_id -isnot [string] -or $legacyState.topic_slug -isnot [string] -or
                [string]::IsNullOrWhiteSpace($legacyState.session_id) -or [string]::IsNullOrWhiteSpace($legacyState.topic_slug) -or
                -not [string]::Equals($legacyState.session_id, $SessionId, [System.StringComparison]::Ordinal) -or
                -not [string]::Equals($legacyState.topic_slug, $Topic, [System.StringComparison]::Ordinal)) {
                throw "Worker 狀態 topic_slug／session_id 缺少有效識別或與封存目標不符，拒絕修改 PM 側檔：$stateFile"
            }
            $pmState = Get-EffectivePmState -SessionDirectory $sessionPath -LegacyState $legacyState
            # Archiving is an explicit PM write. A legacy read-only fallback becomes
            # a current-format sidecar here, so persist its verified session identity.
            $pmState | Add-Member -NotePropertyName session_id -NotePropertyValue ([string]$legacyState.session_id) -Force
            $pmState | Add-Member -NotePropertyName topic_slug -NotePropertyValue ([string]$legacyState.topic_slug) -Force
            $pmState.status = "archived"
            $pmState.archived_at = (Get-Date).ToString("o")
            $pmState.revision = [int]$pmState.revision + 1
            Write-JsonAtomically -Path (Join-Path $sessionPath "pm_state.json") -Value $pmState -Depth 8
            Write-Host "場次 [$SessionId] 已更新 PM 狀態（pm_state.json）為 archived。" -ForegroundColor Green
        } finally {
            if ($workerLock) { $workerLock.Dispose() }
        }
    }
}
