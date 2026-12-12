const assert = require("node:assert/strict");
const store = require("../Antigravity_Meetings/browser_workspace_store.js");
const fs = require("node:fs");
const path = require("node:path");

function notFound(name) {
  const error = new Error(`${name} not found`);
  error.name = "NotFoundError";
  return error;
}

function directory(name = "") {
  const children = new Map();
  const handle = {
    name,
    async getDirectoryHandle(childName, options = {}) {
      if (!children.has(childName)) {
        if (!options.create) throw notFound(childName);
        children.set(childName, directory(childName));
      }
      return children.get(childName);
    },
    async getFileHandle(fileName, options = {}) {
      if (!children.has(fileName)) {
        if (!options.create) throw notFound(fileName);
        let text = "";
        children.set(fileName, {
          name: fileName,
          async getFile() { return { text: async () => text }; },
          async createWritable() {
            let pending = "";
            return {
              async write(value) { pending = String(value); },
              async close() { text = pending; }
            };
          },
          rawText: () => text
        });
      }
      return children.get(fileName);
    },
    children
  };
  return handle;
}

function addFile(dir, name, text) {
  const file = {
    name,
    async getFile() { return { text: async () => text }; },
    async createWritable() {
      let pending = "";
      return {
        async write(value) { pending = String(value); },
        async close() { text = pending; }
      };
    },
    rawText: () => text
  };
  dir.children.set(name, file);
}

const legacyIndex = `/** index header */\nwindow.__WORKSPACE_INDEX = {\n  "topics": [], // trailing comment\n  "workspace_name": "url://literal/*value*/"\n};\n`;
assert.deepEqual(store.parseDataFile(legacyIndex, "WORKSPACE_INDEX"), {
  topics: [], workspace_name: "url://literal/*value*/"
});
assert.throws(() => store.parseDataFile("window.__WORKSPACE_INDEX = alert(1);", "WORKSPACE_INDEX"), SyntaxError);
assert.throws(() => store.validateWorkspaceIndex({ topics: [{}] }), /無效主題/);

const seedRootPath = path.resolve(__dirname, "../test_workspace/seed");
const repositoryIndex = store.parseDataFile(
  fs.readFileSync(path.resolve(__dirname, "../Antigravity_Meetings/workspace_index.js"), "utf8"),
  "WORKSPACE_INDEX"
);
assert.equal(repositoryIndex.topics[0].topic_slug, "product-strategy", "legacy object-literal keys are parsed without executing the file");
const seedBase = directory("Antigravity_Meetings");
addFile(seedBase, "workspace_index.js", fs.readFileSync(path.join(seedRootPath, "Antigravity_Meetings/workspace_index.js"), "utf8"));
const topicDir = directory("usability-test");
const sessionsDir = directory("sessions");
const sessionDir = directory("2026-11-24_synthetic_kickoff");
addFile(sessionDir, "dashboard_data.js", fs.readFileSync(path.join(seedRootPath, "Antigravity_Meetings/topics/usability-test/sessions/2026-11-24_synthetic_kickoff/dashboard_data.js"), "utf8"));
sessionsDir.children.set(sessionDir.name, sessionDir);
topicDir.children.set("sessions", sessionsDir);
const topicsDir = directory("topics");
topicsDir.children.set(topicDir.name, topicDir);
seedBase.children.set("topics", topicsDir);
const seedParent = directory("seed");
seedParent.children.set("Antigravity_Meetings", seedBase);

(async () => {
  const loadedIndex = await store.loadWorkspaceIndex(seedParent);
  assert.equal(loadedIndex.fileName, "workspace_index.js", "legacy index is read from the selected directory handle");
  assert.equal(loadedIndex.index.topics[0].topic_slug, "usability-test");
  const loadedSession = await store.loadSessionData(seedParent, "usability-test", "2026-11-24_synthetic_kickoff");
  assert.equal(loadedSession.fileName, "dashboard_data.js", "legacy session projection is read without executing it");
  assert.equal(loadedSession.data.topic_slug, "usability-test");
  const updatedSession = { ...loadedSession.data, version: loadedSession.data.version + 1 };
  await store.saveSessionData(seedParent, "usability-test", "2026-11-24_synthetic_kickoff", updatedSession);
  assert.match(sessionDir.children.get("dashboard_data.js").rawText(), /^window\.__SESSION_DATA\s*=/);
  assert.equal(JSON.parse(sessionDir.children.get("dashboard_data.js").rawText().replace(/^window\.__SESSION_DATA\s*=\s*/, "").replace(/;\s*$/, "")).version, updatedSession.version);

  const freshParent = directory("fresh-workspace");
  const fresh = await store.loadWorkspaceIndex(freshParent);
  assert.equal(fresh.exists, false);
  assert.deepEqual(fresh.index.topics, []);
  await store.saveWorkspaceIndex(freshParent, fresh.index);
  const reloaded = await store.loadWorkspaceIndex(freshParent);
  assert.equal(reloaded.fileName, "workspace_index.json", "a new workspace uses plain JSON data");
  assert.equal(reloaded.exists, true);
  assert.match(freshParent.children.get("Antigravity_Meetings").children.get("workspace_index.json").rawText(), /^\{\s*"version"/);

  const opfsRoot = directory("opfs");
  let grantedPersistCalls = 0;
  const temporaryStorage = {
    getDirectory: async () => opfsRoot,
    persisted: async () => true,
    persist: async () => { grantedPersistCalls += 1; return true; }
  };
  const temporaryHandle = await store.createTemporaryRootHandle(temporaryStorage);
  assert.equal(temporaryHandle.isTemporaryWorkspace, true);
  assert.equal(temporaryHandle.kind, "directory", "temporary storage satisfies the shared browser directory contract");
  assert.equal(temporaryHandle.persistenceStatus, "granted", "existing persistent-storage grant is reported");
  assert.equal(grantedPersistCalls, 0, "persist is not requested when the browser already granted persistence");
  const temporaryIndex = await store.loadWorkspaceIndex(temporaryHandle);
  temporaryIndex.index.topics.push({
    topic_slug: "temporary-topic", topic_name: "Temporary", sessions: [{ session_id: "temporary-session" }]
  });
  await store.saveWorkspaceIndex(temporaryHandle, temporaryIndex.index);
  await store.saveSessionData(temporaryHandle, "temporary-topic", "temporary-session", {
    topic_slug: "temporary-topic", session_id: "temporary-session", version: 1, pending_items: []
  });
  const temporaryReload = await store.createTemporaryRootHandle(temporaryStorage);
  assert.equal((await store.loadWorkspaceIndex(temporaryReload)).index.topics[0].topic_slug, "temporary-topic");
  assert.equal((await store.loadSessionData(temporaryReload, "temporary-topic", "temporary-session")).data.version, 1);

  let deniedPersistCalls = 0;
  const deniedHandle = await store.createTemporaryRootHandle({
    getDirectory: async () => opfsRoot,
    persisted: async () => false,
    persist: async () => { deniedPersistCalls += 1; return false; }
  });
  assert.equal(deniedHandle.persistenceStatus, "denied", "browser denial is reported without blocking OPFS");
  assert.equal(deniedPersistCalls, 1);
  assert.equal((await store.loadWorkspaceIndex(deniedHandle)).index.topics[0].topic_slug, "temporary-topic");

  const unsupportedHandle = await store.createTemporaryRootHandle({ getDirectory: async () => opfsRoot });
  assert.equal(unsupportedHandle.persistenceStatus, "unsupported", "missing persistence APIs are reported without blocking OPFS");
  assert.equal((await store.loadWorkspaceIndex(unsupportedHandle)).index.topics[0].topic_slug, "temporary-topic");

  const persistedOnlyHandle = await store.createTemporaryRootHandle({
    getDirectory: async () => opfsRoot,
    persisted: async () => true
  });
  assert.equal(persistedOnlyHandle.persistenceStatus, "granted", "a reported existing grant is retained without a request API");

  const requestOnlyHandle = await store.createTemporaryRootHandle({
    getDirectory: async () => opfsRoot,
    persist: async () => true
  });
  assert.equal(requestOnlyHandle.persistenceStatus, "unsupported", "persist() is not requested without a persisted() status check");

  let persistedThrowRequestCalls = 0;
  const persistedThrowHandle = await store.createTemporaryRootHandle({
    getDirectory: async () => opfsRoot,
    persisted: async () => { throw new Error("persisted unavailable"); },
    persist: async () => { persistedThrowRequestCalls += 1; return true; }
  });
  assert.equal(persistedThrowHandle.persistenceStatus, "error", "a thrown persisted() call is normalized");
  assert.equal(persistedThrowRequestCalls, 0, "persist() is not requested when the status check throws");
  assert.equal((await store.loadWorkspaceIndex(persistedThrowHandle)).index.topics[0].topic_slug, "temporary-topic");

  const persistThrowHandle = await store.createTemporaryRootHandle({
    getDirectory: async () => opfsRoot,
    persisted: async () => false,
    persist: async () => { throw new Error("persist unavailable"); }
  });
  assert.equal(persistThrowHandle.persistenceStatus, "error", "a thrown persist() call is normalized");
  assert.equal((await store.loadWorkspaceIndex(persistThrowHandle)).index.topics[0].topic_slug, "temporary-topic");

  console.log("Browser workspace store: selected-folder reads, safe legacy parsing, fresh JSON workspace, and granted/denied/unsupported/error OPFS persistence handling passed.");
})().catch(error => {
  console.error("FAIL: browser workspace store", error);
  process.exitCode = 1;
});
