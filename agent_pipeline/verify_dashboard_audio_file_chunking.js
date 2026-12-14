const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const html = fs.readFileSync(path.resolve(__dirname, "../Antigravity_Meetings/dashboard.html"), "utf8");
const start = html.indexOf("    function chunkNumberFromName(");
const end = html.indexOf("\n    function promptManualTranscript", start);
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

function syntheticRuntime({ duration = 135, audioContextSupported = true, suspendedContext = false, webmSupported = true } = {}) {
  let recorderId = 0;
  const tracks = [{ readyState: "live", stop() { this.readyState = "ended"; } }];
  const contexts = [];
  const audioInstances = [];
  const events = [];
  class FakeAudio {
    constructor() { this.duration = duration; this.currentTime = 0; this.readyState = 1; this.ended = false; this.error = null; this.paused = true; audioInstances.push(this); }
    captureStream() { throw new Error("audio import must not capture directly from an audible media element"); }
    async play() {
      assert.equal(this.sourceDestination?.kind, "media-stream-destination", "audio source must route only to the recorder stream");
      assert.notEqual(this.sourceDestination, this.audioContext.destination, "audio source must never connect to speaker output");
      assert.equal(this.silentOutputGain?.sourceConnected, true, "the silent speaker branch must receive the source node");
      assert.equal(this.silentOutputGain?.speakerConnected, true, "the silent speaker branch must connect to the output destination");
      this.paused = false;
      this.played = true;
    }
    pause() { this.paused = true; }
    removeAttribute() {}
    load() {}
  }
  class FakeAudioContext {
    constructor() { this.state = suspendedContext ? "suspended" : "running"; this.destination = { kind: "speaker-output" }; this.directSpeakerConnections = 0; this.speakerOutputGainValues = []; this.closed = false; contexts.push(this); events.push("context-create"); }
    createMediaElementSource(audio) {
      audio.audioContext = this;
      return {
        connect(destination) {
          if (destination === audio.audioContext.destination) audio.audioContext.directSpeakerConnections++;
          if (destination.kind === "media-stream-destination") audio.sourceDestination = destination;
          if (destination.kind === "silent-output-gain") {
            destination.sourceConnected = true;
            audio.silentOutputGain = destination;
          }
        },
        disconnect() {}
      };
    }
    createMediaStreamDestination() {
      return { kind: "media-stream-destination", stream: { getAudioTracks: () => tracks, getTracks: () => tracks }, disconnect() {} };
    }
    createGain() {
      const context = this;
      return { kind: "silent-output-gain", gain: { value: 1 }, sourceConnected: false, speakerConnected: false, connect(destination) {
        if (destination === context.destination) {
          this.speakerConnected = true;
          context.speakerOutputGainValues.push({ gain: this.gain.value, sourceConnected: this.sourceConnected });
        }
      }, disconnect() {} };
    }
    async resume() { events.push("context-resume"); this.state = "running"; }
    async close() { this.state = "closed"; this.closed = true; }
  }
  class FakeRecorder {
    static isTypeSupported(type) { return webmSupported && (type === "audio/webm;codecs=opus" || type === "audio/webm"); }
    constructor(stream, options) { this.stream = stream; this.mimeType = options.mimeType; this.state = "inactive"; this.listeners = {}; this.id = ++recorderId; }
    addEventListener(type, callback) { this.listeners[type] = callback; }
    start() { this.state = "recording"; }
    stop() {
      assert.equal(this.stream.getAudioTracks().length, 1, "natural EOF must not remove the destination track while MediaRecorder is active");
      assert.equal(this.stream.getAudioTracks()[0].readyState, "live", "destination track must remain live through recorder stop");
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
    AudioContextClass: audioContextSupported ? FakeAudioContext : null,
    contexts,
    audioInstances,
    events,
    cryptoApi: { subtle: { digest: async (_algorithm, bytes) => { events.push("source-hash"); assert.ok(bytes.byteLength > 0); return hash; } } },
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

async function verifyShortNaturalEofUsesSilentStableAudioStream() {
  const harness = createHelpers();
  const runtime = syntheticRuntime({ duration: 4.2, suspendedContext: true });
  const result = await harness.split(sourceFile, target, runtime);
  assert.equal(result.savedCount, 1, "short speech must persist its final chunk at natural EOF");
  assert.equal(runtime.audioInstances[0].played, true);
  assert.equal(runtime.contexts[0].directSpeakerConnections, 0, "the source must not connect directly to speaker output");
  assert.deepEqual(runtime.contexts[0].speakerOutputGainValues, [{ gain: 0, sourceConnected: true }], "the connected speaker output branch must be explicitly muted with zero gain");
  assert.equal(runtime.contexts[0].closed, true, "the per-import AudioContext must be closed after saving");
  assert.equal(runtime.contexts[0].state, "closed");
  assert.deepEqual(runtime.events.slice(0, 3), ["context-create", "context-resume", "source-hash"], "resume must be requested before source hashing leaves the file-picker activation task");
  assert.deepEqual([...harness.workspace.inbox.children.keys()].filter(name => name.endsWith(".webm")), ["seg_001.webm"]);
}

async function verifyUnsupportedBrowserAndInvalidAudioFailClosed() {
  for (const runtime of [syntheticRuntime({ audioContextSupported: false }), syntheticRuntime({ webmSupported: false })]) {
    const harness = createHelpers();
    await assert.rejects(harness.split(sourceFile, target, runtime), /無法|WebM|音訊串流|缺少/);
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
  verifyShortNaturalEofUsesSilentStableAudioStream(),
  verifyUnsupportedBrowserAndInvalidAudioFailClosed(),
  verifyWorkerSaveUsesCapturedSessionAndRetainsSourceMetadata(),
  verifyFailedWorkspaceWriteDoesNotFallBackToUntrackedDownload()
]).then(() => {
  console.log("PASS: synthetic 135-second source emits independent WebM chunks with contiguous 60/60/final-short source ranges and stable SHA-256.");
  console.log("PASS: short speech at natural EOF uses a stable MediaStreamDestination track and does not route audio to speakers.");
  console.log("PASS: unsupported Web Audio/codec and unavailable source hashing fail before creating files.");
  console.log("PASS: source sidecars are written with the captured session target and preserve source identity/range.");
  console.log("PASS: failed source-aware writes clean partial files and never fall back to untracked downloads.");
}).catch(error => {
  console.error("FAIL: audio file chunking:", error);
  process.exitCode = 1;
});
