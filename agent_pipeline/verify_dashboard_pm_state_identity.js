const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const html = fs.readFileSync(path.resolve(__dirname, "../Antigravity_Meetings/dashboard.html"), "utf8");
const stateStart = html.indexOf("    function pmStateStorageKey(");
const stateEnd = html.indexOf("\n    function loadCurrentSession", stateStart);
const writeStart = html.indexOf("    async function writeBackPmState(");
const writeEnd = html.indexOf("\n    async function writeBackSpeakerDirectory", writeStart);
assert.notEqual(stateStart, -1, "PM state identity and loader functions exist");
assert.notEqual(stateEnd, -1, "PM state loader functions have a boundary");
assert.notEqual(writeStart, -1, "PM state writer exists");
assert.notEqual(writeEnd, -1, "PM state writer has a boundary");

function notFound(message) {
  const error = new Error(message);
  error.name = "NotFoundError";
  return error;
}

class FakeFile {
  constructor(name, raw, onWrite) {
    this.name = name;
    this.raw = raw;
    this.onWrite = onWrite;
  }

  async getFile() {
    return { size: this.raw.length, text: async () => this.raw };
  }

  async createWritable() {
    this.onWrite();
    return {
      write: async value => { this.pending = String(value); },
      close: async () => { this.raw = this.pending; }
    };
  }
}

class FakeSession {
  constructor(topicSlug, sessionId) {
    this.topicSlug = topicSlug;
    this.sessionId = sessionId;
    this.files = new Map();
    this.writerCount = 0;
  }

  addPmState(raw) {
    this.files.set("pm_state.json", new FakeFile("pm_state.json", raw, () => { this.writerCount += 1; }));
  }

  async getFileHandle(name, options = {}) {
    const current = this.files.get(name);
    if (current) return current;
    if (options.create) {
      const file = new FakeFile(name, "", () => { this.writerCount += 1; });
      this.files.set(name, file);
      return file;
    }
    throw notFound(`${name} missing`);
  }
}

function makeSessionData() {
  return {
    topic_slug: "green",
    session_id: "today",
    status: "active",
    pending_items: [{ id: "PEND-CURRENT", title: "Current item" }],
    confirmed_items: [],
    speakers: []
  };
}

function createHarness({ topicSlug = "green", sessionId = "today", diskRaw = null, localRaw = null } = {}) {
  const sessions = new Map();
  const sessionKey = (topic, session) => `${topic}/${session}`;
  if (diskRaw !== null) {
    const directory = new FakeSession(topicSlug, sessionId);
    directory.addPmState(diskRaw);
    sessions.set(sessionKey(topicSlug, sessionId), directory);
  }
  let currentTopicSlug = topicSlug;
  let currentSessionId = sessionId;
  let currentSessionData = makeSessionData();
  let currentSessionModelIdentity = { topicSlug, sessionId };
  let sessionModelReady = true;
  let sessionLoadGeneration = 0;
  let rootDirHandle = {};
  let pmStateWriteQueue = Promise.resolve();
  const pmStateWriteRevisions = new Map();
  const localStorageData = new Map();
  const syncText = { textContent: "" };
  const messages = [];
  let renderCount = 0;
  if (localRaw !== null) localStorageData.set(`pm_state_v2_${encodeURIComponent(topicSlug)}::${encodeURIComponent(sessionId)}`, localRaw);
  const localStorage = {
    getItem: key => localStorageData.get(key) || null,
    setItem: (key, value) => localStorageData.set(key, value),
    removeItem: key => localStorageData.delete(key)
  };
  const getSessionDirectoryHandle = async (_root, topic, session, create = false) => {
    const key = sessionKey(topic, session);
    if (sessions.has(key)) return sessions.get(key);
    if (create) {
      const directory = new FakeSession(topic, session);
      sessions.set(key, directory);
      return directory;
    }
    throw notFound("session missing");
  };
  const getCurrentSessionDirectoryHandle = async () => getSessionDirectoryHandle(rootDirHandle, currentTopicSlug, currentSessionId, false);
  const document = { getElementById: id => id === "syncText" ? syncText : null };
  const showToast = message => messages.push(message);
  const console = { warn() {} };
  const identityHelpers = `
    function hasMatchingSessionModelIdentity() {
      return !!currentSessionData && !!currentSessionModelIdentity &&
        currentSessionModelIdentity.topicSlug === currentTopicSlug && currentSessionModelIdentity.sessionId === currentSessionId &&
        currentSessionData.topic_slug === currentTopicSlug && currentSessionData.session_id === currentSessionId;
    }
    function isCurrentSessionModelReady() { return sessionModelReady && hasMatchingSessionModelIdentity(); }
  `;
  const source = `${html.slice(stateStart, stateEnd)}\n${identityHelpers}\n${html.slice(writeStart, writeEnd)}`;
  const api = new Function(
    "currentTopicSlug", "currentSessionId", "currentSessionData", "currentSessionModelIdentity", "sessionModelReady", "sessionLoadGeneration", "rootDirHandle",
    "pmStateWriteQueue", "pmStateWriteRevisions", "localStorage", "getSessionDirectoryHandle", "getCurrentSessionDirectoryHandle",
    "renderAllViews", "document", "showToast", "console", "encodeURIComponent", "window",
    `const pmWorkspaceBases = new Map();\n${source}\nreturn { loadPmStateFromWorkspace, writeBackPmState, getSessionData: () => currentSessionData, setCurrentSession: (topic, session, data) => { currentTopicSlug = topic; currentSessionId = session; currentSessionData = data; currentSessionModelIdentity = { topicSlug: topic, sessionId: session }; sessionModelReady = true; }, getSyncText: () => document.getElementById('syncText').textContent };`
  )(currentTopicSlug, currentSessionId, currentSessionData, currentSessionModelIdentity, sessionModelReady, sessionLoadGeneration, rootDirHandle,
    pmStateWriteQueue, pmStateWriteRevisions, localStorage, getSessionDirectoryHandle, getCurrentSessionDirectoryHandle,
    () => { renderCount += 1; }, document, showToast, console, encodeURIComponent,
    { navigator: { locks: { request: async (_name, _options, callback) => callback() } } });

  return { api, sessions, localStorageData, syncText, messages, getRenderCount: () => renderCount };
}

function sidecar({ topic = "green", session = "today", status = "archived", confirmedId = "CONF-OTHER", revision = 9 } = {}) {
  return JSON.stringify({
    schema_version: 1,
    revision,
    topic_slug: topic,
    session_id: session,
    status,
    pending_items: [],
    confirmed_items: [{ id: confirmedId, title: "Foreign decision" }],
    speakers: [],
    locked_speakers: {}
  });
}

async function verifyMismatchedReadsAreIgnored() {
  const mismatches = [
    sidecar({ topic: "blue", session: "today" }),
    sidecar({ topic: "green", session: "yesterday" }),
    JSON.stringify({ revision: 9, status: "archived", confirmed_items: [{ id: "CONF-OTHER" }] }),
    "[]",
    "{broken json"
  ];
  for (const raw of mismatches) {
    const harness = createHarness({ diskRaw: raw });
    await harness.api.loadPmStateFromWorkspace();
    const current = harness.api.getSessionData();
    assert.equal(current.status, "active");
    assert.deepEqual(current.confirmed_items, []);
    assert.equal(current.pm_state_revision, undefined);
    assert.match(harness.api.getSyncText(), /身分無法確認/);
    assert.ok(harness.messages.some(message => message.includes("拒絕載入")));
  }
}

async function verifyMismatchedWritesPreserveDiskAndFallbackLocally() {
  for (const raw of [sidecar({ topic: "blue", session: "today" }), sidecar({ topic: "green", session: "yesterday" }), "[]"]) {
    const harness = createHarness({ diskRaw: raw });
    const target = harness.sessions.get("green/today");
    const before = target.files.get("pm_state.json").raw;
    assert.equal(await harness.api.writeBackPmState(), false);
    assert.equal(target.files.get("pm_state.json").raw, before);
    assert.equal(target.writerCount, 0);
    const localDraft = JSON.parse(harness.localStorageData.get("pm_state_v2_green::today"));
    const local = localDraft?.__pm_local_draft === 1 ? localDraft.state : localDraft;
    assert.equal(local.topic_slug, "green");
    assert.equal(local.session_id, "today");
    assert.match(harness.api.getSyncText(), /原檔未覆寫/);
    assert.ok(harness.messages.some(message => message.includes("未覆寫原檔")));
  }

  const diskRaw = sidecar({ topic: "blue", session: "today" });
  const localState = {
    schema_version: 1,
    revision: 10,
    topic_slug: "green",
    session_id: "today",
    status: "active",
    pending_items: [],
    confirmed_items: [{ id: "CONF-LOCAL", title: "Local unsynced decision" }],
    speakers: []
  };
  const reloadHarness = createHarness({ diskRaw, localRaw: JSON.stringify(localState) });
  const disk = reloadHarness.sessions.get("green/today").files.get("pm_state.json");
  const beforeReload = disk.raw;
  await reloadHarness.api.loadPmStateFromWorkspace();
  assert.equal(reloadHarness.api.getSessionData().confirmed_items[0].id, "CONF-LOCAL");
  assert.equal(disk.raw, beforeReload, "reload must not repair or overwrite the mismatched disk sidecar");
  assert.match(reloadHarness.api.getSyncText(), /本機未同步修正/);
  assert.ok(reloadHarness.messages.some(message => message.includes("未載入或覆寫原檔")));
}

function verifyDirectoryGrantPreservesIdentityWarning() {
  const start = html.indexOf("    async function onDirectoryGranted() {");
  const end = html.indexOf("\n    async function initDashboard", start);
  assert.notEqual(start, -1, "directory grant handler exists");
  const source = html.slice(start, end);
  assert.ok(source.indexOf('document.getElementById("syncText").textContent = usingTemporaryWorkspace') < source.indexOf("loadCurrentSession();"),
    "workspace mode status must be set before session/PM load so identity warnings survive");
}

async function verifyMatchedWritesAndSessionSwitchStayScoped() {
  const validHarness = createHarness({ diskRaw: sidecar({ topic: "green", session: "today", status: "active", confirmedId: "CONF-CURRENT" }) });
  assert.equal(await validHarness.api.loadPmStateFromWorkspace(), undefined);
  assert.equal(validHarness.api.getSessionData().confirmed_items[0].id, "CONF-CURRENT");
  const validDirectory = validHarness.sessions.get("green/today");
  assert.equal(await validHarness.api.writeBackPmState(), true);
  assert.equal(validDirectory.writerCount, 1);
  const written = JSON.parse(validDirectory.files.get("pm_state.json").raw);
  assert.equal(written.topic_slug, "green");
  assert.equal(written.session_id, "today");

  const switchHarness = createHarness({ diskRaw: sidecar({ topic: "green", session: "today", status: "active", confirmedId: "CONF-CURRENT" }) });
  await switchHarness.api.loadPmStateFromWorkspace();
  const pendingWrite = switchHarness.api.writeBackPmState();
  switchHarness.api.setCurrentSession("blue", "today", makeSessionData());
  assert.equal(await pendingWrite, true);
  const green = switchHarness.sessions.get("green/today");
  const blue = switchHarness.sessions.get("blue/today");
  assert.equal(green.writerCount, 1);
  assert.equal(JSON.parse(green.files.get("pm_state.json").raw).topic_slug, "green");
  assert.equal(blue, undefined, "a queued PM write uses the identity captured when it was requested");
}

Promise.all([
  verifyMismatchedReadsAreIgnored(),
  verifyMismatchedWritesPreserveDiskAndFallbackLocally(),
  verifyMatchedWritesAndSessionSwitchStayScoped()
]).then(() => {
  verifyDirectoryGrantPreservesIdentityWarning();
  console.log("PASS: different-topic, different-session, malformed, and identity-less sidecars are not applied.");
  console.log("PASS: mismatched sidecars remain byte-identical; PM edits fall back to the correctly scoped local key.");
  console.log("PASS: correct local state reloads beside a mismatched disk sidecar; directory grant preserves its sync warning.");
  console.log("PASS: matching sidecars still read/write; queued writes stay scoped after a session switch.");
}).catch(error => {
  console.error("FAIL: dashboard PM sidecar identity:", error);
  process.exitCode = 1;
});
