$ErrorActionPreference = 'Stop'

$workspaceBase = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\test_workspace\runs'))
$runRoot = Join-Path $workspaceBase ("issue043-agent-result-publish-" + [guid]::NewGuid().ToString('N'))
$expectedPrefix = [System.IO.Path]::GetFullPath((Join-Path $workspaceBase 'issue043-agent-result-publish-'))
$workspace = Join-Path $runRoot 'workspace'
$topic = 'topic-publish'
$session = 'session-publish'
$segment = 'seg_001'
$handoffDirectory = Join-Path $workspace "topics\$topic\sessions\$session\transcript_handoff"
$resultDirectory = Join-Path $workspace "topics\$topic\sessions\$session\analysis_handoff"
$handoffR1Path = Join-Path $handoffDirectory "$segment.r1.json"
$handoffR2Path = Join-Path $handoffDirectory "$segment.r2.json"
$agentJsonPath = Join-Path $runRoot 'agent-result.json'
$publisherPath = Join-Path $PSScriptRoot 'publish_agent_result.ps1'

function Write-TestJson {
    param([Parameter(Mandatory = $true)][string]$Path, [Parameter(Mandatory = $true)]$Value)
    [System.IO.File]::WriteAllText($Path, (ConvertTo-Json -InputObject $Value -Depth 16), [System.Text.UTF8Encoding]::new($false))
}

function New-Handoff {
    param([Parameter(Mandatory = $true)][int]$Revision)
    return [pscustomobject]@{
        schema_version = 1; adapter = 'local-stt-transcript'; segment_id = $segment
        audio_sha256 = ('a' * 64); transcript_id = "$segment-r$Revision"; transcript_revision = $Revision
        source_audio = $null; instruction = 'Analyze transcript text only. Do not request, locate, or transmit audio bytes.'
        transcript_text = @([pscustomobject]@{
            transcript_id = 'TR_001'; start_ms = 1000; end_ms = 2500; speaker_id = 'speaker_1'; text = "Synthetic transcript revision $Revision"
        })
        case_task_context = [pscustomobject]@{ schema_version = 1; status = 'ready'; topic_slug = $topic; case_state_revision = 1; open_tasks = @() }
    }
}

try {
    New-Item -ItemType Directory -Path $handoffDirectory, $resultDirectory -Force | Out-Null
    Write-TestJson -Path $handoffR1Path -Value (New-Handoff -Revision 1)
    Write-TestJson -Path $handoffR2Path -Value (New-Handoff -Revision 2)
    $handoff = Get-Content -LiteralPath $handoffR2Path -Raw -Encoding utf8 | ConvertFrom-Json
    $result = [pscustomobject]@{
        schema_version = 1; adapter = 'agent-session-result'; segment_id = $segment
        audio_sha256 = $handoff.audio_sha256; transcript_id = $handoff.transcript_id; transcript_revision = 2
        source_audio = $null
        transcripts = @([pscustomobject]@{
            id = 'TR_001'; time = '00:00:01'; start_ms = 1000; end_ms = 2500
            speaker_id = 'speaker_1'; speaker = 'speaker_1'; text = $handoff.transcript_text[0].text
        })
        stage_summary = [pscustomobject]@{ stage = 'Synthetic review'; bullets = @('One supported point') }
        case_progress = [pscustomobject]@{ summary = 'Synthetic progress'; bullets = @('One supported progress item') }
        extracted_actions = @()
        case_task_closure_candidates = @()
    }
    Write-TestJson -Path $agentJsonPath -Value $result

    $publishedPath = Join-Path $resultDirectory "$segment.r2.json"
    $published = & $publisherPath -WorkspaceRoot $workspace -TopicSlug $topic -SessionId $session -SegmentId $segment -TranscriptRevision 2 -ResultJsonPath $agentJsonPath
    if (-not (Test-Path -LiteralPath $publishedPath -PathType Leaf) -or -not $published.Contains('seg_001.r2.json')) {
        throw 'Valid current-revision Agent result was not published to the revision path.'
    }
    $publishedHash = (Get-FileHash -LiteralPath $publishedPath -Algorithm SHA256).Hash
    $publishedJson = Get-Content -LiteralPath $publishedPath -Raw -Encoding utf8 | ConvertFrom-Json
    if ([int64]$publishedJson.transcript_revision -ne 2 -or [string]$publishedJson.transcripts[0].text -cne [string]$handoff.transcript_text[0].text) {
        throw 'Published Agent result does not preserve the validated revision and transcript row.'
    }

    $overwriteRejected = $false
    try { & $publisherPath -WorkspaceRoot $workspace -TopicSlug $topic -SessionId $session -SegmentId $segment -TranscriptRevision 2 -ResultJsonPath $agentJsonPath *> $null }
    catch { $overwriteRejected = $true }
    if (-not $overwriteRejected -or (Get-FileHash -LiteralPath $publishedPath -Algorithm SHA256).Hash -cne $publishedHash) {
        throw 'Publisher overwrote an existing result or modified it before rejecting the duplicate.'
    }

    $staleRejected = $false
    try { & $publisherPath -WorkspaceRoot $workspace -TopicSlug $topic -SessionId $session -SegmentId $segment -TranscriptRevision 1 -ResultJsonPath $agentJsonPath *> $null }
    catch { $staleRejected = $true }
    if (-not $staleRejected -or (Test-Path -LiteralPath (Join-Path $resultDirectory "$segment.r1.json"))) {
        throw 'Publisher accepted a result for a superseded transcript revision.'
    }

    $badResult = $result | ConvertTo-Json -Depth 16 | ConvertFrom-Json
    $badResult.transcripts[0].text = 'Altered row'
    Write-TestJson -Path $agentJsonPath -Value $badResult
    $alteredRejected = $false
    try { & $publisherPath -WorkspaceRoot $workspace -TopicSlug $topic -SessionId $session -SegmentId $segment -TranscriptRevision 2 -ResultJsonPath $agentJsonPath *> $null }
    catch { $alteredRejected = $true }
    $leftoverTemporary = @(Get-ChildItem -LiteralPath $resultDirectory -File -Filter '.*.tmp' -ErrorAction Stop)
    if (-not $alteredRejected -or $leftoverTemporary.Count -gt 0) {
        throw 'Publisher accepted altered transcript text or left a publish temporary behind.'
    }

    Write-Output 'PASS: current transcript revision, IDs, hash, transcript rows, summary and case progress validate before atomic publication.'
    Write-Output 'PASS: duplicate output and stale revision are rejected; altered transcript text is not published.'
    Write-Output 'LIMIT: synthetic JSON only; the Worker remains authoritative and no model, browser or real audio was used.'
} finally {
    $resolvedRunRoot = [System.IO.Path]::GetFullPath($runRoot)
    if (-not $resolvedRunRoot.StartsWith($expectedPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "Refusing to clean unexpected test path: $resolvedRunRoot"
    }
    if (Test-Path -LiteralPath $resolvedRunRoot) { Remove-Item -LiteralPath $resolvedRunRoot -Recurse -Force }
}
