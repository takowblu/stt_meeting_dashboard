[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'state_contract.psm1') -Force

function Assert-Rejected {
    param([scriptblock]$Action, [string]$Description)
    $rejected = $false
    try { & $Action } catch {
        if ($_.Exception.Message -notmatch '路徑名稱|路徑字元|超出 WorkspaceRoot|路徑連結') {
            throw "測試案例因非路徑驗證錯誤而失敗：$Description；$($_.Exception.Message)"
        }
        $rejected = $true
    }
    if (-not $rejected) { throw "未拒絕非法路徑輸入：$Description" }
}

$tempRoot = [System.IO.Path]::GetFullPath($env:TEMP)
$runRoot = Join-Path $tempRoot "issue-027-$([guid]::NewGuid().ToString('N'))"
$expectedPrefix = $tempRoot.TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar
if (-not $runRoot.StartsWith($expectedPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "驗證副本超出 TEMP 目錄，停止執行：$runRoot"
}

$workspace = Join-Path $runRoot 'workspace'
$outside = Join-Path $runRoot 'outside'
$canaryPath = Join-Path $outside 'canary.txt'
$manageScript = Join-Path $PSScriptRoot '..\manage_session.ps1'
$workerScript = Join-Path $PSScriptRoot 'agent_worker.ps1'
New-Item -ItemType Directory -Path $workspace, $outside -Force | Out-Null
[System.IO.File]::WriteAllText($canaryPath, 'synthetic-canary')

try {
    foreach ($valid in @('product-strategy', '2026-11-24_kickoff', 'topic.with.dot')) {
        Assert-SafeWorkspacePathSegment -Value $valid -Name 'test'
    }
    foreach ($invalid in @('', '.', '..', '..\escape', '../escape', 'C:\escape', 'folder:stream', 'bad?name', 'trailing.', 'trailing ')) {
        Assert-Rejected { Assert-SafeWorkspacePathSegment -Value $invalid -Name 'test' } $invalid
    }

    $safeResolved = Get-WorkspaceContainedPath -WorkspaceRoot $workspace -Segments @('topics', 'valid-topic', 'sessions', '2026-11-24_kickoff')
    $expectedSession = [System.IO.Path]::GetFullPath((Join-Path $workspace 'topics\valid-topic\sessions\2026-11-24_kickoff'))
    if ($safeResolved -ne $expectedSession) { throw "合法路徑解析錯誤：$safeResolved" }
    Assert-Rejected { Get-WorkspaceContainedPath -WorkspaceRoot $workspace -Segments @('topics', '..', 'outside') } 'canonical path escape'

    $topicsDirectory = Join-Path $workspace 'topics'
    $insideTopic = Join-Path $topicsDirectory 'real-topic'
    $insideLink = Join-Path $topicsDirectory 'inside-alias'
    $insideSymlink = Join-Path $topicsDirectory 'inside-symbolic-alias'
    $outsideTarget = Join-Path $outside 'external-topic'
    $outsideLink = Join-Path $topicsDirectory 'external-alias'
    $outsideSymlink = Join-Path $topicsDirectory 'external-symbolic-alias'
    $workspaceAlias = Join-Path $runRoot 'workspace-alias'
    $workspaceSymbolicAlias = Join-Path $runRoot 'workspace-symbolic-alias'
    New-Item -ItemType Directory -Path $topicsDirectory, $insideTopic, $outsideTarget -Force | Out-Null
    New-Item -ItemType Junction -Path $insideLink -Target $insideTopic | Out-Null
    New-Item -ItemType Junction -Path $outsideLink -Target $outsideTarget | Out-Null
    New-Item -ItemType Junction -Path $workspaceAlias -Target $workspace | Out-Null
    $symbolicLinksSupported = $true
    try {
        New-Item -ItemType SymbolicLink -Path $insideSymlink -Target $insideTopic | Out-Null
        New-Item -ItemType SymbolicLink -Path $outsideSymlink -Target $outsideTarget | Out-Null
        New-Item -ItemType SymbolicLink -Path $workspaceSymbolicAlias -Target $workspace | Out-Null
    } catch {
        if ($_.Exception -isnot [System.UnauthorizedAccessException] -and $_.Exception.Message -notmatch 'privilege|permission|access is denied|權限|存取遭拒') { throw }
        foreach ($linkPath in @($insideSymlink, $outsideSymlink, $workspaceSymbolicAlias)) {
            if (Test-Path -LiteralPath $linkPath) { Remove-Item -LiteralPath $linkPath -Force }
        }
        $symbolicLinksSupported = $false
        Write-Output "SKIP: symbolic-link cases require Windows symbolic-link privileges; Junction cases remain active. ($($_.Exception.Message))"
    }

    $insideResolved = Get-WorkspaceContainedPath -WorkspaceRoot $workspace -Segments @('topics', 'inside-alias', 'sessions', 'inside-session')
    $expectedInside = [System.IO.Path]::GetFullPath((Join-Path $insideTopic 'sessions\inside-session'))
    if ($insideResolved -ne $expectedInside) { throw "工作區內 Junction 未解析到正確目標：$insideResolved" }
    if ($symbolicLinksSupported) {
        $insideSymlinkResolved = Get-WorkspaceContainedPath -WorkspaceRoot $workspace -Segments @('topics', 'inside-symbolic-alias', 'sessions', 'inside-session')
        if ($insideSymlinkResolved -ne $expectedInside) { throw "工作區內 symbolic link 未解析到正確目標：$insideSymlinkResolved" }
    }
    & $manageScript -Action New-Topic -WorkspaceRoot $workspace -Topic 'inside-alias' -TopicName '合成內部連結主題'
    if (-not (Test-Path -LiteralPath (Join-Path $insideTopic 'speakers_directory.json') -PathType Leaf)) { throw '工作區內 Junction 未能維持合法 New-Topic 操作。' }
    $rootAliasResolved = Get-WorkspaceContainedPath -WorkspaceRoot $workspaceAlias -Segments @('topics', 'real-topic', 'sessions', 'alias-root-session')
    $expectedRootAlias = [System.IO.Path]::GetFullPath((Join-Path $workspace 'topics\real-topic\sessions\alias-root-session'))
    if ($rootAliasResolved -ne $expectedRootAlias) { throw "WorkspaceRoot Junction 未解析到正確信任根：$rootAliasResolved" }
    if ($symbolicLinksSupported) {
        $rootSymbolicAliasResolved = Get-WorkspaceContainedPath -WorkspaceRoot $workspaceSymbolicAlias -Segments @('topics', 'real-topic', 'sessions', 'symbolic-alias-root-session')
        $expectedRootSymbolicAlias = [System.IO.Path]::GetFullPath((Join-Path $workspace 'topics\real-topic\sessions\symbolic-alias-root-session'))
        if ($rootSymbolicAliasResolved -ne $expectedRootSymbolicAlias) { throw "WorkspaceRoot symbolic link 未解析到正確信任根：$rootSymbolicAliasResolved" }
    }

    Assert-Rejected { Get-WorkspaceContainedPath -WorkspaceRoot $workspace -Segments @('topics', 'external-alias', 'sessions', 'victim') } 'external topic junction'
    if ($symbolicLinksSupported) {
        Assert-Rejected { Get-WorkspaceContainedPath -WorkspaceRoot $workspace -Segments @('topics', 'external-symbolic-alias', 'sessions', 'victim') } 'external topic symbolic link'
    }
    Assert-Rejected { & $workerScript -WorkspaceRoot $workspace -Topic 'external-alias' -SessionId 'victim' } 'Worker external junction'
    Assert-Rejected { & $manageScript -Action New-Topic -WorkspaceRoot $workspace -Topic 'external-alias' } 'New-Topic external junction'
    Assert-Rejected { & $manageScript -Action New-Session -WorkspaceRoot $workspace -Topic 'external-alias' -SessionId 'victim' } 'New-Session external junction'
    Assert-Rejected { & $manageScript -Action Archive-Session -WorkspaceRoot $workspace -Topic 'external-alias' -SessionId 'victim' } 'Archive-Session external junction'
    if (Test-Path -LiteralPath (Join-Path $outsideTarget 'speakers_directory.json') -PathType Leaf) { throw '拒絕外部 New-Topic Junction 後仍在外部建立講者檔。' }
    if (Test-Path -LiteralPath (Join-Path $outsideTarget 'sessions')) { throw '拒絕外部 session Junction 後仍建立外部 sessions 目錄。' }
    if ((Get-Content -LiteralPath $canaryPath -Raw) -ne 'synthetic-canary') { throw '拒絕外部 Junction 後 Workspace 外 canary 被修改。' }

    Assert-Rejected { & $workerScript -WorkspaceRoot $workspace -Topic '..\..\outside' -SessionId 'victim' } 'Worker topic traversal'
    Assert-Rejected { & $workerScript -WorkspaceRoot $workspace -Topic 'valid-topic' -SessionId '..\..\victim' } 'Worker session traversal'
    Assert-Rejected { & $manageScript -Action New-Topic -WorkspaceRoot $workspace -Topic '..\..\outside-topic' } 'New-Topic traversal'
    Assert-Rejected { & $manageScript -Action New-Session -WorkspaceRoot $workspace -Topic '..\..\outside-topic' -SessionId 'valid-session' } 'New-Session topic traversal'
    Assert-Rejected { & $manageScript -Action New-Session -WorkspaceRoot $workspace -Topic 'valid-topic' -SessionId '..\..\outside-session' } 'New-Session traversal'
    Assert-Rejected { & $manageScript -Action Archive-Session -WorkspaceRoot $workspace -Topic '..\..\outside-topic' -SessionId 'valid-session' } 'Archive-Session topic traversal'
    Assert-Rejected { & $manageScript -Action Archive-Session -WorkspaceRoot $workspace -Topic 'valid-topic' -SessionId '..\..\outside-session' } 'Archive-Session traversal'

    if ((Get-Content -LiteralPath $canaryPath -Raw) -ne 'synthetic-canary') { throw 'Workspace 外 canary 被修改。' }
    foreach ($escapedPath in @(
        (Join-Path $runRoot 'outside-topic'),
        (Join-Path $workspace 'outside-session'),
        (Join-Path $workspace 'topics\outside-session'),
        (Join-Path $outside 'sessions\victim')
    )) {
        if (Test-Path -LiteralPath $escapedPath) { throw "拒絕 traversal 後仍出現路徑副作用：$escapedPath" }
    }
    if (Test-Path -LiteralPath (Join-Path $workspace 'topics\outside-topic')) { throw 'New-Topic 在拒絕非法輸入前建立了目錄。' }
    if (Test-Path -LiteralPath (Join-Path $workspace 'topics\valid-topic\sessions\outside-session')) { throw '管理工具在拒絕非法輸入前建立了目錄。' }

    & $manageScript -Action New-Topic -WorkspaceRoot $workspace -Topic 'synthetic-topic' -TopicName '合成主題'
    & $manageScript -Action New-Session -WorkspaceRoot $workspace -Topic 'synthetic-topic' -SessionId '2026-11-24_kickoff' -SessionTitle '合成合法場次'
    $sessionPath = Join-Path $workspace 'topics\synthetic-topic\sessions\2026-11-24_kickoff'
    if (-not (Test-Path -LiteralPath (Join-Path $sessionPath 'session_state.json')) -or
        -not (Test-Path -LiteralPath (Join-Path $sessionPath 'pm_state.json'))) {
        throw '合法 Topic／SessionId 未能建立既有分離狀態檔。'
    }
    & $manageScript -Action Archive-Session -WorkspaceRoot $workspace -Topic 'synthetic-topic' -SessionId '2026-11-24_kickoff'
    $pmState = Get-Content -LiteralPath (Join-Path $sessionPath 'pm_state.json') -Raw -Encoding utf8 | ConvertFrom-Json
    if ($pmState.status -ne 'archived') { throw '合法場次未能依既有流程封存。' }

    Write-Output 'PASS: valid topic/session path segments resolve and existing management operations still work.'
    Write-Output 'PASS: traversal, rooted, separator, invalid-character, and trailing-dot/space segments are rejected.'
    Write-Output 'PASS: Worker and session-management traversal inputs are rejected before filesystem side effects; external canary is unchanged.'
    Write-Output 'PASS: external Junctions are rejected before side effects; in-root Junctions and a Junction WorkspaceRoot resolve to canonical paths.'
    if ($symbolicLinksSupported) { Write-Output 'PASS: external symbolic links are rejected; in-root symbolic links and a symbolic-link WorkspaceRoot resolve to canonical paths.' }
}
finally {
    foreach ($linkPath in @($insideLink, $insideSymlink, $outsideLink, $outsideSymlink, $workspaceAlias, $workspaceSymbolicAlias)) {
        if ($linkPath -and (Test-Path -LiteralPath $linkPath)) { Remove-Item -LiteralPath $linkPath -Force }
    }
    $resolvedRun = [System.IO.Path]::GetFullPath($runRoot)
    if (-not $resolvedRun.StartsWith($expectedPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "清理目標超出 TEMP 目錄，拒絕刪除：$resolvedRun"
    }
    if (Test-Path -LiteralPath $resolvedRun) { Remove-Item -LiteralPath $resolvedRun -Recurse -Force }
}
