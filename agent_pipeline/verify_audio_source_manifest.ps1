$ErrorActionPreference = 'Stop'

$runRoot = Join-Path $env:TEMP ("issue038-source-manifest-" + [guid]::NewGuid().ToString('N'))
$expectedPrefix = [System.IO.Path]::GetFullPath((Join-Path $env:TEMP 'issue038-source-manifest-'))
$workspaceRoot = Join-Path $runRoot 'workspace'
$topicDirectory = Join-Path $workspaceRoot 'topics\synthetic-topic'
$sessionDirectory = Join-Path $topicDirectory 'sessions\synthetic-session'
$inboxDirectory = Join-Path $sessionDirectory 'audio\inbox'
$processedDirectory = Join-Path $sessionDirectory 'audio\processed'
$segmentsDirectory = Join-Path $sessionDirectory 'segments'
$fixtureDirectory = Join-Path $runRoot 'fixtures'
$templatePath = Join-Path $PSScriptRoot 'fixtures\issue-003\mock-agent-response.template.json'
$workerPath = Join-Path $PSScriptRoot 'agent_worker.ps1'

function Write-TestJson {
    param([Parameter(Mandatory = $true)][string]$Path, [Parameter(Mandatory = $true)]$Value)
    $json = ConvertTo-Json -InputObject $Value -Depth 12
    [System.IO.File]::WriteAllText($Path, $json, [System.Text.UTF8Encoding]::new($false))
}

function New-TestSession {
    New-Item -ItemType Directory -Path $fixtureDirectory, $inboxDirectory, $processedDirectory, $segmentsDirectory | Out-Null
    Write-TestJson -Path (Join-Path $topicDirectory 'speakers_directory.json') -Value ([pscustomobject]@{ speakers = @() })
    Write-TestJson -Path (Join-Path $sessionDirectory 'session_state.json') -Value ([pscustomobject]@{
        schema_version = 2; session_id = 'synthetic-session'; topic_slug = 'synthetic-topic';
        title = 'ISSUE-038 source manifest synthetic validation'; status = 'active'; version = 0;
        processed_files = @(); pending_items = @(); confirmed_items = @()
    })
    Write-TestJson -Path (Join-Path $sessionDirectory 'pm_state.json') -Value ([pscustomobject]@{
        schema_version = 1; revision = 0; session_id = 'synthetic-session'; topic_slug = 'synthetic-topic';
        status = 'active'; pending_items = @(); confirmed_items = @(); speakers = @(); locked_speakers = @{}
    })
}

try {
    New-TestSession
    $template = Get-Content -LiteralPath $templatePath -Raw -Encoding utf8
    $sourceHash = 'a1' * 32
    $expected = @(
        @{ id = 'seg_001'; start = 0; end = 60000 },
        @{ id = 'seg_002'; start = 60000; end = 105000 }
    )
    foreach ($segment in $expected) {
        $fileName = "$($segment.id).webm"
        $audioPath = Join-Path $inboxDirectory $fileName
        $markerByte = [byte][int]($segment.start / 1000)
        [System.IO.File]::WriteAllBytes($audioPath, [byte[]](0x10, 0x20, 0x30, $markerByte))
        $audioHash = (Get-FileHash -LiteralPath $audioPath -Algorithm SHA256).Hash.ToLowerInvariant()
        $response = $template.Replace('__AUDIO_SHA256__', $audioHash).Replace('"segment_id": "seg_001"', ('"segment_id": "' + $segment.id + '"'))
        [System.IO.File]::WriteAllText((Join-Path $fixtureDirectory "$($segment.id).json"), $response, [System.Text.UTF8Encoding]::new($false))
        Write-TestJson -Path (Join-Path $inboxDirectory "$fileName.source.json") -Value ([pscustomobject]@{
            schema_version = 1; segment_id = $segment.id; file_name = $fileName;
            source_file_name = 'source.m4a'; source_sha256 = $sourceHash;
            source_start_ms = $segment.start; source_end_ms = $segment.end; source_duration_ms = 105000
        })
    }

    & $workerPath -WorkspaceRoot $workspaceRoot -Topic 'synthetic-topic' -SessionId 'synthetic-session' -MockAgentFixtureDirectory $fixtureDirectory
    $statePath = Join-Path $sessionDirectory 'session_state.json'
    $state = Get-Content -LiteralPath $statePath -Raw -Encoding utf8 | ConvertFrom-Json
    foreach ($segment in $expected) {
        $audioName = "$($segment.id).webm"
        $manifestName = "$audioName.source.json"
        $snapshot = Get-Content -LiteralPath (Join-Path $segmentsDirectory "$($segment.id).json") -Raw -Encoding utf8 | ConvertFrom-Json
        $record = @($state.processed_files | Where-Object { $_.segment_id -eq $segment.id }) | Select-Object -First 1
        if (-not (Test-Path -LiteralPath (Join-Path $processedDirectory $audioName) -PathType Leaf) -or
            -not (Test-Path -LiteralPath (Join-Path $processedDirectory $manifestName) -PathType Leaf)) {
            throw "Worker 未將音檔及來源 sidecar 一起歸檔：$($segment.id)"
        }
        if ([string]$snapshot.source_audio.source_sha256 -cne $sourceHash -or
            [string]$snapshot.source_audio.source_file_name -cne 'source.m4a' -or
            [int64]$snapshot.source_audio.source_start_ms -ne $segment.start -or
            [int64]$snapshot.source_audio.source_end_ms -ne $segment.end) {
            throw "snapshot 未保留正確來源音檔 hash／起訖：$($segment.id)"
        }
        if (-not $record -or [string]$record.source_sha256 -cne $sourceHash -or
            [string]$record.source_file_name -cne 'source.m4a' -or
            [int64]$record.source_start_ms -ne $segment.start -or
            [int64]$record.source_end_ms -ne $segment.end) {
            throw "session_state processed_files 未保留正確來源音檔 hash／起訖：$($segment.id)"
        }
    }
    if (@(Get-ChildItem -LiteralPath $inboxDirectory -File).Count -ne 0) { throw '成功歸檔後 inbox 仍有音檔或 sidecar。' }

    # The processed sidecars remain available when the Worker rebuilds the publication.
    & $workerPath -WorkspaceRoot $workspaceRoot -Topic 'synthetic-topic' -SessionId 'synthetic-session' -MockAgentFixtureDirectory $fixtureDirectory
    $dashboardText = Get-Content -LiteralPath (Join-Path $sessionDirectory 'dashboard_data.js') -Raw -Encoding utf8
    if (-not $dashboardText.Contains('transcript-001')) { throw 'Worker 重建 dashboard 時未回讀已驗證的 segment snapshot。' }

    $badName = 'seg_003.webm'
    [System.IO.File]::WriteAllBytes((Join-Path $inboxDirectory $badName), [byte[]](0x40, 0x50, 0x60))
    Write-TestJson -Path (Join-Path $inboxDirectory "$badName.source.json") -Value ([pscustomobject]@{
        schema_version = 1; segment_id = 'seg_003'; file_name = $badName;
        source_file_name = 'source.m4a'; source_sha256 = 'INVALID';
        source_start_ms = 0; source_end_ms = 1000; source_duration_ms = 2000
    })
    $stateBeforeBadManifest = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($statePath))
    $rejected = $false
    try {
        & $workerPath -WorkspaceRoot $workspaceRoot -Topic 'synthetic-topic' -SessionId 'synthetic-session' -MockAgentFixtureDirectory $fixtureDirectory
    } catch {
        $rejected = $true
    }
    if (-not $rejected) { throw 'Worker 接受了無效的來源 SHA-256 sidecar。' }
    if (-not (Test-Path -LiteralPath (Join-Path $inboxDirectory $badName) -PathType Leaf)) { throw '無效 sidecar 對應音檔未保留於 inbox。' }
    $stateAfterBadManifest = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($statePath))
    if ($stateBeforeBadManifest -cne $stateAfterBadManifest) {
        throw '無效 sidecar 導致 Worker 狀態有副作用。'
    }

    Write-Output 'PASS: Worker validates synthetic source manifests and carries source filename, SHA-256, and offsets into immutable snapshots and processed_files.'
    Write-Output 'PASS: audio and sidecar are archived together; a later dashboard publish still reads the bound snapshot.'
    Write-Output 'PASS: malformed source metadata fails closed, leaves its audio in inbox, and does not alter Worker state.'
    Write-Output 'LIMIT: these synthetic byte fixtures verify metadata plumbing only, not WebM validity or transcription capability.'
} finally {
    $resolvedRunRoot = [System.IO.Path]::GetFullPath($runRoot)
    if (-not $resolvedRunRoot.StartsWith($expectedPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "Refusing to clean unexpected test path: $resolvedRunRoot"
    }
    if (Test-Path -LiteralPath $resolvedRunRoot) { Remove-Item -LiteralPath $resolvedRunRoot -Recurse -Force }
}
