function Assert-MockAgentPayload {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory = $true)][string]$FixtureId,
        [Parameter(Mandatory = $true)][object[]]$Transcripts,
        [Parameter(Mandatory = $true)][AllowEmptyCollection()][object[]]$ExtractedActions
    )

    if (-not $FixtureId) { throw 'mock agent payload 缺少 fixture_id。' }
    if (-not $Transcripts -or @($Transcripts).Count -eq 0) { throw 'mock agent payload 缺少 transcript。' }

    $transcriptById = @{}
    foreach ($transcript in @($Transcripts)) {
        if (-not $transcript.id -or -not $transcript.speaker_id -or -not $transcript.text -or
            -not $transcript.time -or $null -eq $transcript.start_ms -or $null -eq $transcript.end_ms) {
            throw 'mock transcript 欄位不完整。'
        }
        if ([int]$transcript.start_ms -lt 0 -or [int]$transcript.end_ms -le [int]$transcript.start_ms) {
            throw 'mock transcript 時間區間無效。'
        }
        if ([string]$transcript.speaker -ne [string]$transcript.speaker_id) {
            throw 'mock transcript speaker 必須保留未識別的 speaker_id，不得自行映射姓名。'
        }
        $transcriptById[[string]$transcript.id] = $transcript
    }

    foreach ($action in @($ExtractedActions)) {
        if ([string]$action.type -ne 'PENDING') {
            throw 'mock adapter 僅支援待確認 action fixture；正式確認分類尚未由此驗收。'
        }
        if (-not $action.id_hint -or -not $action.title -or -not $action.prompt -or
            -not $action.source_transcript_id -or -not $action.source_quote) {
            throw 'mock pending action 欄位不完整。'
        }
        $sourceTranscript = $transcriptById[[string]$action.source_transcript_id]
        if (-not $sourceTranscript -or
            [string]$sourceTranscript.time -ne [string]$action.source_time -or
            [string]$sourceTranscript.speaker_id -ne [string]$action.source_speaker_id -or
            -not ([string]$sourceTranscript.text).Contains([string]$action.source_quote)) {
            throw 'mock action 引用無法回查逐字稿。'
        }
    }

    return $true
}

function Read-MockAgentResponse {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory = $true)][string]$AudioPath,
        [Parameter(Mandatory = $true)][string]$FixtureDirectory,
        [Parameter(Mandatory = $true)][string]$SegmentId
    )

    $fixturePath = Join-Path $FixtureDirectory "$SegmentId.json"
    if (-not (Test-Path -LiteralPath $fixturePath -PathType Leaf)) {
        throw "找不到 mock agent fixture；音檔保留在 inbox：$fixturePath"
    }

    try {
        $response = Get-Content -LiteralPath $fixturePath -Raw -Encoding utf8 | ConvertFrom-Json
    } catch {
        throw "mock agent fixture JSON 無法解析；音檔保留在 inbox：$fixturePath；$($_.Exception.Message)"
    }

    $audioHash = (Get-FileHash -LiteralPath $AudioPath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($response.schema_version -ne 1 -or $response.adapter -ne 'mock-agent-fixture') {
        throw "mock agent fixture schema／adapter 不符；音檔保留在 inbox：$fixturePath"
    }
    if ([string]$response.segment_id -ne $SegmentId) {
        throw "mock agent fixture segment_id 不符；音檔保留在 inbox：$fixturePath"
    }
    if ([string]$response.audio_sha256 -ne $audioHash) {
        throw "mock agent fixture 音檔 SHA-256 不符；音檔保留在 inbox：$fixturePath"
    }

    try {
        Assert-MockAgentPayload `
            -FixtureId ([string]$response.fixture_id) `
            -Transcripts @($response.transcripts) `
            -ExtractedActions @($response.extracted_actions) | Out-Null
    } catch {
        throw "mock agent fixture 內容不符；音檔保留在 inbox：$fixturePath；$($_.Exception.Message)"
    }

    return [pscustomobject]@{
        analysis_source = 'mock_agent_fixture'
        analysis_schema_version = 1
        fixture_id = [string]$response.fixture_id
        audio_sha256 = $audioHash
        transcripts = @($response.transcripts)
        extracted_actions = @($response.extracted_actions)
    }
}

Export-ModuleMember -Function Assert-MockAgentPayload, Read-MockAgentResponse
