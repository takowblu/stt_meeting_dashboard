$ErrorActionPreference = 'Stop'

$runRoot = Join-Path $env:TEMP ("issue033-worker-" + [guid]::NewGuid().ToString('N'))
$expectedPrefix = [System.IO.Path]::GetFullPath((Join-Path $env:TEMP 'issue033-worker-'))
$workerPath = Join-Path $PSScriptRoot 'agent_worker.ps1'
$templatePath = Join-Path $PSScriptRoot 'fixtures\issue-003\mock-agent-response.template.json'
$fixtureDirectory = Join-Path $runRoot 'mock-agent-fixtures'
$workspaceRoot = Join-Path $runRoot 'workspace'
$topicDirectory = Join-Path $workspaceRoot 'topics\synthetic-topic'
$sessionDirectory = Join-Path $topicDirectory 'sessions\synthetic-session'
$inboxDirectory = Join-Path $sessionDirectory 'audio\inbox'
$processedDirectory = Join-Path $sessionDirectory 'audio\processed'
$segmentsDirectory = Join-Path $sessionDirectory 'segments'

function Write-TestJson {
    param([Parameter(Mandatory = $true)][string]$Path, [Parameter(Mandatory = $true)]$Value)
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

try {
    New-Item -ItemType Directory -Path $fixtureDirectory, $inboxDirectory, $processedDirectory, $segmentsDirectory | Out-Null
    Write-TestJson -Path (Join-Path $topicDirectory 'speakers_directory.json') -Value ([pscustomobject]@{ speakers = @() })
    Write-TestJson -Path (Join-Path $sessionDirectory 'session_state.json') -Value ([pscustomobject]@{
        schema_version = 2
        session_id = 'synthetic-session'
        topic_slug = 'synthetic-topic'
        title = 'ISSUE-033 synthetic unique audio IDs'
        status = 'active'
        version = 0
        processed_files = @()
        pending_items = @()
        confirmed_items = @()
    })
    Write-TestJson -Path (Join-Path $sessionDirectory 'pm_state.json') -Value ([pscustomobject]@{
        schema_version = 1
        revision = 0
        session_id = 'synthetic-session'
        topic_slug = 'synthetic-topic'
        status = 'active'
        pending_items = @()
        confirmed_items = @()
        speakers = @()
        locked_speakers = @{}
    })

    $template = Get-Content -LiteralPath $templatePath -Raw -Encoding utf8
    foreach ($number in @(9, 10)) {
        $segmentId = 'seg_{0:D3}' -f $number
        $audioName = "$segmentId.wav"
        $audioPath = Join-Path $inboxDirectory $audioName
        New-SyntheticSilentWav -Path $audioPath
        $audioHash = (Get-FileHash -LiteralPath $audioPath -Algorithm SHA256).Hash.ToLowerInvariant()
        $fixture = $template.Replace('__AUDIO_SHA256__', $audioHash).Replace('"segment_id": "seg_001"', ('"segment_id": "' + $segmentId + '"'))
        [System.IO.File]::WriteAllText((Join-Path $fixtureDirectory "$segmentId.json"), $fixture, [System.Text.UTF8Encoding]::new($false))
    }

    & $workerPath -WorkspaceRoot $workspaceRoot -Topic 'synthetic-topic' -SessionId 'synthetic-session' -MockAgentFixtureDirectory $fixtureDirectory

    $state = Get-Content -LiteralPath (Join-Path $sessionDirectory 'session_state.json') -Raw -Encoding utf8 | ConvertFrom-Json
    $expectedNames = @('seg_009.wav', 'seg_010.wav')
    $expectedIds = @('seg_009', 'seg_010')
    foreach ($name in $expectedNames) {
        if (-not (Test-Path -LiteralPath (Join-Path $processedDirectory $name) -PathType Leaf)) {
            throw "Worker 未將唯一音檔 ID 歸檔：$name"
        }
    }
    foreach ($id in $expectedIds) {
        if (-not (Test-Path -LiteralPath (Join-Path $segmentsDirectory "$id.json") -PathType Leaf)) {
            throw "Worker 未建立對應唯讀 snapshot：$id"
        }
    }
    $records = @($state.processed_files | Where-Object { $_.segment_id -in $expectedIds })
    if ($records.Count -ne 2 -or @($records.file_name | Sort-Object -Unique).Count -ne 2) {
        throw 'Worker processed_files 未保留兩個不同分段 ID／檔名。'
    }
    if (@(Get-ChildItem -LiteralPath $inboxDirectory -File).Count -ne 0) {
        throw 'Worker 處理後 inbox 仍有未預期音檔。'
    }

    Write-Output 'PASS: Worker creates separate snapshots, processed files, and records for two sequential unique segment IDs.'
    Write-Output 'PASS: both synthetic source files remain accounted for after inbox processing.'
} finally {
    $resolvedRunRoot = [System.IO.Path]::GetFullPath($runRoot)
    if (-not $resolvedRunRoot.StartsWith($expectedPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "Refusing to clean unexpected test path: $resolvedRunRoot"
    }
    if (Test-Path -LiteralPath $resolvedRunRoot) {
        Remove-Item -LiteralPath $resolvedRunRoot -Recurse -Force
    }
}
