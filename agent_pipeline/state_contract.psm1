function Get-EffectivePmState {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory = $true)][string]$SessionDirectory,
        [Parameter(Mandatory = $true)]$LegacyState
    )

    $pmStatePath = Join-Path $SessionDirectory 'pm_state.json'
    if (Test-Path -LiteralPath $pmStatePath -PathType Leaf) {
        $pmState = Get-Content -LiteralPath $pmStatePath -Raw -Encoding utf8 | ConvertFrom-Json -NoEnumerate
        if ($null -eq $pmState -or $pmState -is [array] -or $pmState -isnot [pscustomobject]) {
            throw "PM 側檔不是 JSON 物件，拒絕合併：$pmStatePath"
        }

        $identityNames = @($pmState.PSObject.Properties | ForEach-Object { $_.Name })
        if (-not ($identityNames -ccontains 'session_id') -or -not ($identityNames -ccontains 'topic_slug')) {
            throw "PM 側檔缺少大小寫完全相符的 topic_slug／session_id 欄位，拒絕合併：$pmStatePath"
        }
        $expectedSessionId = $LegacyState.session_id
        $expectedTopicSlug = $LegacyState.topic_slug
        $pmSessionId = $pmState.session_id
        $pmTopicSlug = $pmState.topic_slug
        if ($expectedSessionId -isnot [string] -or $expectedTopicSlug -isnot [string] -or
            $pmSessionId -isnot [string] -or $pmTopicSlug -isnot [string] -or
            [string]::IsNullOrWhiteSpace($expectedSessionId) -or [string]::IsNullOrWhiteSpace($expectedTopicSlug) -or
            [string]::IsNullOrWhiteSpace($pmSessionId) -or [string]::IsNullOrWhiteSpace($pmTopicSlug) -or
            -not [string]::Equals($pmSessionId, $expectedSessionId, [System.StringComparison]::Ordinal) -or
            -not [string]::Equals($pmTopicSlug, $expectedTopicSlug, [System.StringComparison]::Ordinal)) {
            throw "PM 側檔 topic_slug／session_id 與 Worker 狀態不符或缺少識別，拒絕合併：$pmStatePath"
        }

        # Identity-valid sidecars created before ISSUE-019 may omit these PM-owned collections.
        # Normalize only this in-memory object; never rewrite an older sidecar as a migration.
        $pmCollectionFields = @('formal_risks', 'escalations', 'pm_audit_history')
        $pmPropertyNames = @($pmState.PSObject.Properties | ForEach-Object { $_.Name })
        foreach ($field in $pmCollectionFields) {
            if (-not ($pmPropertyNames -ccontains $field)) {
                $pmState | Add-Member -NotePropertyName $field -NotePropertyValue @()
            } elseif ($pmState.$field -isnot [array]) {
                throw "PM 側檔集合欄位 $field 必須是 JSON array，拒絕合併：$pmStatePath"
            }
        }

        return $pmState
    }

    if ([int]$LegacyState.schema_version -ge 2) {
        throw "Worker state requires its paired pm_state.json: $pmStatePath"
    }

    # Compatibility path for sessions created before pm_state.json existed.
    return [pscustomobject]@{
        schema_version = 1
        revision = 0
        status = if ($LegacyState.status) { $LegacyState.status } else { 'active' }
        archived_at = $LegacyState.archived_at
        pending_items = @($LegacyState.pending_items)
        confirmed_items = @($LegacyState.confirmed_items)
        speakers = @()
        locked_speakers = $LegacyState.pm_locked_speakers
        # Formal risk/escalation records are PM-only. Legacy fields are deliberately not inferred.
        formal_risks = @()
        escalations = @()
        pm_audit_history = @()
    }
}

function Assert-SafeWorkspacePathSegment {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory = $true)][AllowEmptyString()][string]$Value,
        [Parameter(Mandatory = $true)][string]$Name
    )

    if ([string]::IsNullOrWhiteSpace($Value) -or $Value -in @('.', '..') -or [System.IO.Path]::IsPathRooted($Value)) {
        throw "$Name 必須是單一且非空的路徑名稱。"
    }
    if ($Value.IndexOfAny([System.IO.Path]::GetInvalidFileNameChars()) -ge 0 -or
        $Value.Contains('/') -or $Value.Contains('\') -or $Value.EndsWith('.') -or $Value.EndsWith(' ')) {
        throw "$Name 含有不允許的路徑字元：$Value"
    }
}

function Resolve-ExistingFileSystemPath {
    [CmdletBinding()]
    param([Parameter(Mandatory = $true)][string]$Path)

    $fullPath = [System.IO.Path]::GetFullPath($Path)
    $pathRoot = [System.IO.Path]::GetPathRoot($fullPath)
    $separatorChars = [char[]]@([System.IO.Path]::DirectorySeparatorChar, [System.IO.Path]::AltDirectorySeparatorChar)
    $segments = $fullPath.Substring($pathRoot.Length).Split($separatorChars, [System.StringSplitOptions]::RemoveEmptyEntries)
    $resolvedPath = $pathRoot

    # Path.GetFullPath is lexical; resolve each existing component so a Junction cannot hide outside the trust root.
    foreach ($segment in $segments) {
        $candidate = [System.IO.Path]::GetFullPath((Join-Path $resolvedPath $segment))
        if (-not (Test-Path -LiteralPath $candidate -ErrorAction Stop)) {
            $resolvedPath = $candidate
            continue
        }

        $item = Get-Item -LiteralPath $candidate -Force -ErrorAction Stop
        if (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
            try {
                $linkTarget = $item.ResolveLinkTarget($true)
            } catch {
                throw "無法可靠解析工作區路徑連結，拒絕使用：$candidate ($($_.Exception.Message))"
            }
            if ($null -eq $linkTarget) {
                throw "工作區路徑連結沒有可解析的最終位置，拒絕使用：$candidate"
            }
            $resolvedPath = [System.IO.Path]::GetFullPath($linkTarget.FullName)
        } else {
            $resolvedPath = [System.IO.Path]::GetFullPath($item.FullName)
        }
    }

    return [System.IO.Path]::GetFullPath($resolvedPath)
}

function Get-WorkspaceContainedPath {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory = $true)][string]$WorkspaceRoot,
        [Parameter(Mandatory = $true)][ValidateNotNullOrEmpty()][string[]]$Segments
    )

    # Treat the caller-selected root's actual location as the boundary, then check every resolved child component.
    $root = Resolve-ExistingFileSystemPath -Path $WorkspaceRoot
    $rootPrefix = $root.TrimEnd([System.IO.Path]::DirectorySeparatorChar, [System.IO.Path]::AltDirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar
    $candidate = $root
    foreach ($segment in $Segments) {
        Assert-SafeWorkspacePathSegment -Value $segment -Name 'Workspace path segment'
        $candidate = Resolve-ExistingFileSystemPath -Path (Join-Path $candidate $segment)
        $withinRoot = $candidate.Equals($root, [System.StringComparison]::OrdinalIgnoreCase) -or
            $candidate.StartsWith($rootPrefix, [System.StringComparison]::OrdinalIgnoreCase)
        if (-not $withinRoot) {
            throw "解析後路徑超出 WorkspaceRoot：$candidate"
        }
    }
    return $candidate
}

function Merge-SessionSnapshot {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory = $true)]$WorkerState,
        [Parameter(Mandatory = $true)]$PmState,
        [Parameter(Mandatory = $true)]$SpeakersState,
        [Parameter(Mandatory = $true)][object[]]$LiveTranscripts,
        [AllowEmptyCollection()][object[]]$CaseProgressUpdates = @(),
        [AllowEmptyCollection()][object[]]$CaseTaskClosureUpdates = @()
    )

    $confirmedById = [ordered]@{}
    foreach ($item in @($WorkerState.confirmed_items) + @($PmState.confirmed_items)) {
        if ($null -eq $item) { continue }
        $key = [string]$item.id
        if (-not $key) { $key = "legacy-confirmed-$($confirmedById.Count)" }
        $confirmedById[$key] = $item
    }

    $pendingById = [ordered]@{}
    foreach ($item in @($WorkerState.pending_items) + @($PmState.pending_items)) {
        if ($null -eq $item) { continue }
        $key = [string]$item.id
        if (-not $key) { $key = "legacy-pending-$($pendingById.Count)" }
        $pendingById[$key] = $item
    }

    $resolvedPendingIds = @{}
    foreach ($item in $confirmedById.Values) {
        if ($item.source_pending_id) { $resolvedPendingIds[[string]$item.source_pending_id] = $true }
    }
    $riskResolvedPendingIds = @{}
    foreach ($risk in @($PmState.formal_risks)) {
        if ($risk -and $risk.source_pending_id) { $riskResolvedPendingIds[[string]$risk.source_pending_id] = $true }
    }
    $supersededAgentIds = @{}
    foreach ($staleId in @($WorkerState.superseded_agent_candidate_ids)) {
        if ($staleId) { $supersededAgentIds[[string]$staleId] = $true }
    }
    $pmPendingById = @{}
    foreach ($item in @($PmState.pending_items)) {
        if ($item -and $item.id) { $pmPendingById[[string]$item.id] = $item }
    }
    $pendingItems = @($pendingById.Values | Where-Object {
        -not $riskResolvedPendingIds.ContainsKey([string]$_.id) -and
        -not $resolvedPendingIds.ContainsKey([string]$_.id) -and
        -not $supersededAgentIds.ContainsKey([string]$_.id)
    })
    $revisionReviewItems = @()
    foreach ($staleId in $supersededAgentIds.Keys) {
        $pmItem = $pmPendingById[$staleId]
        $hasPmEdits = $pmItem -and (
            @($pmItem.pm_changes).Count -gt 0 -or
            @($pmItem.pm_category_history).Count -gt 0 -or
            @($pmItem.conditions).Count -gt 0 -or
            $pmItem.conditional_resolution -or
            $pmItem.PSObject.Properties['pm_review_status']
        )
        if ($hasPmEdits -and -not $resolvedPendingIds.ContainsKey([string]$staleId) -and
            -not ($pendingItems | Where-Object { [string]$_.id -ceq $staleId })) {
            $pmItem | Add-Member -NotePropertyName needs_revision_review -NotePropertyValue $true -Force
            $pendingItems += $pmItem
        }
        $revisionReviewItems += [pscustomobject]@{
            pending_id = [string]$staleId
            pm_edited = [bool]$hasPmEdits
            decision_status = if ($resolvedPendingIds.ContainsKey([string]$staleId)) { 'confirmed' } else { 'superseded' }
        }
    }
    $confirmedItems = @($confirmedById.Values)
    foreach ($item in $confirmedItems) {
        if ($item.source_pending_id -and $supersededAgentIds.ContainsKey([string]$item.source_pending_id)) {
            $item | Add-Member -NotePropertyName needs_revision_review -NotePropertyValue $true -Force
        }
    }

    $speakersById = [ordered]@{}
    foreach ($speaker in @($SpeakersState.speakers) + @($PmState.speakers)) {
        if ($null -eq $speaker) { continue }
        $speakerKey = [string]$speaker.id
        if (-not $speakerKey) { $speakerKey = "legacy-speaker-$($speakersById.Count)" }
        $speakersById[$speakerKey] = $speaker
    }
    $speakers = @($speakersById.Values)
    $lockedSpeakers = $PmState.locked_speakers
    if ($lockedSpeakers) {
        foreach ($property in $lockedSpeakers.PSObject.Properties) {
            $speaker = $speakers | Where-Object { [string]$_.id -eq [string]$property.Name } | Select-Object -First 1
            if ($speaker) {
                $speaker.name = [string]$property.Value
                $speaker.locked = $true
            }
        }
    }

    $transcripts = @($LiveTranscripts)
    foreach ($transcript in $transcripts) {
        if (-not $transcript.speaker_id) { continue }
        $speaker = $speakers | Where-Object { [string]$_.id -eq [string]$transcript.speaker_id } | Select-Object -First 1
        if ($speaker -and $speaker.locked) { $transcript.speaker = $speaker.name }
    }

    return [pscustomobject]@{
        version = $WorkerState.version
        pm_state_revision = $PmState.revision
        session_id = $WorkerState.session_id
        topic_slug = $WorkerState.topic_slug
        title = $WorkerState.title
        status = if ($PmState.status) { $PmState.status } elseif ($WorkerState.status) { $WorkerState.status } else { 'active' }
        updated_at = (Get-Date).ToString('o')
        speakers = $speakers
        pending_items = $pendingItems
        confirmed_items = $confirmedItems
        analysis_revision_notices = $revisionReviewItems
        formal_risks = @($PmState.formal_risks)
        escalations = @($PmState.escalations)
        pm_audit_history = @($PmState.pm_audit_history)
        live_transcripts = $transcripts
        case_progress_updates = @($CaseProgressUpdates)
        case_task_closure_updates = @($CaseTaskClosureUpdates)
        key_summaries = @(
            [pscustomobject]@{
                stage = '會議即時推進摘要'
                time = (Get-Date).ToString('HH:mm')
                bullets = @(
                    "目前累計已完成 $(@($WorkerState.processed_files).Count) 個錄音分段分析",
                    "待確認追蹤事項: $($pendingItems.Count) 項",
                    "已拍板確認事項: $($confirmedItems.Count) 項"
                )
            }
        )
        carried_over_references = @()
    }
}

function Write-JsonAtomically {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory = $true)][string]$Path,
        [Parameter(Mandatory = $true)]$Value,
        [int]$Depth = 8
    )

    $directory = Split-Path -Parent $Path
    if (-not (Test-Path -LiteralPath $directory -PathType Container)) {
        New-Item -ItemType Directory -Path $directory -Force | Out-Null
    }
    $temporaryPath = "$Path.$([guid]::NewGuid().ToString('N')).tmp"
    $json = ConvertTo-Json -InputObject $Value -Depth $Depth
    $utf8WithoutBom = [System.Text.UTF8Encoding]::new($false)
    [System.IO.File]::WriteAllText($temporaryPath, $json, $utf8WithoutBom)

    try {
        if ([System.IO.File]::Exists($Path)) {
            [System.IO.File]::Move($temporaryPath, $Path, $true)
        } else {
            [System.IO.File]::Move($temporaryPath, $Path)
        }
    } finally {
        if ([System.IO.File]::Exists($temporaryPath)) {
            [System.IO.File]::Delete($temporaryPath)
        }
    }
}

Export-ModuleMember -Function Get-EffectivePmState, Merge-SessionSnapshot, Write-JsonAtomically, Assert-SafeWorkspacePathSegment, Get-WorkspaceContainedPath
