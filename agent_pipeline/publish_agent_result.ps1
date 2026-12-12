[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$WorkspaceRoot,
    [Parameter(Mandatory = $true)][ValidatePattern('^[A-Za-z0-9][A-Za-z0-9_-]{0,119}$')][string]$TopicSlug,
    [Parameter(Mandatory = $true)][ValidatePattern('^[A-Za-z0-9][A-Za-z0-9_-]{0,119}$')][string]$SessionId,
    [Parameter(Mandatory = $true)][ValidatePattern('^[A-Za-z0-9][A-Za-z0-9_-]{0,119}$')][string]$SegmentId,
    [Parameter(Mandatory = $true)][ValidateRange(1, 2147483647)][int]$TranscriptRevision,
    [Parameter(Mandatory = $true)][ValidateScript({ Test-Path -LiteralPath $_ -PathType Leaf })][string]$ResultJsonPath
)

$ErrorActionPreference = 'Stop'
$contractPath = Join-Path $PSScriptRoot 'state_contract.psm1'
$adapterPath = Join-Path $PSScriptRoot 'agent_result_adapter.psm1'
Import-Module $contractPath -Force
Import-Module $adapterPath -Force

if (-not (Test-Path -LiteralPath $WorkspaceRoot -PathType Container)) {
    throw "找不到工作區目錄：$WorkspaceRoot"
}
$resolvedRoot = (Get-Item -LiteralPath $WorkspaceRoot -Force -ErrorAction Stop).FullName
$sessionRoot = Get-WorkspaceContainedPath -WorkspaceRoot $resolvedRoot -Segments @('topics', $TopicSlug, 'sessions', $SessionId)
$handoffRoot = Get-WorkspaceContainedPath -WorkspaceRoot $resolvedRoot -Segments @('topics', $TopicSlug, 'sessions', $SessionId, 'transcript_handoff')
$resultRoot = Get-WorkspaceContainedPath -WorkspaceRoot $resolvedRoot -Segments @('topics', $TopicSlug, 'sessions', $SessionId, 'analysis_handoff')
if (-not (Test-Path -LiteralPath $sessionRoot -PathType Container) -or
    -not (Test-Path -LiteralPath $handoffRoot -PathType Container)) {
    throw '找不到目標場次或 transcript_handoff 目錄。'
}
if (-not (Test-Path -LiteralPath $resultRoot -PathType Container)) {
    New-Item -ItemType Directory -Path $resultRoot -Force -ErrorAction Stop | Out-Null
    $resultRoot = Get-WorkspaceContainedPath -WorkspaceRoot $resolvedRoot -Segments @('topics', $TopicSlug, 'sessions', $SessionId, 'analysis_handoff')
}

$handoffFiles = @(Get-ChildItem -LiteralPath $handoffRoot -File -Filter "$SegmentId.r*.json" -ErrorAction Stop | ForEach-Object {
    if ($_.BaseName -match ('^' + [regex]::Escape($SegmentId) + '\.r([1-9][0-9]*)$')) {
        $revision = 0L
        if ([int64]::TryParse($Matches[1], [ref]$revision)) { [pscustomobject]@{ File = $_; Revision = $revision } }
    }
} | Sort-Object Revision -Descending)
if ($handoffFiles.Count -eq 0 -or [int64]$handoffFiles[0].Revision -ne $TranscriptRevision) {
    throw "Agent result revision $TranscriptRevision is not the latest transcript handoff for $SegmentId."
}

$handoffPath = Get-WorkspaceContainedPath -WorkspaceRoot $resolvedRoot -Segments @('topics', $TopicSlug, 'sessions', $SessionId, 'transcript_handoff', $handoffFiles[0].File.Name)
$handoff = Get-Content -LiteralPath $handoffPath -Raw -Encoding utf8 -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
if ([int]$handoff.schema_version -ne 1 -or
    [string]$handoff.adapter -cne 'local-stt-transcript' -or
    [string]$handoff.segment_id -cne $SegmentId -or
    [int64]$handoff.transcript_revision -ne $TranscriptRevision -or
    [string]::IsNullOrWhiteSpace([string]$handoff.transcript_id) -or
    [string]::IsNullOrWhiteSpace([string]$handoff.instruction) -or
    [string]$handoff.instruction -notmatch 'text only|逐字稿文字') {
    throw '最新 Dashboard transcript handoff 的 schema、識別或 text-only instruction 無效。'
}

$sourceResultPath = [System.IO.Path]::GetFullPath($ResultJsonPath)
$jsonText = [System.IO.File]::ReadAllText($sourceResultPath, [System.Text.Encoding]::UTF8)
$result = $jsonText | ConvertFrom-Json -ErrorAction Stop
if ($null -eq $result -or $result -is [array] -or
    [int]$result.schema_version -ne 1 -or
    [string]$result.adapter -cne 'agent-session-result' -or
    [string]$result.segment_id -cne $SegmentId -or
    [string]$result.audio_sha256 -cne [string]$handoff.audio_sha256 -or
    [string]$result.transcript_id -cne [string]$handoff.transcript_id -or
    [int64]$result.transcript_revision -ne $TranscriptRevision -or
    $null -eq $result.PSObject.Properties['case_progress'] -or
    $null -eq $result.PSObject.Properties['extracted_actions']) {
    throw 'Agent result 的 schema、segment、SHA-256、transcript revision 或必要欄位無效。'
}

$transcriptRows = @($handoff.transcript_text)
$resultRows = @($result.transcripts)
if ($transcriptRows.Count -eq 0 -or $resultRows.Count -ne $transcriptRows.Count) {
    throw 'Agent result transcript rows are missing or do not match the handoff count.'
}
$resultById = @{}
foreach ($row in $resultRows) { $resultById[[string]$row.id] = $row }
foreach ($sourceRow in $transcriptRows) {
    $row = $resultById[[string]$sourceRow.transcript_id]
    $offsetMs = if ($handoff.source_audio) { [int64]$handoff.source_audio.source_start_ms } else { 0L }
    $expectedTime = Get-AgentSourceTime -Milliseconds ($offsetMs + [int64]$sourceRow.start_ms)
    if (-not $row -or
        [int64]$row.start_ms -ne [int64]$sourceRow.start_ms -or
        [int64]$row.end_ms -ne [int64]$sourceRow.end_ms -or
        [string]$row.speaker_id -cne [string]$sourceRow.speaker_id -or
        [string]$row.speaker -cne [string]$sourceRow.speaker_id -or
        [string]$row.text -cne [string]$sourceRow.text -or
        [string]$row.time -cne $expectedTime) {
        throw "Agent result altered the Dashboard transcript row '$($sourceRow.transcript_id)'."
    }
}

$caseTaskContext = if ($handoff.PSObject.Properties['case_task_context']) { $handoff.case_task_context } else { $null }
$closureCandidates = @($result.case_task_closure_candidates | Where-Object { $null -ne $_ })
Assert-AgentSessionPayload `
    -SegmentId $SegmentId `
    -AudioSha256 ([string]$handoff.audio_sha256) `
    -SourceAudio $handoff.source_audio `
    -ClaimedSourceAudio $result.source_audio `
    -Transcripts $resultRows `
    -ExtractedActions @($result.extracted_actions) `
    -StageSummary $result.stage_summary `
    -CaseProgress $result.case_progress `
    -CaseTaskContext $caseTaskContext `
    -CaseTaskClosureCandidates $closureCandidates `
    -TopicSlug $TopicSlug | Out-Null

# Recheck the newest revision immediately before the atomic publish. Worker still revalidates it at consumption time.
$latestNow = @(Get-ChildItem -LiteralPath $handoffRoot -File -Filter "$SegmentId.r*.json" -ErrorAction Stop | ForEach-Object {
    if ($_.BaseName -match ('^' + [regex]::Escape($SegmentId) + '\.r([1-9][0-9]*)$')) {
        $revision = 0L
        if ([int64]::TryParse($Matches[1], [ref]$revision)) { [pscustomobject]@{ Revision = $revision } }
    }
} | Sort-Object Revision -Descending | Select-Object -First 1)
if ($latestNow.Count -eq 0 -or [int64]$latestNow[0].Revision -ne $TranscriptRevision) {
    throw 'Transcript handoff changed while preparing the Agent result; result was not published.'
}

$targetName = "$SegmentId.r$TranscriptRevision.json"
$targetPath = Get-WorkspaceContainedPath -WorkspaceRoot $resolvedRoot -Segments @('topics', $TopicSlug, 'sessions', $SessionId, 'analysis_handoff', $targetName)
if (Test-Path -LiteralPath $targetPath) { throw "Agent result already exists; refusing to overwrite: $targetName" }
$temporaryName = ".$SegmentId.r$TranscriptRevision.$([guid]::NewGuid().ToString('N')).tmp"
$temporaryPath = Get-WorkspaceContainedPath -WorkspaceRoot $resolvedRoot -Segments @('topics', $TopicSlug, 'sessions', $SessionId, 'analysis_handoff', $temporaryName)
try {
    $encoding = [System.Text.UTF8Encoding]::new($false)
    $temporaryBytes = $encoding.GetBytes($jsonText)
    $temporaryStream = [System.IO.File]::Open($temporaryPath, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None)
    try {
        $temporaryStream.Write($temporaryBytes, 0, $temporaryBytes.Length)
        $temporaryStream.Flush($true)
    } finally {
        $temporaryStream.Dispose()
    }
    [System.IO.File]::Move($temporaryPath, $targetPath)
} finally {
    if (Test-Path -LiteralPath $temporaryPath -PathType Leaf) { Remove-Item -LiteralPath $temporaryPath -Force -ErrorAction SilentlyContinue }
}
Write-Output "Agent result atomically published: $TopicSlug/$SessionId/$targetName"
