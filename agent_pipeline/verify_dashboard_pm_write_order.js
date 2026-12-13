const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");

const dashboardPath = path.resolve(__dirname, "../Antigravity_Meetings/dashboard.html");
const dashboardHtml = fs.readFileSync(dashboardPath, "utf8");
const scriptBlocks = [...dashboardHtml.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(match => match[1]).filter(script => script.trim());
assert.equal(scriptBlocks.length, 1, "dashboard has one inline application script");
for (const script of scriptBlocks) new Function(script);

function createHarness({ failWorkspaceWrite = false } = {}) {
  const savedFiles = [];
  const resolvedFilePaths = [];
  const localValues = new Map();
  let writerCount = 0;
  let activeWrites = 0;
  let maxActiveWrites = 0;
  let storedValue = null;
  const fileHandle = {
    async getFile() {
      return { text: async () => storedValue === null ? "" : JSON.stringify(storedValue) };
    },
    async createWritable() {
      const writerId = ++writerCount;
      let nextValue;
      return {
        async write(value) {
          activeWrites += 1;
          maxActiveWrites = Math.max(maxActiveWrites, activeWrites);
          await new Promise(resolve => setTimeout(resolve, writerId === 1 ? 25 : 1));
          nextValue = value;
          activeWrites -= 1;
        },
        async close() {
          if (failWorkspaceWrite) throw new Error("synthetic write failure");
          storedValue = JSON.parse(nextValue);
          savedFiles.push(storedValue);
        }
      };
    }
  };
  function createDirectory(pathParts = []) {
    const children = new Map();
    return {
      async getDirectoryHandle(name) {
        if (!children.has(name)) children.set(name, createDirectory([...pathParts, name]));
        return children.get(name);
      },
      async getFileHandle(name, options = {}) {
        resolvedFilePaths.push([...pathParts, name].join("/"));
        if (!children.has(name)) {
          if (!options.create && storedValue === null) {
            const error = new Error("synthetic sidecar missing");
            error.name = "NotFoundError";
            throw error;
          }
          children.set(name, fileHandle);
        }
        return fileHandle;
      }
    };
  }
  const rootHandle = createDirectory();
  const localStorage = {
    getItem(key) { return localValues.get(key) || null; },
    setItem(key, value) { localValues.set(key, value); },
    removeItem(key) { localValues.delete(key); }
  };
  const context = vm.createContext({
    console: { log() {}, warn() {}, error() {} },
    Date,
    localStorage,
    document: { getElementById() { return { textContent: "" }; } },
    window: { navigator: { locks: { request: async (_name, _options, callback) => callback() } }, addEventListener() {} },
    setTimeout() {}
  });
  vm.runInContext(scriptBlocks[0], context);
  context.showToast = () => {};
  vm.runInContext(`
    currentTopicSlug = "synthetic-topic";
    currentSessionId = "synthetic-session";
    currentSessionData = {
      topic_slug: "synthetic-topic",
      session_id: "synthetic-session",
      pm_state_revision: 0,
      status: "active",
      pending_items: [{ id: "PEND-01", title: "Synthetic first update" }],
      confirmed_items: [],
      speakers: []
    };
    currentSessionModelIdentity = { topicSlug: "synthetic-topic", sessionId: "synthetic-session" };
    sessionModelReady = true;
  `, context);
  context.rootHandleMock = rootHandle;
  vm.runInContext("rootDirHandle = rootHandleMock;", context);
  return {
    context,
    localValues,
    savedFiles,
    resolvedFilePaths,
    get storedValue() { return storedValue; },
    set storedValue(value) { storedValue = value; },
    get maxActiveWrites() { return maxActiveWrites; }
  };
}

async function runConcurrentUpdates(harness) {
  const { context } = harness;
  const first = context.writeBackPmState();
  vm.runInContext(`currentSessionData.pending_items = [...currentSessionData.pending_items, { id: "PEND-02", title: "Synthetic second update" }];`, context);
  const second = context.writeBackPmState();
  await Promise.all([first, second]);
}

async function verifyWorkspaceWriteOrdering() {
  const harness = createHarness();
  await runConcurrentUpdates(harness);
  assert.equal(harness.maxActiveWrites, 1, "workspace writes must be serialized");
  assert.deepEqual(harness.savedFiles.map(state => state.revision), [1, 2], "each write receives a strictly increasing revision");
  assert.equal(harness.storedValue.revision, 2, "the final workspace sidecar retains the latest revision");
  assert.equal(harness.storedValue.pending_items.length, 2, "the latest workspace sidecar retains both concurrent updates");
  assert.equal(harness.storedValue.pending_items[1].id, "PEND-02");
}

async function verifyFallbackOrdering() {
  const harness = createHarness({ failWorkspaceWrite: true });
  await runConcurrentUpdates(harness);
  const fallbackEnvelope = JSON.parse(harness.localValues.get("pm_state_v2_synthetic-topic::synthetic-session"));
  const fallback = fallbackEnvelope.state;
  assert.equal(fallbackEnvelope.__pm_local_draft, 1, "local fallback retains its workspace base metadata");
  assert.equal(fallback.revision, 2, "localStorage fallback keeps the latest revision");
  assert.equal(fallback.pending_items.length, 2, "localStorage fallback retains both updates");
  assert.equal(fallback.pending_items[1].id, "PEND-02");
}

async function verifyStaleTabConflictPreservesDraftAndWorkspace() {
  const harness = createHarness();
  const otherTabState = {
    schema_version: 1,
    revision: 1,
    session_id: "synthetic-session",
    topic_slug: "synthetic-topic",
    status: "active",
    pending_items: [{ id: "PEND-OTHER-TAB", title: "Synthetic other-tab update" }],
    confirmed_items: [],
    speakers: [],
    formal_risks: [],
    escalations: [],
    pm_audit_history: []
  };
  harness.storedValue = otherTabState;
  await harness.context.writeBackPmState();
  assert.deepEqual(harness.storedValue, otherTabState, "a stale tab must not overwrite the newer workspace sidecar");
  const envelope = JSON.parse(harness.localValues.get("pm_state_v2_synthetic-topic::synthetic-session"));
  assert.equal(envelope.__pm_local_draft, 1);
  assert.equal(envelope.conflict, true, "the stale tab must persist a durable conflict marker");
  assert.equal(envelope.baseRevision, 0, "the recovery draft records the revision on which it was based");
  assert.equal(envelope.workspaceRevision, 1, "the recovery draft records the newer workspace revision");
  assert.equal(envelope.state.pending_items[0].id, "PEND-01", "the stale tab's edit remains recoverable");
  await harness.context.writeBackPmState();
  assert.deepEqual(harness.storedValue, otherTabState, "ordinary saves during conflict resolution must not touch the workspace");
  const updatedEnvelope = JSON.parse(harness.localValues.get("pm_state_v2_synthetic-topic::synthetic-session"));
  assert.equal(updatedEnvelope.conflict, true, "ordinary saves keep the conflict unresolved");
  assert.equal(updatedEnvelope.state.revision, 2, "ordinary saves update the local draft revision only");
  const recovered = harness.context.readLocalPmDraft("synthetic-session", "synthetic-topic");
  assert.equal(recovered.meta.conflict, true, "reload parsing retains the conflict state");
  assert.equal(recovered.state.pending_items[0].id, "PEND-01");
  assert.equal(recovered.state.revision, 2);
}

async function verifyTopicSwitchIsolation() {
  const harness = createHarness();
  const pendingWrite = harness.context.writeBackPmState();
  vm.runInContext(`
    currentTopicSlug = "other-synthetic-topic";
    currentSessionId = "synthetic-session";
    currentSessionData = { topic_slug: "other-synthetic-topic", session_id: "synthetic-session", pm_state_revision: 7, status: "active", pending_items: [], confirmed_items: [], speakers: [] };
    currentSessionModelIdentity = { topicSlug: "other-synthetic-topic", sessionId: "synthetic-session" };
  `, harness.context);
  await pendingWrite;
  assert.equal(vm.runInContext("currentSessionData.pm_state_revision", harness.context), 7, "a prior topic write must not update another topic's same-ID session revision");
  assert.equal(harness.storedValue.topic_slug, "synthetic-topic", "the queued write must keep its captured topic path");
  assert.deepEqual(harness.resolvedFilePaths, [
    "Antigravity_Meetings/topics/synthetic-topic/sessions/synthetic-session/pm_state.json",
    "Antigravity_Meetings/topics/synthetic-topic/sessions/synthetic-session/pm_state.json"
  ], "the sidecar must be checked and written under the captured topic/session path");
}

async function verifyTopicScopedFallbackKeys() {
  const harness = createHarness({ failWorkspaceWrite: true });
  vm.runInContext(`
    currentSessionData = { topic_slug: "synthetic-topic", session_id: "synthetic-session", pm_state_revision: 0, status: "active", pending_items: [{ id: "A-ITEM" }], confirmed_items: [], speakers: [] };
  `, harness.context);
  await harness.context.writeBackPmState();
  vm.runInContext(`
    currentTopicSlug = "other-synthetic-topic";
    currentSessionData = { topic_slug: "other-synthetic-topic", session_id: "synthetic-session", pm_state_revision: 0, status: "active", pending_items: [{ id: "B-ITEM" }], confirmed_items: [], speakers: [] };
    currentSessionModelIdentity = { topicSlug: "other-synthetic-topic", sessionId: "synthetic-session" };
  `, harness.context);
  await harness.context.writeBackPmState();
  const topicA = JSON.parse(harness.localValues.get("pm_state_v2_synthetic-topic::synthetic-session")).state;
  const topicB = JSON.parse(harness.localValues.get("pm_state_v2_other-synthetic-topic::synthetic-session")).state;
  assert.equal(topicA.pending_items[0].id, "A-ITEM");
  assert.equal(topicB.pending_items[0].id, "B-ITEM");
}

Promise.resolve()
  .then(verifyWorkspaceWriteOrdering)
  .then(verifyFallbackOrdering)
  .then(verifyTopicSwitchIsolation)
  .then(verifyTopicScopedFallbackKeys)
  .then(verifyStaleTabConflictPreservesDraftAndWorkspace)
  .then(() => {
    console.log("PASS: concurrent synthetic PM updates are serialized and persisted with increasing revisions.");
    console.log("PASS: when the workspace writer fails, localStorage fallback retains the latest concurrent PM state.");
    console.log("PASS: delayed writes keep their captured topic/session and cannot overwrite another topic's same-ID revision.");
    console.log("PASS: localStorage fallback keys isolate duplicate session IDs across topics.");
    console.log("PASS: stale-tab PM writes preserve the newer workspace copy; subsequent saves stay local until explicit resolution.");
  })
  .catch(error => {
    console.error("FAIL: PM write ordering:", error);
    process.exitCode = 1;
  });
