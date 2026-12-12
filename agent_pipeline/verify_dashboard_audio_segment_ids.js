const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const dashboardPath = path.resolve(__dirname, "../Antigravity_Meetings/dashboard.html");
const html = fs.readFileSync(dashboardPath, "utf8");
const start = html.indexOf("    function chunkNumberFromName(");
const end = html.indexOf("\n    async function promptManualTranscript", start);
assert.notEqual(start, -1, "audio segment allocation functions exist");
assert.notEqual(end, -1, "audio segment allocation functions have a boundary");

class FakeFile {
  constructor(name, content = "", failWritable = false) {
    this.name = name;
    this.kind = "file";
    this.content = content;
    this.failWritable = failWritable;
  }

  async getFile() {
    return { size: this.content.length, text: async () => this.content };
  }

  async createWritable() {
    if (this.failWritable) throw new Error("synthetic write failure");
    return {
      write: async value => { this.content = String(value); },
      close: async () => {}
    };
  }
}

class FakeDirectory {
  constructor(name) {
    this.name = name;
    this.kind = "directory";
    this.children = new Map();
    this.enumerationError = null;
  }

  async *values() {
    if (this.enumerationError) throw this.enumerationError;
    yield* this.children.values();
  }

  async getDirectoryHandle(name, options = {}) {
    const existing = this.children.get(name);
    if (existing) {
      if (existing.kind !== "directory") throw new Error(`${name} is not a directory`);
      return existing;
    }
    if (options.create) {
      const directory = new FakeDirectory(name);
      this.children.set(name, directory);
      return directory;
    }
    throw notFound(`${name} not found`);
  }

  async getFileHandle(name, options = {}) {
    const existing = this.children.get(name);
    if (existing) {
      if (existing.kind !== "file") throw new Error(`${name} is not a file`);
      return existing;
    }
    if (options.create) {
      const file = new FakeFile(name, "", this.failWritable);
      this.children.set(name, file);
      return file;
    }
    throw notFound(`${name} not found`);
  }

  async removeEntry(name) {
    if (!this.children.delete(name)) throw notFound(`${name} not found`);
  }
}

function notFound(message) {
  const error = new Error(message);
  error.name = "NotFoundError";
  return error;
}

function makeFixture({ malformedState = false, failEnumeration = false } = {}) {
  const session = new FakeDirectory("synthetic-session");
  const audio = new FakeDirectory("audio");
  const inbox = new FakeDirectory("inbox");
  const processed = new FakeDirectory("processed");
  const segments = new FakeDirectory("segments");
  const conflicts = new FakeDirectory("_conflicts");
  session.children.set("audio", audio);
  session.children.set("segments", segments);
  session.children.set("_conflicts", conflicts);
  audio.children.set("inbox", inbox);
  audio.children.set("processed", processed);
  inbox.children.set("seg_001.webm", new FakeFile("seg_001.webm", "old inbox audio"));
  processed.children.set("seg_002.webm", new FakeFile("seg_002.webm", "processed audio"));
  segments.children.set("seg_003.json", new FakeFile("seg_003.json", "{}"));
  conflicts.children.set("seg_008.webm_unverified_copy", new FakeFile("seg_008.webm_unverified_copy", "conflict audio"));
  session.children.set("session_state.json", new FakeFile("session_state.json", malformedState
    ? "{invalid json"
    : JSON.stringify({ processed_files: [{ file_name: "seg_004.webm", segment_id: "seg_004" }] })));
  if (failEnumeration) inbox.enumerationError = new Error("permission denied");
  return { session, inbox, processed, segments, conflicts };
}

function createHarness(fixture) {
  let currentTopicSlug = "synthetic-topic";
  let currentSessionId = "synthetic-session";
  let rootDirHandle = { name: "workspace" };
  let chunkCounter = 0;
  let chunkSaveQueue = Promise.resolve();
  const messages = [];
  const downloads = [];
  const blobUrls = new Map();
  const chunkCountText = { textContent: "" };
  const audioFileInput = { value: "synthetic file input" };
  const code = html.slice(start, end);
  const getSessionDirectoryHandle = async () => fixture.session;
  const showToast = message => messages.push(message);
  const document = {
    getElementById: id => id === "chunkCountText" ? chunkCountText : (id === "audioFileInput" ? audioFileInput : null),
    createElement: tag => {
      assert.equal(tag, "a");
      return {
        href: "",
        download: "",
        click() { downloads.push({ href: this.href, download: this.download, blob: blobUrls.get(this.href) }); }
      };
    }
  };
  const URL = {
    createObjectURL: blob => {
      const url = `blob:synthetic-${blobUrls.size + 1}`;
      blobUrls.set(url, blob);
      return url;
    },
    revokeObjectURL: () => {}
  };
  const console = { warn() {} };
  const functions = new Function(
    "getSessionDirectoryHandle", "currentTopicSlug", "currentSessionId", "rootDirHandle",
    "chunkCounter", "chunkSaveQueue", "document", "showToast", "URL", "console",
    `${code}\nreturn { saveChunkToInbox, handleAudioFileUpload, getChunkCounter: () => chunkCounter, setChunkCounter: value => { chunkCounter = value; }, getChunkCountText: () => document.getElementById('chunkCountText').textContent };`
  )(getSessionDirectoryHandle, currentTopicSlug, currentSessionId, rootDirHandle,
    chunkCounter, chunkSaveQueue, document, showToast, URL, console);

  // Browser fallback is not used in these authorized-workspace tests.
  return { ...functions, messages, downloads, fixture };
}

async function verifyEachHistorySourceReservesItsOwnSequence() {
  const cases = [
    ["inbox", 1, 2],
    ["processed", 2, 3],
    ["segments", 3, 4],
    ["processed_files", 4, 5],
    ["conflicts", 8, 9]
  ];
  for (const [source, existingNumber, expectedNumber] of cases) {
    const fixture = makeFixture();
    fixture.inbox.children.clear();
    fixture.processed.children.clear();
    fixture.segments.children.clear();
    fixture.conflicts.children.clear();
    fixture.session.children.set("session_state.json", new FakeFile("session_state.json", JSON.stringify({ processed_files: [] })));
    if (source === "inbox") fixture.inbox.children.set(`seg_${String(existingNumber).padStart(3, "0")}.webm`, new FakeFile(`seg_${String(existingNumber).padStart(3, "0")}.webm`, "old inbox"));
    if (source === "processed") fixture.processed.children.set(`seg_${String(existingNumber).padStart(3, "0")}.webm`, new FakeFile(`seg_${String(existingNumber).padStart(3, "0")}.webm`, "old processed"));
    if (source === "segments") fixture.segments.children.set(`seg_${String(existingNumber).padStart(3, "0")}.json`, new FakeFile(`seg_${String(existingNumber).padStart(3, "0")}.json`, "{}"));
    if (source === "processed_files") fixture.session.children.set("session_state.json", new FakeFile("session_state.json", JSON.stringify({ processed_files: [{ file_name: `seg_${String(existingNumber).padStart(3, "0")}.webm`, segment_id: `seg_${String(existingNumber).padStart(3, "0")}` }] })));
    if (source === "conflicts") fixture.conflicts.children.set(`seg_${String(existingNumber).padStart(3, "0")}.webm_unverified_copy`, new FakeFile(`seg_${String(existingNumber).padStart(3, "0")}.webm_unverified_copy`, "conflict"));
    const harness = createHarness(fixture);
    assert.equal(await harness.saveChunkToInbox(`new after ${source}`), true);
    assert.equal(fixture.inbox.children.get(`seg_${String(expectedNumber).padStart(3, "0")}.webm`).content, `new after ${source}`);
  }
}

async function verifyReloadedChunksAndSamePageConcurrency() {
  const fixture = makeFixture();
  const firstPage = createHarness(fixture);
  assert.equal(await firstPage.saveChunkToInbox("first imported chunk"), true);
  assert.equal(fixture.inbox.children.get("seg_009.webm").content, "first imported chunk");

  // A fresh harness models reopening the same page with the in-memory counter reset to zero.
  const reopenedPage = createHarness(fixture);
  assert.equal(await reopenedPage.saveChunkToInbox("second imported chunk"), true);
  assert.equal(fixture.inbox.children.get("seg_010.webm").content, "second imported chunk");
  reopenedPage.setChunkCounter(0); // toggleRecording() resets this in-memory display counter.
  assert.equal(await reopenedPage.saveChunkToInbox("first chunk after recording restart"), true);
  assert.equal(fixture.inbox.children.get("seg_011.webm").content, "first chunk after recording restart");

  const results = await Promise.all([
    reopenedPage.saveChunkToInbox("parallel audio A"),
    reopenedPage.saveChunkToInbox("parallel audio B")
  ]);
  assert.deepEqual(results, [true, true]);
  assert.equal(fixture.inbox.children.get("seg_012.webm").content, "parallel audio A");
  assert.equal(fixture.inbox.children.get("seg_013.webm").content, "parallel audio B");
  assert.equal(fixture.processed.children.get("seg_002.webm").content, "processed audio");
  assert.equal(fixture.segments.children.get("seg_003.json").content, "{}");
  assert.equal(reopenedPage.getChunkCountText(), "已切檔: 3 段");
}

async function verifyFailClosedWhenIdsCannotBeChecked() {
  for (const options of [{ malformedState: true }, { failEnumeration: true }]) {
    const fixture = makeFixture(options);
    const before = [...fixture.inbox.children.entries()].map(([name, file]) => [name, file.content]);
    const harness = createHarness(fixture);
    assert.equal(await harness.saveChunkToInbox("must not be saved"), false);
    assert.deepEqual([...fixture.inbox.children.entries()].map(([name, file]) => [name, file.content]), before);
    assert.equal(harness.downloads.length, 1);
    assert.equal(harness.downloads[0].blob, "must not be saved");
    assert.ok(harness.messages.some(message => message.includes("工作區未保存") && message.includes("已嘗試下載備份") && message.includes("請確認下載結果")));
  }

  const writeFailureFixture = makeFixture();
  writeFailureFixture.inbox.failWritable = true;
  const writeFailure = createHarness(writeFailureFixture);
  assert.equal(await writeFailure.saveChunkToInbox("recording backup"), false);
  assert.equal(writeFailure.downloads.length, 1);
  assert.equal(writeFailure.downloads[0].blob, "recording backup");
  assert.equal(writeFailureFixture.inbox.children.has("seg_009.webm"), false);

  const invalidStateCases = [
    "[]",
    "42",
    JSON.stringify({ processed_files: [{}] }),
    JSON.stringify({ processed_files: [{ file_name: "seg_9007199254740991.webm", segment_id: "seg_9007199254740991" }] })
  ];
  for (const stateText of invalidStateCases) {
    const fixture = makeFixture();
    fixture.session.children.set("session_state.json", new FakeFile("session_state.json", stateText));
    const before = [...fixture.inbox.children.entries()].map(([name, file]) => [name, file.content]);
    const harness = createHarness(fixture);
    assert.equal(await harness.saveChunkToInbox("invalid-state backup"), false);
    assert.deepEqual([...fixture.inbox.children.entries()].map(([name, file]) => [name, file.content]), before);
    assert.equal(harness.downloads.length, 1);
  }

  for (const record of [
    { file_name: "interview.wav", segment_id: "interview" },
    { file_name: "seg_000.wav", segment_id: "seg_000" }
  ]) {
    const fixture = makeFixture();
    fixture.inbox.children.clear();
    fixture.processed.children.clear();
    fixture.segments.children.clear();
    fixture.conflicts.children.clear();
    fixture.session.children.set("session_state.json", new FakeFile("session_state.json", JSON.stringify({ processed_files: [record] })));
    const harness = createHarness(fixture);
    assert.equal(await harness.saveChunkToInbox("legacy-compatible audio"), true);
    assert.equal(fixture.inbox.children.get("seg_001.webm").content, "legacy-compatible audio");
  }
}

Promise.all([
  verifyEachHistorySourceReservesItsOwnSequence(),
  verifyReloadedChunksAndSamePageConcurrency(),
  verifyFailClosedWhenIdsCannotBeChecked()
]).then(() => {
  console.log("PASS: each inbox, processed, snapshot, conflict, and Worker-record source reserves its own next ID.");
  console.log("PASS: reloaded upload and recording restart preserve prior IDs; same-page saves serialize with run counts separate.");
  console.log("PASS: unreadable state or directory fails closed and downloads the original blob as a backup.");
  console.log("PASS: workspace write failure downloads the original blob and leaves prior files unchanged.");
  console.log("PASS: invalid state objects, unidentifiable records, and exhausted safe integers fail closed.");
  console.log("PASS: valid nonnumeric legacy IDs and seg_000 records remain writable without reusing numeric IDs.");
}).catch(error => {
  console.error("FAIL: audio segment ID allocation:", error);
  process.exitCode = 1;
});
