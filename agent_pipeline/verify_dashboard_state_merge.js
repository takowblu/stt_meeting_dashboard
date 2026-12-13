const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const dashboardPath = path.resolve(__dirname, "../Antigravity_Meetings/dashboard.html");
const dashboardHtml = fs.readFileSync(dashboardPath, "utf8");
const functionStart = dashboardHtml.indexOf("    function applyPmStateToSessionData(");
const functionEnd = dashboardHtml.indexOf("\n    async function loadPmStateFromWorkspace", functionStart);
assert.notEqual(functionStart, -1, "dashboard PM merge function exists");
assert.notEqual(functionEnd, -1, "dashboard PM merge function has a boundary");

const getMerge = new Function(`${dashboardHtml.slice(functionStart, functionEnd)}\nreturn applyPmStateToSessionData;`);
const applyPmState = getMerge();
const sessionData = {
  pending_items: [
    { id: "PEND-01", title: "stale pending" },
    { id: "AI-NEW-01", title: "new Worker item" }
  ],
  confirmed_items: [],
  speakers: [
    { id: "SPK_01", name: "old name", locked: false },
    { id: "SPK_02", name: "new Worker speaker", locked: false }
  ]
};
const pmState = {
  revision: 4,
  pending_items: [],
  confirmed_items: [{ id: "CONF-01", source_pending_id: "PEND-01", title: "PM confirmed" }],
  speakers: [{ id: "SPK_01", name: "PM corrected name", locked: true }],
  locked_speakers: { SPK_01: "PM corrected name" }
};

applyPmState(sessionData, pmState);
assert.deepEqual(sessionData.pending_items.map(item => item.id), ["AI-NEW-01"]);
assert.equal(sessionData.confirmed_items[0].id, "CONF-01");
assert.equal(sessionData.pm_state_revision, 4);
assert.equal(sessionData.speakers.find(speaker => speaker.id === "SPK_01").name, "PM corrected name");
assert.equal(sessionData.speakers.find(speaker => speaker.id === "SPK_02").name, "new Worker speaker");

console.log("PASS: dashboard reload merge preserves new Worker items and PM confirmations.");
console.log("PASS: dashboard reload merge preserves current speaker data and PM locks.");

const loaderStart = dashboardHtml.indexOf("    async function loadPmStateFromWorkspace()");
const loaderEnd = dashboardHtml.indexOf("\n    function loadCurrentSession", loaderStart);
assert.notEqual(loaderStart, -1, "dashboard PM state loader exists");
assert.notEqual(loaderEnd, -1, "dashboard PM state loader has a boundary");
const storageStart = dashboardHtml.indexOf("    function pmStateStorageKey(");
const storageEnd = dashboardHtml.indexOf("\n    function applyPmStateToSessionData", storageStart);
assert.notEqual(storageStart, -1, "dashboard PM local storage helpers exist");
assert.notEqual(storageEnd, -1, "dashboard PM local storage helpers have a boundary");

const makeLoader = new Function(
  "getSessionDirectoryHandle",
  "currentSessionData",
  "currentSessionModelIdentity",
  "sessionLoadGeneration",
  "currentSessionId",
  "currentTopicSlug",
  "rootDirHandle",
  "readLocalPmDraft",
  "setPmWorkspaceBase",
  "applyPmStateToSessionData",
  "renderAllViews",
  "document",
  "showToast",
  `const pmWorkspaceBases = new Map();\nfunction setPmWorkspaceBase(topicSlug, sessionId, revision, exists = true) { pmWorkspaceBases.set(topicSlug + "/" + sessionId, { revision: Number(revision) || 0, exists: !!exists }); }\nfunction hasMatchingSessionModelIdentity() { return !!currentSessionData && !!currentSessionModelIdentity && currentSessionModelIdentity.topicSlug === currentTopicSlug && currentSessionModelIdentity.sessionId === currentSessionId && currentSessionData.topic_slug === currentTopicSlug && currentSessionData.session_id === currentSessionId; }\nfunction hidePmConflictPanel() {}\n${dashboardHtml.slice(loaderStart, loaderEnd)}\nreturn loadPmStateFromWorkspace;`
);

function createBaseSession() {
  return { topic_slug: "synthetic-topic", session_id: "synthetic-session", pending_items: [{ id: "PEND-LOCAL", title: "Worker item" }], confirmed_items: [], speakers: [] };
}

function createLocalPmState() {
  return {
    session_id: "synthetic-session",
    topic_slug: "synthetic-topic",
    revision: 3,
    pending_items: [],
    confirmed_items: [{ id: "CONF-LOCAL", source_pending_id: "PEND-LOCAL", title: "Local PM confirmation" }]
  };
}

async function verifyLocalPmStateHydration() {
  let rendered = 0;
  const localState = createLocalPmState();
  const localDraft = {
    __pm_local_draft: 1,
    baseRevision: 0,
    baseExists: false,
    conflict: false,
    workspaceRevision: 0,
    workspaceExists: false,
    state: localState
  };
  const localStorageData = new Map([["pm_state_v2_synthetic-topic::synthetic-session", JSON.stringify(localDraft)]]);
  const localStorageStub = {
    getItem: key => localStorageData.get(key) || null,
    setItem: (key, value) => localStorageData.set(key, value)
  };
  const getLocalReader = new Function(
    "currentSessionId",
    "currentTopicSlug",
    "localStorage",
    "console",
    "encodeURIComponent",
    `const pmWorkspaceBases = new Map();\nfunction hasMatchingPmStateIdentity(state, sessionId, topicSlug) { return !!state && state.session_id === sessionId && state.topic_slug === topicSlug; }\n${dashboardHtml.slice(storageStart, storageEnd)}\nreturn { readLocalPmDraft, readLocalPmState, setPmWorkspaceBase };`
  );
  const { readLocalPmDraft, readLocalPmState, setPmWorkspaceBase } = getLocalReader("synthetic-session", "synthetic-topic", localStorageStub, console, encodeURIComponent);
  assert.equal(readLocalPmState().confirmed_items[0].id, "CONF-LOCAL");
  const duplicateSessionReader = getLocalReader("synthetic-session", "other-synthetic-topic", localStorageStub, console, encodeURIComponent);
  assert.equal(duplicateSessionReader.readLocalPmState(), null, "legacy fallback must reject a state from another topic with the same session ID");
  localStorageData.set("pm_state_v2_other-synthetic-topic::synthetic-session", JSON.stringify({
    session_id: "synthetic-session",
    topic_slug: "other-synthetic-topic",
    revision: 1,
    pending_items: [],
    confirmed_items: [{ id: "CONF-OTHER", title: "Other topic state" }]
  }));
  assert.notEqual(localStorageStub.getItem("pm_state_v2_synthetic-topic::synthetic-session"), localStorageStub.getItem("pm_state_v2_other-synthetic-topic::synthetic-session"));
  assert.equal(readLocalPmState().confirmed_items[0].id, "CONF-LOCAL");
  assert.equal(duplicateSessionReader.readLocalPmState().confirmed_items[0].id, "CONF-OTHER");
  const syncText = { textContent: "" };
  const documentStub = { getElementById: id => id === "syncText" ? syncText : null };
  const getHandle = async () => ({ getFileHandle: async () => {
    const error = new Error("sidecar missing");
    error.name = "NotFoundError";
    throw error;
  } });
  const buildLoader = (sessionData, rootHandle) => makeLoader(
    async (_root, topic, session) => getHandle(topic, session),
    sessionData,
    { topicSlug: "synthetic-topic", sessionId: "synthetic-session" },
    0,
    "synthetic-session",
    "synthetic-topic",
    rootHandle,
    readLocalPmDraft,
    setPmWorkspaceBase,
    applyPmState,
    () => { rendered += 1; },
    documentStub,
    () => {}
  );

  const noDirectorySession = createBaseSession();
  await buildLoader(noDirectorySession, null)();
  assert.equal(noDirectorySession.pending_items.length, 0);
  assert.equal(noDirectorySession.confirmed_items[0].id, "CONF-LOCAL");
  assert.match(syncText.textContent, /尚未同步/);

  const legacySession = createBaseSession();
  await buildLoader(legacySession, {})();
  assert.equal(legacySession.pending_items.length, 0);
  assert.equal(legacySession.confirmed_items[0].id, "CONF-LOCAL");
  assert.ok(rendered >= 2);
}

verifyLocalPmStateHydration().then(() => {
  console.log("PASS: local PM corrections rehydrate without directory access and when a legacy sidecar is absent.");
}).catch(error => {
  console.error("FAIL: local PM state hydration:", error);
  process.exitCode = 1;
});
