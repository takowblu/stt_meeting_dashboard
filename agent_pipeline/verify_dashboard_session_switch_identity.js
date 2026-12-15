const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const html = fs.readFileSync(path.resolve(__dirname, "../Antigravity_Meetings/dashboard.html"), "utf8").replace(/\r\n/g, "\n");
const sessionStart = html.indexOf("    function refreshSessionInBackground() {");
const sessionEnd = html.indexOf("\n    function renderTopicAndSessionSelectors()", sessionStart);
const writerStart = html.indexOf("    async function writeBackPmState() {");
const writerEnd = html.indexOf("\n    async function writeBackSpeakerDirectory", writerStart);
const exportStart = html.indexOf("    function exportSummaryMarkdown() {");
const exportEnd = html.indexOf("\n    function openManagementModal", exportStart);
const archiveStart = html.indexOf("    function toggleArchiveSession() {");
const archiveEnd = html.indexOf("\n    function summaryMarkdownText", archiveStart);
const createSessionStart = html.indexOf("    async function submitCreateSession() {");
const createSessionEnd = html.indexOf("\n    async function submitCreateTopic", createSessionStart);
const renameSpeakerStart = html.indexOf("    function renameSpeakerPrompt(");
const renameSpeakerEnd = html.indexOf("\n    async function writeBackPmState", renameSpeakerStart);
const pmLoadStart = html.indexOf("    async function loadPmStateFromWorkspace() {");
const pmLoadEnd = html.indexOf("\n    function hasMatchingSessionModelIdentity", pmLoadStart);
const pmIdentityStart = html.indexOf("    function hasMatchingPmStateIdentity(");
const pmIdentityEnd = html.indexOf("\n    function applyPmStateToSessionData", pmIdentityStart);
const applyPmStart = html.indexOf("    function applyPmStateToSessionData(");
const applyPmEnd = html.indexOf("\n    async function loadPmStateFromWorkspace", applyPmStart);
const pmStorageStart = html.indexOf("    function pmStateStorageKey(");
const pmStorageEnd = html.indexOf("\n    function applyPmStateToSessionData", pmStorageStart);
assert.ok(sessionStart >= 0 && sessionEnd > sessionStart, "session model loader functions exist");
assert.ok(writerStart >= 0 && writerEnd > writerStart, "PM writer exists");
assert.ok(exportStart >= 0 && exportEnd > exportStart, "export handler exists");
assert.ok(archiveStart >= 0 && archiveEnd > archiveStart, "archive handler exists");
assert.ok(createSessionStart >= 0 && createSessionEnd > createSessionStart, "session creation handler exists");
assert.equal((html.match(/BrowserAgentResultPipeline\.initializeSessionState\(/g) || []).length, 2,
  "both new-session bootstrap paths delegate Worker-state creation to the pipeline");
assert.equal((html.match(/writeBackWorkspaceIndex\([^\n]*throwOnFailure:\s*true/g) || []).length, 2,
  "both new-session bootstrap paths treat workspace-index persistence as part of creation");
assert.doesNotMatch(html, /getFileHandle\(["']session_state\.json["'],\s*\{\s*create:\s*true\s*\}\)/,
  "Dashboard UI must not create or write the Worker-owned session_state.json directly");
assert.ok(renameSpeakerStart >= 0 && renameSpeakerEnd > renameSpeakerStart, "speaker rename handler exists");
assert.ok(pmLoadStart >= 0 && pmLoadEnd > pmLoadStart, "PM sidecar reader exists");
assert.ok(pmIdentityStart >= 0 && pmIdentityEnd > pmIdentityStart, "PM sidecar identity validator exists");
assert.ok(applyPmStart >= 0 && applyPmEnd > applyPmStart, "PM state merge exists");
assert.match(html, /window\.BrowserWorkspaceStore\.loadSessionData\(capturedRoot, topicSlug, sessionId\)/,
  "session models load from the selected browser workspace");
assert.match(html, /generation !== sessionLoadGeneration \|\| topicSlug !== currentTopicSlug \|\| sessionId !== currentSessionId \|\| capturedRoot !== rootDirHandle/,
  "a workspace read that resolves after a target or root change is ignored");

class FakeElement {
  constructor() {
    this.disabled = false;
    this.textContent = "";
    this.inert = false;
    this.dataset = {};
    this.attributes = {};
    const classes = new Set();
    this.classList = {
      toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); },
      remove(...names) { names.forEach(name => classes.delete(name)); },
      contains(name) { return classes.has(name); }
    };
  }
  setAttribute(name, value) { this.attributes[name] = value; }
  removeAttribute(name) { delete this.attributes[name]; }
}

function createHarness({
  loadPmState = async () => {},
  localPmState = null,
  directoryReader = async () => { throw Object.assign(new Error("not found"), { name: "NotFoundError" }); }
} = {}) {
  const ids = ["dashboardMain", "btnToggleArchive", "btnExportSummary", "btnStopRecordingDuringRefresh", "sessionStatusBadge", "carryOverBadge", "syncText"];
  const elements = new Map(ids.map(id => [id, new FakeElement()]));
  const document = { getElementById: id => elements.get(id) || null };
  const requests = [];
  let renderCount = 0;
  const window = {
    BrowserWorkspaceStore: {
      loadSessionData(rootHandle, topicSlug, sessionId) {
        let resolveResponse, rejectResponse;
        const response = new Promise((resolve, reject) => { resolveResponse = resolve; rejectResponse = reject; });
        const request = { rootHandle, topicSlug, sessionId, data: null, done: Promise.resolve() };
        const then = response.then.bind(response);
        response.then = (onFulfilled, onRejected) => {
          const continuation = then(onFulfilled, onRejected);
          request.done = continuation.catch(() => {});
          const originalCatch = continuation.catch.bind(continuation);
          continuation.catch = onCatch => {
            const handled = originalCatch(onCatch);
            request.done = handled;
            return handled;
          };
          return continuation;
        };
        request.callback = (data = request.data) => {
          resolveResponse({ data });
          return request.done;
        };
        request.onError = (error = new Error("synthetic workspace read failure")) => {
          rejectResponse(error);
          return request.done;
        };
        requests.push(request);
        return response;
      }
    }
  };
  const pmStateRef = { value: localPmState };
  const source = html.slice(sessionStart, sessionEnd);
  const api = new Function(
    "document", "window", "loadPmState", "renderAllViews", "showToast", "loadCurrentCaseState",
    "recoverBrowserAgentCommitOnLoad", "refreshStreamRunHistory",
    "readLocalPmState", "getSessionDirectoryHandle", "hasMatchingPmStateIdentity", "pmStateRef",
    `function isArchivedSession() { return currentSessionData && currentSessionData.status === "archived"; }
${source}
let currentTopicSlug = "alpha";
let currentSessionId = "session-a";
let currentSessionData = { topic_slug: "alpha", session_id: "session-a", version: 1, pm_state_revision: 1, status: "active" };
async function loadPmStateFromWorkspace() { return loadPmState(currentSessionData); }
let currentSessionModelIdentity = { topicSlug: "alpha", sessionId: "session-a" };
let currentSessionPublishedMeta = { version: 1, pmStateRevision: 1, status: "active" };
let sessionModelReady = true;
let rootDirHandle = { name: "synthetic-root", isTemporaryWorkspace: true };
let sessionLoadGeneration = 0;
let backgroundRefreshGeneration = 0;
let backgroundRefreshInFlight = false;
let currentWorkspaceIndex = { topics: [{ topic_slug: "alpha", sessions: [{ session_id: "session-a" }] }] };
let isRecordingActive = false;
let lastKnownVersion = 0;
function setWorkspaceTarget(topic, session) {
  currentWorkspaceIndex.topics = [{ topic_slug: topic, sessions: [{ session_id: session }] }];
}
return {
  loadCurrentSession,
  refreshSessionInBackground,
  getState: () => ({ currentTopicSlug, currentSessionId, currentSessionData, currentSessionModelIdentity, currentSessionPublishedMeta, sessionModelReady, sessionLoadGeneration, lastKnownVersion }),
  setTarget: (topic, session) => { currentTopicSlug = topic; currentSessionId = session; setWorkspaceTarget(topic, session); },
  setRecording: value => { isRecordingActive = value; document.getElementById("btnStopRecordingDuringRefresh").hidden = !value; },
  setRoot: value => { rootDirHandle = value; },
  setLocalPmState: value => { pmStateRef.value = value; },
  setWorkspaceIndex: index => { currentWorkspaceIndex = index; },
  isReady: isCurrentSessionModelReady
};`
  )(
    document,
    window,
    loadPmState,
    () => { renderCount += 1; },
    () => {},
    async () => {},
    () => {},
    () => Promise.resolve(),
    () => pmStateRef.value,
    directoryReader,
    () => true,
    pmStateRef
  );
  return { api, requests, elements, window, getRenderCount: () => renderCount };
}

function sessionData(topic, session, version = 1, pmStateRevision = 1, status = "active") {
  return { topic_slug: topic, session_id: session, version, pm_state_revision: pmStateRevision, status, pending_items: [], confirmed_items: [], speakers: [] };
}

async function verifyWorkspaceReadIsBoundToLatestSameSessionLoad() {
  const harness = createHarness();
  harness.api.setTarget("beta", "session-b");
  harness.api.loadCurrentSession();
  const staleRead = harness.requests[0];
  harness.api.loadCurrentSession(true);
  const latestRead = harness.requests[1];

  staleRead.data = sessionData("beta", "session-b", 1);
  await staleRead.callback();
  assert.equal(harness.api.getState().currentSessionData, null,
    "an older FSA/OPFS read for the same topic and session cannot restore its model");

  latestRead.data = sessionData("beta", "session-b", 2);
  await latestRead.callback();
  assert.equal(harness.api.isReady(), true);
  assert.equal(harness.api.getState().currentSessionData.version, 2,
    "the latest workspace read supplies the model after a same-session reload");
}

async function verifyArchiveConfirmationRejectsChangedSession() {
  const index = {
    topics: [
      { topic_slug: "alpha", sessions: [{ session_id: "session-a", status: "active" }] },
      { topic_slug: "beta", sessions: [{ session_id: "session-b", status: "active" }] }
    ]
  };
  const classes = new Set();
  const elements = new Map([
    ["archiveConfirmTitle", { textContent: "" }], ["archiveConfirmDescription", { textContent: "" }],
    ["archiveConfirmText", { textContent: "" }], ["archiveConfirmCheckbox", { checked: false, focus() {} }],
    ["archiveConfirmModal", { classList: { add(value) { classes.add(value); }, remove(value) { classes.delete(value); } }, setAttribute() {} }],
    ["archiveConfirmSubmit", { disabled: false }]
  ]);
  const writes = [];
  const source = html.slice(archiveStart, archiveEnd);
  const api = new Function("document", "writeBackPmState", "writeBackWorkspaceIndex", "renderAllViews", "showToast", "stopAllRecording", "initialIndex", `
    let currentTopicSlug = "alpha";
    let currentSessionId = "session-a";
    let currentSessionData = { topic_slug: "alpha", session_id: "session-a", status: "active" };
    let currentWorkspaceIndex = initialIndex;
    let rootDirHandle = { name: "synthetic-root" };
    let isRecordingActive = false;
    function isCurrentSessionModelReady() { return true; }
    ${source}
    return {
      toggleArchiveSession, submitArchiveChange,
      switchToB() {
        currentTopicSlug = "beta";
        currentSessionId = "session-b";
        currentSessionData = { topic_slug: "beta", session_id: "session-b", status: "active" };
      }
    };
  `)(
    { getElementById: id => elements.get(id) },
    async () => { writes.push("pm"); return true; },
    async () => { writes.push("index"); return true; },
    () => {}, message => writes.push(message), () => {}, index
  );

  assert.equal(api.toggleArchiveSession(), true, "archiving first opens the explicit confirmation form");
  assert.ok(classes.has("active"));
  api.switchToB();
  elements.get("archiveConfirmCheckbox").checked = true;
  assert.equal(await api.submitArchiveChange({ preventDefault() {} }), false,
    "a confirmation opened for A is rejected after switching to B");
  assert.equal(index.topics[0].sessions[0].status, "active", "stale confirmation does not archive A");
  assert.equal(index.topics[1].sessions[0].status, "active", "stale confirmation cannot redirect to B");
  assert.deepEqual(writes, ["場次已切換；未變更封存狀態，請重新操作。"]);
  assert.equal(classes.has("active"), false, "stale confirmation closes the form");
}

async function verifySessionCarryOverKeepsCapturedSourceAfterSwitch() {
  const authorization = createDeferred();
  const sourceData = {
    topic_slug: "alpha", session_id: "session-a", status: "active",
    pending_items: [{ id: "A-1", title: "A source item" }],
    speakers: [{ id: "A-spk", name: "A speaker" }]
  };
  const index = {
    topics: [
      { topic_slug: "alpha", topic_name: "Alpha", sessions: [] },
      { topic_slug: "beta", topic_name: "Beta", sessions: [] }
    ]
  };
  const fields = {
    newSessionTopic: { value: "alpha" },
    newSessionId: { value: "new-session" },
    newSessionTitle: { value: "New session" },
    newSessionDate: { value: "2026-11-25" },
    newSessionCarryOver: { checked: true }
  };
  const recordingCancellations = [];
  const document = { getElementById: id => fields[id] || { classList: { remove() {} } } };
  function fakeDirectory(name) {
    return {
      name,
      kind: "directory",
      async getDirectoryHandle(childName) { return fakeDirectory(childName); },
      async getFileHandle(fileName) {
        return { name: fileName, async createWritable() { return { write: async () => {}, close: async () => {} }; } };
      }
    };
  }
  const fakeRoot = fakeDirectory("synthetic-root");
  const window = {
    BrowserAgentResultPipeline: {
      async initializeSessionState(options) {
        assert.equal(options.topicSlug, "alpha");
        assert.equal(options.sessionId, "new-session");
        return { created: true };
      }
    },
    BrowserWorkspaceStore: { async saveSessionData() { return true; } }
  };
  const source = html.slice(createSessionStart, createSessionEnd);
  const api = new Function(
    "document", "authorizeDirectory", "writeBackWorkspaceIndex", "closeManagementModal",
    "renderTopicAndSessionSelectors", "refreshDashboardData", "showToast", "alert", "initialIndex", "sourceData", "cancelPendingRecordingStart", "window", `
      let currentTopicSlug = "alpha";
      let currentSessionId = "session-a";
      let currentSessionData = sourceData;
      let currentWorkspaceIndex = initialIndex;
      let rootDirHandle = null;
      function isCurrentSessionModelReady() { return true; }
      async function ensureDirectoryAuthorized() { rootDirHandle = await authorizeDirectory(); }
      ${source}
      return {
        submitCreateSession,
        switchToB() {
          currentTopicSlug = "beta";
          currentSessionId = "session-b";
          currentSessionData = { topic_slug: "beta", session_id: "session-b", pending_items: [], speakers: [] };
        }
      };
    `
  )(
    document,
    () => authorization.promise,
    async targetIndex => assert.equal(targetIndex, index),
    () => {},
    () => {},
    () => {},
    () => {},
    () => {},
    index,
    sourceData,
    reason => recordingCancellations.push(reason),
    window
  );

  const operation = api.submitCreateSession();
  api.switchToB();
  authorization.resolve(fakeRoot);
  await operation;
  const created = index.topics[0].sessions[0];
  assert.deepEqual(recordingCancellations, ["主題或場次已切換；待啟動錄音已取消。"],
    "after delayed authorization, creating A's session cancels a pending recording whose target changed to B");
  assert.equal(created.session_id, "new-session");
  assert.equal(created.carried_over_count, 1, "the new session uses A's captured pending item count after switching to B");
  assert.equal(sourceData.pending_items[0].source_session, undefined, "the original A source object remains unchanged");
}

async function verifySessionCreationRollsBackAndRetriesAfterIndexFailure() {
  const index = { topics: [{ topic_slug: "alpha", topic_name: "Alpha", sessions: [] }] };
  const fields = {
    newSessionTopic: { value: "alpha" },
    newSessionId: { value: "new-session" },
    newSessionTitle: { value: "New session" },
    newSessionDate: { value: "2026-11-25" },
    newSessionCarryOver: { checked: false }
  };
  const writeMessages = [];
  const rollbackCalls = [];
  let indexWriteCount = 0;
  let failFirstIndexWrite = true;
  function fakeDirectory(name) {
    return {
      name,
      kind: "directory",
      async getDirectoryHandle(childName) { return fakeDirectory(childName); },
      async getFileHandle(fileName) {
        return { name: fileName, async createWritable() { return { write: async () => {}, close: async () => {} }; } };
      }
    };
  }
  const window = {
    BrowserAgentResultPipeline: {
      async initializeSessionState() {
        return { created: true, state: { schema_version: 2, topic_slug: "alpha", session_id: "new-session", version: 1, processed_files: [] } };
      },
      async rollbackSessionInitialization(options) {
        rollbackCalls.push(options);
        return { removed: true };
      }
    },
    BrowserWorkspaceStore: { async saveSessionData() { return true; } }
  };
  const sourceData = { topic_slug: "alpha", session_id: "session-a", pending_items: [], speakers: [] };
  const source = html.slice(createSessionStart, createSessionEnd);
  const api = new Function(
    "document", "authorizeDirectory", "writeBackWorkspaceIndex", "closeManagementModal",
    "renderTopicAndSessionSelectors", "refreshDashboardData", "showToast", "alert", "initialIndex",
    "sourceData", "cancelPendingRecordingStart", "window", `
      let currentTopicSlug = "alpha";
      let currentSessionId = "session-a";
      let currentSessionData = sourceData;
      let currentWorkspaceIndex = initialIndex;
      let rootDirHandle = null;
      function isCurrentSessionModelReady() { return true; }
      async function ensureDirectoryAuthorized() { rootDirHandle = await authorizeDirectory(); }
      ${source}
      return { submitCreateSession, getTarget: () => ({ topic: currentTopicSlug, session: currentSessionId }) };
    `
  )(
    { getElementById: id => fields[id] || { classList: { remove() {} } } },
    async () => fakeDirectory("synthetic-root"),
    async targetIndex => {
      assert.equal(targetIndex, index);
      indexWriteCount += 1;
      if (failFirstIndexWrite) {
        failFirstIndexWrite = false;
        throw new Error("synthetic workspace index failure");
      }
    },
    () => {}, () => {}, () => {}, message => writeMessages.push(message), () => {}, index,
    sourceData, () => {}, window
  );

  assert.equal(await api.submitCreateSession(), false, "workspace-index failure aborts session creation");
  assert.deepEqual(index.topics[0].sessions, [], "failed creation is not left in the workspace index");
  assert.equal(indexWriteCount, 1, "the failing index write is included in the creation transaction");
  assert.deepEqual(api.getTarget(), { topic: "alpha", session: "session-a" }, "failed creation does not switch the active session");
  assert.equal(rollbackCalls.length, 1, "the exact initial Worker state is sent to guarded pipeline rollback");
  assert.equal(rollbackCalls[0].sessionId, "new-session");
  assert.match(writeMessages[0], /新場次初始化失敗/);

  await api.submitCreateSession();
  assert.equal(indexWriteCount, 2, "same-page retry can write the workspace index after rollback");
  assert.equal(index.topics[0].sessions.length, 1, "retry inserts exactly one session entry");
  assert.deepEqual(api.getTarget(), { topic: "alpha", session: "new-session" }, "retry switches only after persistence succeeds");
}

async function verifySpeakerRenameStartsWritesForCapturedSource() {
  const writes = [];
  const speakerWrite = createDeferred();
  const target = { topic: "alpha", session: "session-a", root: { name: "root-alpha" } };
  const data = { topic_slug: "alpha", session_id: "session-a", status: "active", speakers: [{ id: "spk-1", name: "Original", role: "Member", locked: false }], pm_audit_history: [] };
  const fields = new Map();
  const element = id => {
    if (!fields.has(id)) fields.set(id, { value: "", textContent: "", disabled: false, style: {}, focus() {}, reset() { for (const key of ["speakerEditId", "speakerEditActor", "speakerEditName", "speakerEditRole"]) element(key).value = ""; } });
    return fields.get(id);
  };
  element("casePmActor").value = "PM-alpha";
  const source = html.slice(renameSpeakerStart, renameSpeakerEnd);
  const api = new Function("document", "isCurrentSessionModelReady", "isArchivedSession", "renderSpeakerChips", "showToast", "writeBackPmState", "writeBackSpeakerDirectory", "initialData", "target", `
    let currentTopicSlug = "alpha";
    let currentSessionId = "session-a";
    let rootDirHandle = target.root;
    let currentSessionData = initialData;
    ${source}
    return {
      renameSpeakerPrompt, submitSpeakerEdit,
      switchToB() { currentTopicSlug = "beta"; currentSessionId = "session-b"; currentSessionData = { topic_slug: "beta", session_id: "session-b" }; target.topic = "beta"; target.session = "session-b"; }
    };
  `)(
    { getElementById: element },
    () => true,
    () => false,
    () => {},
    () => {},
    () => { writes.push({ type: "pm", topic: target.topic, session: target.session }); return Promise.resolve(true); },
    speaker => { writes.push({ type: "speaker", topic: target.topic, session: target.session, speaker: speaker.name }); return speakerWrite.promise; },
    data,
    target
  );
  api.renameSpeakerPrompt(data.speakers[0]);
  element("speakerEditActor").value = "PM-alpha";
  element("speakerEditName").value = "Renamed speaker";
  element("speakerEditRole").value = "Member";
  const operation = api.submitSpeakerEdit({ preventDefault() {} });
  assert.equal(writes.length, 2, "both writes start synchronously before the form handler waits");
  api.switchToB();
  assert.deepEqual(writes, [
    { type: "pm", topic: "alpha", session: "session-a" },
    { type: "speaker", topic: "alpha", session: "session-a", speaker: "Renamed speaker" }
  ], "both write targets are captured before the user switches to B");
  speakerWrite.resolve(true);
  await operation;
}

async function verifySwitchInvalidatesOldModelAndOutOfOrderCallbacks() {
  const harness = createHarness();
  harness.api.setTarget("beta", "session-b");
  harness.api.loadCurrentSession(true);
  const first = harness.requests[0];
  const main = harness.elements.get("dashboardMain");
  assert.equal(harness.api.getState().currentSessionData, null);
  assert.equal(harness.api.isReady(), false);
  assert.equal(main.inert, true, "old cards are inert while the selected session loads");
  assert.equal(harness.elements.get("btnToggleArchive").disabled, true);
  assert.equal(harness.elements.get("btnExportSummary").disabled, true);

  harness.api.setTarget("gamma", "session-c");
  harness.api.loadCurrentSession();
  const second = harness.requests[1];
  first.data = sessionData("beta", "session-b");
  await first.callback();
  assert.equal(harness.api.getState().currentSessionData, null, "stale callback cannot restore the previous target");
  assert.equal(main.inert, true);

  second.data = sessionData("gamma", "session-c", 3);
  await second.callback();
  assert.equal(harness.api.isReady(), true, JSON.stringify(harness.api.getState()));
  assert.equal(harness.api.getState().currentSessionData.session_id, "session-c");
  assert.equal(main.inert, false);
  assert.equal(harness.elements.get("btnExportSummary").disabled, false);
  assert.equal(harness.getRenderCount(), 1);
}

async function verifyIdentityMismatchFailureAndNoSessionStayLocked() {
  const harness = createHarness();
  harness.api.setTarget("beta", "session-b");
  harness.api.loadCurrentSession();
  const mismatch = harness.requests[0];
  mismatch.data = sessionData("alpha", "session-a");
  await mismatch.callback();
  assert.equal(harness.api.getState().currentSessionData, null);
  assert.equal(harness.elements.get("dashboardMain").inert, true);
  assert.equal(harness.elements.get("dashboardMain").classList.contains("session-load-error"), true);

  harness.api.setTarget("beta", "session-c");
  harness.api.loadCurrentSession();
  const failed = harness.requests[1];
  await failed.onError();
  assert.equal(harness.api.getState().currentSessionData, null);
  assert.equal(harness.elements.get("btnToggleArchive").disabled, true);

  const countBeforeEmpty = harness.requests.length;
  harness.api.setTarget("empty-topic", "");
  harness.api.loadCurrentSession();
  assert.equal(harness.requests.length, countBeforeEmpty, "empty topic does not start a stale session request");
  assert.equal(harness.elements.get("dashboardMain").dataset.sessionMessage, "此主題沒有可用場次。請選擇其他主題或建立場次。");
  assert.equal(harness.api.isReady(), false);
}

async function verifySameIdentityReloadRejectsStaleWorkspaceReadAndIndexMismatch() {
  const harness = createHarness();
  harness.api.setTarget("beta", "session-b");
  harness.api.loadCurrentSession();
  const staleRead = harness.requests[0];
  harness.api.loadCurrentSession(true);
  const latestRead = harness.requests[1];
  staleRead.data = sessionData("beta", "session-b", 1);
  await staleRead.callback();
  assert.equal(harness.api.getState().currentSessionData, null,
    "an older workspace read cannot replace a newer reload of the same session");
  latestRead.data = sessionData("beta", "session-b", 2);
  await latestRead.callback();
  assert.equal(harness.api.isReady(), true);
  assert.equal(harness.api.getState().currentSessionData.version, 2);

  const stale = createHarness();
  stale.api.setTarget("beta", "session-b");
  stale.api.setWorkspaceIndex({ topics: [] });
  stale.api.loadCurrentSession();
  assert.equal(stale.requests.length, 0, "a session outside an empty workspace index is never requested");
  assert.equal(stale.api.isReady(), false);
  assert.equal(stale.elements.get("dashboardMain").classList.contains("session-load-error"), true);
}

async function verifyPmLoadRaceCannotUnlockStaleTarget() {
  let releasePmLoad;
  const pendingPmLoad = new Promise(resolve => { releasePmLoad = resolve; });
  const harness = createHarness({ loadPmState: () => pendingPmLoad });
  harness.api.setTarget("beta", "session-b");
  harness.api.loadCurrentSession();
  const beta = harness.requests[0];
  beta.data = sessionData("beta", "session-b");
  const betaCallback = beta.callback();
  assert.equal(harness.api.isReady(), false, "model remains unavailable while PM sidecar load is pending");

  harness.api.setTarget("gamma", "session-c");
  harness.api.loadCurrentSession();
  releasePmLoad();
  await betaCallback;
  assert.equal(harness.api.getState().currentSessionData, null);
  assert.equal(harness.elements.get("dashboardMain").inert, true);
  assert.equal(harness.api.getState().currentSessionModelIdentity, null);
}

async function verifyWriteAndExportGuards() {
  const writer = html.slice(writerStart, writerEnd);
  const exporter = html.slice(exportStart, exportEnd);
  const messages = [];
  const writeBackPmState = new Function("isCurrentSessionModelReady", "showToast", `${writer}\nreturn writeBackPmState;`)(() => false, message => messages.push(message));
  const exportSummaryMarkdown = new Function("isCurrentSessionModelReady", "buildSummaryMarkdown", "showToast", `${exporter}\nreturn exportSummaryMarkdown;`)(() => false, () => { throw new Error("export should not build"); }, () => {});
  assert.equal(await writeBackPmState(), false, "writer rejects without touching data before any ID is captured");
  assert.equal(exportSummaryMarkdown(), undefined, "export rejects a missing or stale model");
  assert.ok(messages.some(message => message.includes("未寫入 PM 狀態")));
}

async function verifyLateInboxResolutionCannotReplaceCurrentTarget() {
  const start = html.indexOf("    async function resolveCurrentSessionInboxHandle() {");
  const end = html.indexOf("\n    async function toggleRecording", start);
  assert.ok(start >= 0 && end > start, "inbox resolver exists");
  let topic = "alpha";
  let session = "session-a";
  const root = { name: "synthetic-root" };
  let inbox = { target: "existing" };
  let resolveSession;
  const pendingSession = new Promise(resolve => { resolveSession = resolve; });
  const audio = { getDirectoryHandle: async () => ({ target: "alpha/session-a" }) };
  const api = new Function(
    "rootDirHandle", "getSessionDirectoryHandle", "inboxArg",
    `${html.slice(start, end)}\nlet currentTopicSlug = "alpha"; let currentSessionId = "session-a"; let currentInboxHandle = inboxArg; return { resolveCurrentSessionInboxHandle, getInbox: () => currentInboxHandle, setTarget: (nextTopic, nextSession) => { currentTopicSlug = nextTopic; currentSessionId = nextSession; }, setInbox: value => { currentInboxHandle = value; } };`
  )(root, async (_root, targetTopic, targetSession) => {
    if (targetTopic === "alpha") return pendingSession;
    return { getDirectoryHandle: async () => audio };
  }, inbox);

  const oldRequest = api.resolveCurrentSessionInboxHandle();
  api.setTarget("beta", "session-b");
  const currentHandle = { target: "beta/session-b" };
  api.setInbox(currentHandle);
  resolveSession({ getDirectoryHandle: async () => audio });
  assert.equal(await oldRequest, null);
  assert.equal(api.getInbox(), currentHandle, "late old inbox resolution cannot replace the selected target handle");
}

async function verifyBackgroundPollDoesNotLockOrCancelLoads() {
  const harness = createHarness();
  harness.api.setTarget("beta", "session-b");
  const requestCountBeforeLoading = harness.requests.length;
  harness.api.refreshSessionInBackground();
  assert.equal(harness.requests.length, requestCountBeforeLoading, "background poll must not run before a model is ready");
  harness.api.loadCurrentSession();
  const main = harness.elements.get("dashboardMain");
  assert.equal(main.inert, true);
  const requestCount = harness.requests.length;

  // Polling is ignored while the selected model is still loading.
  harness.api.refreshSessionInBackground();
  assert.equal(harness.requests.length, requestCount, "background poll must not supersede an unfinished initial load");
  harness.requests[0].data = sessionData("beta", "session-b");
  await harness.requests[0].callback();
  assert.equal(main.inert, false);

  // Once ready, a background poll checks the Worker version without locking the UI.
  harness.api.setRecording(true);
  harness.api.refreshSessionInBackground();
  const slowRequestCount = harness.requests.length;
  harness.api.refreshSessionInBackground();
  assert.equal(harness.requests.length, slowRequestCount, "a slow background probe is not cancelled or duplicated by the next interval tick");
  const background = harness.requests[1];
  assert.equal(main.inert, false);
  assert.equal(harness.api.getState().currentSessionData.session_id, "session-b");
  background.data = sessionData("beta", "session-b", 1);
  await background.callback();
  assert.equal(main.inert, false);
  assert.equal(harness.getRenderCount(), 1, "an unchanged Worker version does not rerender or lock controls");

  harness.api.refreshSessionInBackground();
  const changedVersionCheck = harness.requests[2];
  changedVersionCheck.data = sessionData("beta", "session-b", 2);
  await changedVersionCheck.callback();
  assert.equal(harness.requests.length, 4, "a changed Worker version starts one full validated reload");
  assert.equal(main.inert, true, "only the actual data replacement locks the UI");
  assert.equal(harness.elements.get("btnStopRecordingDuringRefresh").hidden, false,
    "the recording stop control remains available during same-session refresh");
  harness.requests[3].data = sessionData("beta", "session-b", 2);
  await harness.requests[3].callback();
  assert.equal(main.inert, false);
  assert.equal(harness.api.getState().currentSessionData.version, 2);
}

async function verifyBackgroundPollDuringRecordingAndPmRevision() {
  const harness = createHarness({
    localPmState: null,
    loadPmState: async data => {
      if (data && data.status === "archived") data.pm_state_revision = 2;
    }
  });
  harness.api.setRecording(true);
  harness.api.refreshSessionInBackground();
  const workerPoll = harness.requests[0];
  workerPoll.data = sessionData("alpha", "session-a", 1);
  await workerPoll.callback();
  assert.equal(harness.requests.length, 1, "unchanged Worker data does not reload during recording");
  assert.equal(harness.elements.get("btnStopRecordingDuringRefresh").hidden, false,
    "the recorder stop control remains visible outside the inert dashboard");

  harness.api.refreshSessionInBackground();
  harness.requests[1].data = sessionData("alpha", "session-a", 1, 2, "archived");
  await harness.requests[1].callback();
  assert.equal(harness.requests.length, 3, "a newer PM revision/status triggers a validated reload even when Worker version is unchanged");
  assert.equal(harness.elements.get("dashboardMain").inert, true);
  assert.equal(harness.elements.get("btnStopRecordingDuringRefresh").hidden, false);
  harness.requests[2].data = sessionData("alpha", "session-a", 1, 2, "archived");
  await harness.requests[2].callback();
  assert.equal(harness.api.getState().currentSessionData.status, "archived",
    "the final validated reload exposes the newly archived PM state");
  assert.equal(harness.api.getState().currentSessionData.pm_state_revision, 2);
}

async function verifySlowPmProbeSurvivesSubsequentPollTicks() {
  const delayedText = createDeferred();
  const readStarted = createDeferred();
  const harness = createHarness({
    directoryReader: async () => ({
      getFileHandle: async () => ({
        getFile: async () => ({
          text: async () => {
            readStarted.resolve();
            return delayedText.promise;
          }
        })
      })
    })
  });
  harness.api.setRoot({});
  harness.api.refreshSessionInBackground();
  harness.requests[0].data = sessionData("alpha", "session-a", 1, 1, "active");
  await harness.requests[0].callback();
  await readStarted.promise;

  harness.api.refreshSessionInBackground();
  harness.api.refreshSessionInBackground();
  assert.equal(harness.requests.length, 1, "subsequent interval ticks do not cancel or duplicate a slow PM sidecar read");

  delayedText.resolve(JSON.stringify({
    topic_slug: "alpha", session_id: "session-a", revision: 2, status: "archived",
    pending_items: [], confirmed_items: [], speakers: [], locked_speakers: {}
  }));
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
  assert.equal(harness.requests.length, 2, "the first completed slow probe starts a validated reload");
  harness.requests[1].data = sessionData("alpha", "session-a", 1, 2, "archived");
  await harness.requests[1].callback();
  assert.equal(harness.api.getState().currentSessionData.status, "archived");
}

async function verifyNewerPmOverlayDoesNotCauseRepeatedReloads() {
  const latestLocalState = {
    topic_slug: "alpha", session_id: "session-a", revision: 1, status: "archived",
    pending_items: [], confirmed_items: [], speakers: []
  };
  const harness = createHarness({
    localPmState: latestLocalState,
    loadPmState: async data => {
      data.pm_state_revision = 1;
      data.status = "archived";
    }
  });
  harness.api.loadCurrentSession();
  harness.requests[0].data = sessionData("alpha", "session-a", 1, 0, "active");
  await harness.requests[0].callback();
  assert.equal(harness.api.getState().currentSessionData.status, "archived");
  assert.equal(harness.api.getState().currentSessionPublishedMeta.status, "active",
    "published state remains tracked separately from the newer PM sidecar overlay");

  for (let tick = 0; tick < 3; tick += 1) {
    const before = harness.requests.length;
    harness.api.refreshSessionInBackground();
    const probe = harness.requests[before];
    probe.data = sessionData("alpha", "session-a", 1, 0, "active");
    await probe.callback();
    for (let i = 0; i < 3; i += 1) await Promise.resolve();
    assert.equal(harness.requests.length, before + 1, "an unchanged published snapshot does not start a full reload");
    assert.equal(harness.api.isReady(), true, "the newer PM overlay remains interactive across repeated polls");
    assert.equal(harness.api.getState().currentSessionData.status, "archived");
  }
}

function createDeferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

function pmState(topic, session, confirmedId, revision) {
  return JSON.stringify({
    schema_version: 1,
    revision,
    topic_slug: topic,
    session_id: session,
    status: "active",
    pending_items: [],
    confirmed_items: [{ id: confirmedId, title: confirmedId }],
    speakers: [],
    locked_speakers: {}
  });
}

async function verifyLateSidecarCannotApplyToReloadedSameIdentity() {
  const delayedA = createDeferred();
  const delayedReadStarted = createDeferred();
  const aRequestCount = { value: 0 };
  let renderCount = 0;
  const syncText = { textContent: "" };
  const document = { getElementById: id => id === "syncText" ? syncText : null };
  const root = {};
  const localStorage = { getItem: () => null };
  const sessionHandle = (topic, session) => ({
    getFileHandle: async () => ({
      getFile: async () => ({
        text: async () => {
          if (topic === "alpha" && ++aRequestCount.value === 1) {
            delayedReadStarted.resolve();
            return delayedA.promise;
          }
          if (topic === "beta") return pmState("beta", session, "CONF-B", 2);
          return pmState("alpha", session, "CONF-A-NEW", 3);
        }
      })
    })
  });
  const pmHelpers = html.slice(applyPmStart, applyPmEnd) + `
    function hasMatchingSessionModelIdentity() {
      return !!currentSessionData && !!currentSessionModelIdentity &&
        currentSessionModelIdentity.topicSlug === currentTopicSlug && currentSessionModelIdentity.sessionId === currentSessionId &&
        currentSessionData.topic_slug === currentTopicSlug && currentSessionData.session_id === currentSessionId;
    }
  `;
  const sidecarIdentityHelper = html.slice(pmIdentityStart, pmIdentityEnd);
  const pmStorageHelpers = html.slice(pmStorageStart, pmStorageEnd);
  const api = new Function(
    "rootDirHandle", "localStorage", "document", "getSessionDirectoryHandle", "readLocalPmState", "renderAllViews", "showToast", "console", "encodeURIComponent",
    `let currentTopicSlug = "alpha";
      let currentSessionId = "session-a";
      let currentSessionData = { topic_slug: "alpha", session_id: "session-a", pending_items: [], confirmed_items: [], speakers: [] };
      let currentSessionModelIdentity = { topicSlug: "alpha", sessionId: "session-a" };
      let sessionLoadGeneration = 1;
      const pmWorkspaceBases = new Map();
      ${sidecarIdentityHelper}
      ${pmStorageHelpers}
      ${pmHelpers}
      ${html.slice(pmLoadStart, pmLoadEnd)}
      return {
        loadPmStateFromWorkspace,
        setTarget(topic, session, model, generation) {
          currentTopicSlug = topic; currentSessionId = session; currentSessionData = model;
          currentSessionModelIdentity = { topicSlug: topic, sessionId: session }; sessionLoadGeneration = generation;
        },
        state: () => currentSessionData
      };
    `
  )(root, localStorage, document, async (_root, topic, session) => sessionHandle(topic, session), () => null, () => { renderCount += 1; }, () => {}, { warn() {} }, encodeURIComponent);

  const firstA = api.loadPmStateFromWorkspace();
  await delayedReadStarted.promise;
  const modelB = { topic_slug: "beta", session_id: "session-b", pending_items: [], confirmed_items: [], speakers: [] };
  api.setTarget("beta", "session-b", modelB, 2);
  await api.loadPmStateFromWorkspace();
  assert.equal(modelB.confirmed_items[0].id, "CONF-B");

  const modelANew = { topic_slug: "alpha", session_id: "session-a", pending_items: [], confirmed_items: [], speakers: [] };
  api.setTarget("alpha", "session-a", modelANew, 3);
  await api.loadPmStateFromWorkspace();
  assert.equal(modelANew.confirmed_items[0].id, "CONF-A-NEW");
  delayedA.resolve(pmState("alpha", "session-a", "CONF-A-STALE", 1));
  await firstA;
  assert.equal(modelANew.confirmed_items[0].id, "CONF-A-NEW", "the stale A response cannot mutate the new A model object");
  assert.equal(modelANew.pm_state_revision, 3);
  assert.equal(renderCount, 2, "only the current B and current A loads render");
}

function verifyCapturedCrossSessionSideEffects() {
  const archiveStart = html.indexOf("    function toggleArchiveSession() {");
  const archiveEnd = html.indexOf("\n    function summaryMarkdownText", archiveStart);
  const archive = html.slice(archiveStart, archiveEnd);
  assert.match(archive, /pendingArchiveChange\s*=\s*\{[\s\S]*?topicSlug:\s*currentTopicSlug,\s*sessionId:\s*currentSessionId,[\s\S]*?rootHandle:\s*rootDirHandle/,
    "archive form retains the topic/session/workspace captured when it opened");
  const archiveSubmitStart = html.indexOf("    async function submitArchiveChange(");
  const archiveSubmitEnd = html.indexOf("\n    function summaryMarkdownText", archiveSubmitStart);
  const archiveSubmit = html.slice(archiveSubmitStart, archiveSubmitEnd);
  assert.match(archiveSubmit, /pending\.topicSlug !== currentTopicSlug \|\| pending\.sessionId !== currentSessionId/,
    "archive confirmation is rejected if the user switched sessions");
  assert.match(archiveSubmit, /writeBackWorkspaceIndex\(targetWorkspaceIndex, targetRootHandle\)/);

  const createStart = html.indexOf("    async function submitCreateSession() {");
  const createEnd = html.indexOf("\n    async function submitCreateTopic", createStart);
  const create = html.slice(createStart, createEnd);
  assert.ok(create.indexOf("const sourceModelReady = isCurrentSessionModelReady();") < create.indexOf("await ensureDirectoryAuthorized();"));
  assert.match(create, /sourceItems = doCarryOver && sourceModelReady/);
  assert.match(create, /sourceSpeakers = sourceModelReady/);
  const createAfterAwait = create.slice(create.indexOf("await ensureDirectoryAuthorized();"));
  assert.doesNotMatch(createAfterAwait, /currentSessionData/);
  assert.doesNotMatch(createAfterAwait, /source_session: currentSessionId/);

  const speakerStart = html.indexOf("    function promptAddSpeaker()");
  const speakerEnd = html.indexOf("\n    async function writeBackPmState", speakerStart);
  const speakerEditor = html.slice(speakerStart, speakerEnd);
  assert.ok(speakerStart >= 0 && speakerEnd > speakerStart, "speaker form submit handler exists");
  assert.match(speakerEditor, /pendingSpeakerEdit\s*=\s*\{[\s\S]*?topicSlug:\s*currentTopicSlug,\s*sessionId:\s*currentSessionId,\s*rootHandle:\s*rootDirHandle/,
    "speaker edits retain the topic/session/workspace captured when the form opened");
  assert.match(speakerEditor, /await Promise\.all\(\[writeBackPmState\(\), writeBackSpeakerDirectory\(speaker\)\]\)/,
    "speaker edits start both scoped persistence writes together");
}

Promise.all([
  verifySwitchInvalidatesOldModelAndOutOfOrderCallbacks(),
  verifyWorkspaceReadIsBoundToLatestSameSessionLoad(),
  verifyArchiveConfirmationRejectsChangedSession(),
  verifySessionCarryOverKeepsCapturedSourceAfterSwitch(),
  verifySessionCreationRollsBackAndRetriesAfterIndexFailure(),
  verifySpeakerRenameStartsWritesForCapturedSource(),
  verifyIdentityMismatchFailureAndNoSessionStayLocked(),
  verifySameIdentityReloadRejectsStaleWorkspaceReadAndIndexMismatch(),
  verifyPmLoadRaceCannotUnlockStaleTarget(),
  verifyWriteAndExportGuards(),
  verifyLateInboxResolutionCannotReplaceCurrentTarget(),
  verifyBackgroundPollDoesNotLockOrCancelLoads(),
  verifyBackgroundPollDuringRecordingAndPmRevision(),
  verifySlowPmProbeSurvivesSubsequentPollTicks(),
  verifyNewerPmOverlayDoesNotCauseRepeatedReloads(),
  verifyLateSidecarCannotApplyToReloadedSameIdentity(),
  Promise.resolve().then(verifyCapturedCrossSessionSideEffects)
]).then(() => {
  console.log("PASS: session switch immediately invalidates and inerts the prior model and disables archive/export.");
  console.log("PASS: out-of-order, identity-mismatched, failed, and empty-session loads stay fail-closed.");
  console.log("PASS: same-session reloads reject stale global payloads and sessions outside the workspace index.");
  console.log("PASS: old script executions cannot populate a newer session-data request.");
  console.log("PASS: a delayed archive of A updates A's captured index after switching to B.");
  console.log("PASS: delayed authorization during session creation preserves captured source A for carry-over.");
  console.log("PASS: PM/speaker rename writes start for session A before switching to B.");
  console.log("PASS: pending PM-state loading cannot unlock a model after the selected target changes.");
  console.log("PASS: PM persistence and summary export reject stale or missing model identity.");
  console.log("PASS: late inbox directory resolution cannot replace the currently selected session handle.");
  console.log("PASS: background polling skips incomplete loads and leaves unchanged models interactive.");
  console.log("PASS: recording remains stoppable during refresh; Worker/PM revision changes trigger a validated reload.");
  console.log("PASS: a PM sidecar probe lasting across interval ticks still applies after completion.");
  console.log("PASS: a newer PM overlay stays interactive across repeated unchanged published snapshots.");
  console.log("PASS: delayed PM sidecar from a prior A→B→A request cannot mutate or downgrade the new A model.");
  console.log("PASS: captured-target guards for archive, session carry-over, speaker updates, and index writes (static inspection only).");
}).catch(error => {
  console.error("FAIL: dashboard session switch identity:", error);
  process.exitCode = 1;
});
