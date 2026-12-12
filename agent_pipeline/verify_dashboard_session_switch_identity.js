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
const archiveStart = html.indexOf("    async function toggleArchiveSession() {");
const archiveEnd = html.indexOf("\n    function summaryMarkdownText", archiveStart);
const createSessionStart = html.indexOf("    async function submitCreateSession() {");
const createSessionEnd = html.indexOf("\n    async function submitCreateTopic", createSessionStart);
const renameSpeakerStart = html.indexOf("    async function renameSpeakerPrompt(");
const renameSpeakerEnd = html.indexOf("\n    async function writeBackPmState", renameSpeakerStart);
const pmLoadStart = html.indexOf("    async function loadPmStateFromWorkspace() {");
const pmLoadEnd = html.indexOf("\n    function hasMatchingSessionModelIdentity", pmLoadStart);
const pmIdentityStart = html.indexOf("    function hasMatchingPmStateIdentity(");
const pmIdentityEnd = html.indexOf("\n    function applyPmStateToSessionData", pmIdentityStart);
const applyPmStart = html.indexOf("    function applyPmStateToSessionData(");
const applyPmEnd = html.indexOf("\n    async function loadPmStateFromWorkspace", applyPmStart);
const sessionPayloadBootstrapStart = html.indexOf("    try {\n      Object.defineProperty(window, \"__SESSION_DATA\"");
const sessionPayloadBootstrapEnd = html.indexOf("\n    let rootDirHandle", sessionPayloadBootstrapStart);
const scriptLoaderStart = html.indexOf("    function loadScriptDynamically(");
const scriptLoaderEnd = html.indexOf("\n    function pmStateStorageKey", scriptLoaderStart);
assert.ok(sessionStart >= 0 && sessionEnd > sessionStart, "session model loader functions exist");
assert.ok(writerStart >= 0 && writerEnd > writerStart, "PM writer exists");
assert.ok(exportStart >= 0 && exportEnd > exportStart, "export handler exists");
assert.ok(archiveStart >= 0 && archiveEnd > archiveStart, "archive handler exists");
assert.ok(createSessionStart >= 0 && createSessionEnd > createSessionStart, "session creation handler exists");
assert.ok(renameSpeakerStart >= 0 && renameSpeakerEnd > renameSpeakerStart, "speaker rename handler exists");
assert.ok(pmLoadStart >= 0 && pmLoadEnd > pmLoadStart, "PM sidecar reader exists");
assert.ok(pmIdentityStart >= 0 && pmIdentityEnd > pmIdentityStart, "PM sidecar identity validator exists");
assert.ok(applyPmStart >= 0 && applyPmEnd > applyPmStart, "PM state merge exists");
assert.ok(sessionPayloadBootstrapStart >= 0 && sessionPayloadBootstrapEnd > sessionPayloadBootstrapStart, "session payload request guard exists");
assert.ok(scriptLoaderStart >= 0 && scriptLoaderEnd > scriptLoaderStart, "dynamic script loader exists");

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
  const window = { __SESSION_DATA: null };
  const pmStateRef = { value: localPmState };
  const source = html.slice(sessionStart, sessionEnd);
  const api = new Function(
    "document", "window", "loadScriptDynamically", "loadPmStateFromWorkspace", "renderAllViews", "showToast",
    "readLocalPmState", "getSessionDirectoryHandle", "hasMatchingPmStateIdentity", "pmStateRef",
    `function isArchivedSession() { return currentSessionData && currentSessionData.status === "archived"; }
${source}
let currentTopicSlug = "alpha";
let currentSessionId = "session-a";
let currentSessionData = { topic_slug: "alpha", session_id: "session-a", version: 1, pm_state_revision: 1, status: "active" };
let currentSessionModelIdentity = { topicSlug: "alpha", sessionId: "session-a" };
let currentSessionPublishedMeta = { version: 1, pmStateRevision: 1, status: "active" };
let sessionModelReady = true;
let rootDirHandle = null;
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
    (src, callback, onError) => { if (src.endsWith("dashboard_data.js")) window.__SESSION_DATA = null; requests.push({ src, callback, onError }); },
    () => loadPmState(window.__SESSION_DATA),
    () => { renderCount += 1; },
    () => {},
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

function verifySessionPayloadIsBoundToLatestScriptRequest() {
  const scripts = [];
  const document = {
    currentScript: null,
    getElementById: id => scripts.find(script => script.id === id && !script.removed) || null,
    createElement: () => ({ dataset: {}, remove() { this.removed = true; } }),
    body: { appendChild(script) { scripts.push(script); } }
  };
  const window = {};
  const loaderSource = html.slice(sessionPayloadBootstrapStart, sessionPayloadBootstrapEnd) +
    html.slice(scriptLoaderStart, scriptLoaderEnd);
  const api = new Function("document", "window", "console", `
    let sessionDataLoadSequence = 0;
    let sessionDataPayload = null;
    ${loaderSource}
    return { loadScriptDynamically, getPayload: () => window.__SESSION_DATA };
  `)(document, window, { warn() {} });

  let secondPayload;
  api.loadScriptDynamically("topics/alpha/sessions/session-a/dashboard_data.js", () => {}, () => {});
  const oldRequest = scripts[0];
  api.loadScriptDynamically("topics/alpha/sessions/session-a/dashboard_data.js", () => {
    secondPayload = api.getPayload();
  }, () => {});
  const latestRequest = scripts[1];
  document.currentScript = oldRequest;
  window.__SESSION_DATA = sessionData("alpha", "session-a", 1);
  document.currentScript = latestRequest;
  latestRequest.onload();
  assert.equal(secondPayload, null, "an older script execution cannot populate the newer request's payload");
}

async function verifyArchiveIndexWriteKeepsCapturedSessionAfterSwitch() {
  const deferred = createDeferred();
  const index = {
    topics: [
      { topic_slug: "alpha", sessions: [{ session_id: "session-a", status: "active" }] },
      { topic_slug: "beta", sessions: [{ session_id: "session-b", status: "active" }] }
    ]
  };
  const source = html.slice(archiveStart, archiveEnd);
  const api = new Function("writeBackPmState", "writeBackWorkspaceIndex", "confirm", "renderAllViews", "showToast", "stopAllRecording", "initialIndex", `
    let currentTopicSlug = "alpha";
    let currentSessionId = "session-a";
    let currentSessionData = { topic_slug: "alpha", session_id: "session-a", status: "active" };
    let currentWorkspaceIndex = initialIndex;
    let rootDirHandle = { name: "synthetic-root" };
    let isRecordingActive = false;
    function isCurrentSessionModelReady() { return true; }
    ${source}
    return {
      toggleArchiveSession,
      switchToB() {
        currentTopicSlug = "beta";
        currentSessionId = "session-b";
        currentSessionData = { topic_slug: "beta", session_id: "session-b", status: "active" };
      }
    };
  `)(() => deferred.promise, async (targetIndex, root) => {
    assert.equal(targetIndex, index);
    assert.equal(root.name, "synthetic-root");
  }, () => true, () => {}, () => {}, () => {}, index);

  const operation = api.toggleArchiveSession();
  api.switchToB();
  deferred.resolve(true);
  await operation;
  assert.equal(index.topics[0].sessions[0].status, "archived", "the captured A index entry receives A's completed archive result");
  assert.equal(index.topics[1].sessions[0].status, "active", "switching to B cannot redirect A's archive result");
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
  const document = { getElementById: id => fields[id] || { classList: { remove() {} } } };
  const source = html.slice(createSessionStart, createSessionEnd);
  const api = new Function(
    "document", "ensureDirectoryAuthorized", "writeBackWorkspaceIndex", "closeManagementModal",
    "renderTopicAndSessionSelectors", "refreshDashboardData", "showToast", "alert", "initialIndex", "sourceData", `
      let currentTopicSlug = "alpha";
      let currentSessionId = "session-a";
      let currentSessionData = sourceData;
      let currentWorkspaceIndex = initialIndex;
      let rootDirHandle = null;
      function isCurrentSessionModelReady() { return true; }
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
    sourceData
  );

  const operation = api.submitCreateSession();
  api.switchToB();
  authorization.resolve();
  await operation;
  const created = index.topics[0].sessions[0];
  assert.equal(created.session_id, "new-session");
  assert.equal(created.carried_over_count, 1, "the new session uses A's captured pending item count after switching to B");
  assert.equal(sourceData.pending_items[0].source_session, undefined, "the original A source object remains unchanged");
}

async function verifySpeakerRenameStartsWritesForCapturedSource() {
  const writes = [];
  const speakerWrite = createDeferred();
  const target = { topic: "alpha", session: "session-a" };
  const data = { topic_slug: "alpha", session_id: "session-a", status: "active" };
  const source = html.slice(renameSpeakerStart, renameSpeakerEnd);
  const api = new Function("prompt", "isArchivedSession", "renderSpeakerChips", "showToast", "writeBackPmState", "writeBackSpeakerDirectory", "initialData", "target", `
    let currentTopicSlug = "alpha";
    let currentSessionId = "session-a";
    let currentSessionData = initialData;
    ${source}
    return {
      renameSpeakerPrompt,
      switchToB() { currentTopicSlug = "beta"; currentSessionId = "session-b"; currentSessionData = { topic_slug: "beta", session_id: "session-b" }; target.topic = "beta"; target.session = "session-b"; }
    };
  `)(
    () => "Renamed speaker",
    () => false,
    () => {},
    () => {},
    () => { writes.push({ type: "pm", topic: target.topic, session: target.session }); return Promise.resolve(true); },
    speaker => { writes.push({ type: "speaker", topic: target.topic, session: target.session, speaker: speaker.name }); return speakerWrite.promise; },
    data,
    target
  );
  const speaker = { id: "spk-1", name: "Original" };
  const operation = api.renameSpeakerPrompt(speaker);
  assert.equal(writes.length, 2, "both writes start synchronously before the handler waits");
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
  harness.window.__SESSION_DATA = sessionData("beta", "session-b");
  await first.callback();
  assert.equal(harness.api.getState().currentSessionData, null, "stale callback cannot restore the previous target");
  assert.equal(main.inert, true);

  harness.window.__SESSION_DATA = sessionData("gamma", "session-c", 3);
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
  harness.window.__SESSION_DATA = sessionData("alpha", "session-a");
  await mismatch.callback();
  assert.equal(harness.api.getState().currentSessionData, null);
  assert.equal(harness.elements.get("dashboardMain").inert, true);
  assert.equal(harness.elements.get("dashboardMain").classList.contains("session-load-error"), true);

  harness.api.setTarget("beta", "session-c");
  harness.api.loadCurrentSession();
  const failed = harness.requests[1];
  failed.onError();
  assert.equal(harness.api.getState().currentSessionData, null);
  assert.equal(harness.elements.get("btnToggleArchive").disabled, true);

  const countBeforeEmpty = harness.requests.length;
  harness.api.setTarget("empty-topic", "");
  harness.api.loadCurrentSession();
  assert.equal(harness.requests.length, countBeforeEmpty, "empty topic does not start a stale session request");
  assert.equal(harness.elements.get("dashboardMain").dataset.sessionMessage, "此主題沒有可用場次。請選擇其他主題或建立場次。");
  assert.equal(harness.api.isReady(), false);
}

async function verifySameIdentityReloadRejectsStaleGlobalAndIndexMismatch() {
  const harness = createHarness();
  harness.api.setTarget("beta", "session-b");
  harness.window.__SESSION_DATA = sessionData("beta", "session-b", 1);
  harness.api.loadCurrentSession();
  assert.equal(harness.window.__SESSION_DATA, null, "a new script request clears the previous global payload");
  await harness.requests[0].callback();
  assert.equal(harness.api.isReady(), false, "an empty successful script load cannot restore the prior model");
  assert.equal(harness.elements.get("dashboardMain").classList.contains("session-load-error"), true);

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
  harness.window.__SESSION_DATA = sessionData("beta", "session-b");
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
  harness.window.__SESSION_DATA = sessionData("beta", "session-b");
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
  harness.window.__SESSION_DATA = sessionData("beta", "session-b", 1);
  await background.callback();
  assert.equal(main.inert, false);
  assert.equal(harness.getRenderCount(), 1, "an unchanged Worker version does not rerender or lock controls");

  harness.api.refreshSessionInBackground();
  const changedVersionCheck = harness.requests[2];
  harness.window.__SESSION_DATA = sessionData("beta", "session-b", 2);
  await changedVersionCheck.callback();
  assert.equal(harness.requests.length, 4, "a changed Worker version starts one full validated reload");
  assert.equal(main.inert, true, "only the actual data replacement locks the UI");
  assert.equal(harness.elements.get("btnStopRecordingDuringRefresh").hidden, false,
    "the recording stop control remains available during same-session refresh");
  harness.window.__SESSION_DATA = sessionData("beta", "session-b", 2);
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
  harness.window.__SESSION_DATA = sessionData("alpha", "session-a", 1);
  await workerPoll.callback();
  assert.equal(harness.requests.length, 1, "unchanged Worker data does not reload during recording");
  assert.equal(harness.elements.get("btnStopRecordingDuringRefresh").hidden, false,
    "the recorder stop control remains visible outside the inert dashboard");

  harness.api.refreshSessionInBackground();
  harness.window.__SESSION_DATA = sessionData("alpha", "session-a", 1, 2, "archived");
  await harness.requests[1].callback();
  assert.equal(harness.requests.length, 3, "a newer PM revision/status triggers a validated reload even when Worker version is unchanged");
  assert.equal(harness.elements.get("dashboardMain").inert, true);
  assert.equal(harness.elements.get("btnStopRecordingDuringRefresh").hidden, false);
  harness.window.__SESSION_DATA = sessionData("alpha", "session-a", 1, 2, "archived");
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
  harness.window.__SESSION_DATA = sessionData("alpha", "session-a", 1, 1, "active");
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
  harness.window.__SESSION_DATA = sessionData("alpha", "session-a", 1, 2, "archived");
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
  harness.window.__SESSION_DATA = sessionData("alpha", "session-a", 1, 0, "active");
  await harness.requests[0].callback();
  assert.equal(harness.api.getState().currentSessionData.status, "archived");
  assert.equal(harness.api.getState().currentSessionPublishedMeta.status, "active",
    "published state remains tracked separately from the newer PM sidecar overlay");

  for (let tick = 0; tick < 3; tick += 1) {
    const before = harness.requests.length;
    harness.api.refreshSessionInBackground();
    const probe = harness.requests[before];
    harness.window.__SESSION_DATA = sessionData("alpha", "session-a", 1, 0, "active");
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
  const api = new Function(
    "rootDirHandle", "localStorage", "document", "getSessionDirectoryHandle", "readLocalPmState", "renderAllViews", "showToast", "console", "encodeURIComponent",
    `let currentTopicSlug = "alpha";
      let currentSessionId = "session-a";
      let currentSessionData = { topic_slug: "alpha", session_id: "session-a", pending_items: [], confirmed_items: [], speakers: [] };
      let currentSessionModelIdentity = { topicSlug: "alpha", sessionId: "session-a" };
      let sessionLoadGeneration = 1;
      ${sidecarIdentityHelper}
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
  const archiveStart = html.indexOf("    async function toggleArchiveSession() {");
  const archiveEnd = html.indexOf("\n    function summaryMarkdownText", archiveStart);
  const archive = html.slice(archiveStart, archiveEnd);
  assert.ok(archive.indexOf("const targetTopicSlug = currentTopicSlug;") < archive.indexOf("await pmWrite;"));
  assert.match(archive, /writeBackWorkspaceIndex\(targetWorkspaceIndex, targetRootHandle\)/);

  const createStart = html.indexOf("    async function submitCreateSession() {");
  const createEnd = html.indexOf("\n    async function submitCreateTopic", createStart);
  const create = html.slice(createStart, createEnd);
  assert.ok(create.indexOf("const sourceModelReady = isCurrentSessionModelReady();") < create.indexOf("await ensureDirectoryAuthorized();"));
  assert.match(create, /sourceItems = doCarryOver && sourceModelReady/);
  assert.match(create, /sourceSpeakers = sourceModelReady/);
  const createAfterAwait = create.slice(create.indexOf("await ensureDirectoryAuthorized();"));
  assert.doesNotMatch(createAfterAwait, /currentSessionData/);
  assert.doesNotMatch(createAfterAwait, /source_session: currentSessionId/);

  for (const name of ["promptAddSpeaker", "renameSpeakerPrompt"]) {
    const start = html.indexOf(`    async function ${name}(`);
    const end = html.indexOf("\n    async function ", start + 8);
    const source = html.slice(start, end);
    assert.ok(source.indexOf("const pmWrite = writeBackPmState();") < source.indexOf("await Promise.all([pmWrite, speakerWrite]);"), `${name} captures PM state before awaiting speaker write`);
  }
}

Promise.all([
  verifySwitchInvalidatesOldModelAndOutOfOrderCallbacks(),
  Promise.resolve().then(verifySessionPayloadIsBoundToLatestScriptRequest),
  verifyArchiveIndexWriteKeepsCapturedSessionAfterSwitch(),
  verifySessionCarryOverKeepsCapturedSourceAfterSwitch(),
  verifySpeakerRenameStartsWritesForCapturedSource(),
  verifyIdentityMismatchFailureAndNoSessionStayLocked(),
  verifySameIdentityReloadRejectsStaleGlobalAndIndexMismatch(),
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
