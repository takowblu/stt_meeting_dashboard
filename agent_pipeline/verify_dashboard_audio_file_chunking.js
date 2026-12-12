const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const html = fs.readFileSync(path.resolve(__dirname, "../Antigravity_Meetings/dashboard.html"), "utf8");
const start = html.indexOf("    function chunkNumberFromName(");
const end = html.indexOf("\n    async function promptManualTranscript", start);
assert.ok(start >= 0 && end > start, "audio import helpers exist");
const code = html.slice(start, end);

class FakeFile {
  constructor(name, content = "") { this.name = name; this.kind = "file"; this.content = content; }
  async getFile() {
    const value = this.content;
    return { size: typeof value === "string" ? value.length : value.size || 0,
      text: async () => typeof value === "string" ? value : "" };
  }
  async createWritable() {
    return { write: async value => { this.content = value; }, close: async () => {} };
  }
}

class FakeDirectory {
  constructor(name) { this.name = name; this.kind = "directory"; this.children = new Map(); }
  async *values() { yield* this.children.values(); }
  async getDirectoryHandle(name, options = {}) {
    let entry = this.children.get(name);
    if (!entry && options.create) { entry = new FakeDirectory(name); this.children.set(name, entry); }
    if (!entry) throw notFound(name);
    if (entry.kind !== "directory") throw new Error(`${name} is not a directory`);
    return entry;
  }
  async getFileHandle(name, options = {}) {
    let entry = this.children.get(name);
    if (!entry && options.create) { entry = new FakeFile(name); this.children.set(name, entry); }
    if (!entry) throw notFound(name);
    if (entry.kind !== "file") throw new Error(`${name} is not a file`);
    return entry;
  }
  async removeEntry(name) { if (!this.children.delete(name)) throw notFound(name); }
}

function notFound(name) { const error = new Error(`${name} not found`); error.name = "NotFoundError"; return error; }

function makeWorkspace() {
  const session = new FakeDirectory("session");
  const audio = new FakeDirectory("audio");
  const inbox = new FakeDirectory("inbox");
  const processed = new FakeDirectory("processed");
  const segments = new FakeDirectory("segments");
  const conflicts = new FakeDirectory("_conflicts");
  audio.children.set("inbox", inbox);
  audio.children.set("processed", processed);
  session.children.set("audio", audio);
  session.children.set("segments", segments);
  session.children.set("_conflicts", conflicts);
  session.children.set("session_state.json", new FakeFile("session_state.json", JSON.stringify({ processed_files: [] })));
  return { session, inbox, processed, segments };
}

function createHelpers({ workspace = makeWorkspace(), saveOverride = null } = {}) {
  let chunkCounter = 0;
  let chunkSaveQueue = Promise.resolve();
  let currentTopicSlug = "isolated-topic";
  let currentSessionId = "audio-run";
  let rootDirHandle = { name: "synthetic-root" };
  const status = { textContent: "" };
  const count = { textContent: "" };
  const messages = [];
  const document = { getElementById: id => id === "audioUploadStatus" ? status : count };
  const URL = { createObjectURL: () => "blob:synthetic", revokeObjectURL() {} };
  const getSessionDirectoryHandle = async () => workspace.session;
  const functions = new Function(
    "getSessionDirectoryHandle", "currentTopicSlug", "currentSessionId", "rootDirHandle",
    "chunkCounter", "chunkSaveQueue", "chunkIntervalSec", "document", "URL", "showToast",
    "console", "window", "crypto",
    `${code}\nreturn { splitAudioFileIntoInbox, saveChunkToInbox, getState: () => ({ chunkCounter, currentTopicSlug, currentSessionId, rootDirHandle }), setTarget: (topic, session, root) => { currentTopicSlug = topic; currentSessionId = session; rootDirHandle = root; } };`
  )(getSessionDirectoryHandle, currentTopicSlug, currentSessionId, rootDirHandle, chunkCounter, chunkSaveQueue, 60,
    document, URL, message => messages.push(message), { warn() {} }, {}, globalThis.crypto);
  const split = functions.splitAudioFileIntoInbox;
  return {
    workspace, status, count, messages, functions,
    split: (file, target, runtime) => split(file, target, runtime),
    save: saveOverride || functions.saveChunkToInbox
  };
}

function syntheticRuntime({ duration = 135, captureSupported = true, webmSupported = true } = {}) {
  let recorderId = 0;
  const tracks = [{ stopped: false, stop() { this.stopped = true; } }];
  class FakeAudio {
    constructor() { this.duration = duration; this.currentTime = 0; this.readyState = 1; this.ended = false; this.error = null; }
    captureStream() { return captureSupported ? { getAudioTracks: () => tracks, getTracks: () => tracks } : undefined; }
    async play() { this.paused = false; }
    pause() { this.paused = true; }
    removeAttribute() {}
    load() {}
  }
  class FakeRecorder {
    static isTypeSupported(type) { return webmSupported && (type === "audio/webm;codecs=opus" || type === "audio/webm"); }
    constructor(_stream, options) { this.mimeType = options.mimeType; this.state = "inactive"; this.listeners = {}; this.id = ++recorderId; }
    addEventListener(type, callback) { this.listeners[type] = callback; }
    start() { this.state = "recording"; }
    stop() {
      this.state = "inactive";
      queueMicrotask(() => {
        this.listeners.dataavailable({ data: new Blob([`synthetic-${this.id}`], { type: this.mimeType }) });
        this.listeners.stop();
      });
    }
  }
  const hash = Uint8Array.from({ length: 32 }, () => 0xab).buffer;
  return {
    AudioClass: FakeAudio,
    MediaRecorderClass: FakeRecorder,
    cryptoApi: { subtle: { digest: async (_algorithm, bytes) => { assert.ok(bytes.byteLength > 0); return hash; } } },
    urlApi: { createObjectURL: () => "blob:synthetic-audio", revokeObjectURL() {} },
    intervalSec: 60,
    waitForMetadata: async audio => { assert.equal(audio.readyState, 1); },
    waitForBoundary: async (audio, boundary) => { audio.currentTime = boundary; audio.ended = boundary >= audio.duration; }
  };
}

const sourceFile = {
  name: "source.m4a",
  arrayBuffer: async () => Uint8Array.from([1, 2, 3, 4]).buffer
};
const target = { topicSlug: "isolated-topic", sessionId: "audio-run", rootHandle: { name: "captured-root" } };

async function verify60SecondIndependentWebmChunksAndSourceRanges() {
  const harness = createHelpers();
  const result = await harness.split(sourceFile, target, syntheticRuntime());
  assert.equal(result.sourceSha256, "ab".repeat(32));
  assert.equal(result.sourceDurationMs, 135000);
  assert.equal(result.savedCount, 3);
  const audioNames = [...harness.workspace.inbox.children.keys()].filter(name => name.endsWith(".webm"));
  assert.deepEqual(audioNames, ["seg_001.webm", "seg_002.webm", "seg_003.webm"]);
  const manifests = audioNames.map(name => JSON.parse(harness.workspace.inbox.children.get(`${name}.source.json`).content));
  assert.deepEqual(manifests.map(x => [x.source_start_ms, x.source_end_ms]), [[0, 60000], [60000, 120000], [120000, 135000]]);
  assert.ok(manifests.every((x, i) => x.segment_id === `seg_00${i + 1}` && x.file_name === audioNames[i]));
  assert.ok(manifests.every(x => x.source_sha256 === "ab".repeat(32) && x.source_file_name === "source.m4a"));
  assert.ok(audioNames.every(name => harness.workspace.inbox.children.get(name).content.type.startsWith("audio/webm")));
}

async function verifyUnsupportedBrowserAndInvalidAudioFailClosed() {
  for (const runtime of [syntheticRuntime({ captureSupported: false }), syntheticRuntime({ webmSupported: false })]) {
    const harness = createHelpers();
    await assert.rejects(harness.split(sourceFile, target, runtime), /無法|WebM|音訊軌/);
    assert.equal(harness.workspace.inbox.children.size, 0, "unsupported input must write neither audio nor manifest");
  }
  const noCrypto = createHelpers();
  await assert.rejects(noCrypto.split(sourceFile, target, { ...syntheticRuntime(), cryptoApi: null }), /SHA-256/);
  assert.equal(noCrypto.workspace.inbox.children.size, 0);
}

async function verifyWorkerSaveUsesCapturedSessionAndRetainsSourceMetadata() {
  const workspace = makeWorkspace();
  const root = { name: "captured-root" };
  const capturedTarget = { topicSlug: "original-topic", sessionId: "original-session", rootHandle: root };
  const harness = createHelpers({ workspace });
  const saveFn = harness.functions.saveChunkToInbox;
  const ok = await saveFn(new Blob(["segment-a"], { type: "audio/webm" }), {
    source_file_name: "source.m4a", source_sha256: "cd".repeat(32), source_start_ms: 60000,
    source_end_ms: 120000, source_duration_ms: 180000
  }, capturedTarget);
  assert.equal(ok, true);
  assert.ok(workspace.inbox.children.has("seg_001.webm"));
  const manifest = JSON.parse(workspace.inbox.children.get("seg_001.webm.source.json").content);
  assert.equal(manifest.segment_id, "seg_001");
  assert.equal(manifest.source_start_ms, 60000);
  assert.equal(manifest.source_end_ms, 120000);
  assert.equal(manifest.source_sha256, "cd".repeat(32));
}

async function verifyFailedWorkspaceWriteDoesNotFallBackToUntrackedDownload() {
  const workspace = makeWorkspace();
  const inbox = workspace.inbox;
  const originalGetFileHandle = inbox.getFileHandle.bind(inbox);
  inbox.getFileHandle = async (name, options = {}) => {
    const handle = await originalGetFileHandle(name, options);
    if (name.endsWith(".webm")) {
      handle.createWritable = async () => { throw new Error("synthetic write failure"); };
    }
    return handle;
  };
  const harness = createHelpers({ workspace });
  const ok = await harness.functions.saveChunkToInbox(new Blob(["segment-a"], { type: "audio/webm" }), {
    source_file_name: "source.m4a", source_sha256: "ef".repeat(32), source_start_ms: 0, source_end_ms: 1000
  }, target);
  assert.equal(ok, false);
  assert.equal(inbox.children.size, 0, "failed import removes both partial audio and source manifest");
  assert.equal(harness.messages.some(message => message.includes("下載")), false);
}

Promise.all([
  verify60SecondIndependentWebmChunksAndSourceRanges(),
  verifyUnsupportedBrowserAndInvalidAudioFailClosed(),
  verifyWorkerSaveUsesCapturedSessionAndRetainsSourceMetadata(),
  verifyFailedWorkspaceWriteDoesNotFallBackToUntrackedDownload()
]).then(() => {
  console.log("PASS: synthetic 135-second source emits independent WebM chunks with contiguous 60/60/final-short source ranges and stable SHA-256.");
  console.log("PASS: unsupported capture/codec and unavailable source hashing fail before creating files.");
  console.log("PASS: source sidecars are written with the captured session target and preserve source identity/range.");
  console.log("PASS: failed source-aware writes clean partial files and never fall back to untracked downloads.");
}).catch(error => {
  console.error("FAIL: audio file chunking:", error);
  process.exitCode = 1;
});
