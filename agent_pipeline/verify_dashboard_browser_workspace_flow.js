const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const dashboardPath = path.resolve(__dirname, "../Antigravity_Meetings/dashboard.html");
const html = fs.readFileSync(dashboardPath, "utf8");
const scriptBlocks = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(match => match[1]).filter(script => script.trim());
assert.equal(scriptBlocks.length, 1, "dashboard has one inline application script");
for (const script of scriptBlocks) new Function(script);

const workspaceStorePosition = html.indexOf('src="./browser_workspace_store.js"');
const pipelinePosition = html.indexOf('src="./browser_agent_result_pipeline.js"');
assert.notEqual(workspaceStorePosition, -1, "dashboard loads the browser workspace store");
assert.ok(workspaceStorePosition < pipelinePosition, "workspace storage is loaded before the Agent pipeline");
assert.doesNotMatch(html, /loadScriptDynamically|document\.createElement\(["']script["']\)/,
  "workspace data is not fetched or executed as a website script");

assert.match(html, /async function initDashboard\(\)[\s\S]{0,1000}detectAndPromptDirectoryAuthorization\(\)/,
  "startup initializes browser storage and restores an optional workspace selection");
assert.match(html, /async function detectAndPromptDirectoryAuthorization\(\)[\s\S]{0,1800}createTemporaryRootHandle\(\)/,
  "a browser temporary workspace is created when no local directory is selected");
assert.match(html, /async function onDirectoryGranted\(\)[\s\S]{0,1000}workspaceStore\.loadWorkspaceIndex\(grantedRoot\)/,
  "workspace initialization loads the index from the active storage root");
assert.match(html, /function loadCurrentSession\(isManualRefresh = false\)[\s\S]{0,2500}BrowserWorkspaceStore\.loadSessionData\(capturedRoot, topicSlug, sessionId\)/,
  "session reload reads the active workspace files");
assert.match(html, /function refreshSessionInBackground\(\)[\s\S]{0,1800}BrowserWorkspaceStore\.loadSessionData\(rootHandle, topicSlug, sessionId\)/,
  "background refresh reads the active workspace files");
assert.match(html, /async function writeBackWorkspaceIndex\([\s\S]{0,500}BrowserWorkspaceStore\.saveWorkspaceIndex\(rootHandle, workspaceIndex\)/,
  "workspace index writes stay in the active storage root");
assert.match(html, /BrowserWorkspaceStore\.saveSessionData\(rootHandle, data\.topic_slug, data\.session_id, data\)/,
  "Agent projections write through the active workspace storage port");
assert.match(html, /id="agentResultImportStatus"[^>]*role="status"[^>]*aria-live="polite"/,
  "Agent import exposes a persistent accessible status region");
assert.match(html, /id="agentRecoveryNotice"[^>]*role="status"[^>]*aria-live="polite"/,
  "unresolved Agent recovery exposes a persistent accessible status region");
assert.match(html, /\.nav-actions\s*\{[^}]*flex-wrap:\s*wrap/,
  "the header action row can wrap when the visible import status needs space");
assert.match(html, /\.agent-result-import-status\s*\{[^}]*flex:\s*0 1 340px;[^}]*min-width:\s*0/,
  "the visible import status can shrink and wrap in mid-width layouts");
const importHandlerStart = html.indexOf("    async function handleAgentResultFileSelected(event)");
const importHandlerEnd = html.indexOf("\n    function setAgentResultImportStatus", importHandlerStart);
assert.ok(importHandlerStart >= 0 && importHandlerEnd > importHandlerStart, "Agent import handler resolves");
const importHandler = html.slice(importHandlerStart, importHandlerEnd);
assert.match(importHandler, /onPendingCommit: async \(\{ journalId, topicSlug, sessionId \}\)/,
  "the browser persists the exact recovery target immediately before a commit journal is written");
assert.match(importHandler, /if \(captured\.rootHandle\?\.isTemporaryWorkspace\) return/,
  "the implicit OPFS workspace does not require a serialized folder-handle recovery marker");
assert.match(importHandler, /button\.setAttribute\("aria-busy", "true"\)/,
  "Agent import marks the action as busy while the page processes the result");
assert.match(importHandler, /setAgentResultImportStatus\("正在匯入並驗證 Agent JSON；請保持此頁開啟直到發布完成。", "working"\)/,
  "Agent import tells the user to keep the foreground page open");
assert.match(importHandler, /setAgentResultImportStatus\(successMessage, "success"\)/,
  "successful Agent import leaves a visible completion status");
assert.match(importHandler, /setAgentResultImportStatus\(errorMessage, "error"\)/,
  "failed Agent import leaves a visible error status");
assert.match(html, /rootDirHandle\?\.isTemporaryWorkspace[\s\S]{0,150}瀏覽器暫存工作區；資料保存在此 Chrome 的網站儲存空間/,
  "session readiness does not label the implicit OPFS workspace as a linked local directory");
assert.match(html, /const RECOVERY_MARKER_PREFIX = "agentRecovery:"/,
  "Agent recovery targets have dedicated persistent IndexedDB records");
assert.match(html, /async function saveAgentRecoveryMarkerToIDB\(rootHandle, topicSlug, sessionId, journalId\)[\s\S]{0,470}rootHandle, topicSlug, sessionId, journalId/,
  "recovery markers bind the actual root, topic, session, and commit journal");
const markerLoadStart = html.indexOf("    async function loadAgentRecoveryMarkersFromIDB()");
const markerLoadEnd = html.indexOf("\n    async function saveAgentRecoveryMarkerToIDB", markerLoadStart);
assert.ok(markerLoadStart >= 0 && markerLoadEnd > markerLoadStart, "Agent recovery marker reader resolves");
assert.match(html.slice(markerLoadStart, markerLoadEnd), /catch\(error\)[\s\S]{0,150}return null/,
  "IndexedDB read errors remain distinct from a successfully empty recovery marker list");
assert.match(html, /if \(!Array\.isArray\(markers\)\)[\s\S]{0,180}無法讀取 Agent 發布恢復記錄/,
  "recovery marker read failures remain visible to the user");
assert.match(html, /async function areSameDirectoryHandles\([\s\S]{0,260}isSameEntry/,
  "recovery state is cleared only after the original folder is selected");
const clearMarkersStart = html.indexOf("    async function clearAgentRecoveryMarkersAndRefresh(keys, cleanupFailureMessage)");
const clearMarkersEnd = html.indexOf("\n    async function areSameDirectoryHandles", clearMarkersStart);
assert.ok(clearMarkersStart >= 0 && clearMarkersEnd > clearMarkersStart, "recovery marker cleanup helper resolves");
const clearMarkersHelper = html.slice(clearMarkersStart, clearMarkersEnd);
assert.match(clearMarkersHelper, /const cleared = await clearAgentRecoveryMarkersFromIDB\(keys\)/,
  "the helper observes IndexedDB cleanup success instead of discarding it");
assert.match(clearMarkersHelper, /async function clearAgentRecoveryMarkersAndRefresh\(keys, cleanupFailureMessage\)/,
  "callers provide recovery cleanup wording appropriate to the completed operation");
assert.match(clearMarkersHelper, /if \(!cleared\)[\s\S]{0,220}cleanupFailureMessage/,
  "failed marker cleanup leaves an accurate, persistent recovery notice");
assert.match(clearMarkersHelper, /return cleared/,
  "callers can distinguish completed publication from marker cleanup failure");
const recoveryStart = html.indexOf("    async function recoverBrowserAgentCommitOnLoad(captured)");
const recoveryEnd = html.indexOf("\n    function openManagementModal", recoveryStart);
assert.ok(recoveryStart >= 0 && recoveryEnd > recoveryStart, "Agent commit recovery handler resolves");
const recoveryHandler = html.slice(recoveryStart, recoveryEnd);
assert.match(recoveryHandler, /setAgentRecoveryNotice\(`本機工作區已重新連結，但 Agent 發布仍待恢復：/,
  "failed recovery leaves a persistent user-facing status");
assert.match(recoveryHandler, /getAgentRecoveryMarkers\(captured\.rootHandle, captured\.topicSlug, captured\.sessionId\)/,
  "recovery checks are scoped to the exact original workspace and session");
assert.match(recoveryHandler, /clearAgentRecoveryMarkersAndRefresh\(targetMarkerKeys,[\s\S]{0,300}目前沒有待恢復的 Agent 發布/,
  "only markers observed for the checked workspace and session are cleared and refreshed");

const clearRecoveryMarkers = new Function(
  "clearAgentRecoveryMarkersFromIDB", "refreshAgentRecoveryNotice", "document", "setAgentRecoveryNotice",
  `return (${clearMarkersHelper});`
);
(async () => {
  let noticeText = "";
  const notice = { get textContent() { return noticeText; } };
  const documentStub = { getElementById: id => id === "agentRecoveryNotice" ? notice : null };
  const setNotice = message => { noticeText = message; };
  const refreshNotice = async () => { noticeText = "另一個工作區仍有待恢復項目。"; };
  const successfulCleanup = clearRecoveryMarkers(
    async () => true, refreshNotice, documentStub, setNotice
  );
  assert.equal(await successfulCleanup(["agentRecovery:test"]), true);
  assert.equal(noticeText, "另一個工作區仍有待恢復項目。", "successful cleanup retains unrelated notices");

  const failedCleanup = clearRecoveryMarkers(
    async () => false, refreshNotice, documentStub, setNotice
  );
  assert.equal(await failedCleanup(["agentRecovery:test"], "此場次發布完成，恢復提示待清理。"), false);
  assert.match(noticeText, /另一個工作區仍有待恢復項目。\s*此場次發布完成，恢復提示待清理。/,
    "failed cleanup preserves other notices and appends the caller's accurate status");
  console.log("Dashboard Agent recovery marker cleanup: success keeps unrelated notices; failure preserves them and shows caller-specific status.");
})().catch(error => { console.error(error); process.exitCode = 1; });

const uploadStart = html.indexOf("    async function handleAudioFileUpload(files) {");
const uploadEnd = html.indexOf("\n    function promptManualTranscript()", uploadStart);
assert.ok(uploadStart >= 0 && uploadEnd > uploadStart, "audio upload handler resolves");
const uploadSource = html.slice(uploadStart, uploadEnd);
assert.doesNotMatch(uploadSource, /if\s*\(!target\.rootHandle\)[\s\S]{0,300}ensureDirectoryAuthorized\(/,
  "audio import never asks users without a selected folder to authorize FSA");
assert.match(uploadSource, /target\.rootHandle\.isTemporaryWorkspace/,
  "the implicit OPFS workspace skips FSA directory authorization");
assert.match(uploadSource, /splitAudioFileIntoInbox\(file,\s*target\)/,
  "non-M4A audio segments persist to the active OPFS or selected workspace");

const pumpStart = html.indexOf("    async function pumpLocalSttQueue()");
const pumpEnd = html.indexOf("\n    function handleLocalSttWorkerMessage", pumpStart);
assert.ok(pumpStart >= 0 && pumpEnd > pumpStart, "persisted STT queue pump resolves");
const pumpSource = html.slice(pumpStart, pumpEnd);
assert.doesNotMatch(pumpSource.slice(0, pumpSource.indexOf("localSttPumpActive = true")), /localSttStreamingMode/,
  "idle persisted inbox segments remain processable while the worker supports streaming microphones");
assert.match(pumpSource, /activeStreamingMicrophone\s*\|\|\s*activeStreamRun/,
  "queue processing pauses while a live or imported streaming run is using the worker");

console.log("Dashboard browser workspace flow: inline code compiles; OPFS temporary storage and selected FSA workspace share one safe index/session read and write path.");
