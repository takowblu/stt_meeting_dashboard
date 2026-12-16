const assert = require("node:assert/strict");
const Stream = require("../Antigravity_Meetings/local_stt_stream.js");

class FakeFileHandle {
  constructor() { this.kind = "file"; this.bytes = new Uint8Array(0); this.failNextWrite = false; }
  async getFile() {
    const body = this.bytes;
    return new Blob([body]);
  }
  async createWritable({ keepExistingData = false } = {}) {
    let bytes = keepExistingData ? this.bytes.slice() : new Uint8Array(0);
    let position = keepExistingData ? bytes.length : 0;
    const thisHandle = this;
    return {
      async seek(value) { position = value; },
      async write(value) {
        if (thisHandle.failNextWrite) { thisHandle.failNextWrite = false; throw new Error("synthetic OPFS write failure"); }
        const chunk = typeof value === "string" ? new TextEncoder().encode(value)
          : value instanceof Blob ? new Uint8Array(await value.arrayBuffer())
            : new Uint8Array(value.buffer || value, value.byteOffset || 0, value.byteLength);
        const next = new Uint8Array(Math.max(bytes.length, position + chunk.length));
        next.set(bytes);
        next.set(chunk, position);
        bytes = next;
        position += chunk.length;
      },
      async close() { thisHandle.bytes = bytes; },
      async abort() {}
    };
  }
}

class FakeDirectoryHandle {
  constructor() { this.kind = "directory"; this.directories = new Map(); this.files = new Map(); }
  async getDirectoryHandle(name, { create = false } = {}) {
    if (!this.directories.has(name)) {
      if (!create) throw Object.assign(new Error("missing directory"), { name: "NotFoundError" });
      this.directories.set(name, new FakeDirectoryHandle());
    }
    return this.directories.get(name);
  }
  async getFileHandle(name, { create = false } = {}) {
    if (!this.files.has(name)) {
      if (!create) throw Object.assign(new Error("missing file"), { name: "NotFoundError" });
      this.files.set(name, new FakeFileHandle());
    }
    return this.files.get(name);
  }
  async *entries() {
    for (const [name, handle] of this.directories) yield [name, handle];
    for (const [name, handle] of this.files) yield [name, handle];
  }
  async removeEntry(name, { recursive = false } = {}) {
    if (this.files.delete(name) || this.directories.delete(name)) return;
    throw Object.assign(new Error("missing entry"), { name: "NotFoundError" });
  }
}

const scheduler = Stream.createWindowScheduler({ recordingId: "synthetic-run", maxBufferedMs: 15000, leftContextMs: 1000, lookaheadMs: 500 });
const sampleRate = 1000;
assert.deepEqual(Stream.DEFAULTS, { hopMs: 5000, leftContextMs: 2000, lookaheadMs: 200, maxBufferedMs: 15000 }, "stream defaults use 5s hop + 2s left context + 0.2s lookahead");
const firstBatch = scheduler.push(new Float32Array(5500), sampleRate);
const secondBatch = scheduler.push(new Float32Array(5000), sampleRate);
assert.equal(firstBatch.length + secondBatch.length, 2, "5-second hop with 0.5-second lookahead emits two windows from 10.5 seconds");
const firstWindows = [...firstBatch, ...secondBatch];
assert.equal(firstWindows.length, 2);
assert.deepEqual(firstWindows.map(window => window.window_seq), [1, 2]);
assert.equal(firstWindows[0].analysis_start_ms, 0);
assert.equal(firstWindows[0].analysis_end_ms, 5500);
assert.equal(firstWindows[0].core_start_ms, 0);
assert.equal(firstWindows[0].core_end_ms, 5000);
assert.equal(firstWindows[1].analysis_start_ms, 4000, "the second 5-second core keeps the configured 1-second left context");
assert.equal(firstWindows[1].analysis_end_ms, 10500);
assert.equal(firstWindows[1].core_start_ms, 5000);
assert.equal(firstWindows[1].core_end_ms, 10000);
assert.equal(scheduler.push(new Float32Array(1500), sampleRate).length, 0);
const tail = scheduler.flush();
assert.equal(tail.length, 1, "EOF drains the lookahead tail");
assert.equal(tail[0].final, true);
assert.equal(tail[0].core_end_ms, 12000);
assert.equal(tail[0].analysis_start_ms, 9000);
assert.equal(tail[0].analysis_end_ms, 12000);
assert.throws(() => scheduler.push(new Float32Array(1), sampleRate), /closed/);

const bounded = Stream.createWindowScheduler({ maxBufferedMs: 2 });
assert.throws(() => bounded.push(new Float32Array(3), 1000), /backpressure/);
assert.deepEqual(Stream.resampleMonoLinear(new Float32Array([0, 1]), 2, 4), new Float32Array([0, 0.5, 1, 1]));
const resumedScheduler = Stream.createWindowScheduler({ recordingId: "synthetic-run", leftContextMs: 1000, startBufferMs: 1000, startCursorMs: 3000, startWindowSeq: 4 });
const resumedWindows = resumedScheduler.push(new Float32Array(7500), 1000);
assert.equal(resumedWindows[0].window_seq, 5, "resumed window numbering continues from the durable checkpoint");
assert.equal(resumedWindows[0].analysis_start_ms, 2000, "resumed windows retain the configured 1-second left-context pre-roll");
assert.equal(resumedWindows[0].core_start_ms, 3000, "resumed core begins at the durable source cursor");

const stitcher = Stream.createTranscriptStitcher("synthetic-run");
const word = (text, start_ms, end_ms) => ({ text, start_ms, end_ms, speaker_id: "unknown" });
let snapshot = stitcher.acceptWindow({ recording_id: "synthetic-run", window_seq: 1, analysis_start_ms: 0, core_end_ms: 1000, final: false }, [
  word("hello", 100, 350), word("go", 700, 900), word("very", 950, 1100), word("very", 1200, 1350),
  word("hello", 110, 360)
]);
assert.equal(snapshot.finalized_rows.length, 0, "first-pass hypotheses remain provisional");
assert.equal(snapshot.provisional_rows.length, 4, "same-window duplicate is removed while repeated words at distinct times remain");

const groupedSentences = Stream.groupTranscriptRowsIntoSentences([
  { text: "今", start_ms: 0, end_ms: 120, speaker_id: "unknown", status: "final" },
  { text: "天", start_ms: 130, end_ms: 250, speaker_id: "unknown", status: "final" },
  { text: "我們", start_ms: 270, end_ms: 450, speaker_id: "unknown", status: "final" },
  { text: "開始", start_ms: 470, end_ms: 650, speaker_id: "unknown", status: "provisional" },
  { text: "會議。", start_ms: 670, end_ms: 900, speaker_id: "unknown", status: "provisional" },
  { text: "Next", start_ms: 1100, end_ms: 1300, speaker_id: "unknown", status: "final" },
  { text: "sentence", start_ms: 1320, end_ms: 1550, speaker_id: "unknown", status: "final" },
  { text: ".", start_ms: 1560, end_ms: 1600, speaker_id: "unknown", status: "final" },
  { text: "另句", start_ms: 3000, end_ms: 3200, speaker_id: "unknown", status: "final" }
]);
assert.deepEqual(groupedSentences.map(row => row.text), ["今天我們開始會議。", "Next sentence.", "另句"], "word-level CJK and English rows join into readable sentences with punctuation and spaces");
assert.deepEqual(groupedSentences.map(row => row.status), ["provisional", "final", "final"], "a grouped sentence stays provisional until every source word is finalized");
assert.deepEqual(groupedSentences.map(row => row.start_ms), [0, 1100, 3000], "grouped sentence timestamps retain the first word start");
const punctuationSentences = Stream.groupTranscriptRowsIntoSentences([
  { text: "Pi", start_ms: 0, end_ms: 90, speaker_id: "unknown", status: "final" },
  { text: "is", start_ms: 100, end_ms: 180, speaker_id: "unknown", status: "final" },
  { text: "3", start_ms: 190, end_ms: 240, speaker_id: "unknown", status: "final" },
  { text: ".", start_ms: 245, end_ms: 250, speaker_id: "unknown", status: "final" },
  { text: "14", start_ms: 255, end_ms: 300, speaker_id: "unknown", status: "final" },
  { text: ".", start_ms: 310, end_ms: 315, speaker_id: "unknown", status: "final" },
  { text: "Dr.", start_ms: 400, end_ms: 500, speaker_id: "unknown", status: "final" },
  { text: "Smith", start_ms: 520, end_ms: 650, speaker_id: "unknown", status: "final" },
  { text: "said", start_ms: 660, end_ms: 730, speaker_id: "unknown", status: "final" },
  { text: "\"", start_ms: 735, end_ms: 740, speaker_id: "unknown", status: "final" },
  { text: "can", start_ms: 745, end_ms: 790, speaker_id: "unknown", status: "final" },
  { text: "'t", start_ms: 795, end_ms: 820, speaker_id: "unknown", status: "final" },
  { text: ",", start_ms: 825, end_ms: 830, speaker_id: "unknown", status: "final" },
  { text: "well", start_ms: 835, end_ms: 900, speaker_id: "unknown", status: "final" },
  { text: "-", start_ms: 905, end_ms: 910, speaker_id: "unknown", status: "final" },
  { text: "known", start_ms: 915, end_ms: 980, speaker_id: "unknown", status: "final" },
  { text: ".", start_ms: 985, end_ms: 990, speaker_id: "unknown", status: "final" },
  { text: "\"", start_ms: 995, end_ms: 1000, speaker_id: "unknown", status: "final" }
]);
assert.deepEqual(punctuationSentences.map(row => row.text), ["Pi is 3.14.", "Dr. Smith said \"can't, well-known.\""], "decimal points, titles, contractions/hyphens, and quoted sentence punctuation remain intact");
const pauseSentences = Stream.groupTranscriptRowsIntoSentences([
  { text: "先說", start_ms: 0, end_ms: 300, speaker_id: "speaker_1", status: "final" },
  { text: "再說", start_ms: 1500, end_ms: 1800, speaker_id: "speaker_1", status: "final" },
  { text: "換人", start_ms: 1600, end_ms: 1850, speaker_id: "speaker_2", status: "final" }
]);
assert.deepEqual(pauseSentences.map(row => row.text), ["先說", "再說", "換人"], "long pauses and speaker changes start separate display sentences");

snapshot = stitcher.acceptWindow({ recording_id: "synthetic-run", window_seq: 2, analysis_start_ms: 0, core_end_ms: 2000, final: false }, [
  word("hello", 105, 355), word("go", 705, 905), word("very", 955, 1105), word("very", 1205, 1355)
]);
assert.equal(snapshot.finalized_rows.length, 4, "matching hypotheses across windows finalize the stable prefix");
assert.deepEqual(snapshot.finalized_rows.map(row => row.text), ["hello", "go", "very", "very"]);
assert.equal(snapshot.provisional_rows.length, 0, "true repeated words remain distinct finalized rows");

const revisedTextStitcher = Stream.createTranscriptStitcher("revised-text-run");
revisedTextStitcher.acceptWindow({ recording_id: "revised-text-run", window_seq: 1, analysis_start_ms: 0, core_end_ms: 1000, left_context_target_ms: 0, final: false }, [word("這是辨識", 200, 700)]);
const revisedTextSnapshot = revisedTextStitcher.acceptWindow({ recording_id: "revised-text-run", window_seq: 2, analysis_start_ms: 0, core_end_ms: 2000, left_context_target_ms: 0, final: false }, [word("這是更正後的辨識", 205, 710)]);
assert.equal(revisedTextSnapshot.rows.length, 1, "temporally aligned phrase refinement updates the same transcript row");
assert.equal(revisedTextSnapshot.finalized_rows.length, 1, "consecutive temporal confirmations finalize even when ASR refines the phrase text");
assert.equal(revisedTextSnapshot.finalized_rows[0].text, "這是更正後的辨識", "finalization keeps the latest overlapping hypothesis");

const expiredTailStitcher = Stream.createTranscriptStitcher("expired-tail-run");
expiredTailStitcher.acceptWindow({ recording_id: "expired-tail-run", window_seq: 1, analysis_start_ms: 0, core_end_ms: 1000, left_context_target_ms: 0, final: false }, [word("一次觀察", 100, 400)]);
const expiredTailSnapshot = expiredTailStitcher.acceptWindow({ recording_id: "expired-tail-run", window_seq: 2, analysis_start_ms: 1000, core_end_ms: 2000, left_context_target_ms: 0, final: false }, [word("後續字幕", 1300, 1700)]);
assert.equal(expiredTailSnapshot.finalized_rows.some(row => row.text === "一次觀察"), true, "a stale row finalizes after leaving the rolling context even if its ASR chunk boundaries prevented a second match");

const lateWordStitcher = Stream.createTranscriptStitcher("late-word-run");
lateWordStitcher.acceptWindow({ recording_id: "late-word-run", window_seq: 1, analysis_start_ms: 0, core_end_ms: 1000, left_context_target_ms: 0, final: false }, [word("later", 700, 850)]);
lateWordStitcher.acceptWindow({ recording_id: "late-word-run", window_seq: 2, analysis_start_ms: 0, core_end_ms: 2000, left_context_target_ms: 0, final: false }, [word("later", 705, 855)]);
const lateEarlier = lateWordStitcher.acceptWindow({ recording_id: "late-word-run", window_seq: 3, analysis_start_ms: 0, core_end_ms: 3000, left_context_target_ms: 0, final: false }, [word("earlier", 100, 250), word("later", 705, 855)]);
assert.equal(lateEarlier.rows.filter(row => row.text === "earlier").length, 1, "a late earlier hypothesis is kept even when its end precedes prior final rows");
assert.equal(lateEarlier.finalized_through_ms, 0, "a provisional earlier row prevents the finalized frontier from jumping over it");

assert.throws(() => stitcher.acceptWindow({ recording_id: "synthetic-run", window_seq: 4, analysis_start_ms: 0, core_end_ms: 4000 }, []), /out of order/);
snapshot = stitcher.acceptWindow({ recording_id: "synthetic-run", window_seq: 3, analysis_start_ms: 0, core_end_ms: 3000, final: false }, [
  word("hello", 105, 355), word("go", 705, 905), word("very", 955, 1105), word("very", 1205, 1355), word("end", 2500, 2700)
]);
assert.equal(snapshot.finalized_rows.length, 4, "late overlapping hypotheses do not revise finalized rows");
assert.equal(snapshot.provisional_rows.length, 1, "new transcript tail remains provisional until EOF");
snapshot = stitcher.acceptWindow({ recording_id: "synthetic-run", window_seq: 4, analysis_start_ms: 0, core_end_ms: 4000, final: true }, []);
assert.equal(snapshot.provisional_rows.length, 0, "EOF drains the remaining provisional rows");
assert.equal(snapshot.rows.length, 5, "overlap duplication does not create duplicate rows; the new EOF tail is retained");
assert.equal(snapshot.rows.filter(row => row.text === "very").length, 2, "real repeated words are preserved");
assert.equal(snapshot.rows[0].status, "final");
assert.match(snapshot.rows[0].transcript_id, /^synthetic-run-t\d{6}$/);
assert.equal(Stream.finalizedRowsToSrt(snapshot.rows).split("\n\n").length, 5, "SRT is generated from finalized rows");
assert.equal(Stream.finalizedRowsToSrt([{ ...snapshot.rows[0], status: "provisional" }]), "", "SRT excludes provisional rows");
assert.throws(() => stitcher.acceptWindow({ recording_id: "another-run", window_seq: 5 }, []), /different recording/);
const resumedStitcher = Stream.createTranscriptStitcher("synthetic-run", snapshot);
assert.equal(resumedStitcher.snapshot().rows.length, snapshot.rows.length, "reload restoration retains the canonical transcript rows");
assert.equal(resumedStitcher.snapshot().window_seq, 4, "reload restoration retains the last accepted window sequence");
const afterResume = resumedStitcher.acceptWindow({ recording_id: "synthetic-run", window_seq: 5, analysis_start_ms: 2000, core_end_ms: 5000, final: false }, [word("end", 500, 700), word("continued", 2100, 2300)]);
assert.equal(afterResume.rows.length, 6, "resumed context does not duplicate rows already finalized before the checkpoint");
assert.equal(afterResume.rows.at(-1).text, "continued");

const opfsRoot = new FakeDirectoryHandle();
let opfsCalls = 0;
const opfs = Stream.createOpfsRunStore({ async getDirectory() { opfsCalls += 1; return opfsRoot; } });
console.log("PASS: bounded rolling windows, 5s hop / 1s left context / 0.5s lookahead, backpressure, ordered stitching, stable-prefix finalization, overlap deduplication, true repeated words, EOF drain, and finalized-only SRT.");
console.log("PASS: word-level Chinese and English rows group into sentence display rows with punctuation, pause/speaker boundaries, original start times, and provisional status.");
async function verifyOpfs() {
  const startupRunId = "startup-empty-run";
  const startupExpected = { startup_token: "synthetic-startup-token", topic_slug: "synthetic-topic", session_id: "synthetic-session" };
  await opfs.initializeMicrophone(startupRunId, startupExpected);
  assert.equal(await opfs.discardEmptyMicrophoneRun(startupRunId, { ...startupExpected, startup_token: "wrong-token" }), false, "discard requires the exact startup token");
  assert.equal(await opfs.discardEmptyMicrophoneRun(startupRunId, startupExpected), true, "a zero-frame run owned by this startup attempt is safely discarded");
  assert.equal((await opfs.listRuns()).some(run => run.recording_id === startupRunId), false, "cancelled startup leaves no phantom OPFS run");
  await opfs.initializeMicrophone("startup-nonempty-run", startupExpected);
  await opfs.appendMicrophonePcm("startup-nonempty-run", new Float32Array([0.5]), 16000);
  assert.equal(await opfs.discardEmptyMicrophoneRun("startup-nonempty-run", startupExpected), false, "nonempty PCM run is never discarded");
  assert.equal((await opfs.listRuns()).some(run => run.recording_id === "startup-nonempty-run"), true, "nonempty source remains available for recovery");
  await opfs.initializeMicrophone("startup-partial-run", startupExpected);
  const startupNamespace = await opfsRoot.getDirectoryHandle("local-stt-stream-v1", { create: false });
  const partialRunDirectory = await startupNamespace.getDirectoryHandle("startup-partial-run", { create: false });
  await partialRunDirectory.removeEntry("checkpoint.json");
  await partialRunDirectory.removeEntry("transcript-r1.json");
  assert.equal(await opfs.discardEmptyMicrophoneRun("startup-partial-run", startupExpected), true, "partial initialization is removed only when the exact startup marker proves ownership and PCM is empty");
  assert.equal((await opfs.listRuns()).some(run => run.recording_id === "startup-partial-run"), false, "provably owned partial initialization leaves no phantom run");

  await opfs.saveSourceBlob("opfs-run", new Blob(["approved local source"], { type: "audio/mp4" }), { source_name: "synthetic.m4a" });
  assert.equal((await opfs.loadCheckpoint("opfs-run")).window_seq, 0, "new sources receive a durable empty checkpoint before inference starts");
  assert.equal((await opfs.loadTranscript("opfs-run", 1)).window_seq, 0, "new sources have a loadable empty transcript revision before inference starts");
  const initialCheckpoint = await opfs.loadCheckpoint("opfs-run");
  await opfs.saveTranscript("opfs-run", { recording_id: "opfs-run", window_seq: 1, transcript_revision: 1, rows: [word("uncommitted", 100, 200)] });
  const replayBase = await opfs.loadCheckpointTranscript("opfs-run", initialCheckpoint);
  assert.equal(replayBase.window_seq, 0, "transcript written before a checkpoint update is ignored as uncommitted and replay starts at the durable cursor");
  assert.equal(replayBase.rows.length, 0);
  await assert.rejects(() => opfs.loadCheckpointTranscript("opfs-run", { ...initialCheckpoint, window_seq: 2, transcript_revision: 2 }), /missing file/);
  await opfs.saveCheckpoint("opfs-run", { recording_id: "opfs-run", window_seq: 1, transcript_revision: 1, finalized_through_ms: 0, source_cursor_ms: 1000, status: "active", transcript_durable: true });
  assert.equal((await opfs.loadCheckpointTranscript("opfs-run", await opfs.loadCheckpoint("opfs-run"))).window_seq, 1, "checkpoint selects its matching immutable transcript revision");
  await opfs.appendMicrophonePcm("opfs-run", new Float32Array([0.25, -0.25]), 16000);
  await opfs.saveTranscript("opfs-run", { recording_id: "opfs-run", transcript_revision: 1, rows: [] });
  await opfs.saveCheckpoint("opfs-run", { recording_id: "opfs-run", window_seq: 1, status: "active", transcript_durable: false });
  assert.equal((await opfs.loadCheckpoint("opfs-run")).window_seq, 1);
  assert.equal((await opfs.loadTranscript("opfs-run", 1)).recording_id, "opfs-run");
  await assert.rejects(() => opfs.removeFinalizedRun("opfs-run", { status: "active", transcript_durable: false }), /before finalized/);

  await opfs.saveSourceBlob("stop-during-window", new Blob(["synthetic"], { type: "audio/mp4" }), { source_name: "stop.m4a" });
  let rejectInference;
  let stopInferenceCalls = 0;
  const stopRun = Stream.createStreamingRun({
    recordingId: "stop-during-window", store: opfs,
    transcribeWindow: () => {
      stopInferenceCalls += 1;
      return new Promise((resolve, reject) => { rejectInference = reject; });
    }
  });
  const inFlightPush = stopRun.push(new Float32Array(6000), 1000);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(stopInferenceCalls, 1, "first inference window is in flight before simulated STT disable");
  rejectInference(new DOMException("PM stopped STT", "AbortError"));
  await assert.rejects(inFlightPush, error => error.name === "AbortError", "deliberate stop propagates as cancellation");
  const stoppedSnapshot = await stopRun.pause("PM stopped STT");
  const stoppedCheckpoint = await opfs.loadCheckpoint("stop-during-window");
  assert.equal(stopInferenceCalls, 1, "AbortError does not retry the in-flight window");
  assert.deepEqual(stoppedSnapshot.failed_windows, [], "deliberate cancellation does not become a PM failed window");
  assert.equal(stoppedCheckpoint.status, "paused", "stopping commits the last durable transcript as a paused checkpoint");
  assert.deepEqual(stoppedCheckpoint.failed_windows, []);

  const liveRun = Stream.createStreamingRun({ recordingId: "opfs-run", store: opfs, transcribeWindow: async () => ({ segments: [] }) });
  await liveRun.push(new Float32Array(10000), 1000);
  const liveSnapshot = await liveRun.finish();
  assert.equal(liveSnapshot.window_seq, 2, "stream run drains the final window and commits every sequence");
  const finalCheckpoint = await opfs.loadCheckpoint("opfs-run");
  assert.equal(finalCheckpoint.status, "finalized");
  assert.equal(finalCheckpoint.transcript_durable, true);
  assert.equal(finalCheckpoint.window_seq, 2);
  const history = await opfs.listRuns();
  assert.equal(history.length, 3, "history keeps both real runs and the nonempty synthetic startup recovery run");
  assert.equal(history.find(run => run.recording_id === "opfs-run").transcript_revision, 2);

  const retryCalls = new Map();
  const retryRun = Stream.createStreamingRun({
    recordingId: "retry-run", store: opfs,
    schedulerOptions: { hopMs: 3000, leftContextMs: 1000, lookaheadMs: 500 },
    transcribeWindow: async request => {
      const count = (retryCalls.get(request.windowSeq) || 0) + 1;
      retryCalls.set(request.windowSeq, count);
      const transferCopy = structuredClone(request.samples.buffer, { transfer: [request.samples.buffer] });
      assert.ok(transferCopy.byteLength > 0, "each retry supplies a fresh transferable audio buffer");
      assert.equal(request.samples.byteLength, 0, "the simulated worker transfer detaches the attempt buffer");
      if (request.windowSeq === 1 && count < 3) throw new Error("transient model error");
      if (request.windowSeq === 2) throw new Error("persistent model error");
      return { segments: request.windowSeq === 3 ? [{ text: "later", start_ms: 3000, end_ms: 3200 }] : [] };
    }
  });
  await retryRun.push(new Float32Array(10000), 1000);
  const retrySnapshot = await retryRun.finish();
  assert.equal(retryCalls.get(1), 3, "a transient failure succeeds after two automatic retries");
  assert.equal(retryCalls.get(2), 4, "each failed window receives at most three retries");
  assert.equal(retryCalls.get(3), 1, "a later window is processed after an earlier window reaches PM failure");
  assert.equal(retryCalls.get(4), 1, "the final window is drained after an earlier PM failure");
  assert.equal(retrySnapshot.failed_windows.length, 1);
  assert.equal(retrySnapshot.failed_windows[0].window_seq, 2);
  assert.equal(retrySnapshot.failed_windows[0].retries, 3);
  assert.equal(retrySnapshot.failed_windows[0].attempts, 4);
  assert.equal(retrySnapshot.rows.some(row => row.text === "later"), true, "successful later windows keep their transcript");
  assert.equal(retrySnapshot.rows.find(row => row.text === "later").status, "provisional", "finalization does not cross an unresolved transcript gap");
  const retryCheckpoint = await opfs.loadCheckpoint("retry-run");
  assert.equal(retryCheckpoint.status, "finalized_pm");
  assert.equal(retryCheckpoint.failed_windows.length, 1, "PM failure survives the OPFS checkpoint");
  const restoredRetrySnapshot = await opfs.loadCheckpointTranscript("retry-run", retryCheckpoint);
  const restoredRetryStitcher = Stream.createTranscriptStitcher("retry-run", restoredRetrySnapshot);
  assert.equal(restoredRetryStitcher.snapshot().failed_windows[0].status, "failed_pm", "PM failure survives committed transcript recovery");
  await assert.rejects(() => opfs.removeFinalizedRun("retry-run", retryCheckpoint), /before finalized/);

  const nonretryableCalls = new Map();
  const nonretryableRun = Stream.createStreamingRun({
    recordingId: "nonretryable-input-run", store: opfs,
    schedulerOptions: { hopMs: 3000, leftContextMs: 1000, lookaheadMs: 500 },
    transcribeWindow: async request => {
      const count = (nonretryableCalls.get(request.windowSeq) || 0) + 1;
      nonretryableCalls.set(request.windowSeq, count);
      if (request.windowSeq === 1) throw Object.assign(new Error("Input sample metadata mismatch"), { retryable: false });
      return { segments: [] };
    }
  });
  await nonretryableRun.push(new Float32Array(10000), 1000);
  const nonretryableSnapshot = await nonretryableRun.finish();
  assert.equal(nonretryableCalls.get(1), 1, "non-retryable input failures stop after one attempt");
  assert.equal(nonretryableSnapshot.failed_windows[0].attempts, 1);
  assert.equal(nonretryableSnapshot.failed_windows[0].error, "Input sample metadata mismatch");
  assert.equal(nonretryableSnapshot.failed_windows.length, 1);
  const nonretryableCheckpoint = await opfs.loadCheckpoint("nonretryable-input-run");
  assert.equal(nonretryableCheckpoint.status, "finalized_pm");

  const pmReviewId = "mic-pm-review-draft";
  await opfs.initializeMicrophone(pmReviewId, { topic_slug: "synthetic-topic", session_id: "synthetic-session", sample_rate: 10 });
  await opfs.appendMicrophonePcm(pmReviewId, new Float32Array(10).fill(0.25), 10);
  await opfs.markMicrophoneCaptureEndpoint(pmReviewId, 10, 10);
  const pmReviewRun = Stream.createStreamingRun({
    recordingId: pmReviewId, store: opfs,
    schedulerOptions: { hopMs: 1000, leftContextMs: 0, lookaheadMs: 0 },
    transcribeWindow: async () => { throw Object.assign(new Error("synthetic invalid word timing"), { retryable: false }); }
  });
  await pmReviewRun.push(new Float32Array(10).fill(0.25), 10);
  const pmReviewSnapshot = await pmReviewRun.finish();
  assert.equal(pmReviewSnapshot.failed_windows.length, 1, "the review draft fixture has an independently retained live failure");
  const pmReviewProcessing = await opfs.saveMicrophoneReviewDraft(pmReviewId, {
    schema_version: 1, recording_id: pmReviewId, draft_revision: 1, status: "processing", sample_rate: 10,
    source_end_frame: 10, failed_windows: pmReviewSnapshot.failed_windows,
    sections: [{ section_seq: 1, source_start_frame: 0, source_end_frame: 10, start_ms: 0, end_ms: 1000, status: "pending" }]
  });
  assert.equal(pmReviewProcessing.status, "processing", "only exact finalized_pm + capture_saved source evidence permits a persisted draft");
  const pmReviewFinal = await opfs.saveMicrophoneReviewDraft(pmReviewId, {
    ...pmReviewProcessing, draft_revision: 2, status: "pm_review",
    sections: [{ section_seq: 1, source_start_frame: 0, source_end_frame: 10, start_ms: 0, end_ms: 1000,
      status: "done", text: "人工需校時的合成草稿", timestamp_precision: "segment", timestamp_review_required: true }]
  });
  assert.equal(pmReviewFinal.sections[0].timestamp_review_required, true, "every recovered text section is explicitly PM-review-only");
  assert.deepEqual((await opfs.loadCheckpoint(pmReviewId)).failed_windows, pmReviewSnapshot.failed_windows, "saving the separate PM draft never mutates the original live failure checkpoint");
  assert.equal((await opfs.listRuns()).find(run => run.recording_id === pmReviewId).microphone_review_draft.status, "pm_review", "history surfaces the separate OPFS PM draft");
  await assert.rejects(() => opfs.saveMicrophoneReviewDraft(pmReviewId, { ...pmReviewFinal, draft_revision: 3, status: "complete" }), /until every section/,
    "a draft cannot become exportable before every section has a confirmed playback review");
  const pmReviewComplete = await opfs.saveMicrophoneReviewDraft(pmReviewId, {
    ...pmReviewFinal, draft_revision: 3, status: "complete",
    sections: [{ ...pmReviewFinal.sections[0], review_status: "reviewed", corrected_text: "PM 已校正內容",
      corrected_speaker_id: "unknown",
      reviewed_start_ms: 100, reviewed_end_ms: 800, reviewed_by: "synthetic PM", reviewed_at: new Date().toISOString(),
      timestamp_review_required: false, timestamp_precision: "pm-reviewed", timestamp_review_confirmed: true }]
  });
  assert.equal(pmReviewComplete.status, "complete", "draft becomes exportable only after all sections have PM correction metadata");
  assert.deepEqual((await opfs.loadCheckpoint(pmReviewId)).failed_windows, pmReviewSnapshot.failed_windows, "PM draft persistence never mutates original live failure evidence");
  assert.equal((await opfs.listRuns()).find(run => run.recording_id === pmReviewId).microphone_review_draft.status, "complete");
  await assert.rejects(() => opfs.saveMicrophoneReviewDraft(pmReviewId, { ...pmReviewComplete, draft_revision: 4 }), /immutable/,
    "a completed PM draft is immutable and cannot be silently regenerated over review work");

  const noSpeechId = "mic-pm-review-no-speech";
  await opfs.initializeMicrophone(noSpeechId, { topic_slug: "synthetic-topic", session_id: "synthetic-session", sample_rate: 10 });
  await opfs.appendMicrophonePcm(noSpeechId, new Float32Array(10), 10);
  await opfs.markMicrophoneCaptureEndpoint(noSpeechId, 10, 10);
  const noSpeechRun = Stream.createStreamingRun({
    recordingId: noSpeechId, store: opfs,
    schedulerOptions: { hopMs: 1000, leftContextMs: 0, lookaheadMs: 0 },
    transcribeWindow: async () => { throw Object.assign(new Error("synthetic failed live transcript"), { retryable: false }); }
  });
  await noSpeechRun.push(new Float32Array(10), 10);
  const noSpeechSnapshot = await noSpeechRun.finish();
  const noSpeechDraft = {
    schema_version: 1, recording_id: noSpeechId, draft_revision: 1, status: "processing", sample_rate: 10,
    source_end_frame: 10, failed_windows: noSpeechSnapshot.failed_windows,
    sections: [{ section_seq: 1, source_start_frame: 0, source_end_frame: 10, start_ms: 0, end_ms: 1000, status: "empty", text: "" }]
  };
  await opfs.saveMicrophoneReviewDraft(noSpeechId, noSpeechDraft);
  const noSpeechReviewed = {
    ...noSpeechDraft, draft_revision: 2, status: "complete",
    sections: [{ ...noSpeechDraft.sections[0], review_status: "no_speech", no_speech_confirmed: true,
      corrected_text: "", reviewed_start_ms: 0, reviewed_end_ms: 1000, reviewed_by: "synthetic PM",
      reviewed_at: new Date().toISOString(), timestamp_review_required: false, timestamp_precision: "pm-reviewed",
      timestamp_review_confirmed: true }]
  };
  await assert.rejects(() => opfs.saveMicrophoneReviewDraft(noSpeechId, {
    ...noSpeechReviewed, sections: [{ ...noSpeechReviewed.sections[0], no_speech_confirmed: false }]
  }), /full-section playback confirmation/,
    "OPFS schema refuses a no-speech outcome without explicit full-section review evidence");
  const noSpeechSaved = await opfs.saveMicrophoneReviewDraft(noSpeechId, noSpeechReviewed);
  assert.equal(noSpeechSaved.sections[0].review_status, "no_speech");
  assert.equal(noSpeechSaved.sections[0].corrected_text, "", "no-speech review never invents transcript text");

  await assert.rejects(() => opfs.saveMicrophoneReviewDraft("mic-unknown-endpoint", {
    schema_version: 1, recording_id: "mic-unknown-endpoint", draft_revision: 1, status: "processing", sample_rate: 16000,
    source_end_frame: 0, failed_windows: [{ window_seq: 1 }], sections: []
  }), /invalid|requires/,
    "an unknown/partial microphone endpoint cannot generate a PM recovery draft");

  await opfs.initializeMicrophone("mic-manifest-run", { topic_slug: "synthetic-topic", session_id: "synthetic-session" });
  await opfs.appendMicrophonePcm("mic-manifest-run", new Float32Array([0.1, 0.2]), 16000);
  assert.deepEqual(await opfs.readMicrophonePcm("mic-manifest-run", 0, 2), new Float32Array([0.1, 0.2]), "OPFS range reader returns exact saved Float32 PCM");
  const microphoneRun = (await opfs.listRuns()).find(run => run.recording_id === "mic-manifest-run");
  assert.equal(microphoneRun.manifest.topic_slug, "synthetic-topic", "appending mic PCM preserves the original run target binding");
  assert.equal(microphoneRun.manifest.session_id, "synthetic-session");

  const unknownEndpointId = "mic-unknown-endpoint";
  await opfs.initializeMicrophone(unknownEndpointId, { topic_slug: "synthetic-topic", session_id: "synthetic-session", sample_rate: 16000 });
  await assert.rejects(() => opfs.markMicrophoneCaptureEndpoint(unknownEndpointId, null, 16000), /endpoint/, "null must never coerce to a confirmed zero-frame endpoint");
  const unknownEndpoint = await opfs.markMicrophoneCaptureEndpointUnknown(unknownEndpointId, 16000, "synthetic missing stop-confirm");
  assert.equal(unknownEndpoint.actualFrames, 0);
  await opfs.saveCheckpoint(unknownEndpointId, {
    recording_id: unknownEndpointId, window_seq: 0, transcript_revision: 0,
    finalized_through_ms: 0, source_cursor_ms: 0, status: "paused", transcript_durable: true
  });
  const unknownEndpointRun = (await opfs.listRuns()).find(run => run.recording_id === unknownEndpointId);
  assert.equal(unknownEndpointRun.capture_endpoint_confirmed, false, "an endpoint_unknown marker cannot prove a complete capture");
  assert.equal(unknownEndpointRun.capture_endpoint_unknown, true, "the unknown capture state remains visible after a terminal transcript checkpoint");
  assert.equal(unknownEndpointRun.capture_saved_stt_draining, false, "unknown capture cannot be shown as fully saved");
  assert.equal(unknownEndpointRun.capture_endpoint.status, "endpoint_unknown");
  const unknownSnapshot = await opfs.loadCheckpointTranscript(unknownEndpointId, unknownEndpointRun.checkpoint);
  let unknownRecoveryFinished = false;
  let unknownRecoveryMetadata = null;
  const unknownRecovery = await Stream.recoverMicrophonePcmRun({
    recordingId: unknownEndpointId, store: opfs, manifest: unknownEndpointRun.manifest,
    checkpoint: unknownEndpointRun.checkpoint, initialSnapshot: unknownSnapshot,
    captureEndpoint: unknownEndpointRun.capture_endpoint,
    createRun: () => ({
      async push() {}, async finish() { unknownRecoveryFinished = true; return unknownSnapshot; },
      async pause(_reason, metadata) { unknownRecoveryMetadata = metadata; return unknownSnapshot; }
    })
  });
  assert.equal(unknownRecovery.status, "endpoint_unknown", "reload recovery preserves an explicit unknown endpoint marker");
  assert.equal(unknownRecoveryFinished, false, "unknown endpoint recovery never finalizes the run as complete");
  assert.equal(unknownRecoveryMetadata.endpoint_status, "unknown_after_interruption");

  const pendingEndpointId = "mic-pending-terminal-checkpoint";
  await opfs.initializeMicrophone(pendingEndpointId, { topic_slug: "synthetic-topic", session_id: "synthetic-session", sample_rate: 16000 });
  await opfs.appendMicrophonePcm(pendingEndpointId, new Float32Array([0.1, 0.2]), 16000);
  await opfs.saveFinalizationPending(pendingEndpointId, {
    source_endpoint_frames: 4, durable_cursor_frames: 2, sample_rate: 16000,
    pending_range: { sourceStartFrame: 2 }, checkpoint_window_seq: 0, transcript_revision: 0
  });
  await opfs.saveCheckpoint(pendingEndpointId, {
    recording_id: pendingEndpointId, window_seq: 0, transcript_revision: 0,
    finalized_through_ms: 0, source_cursor_ms: 0, status: "paused", transcript_durable: true
  });
  const pendingEndpointRun = (await opfs.listRuns()).find(run => run.recording_id === pendingEndpointId);
  assert.equal(pendingEndpointRun.finalization_pending, true, "a terminal transcript checkpoint cannot hide an unresolved OPFS capture endpoint");

  const slowRecordingId = "mic-slow-pcm-integrity";
  await opfs.initializeMicrophone(slowRecordingId, { topic_slug: "synthetic-topic", session_id: "synthetic-session" });
  const slowSampleRate = 16000;
  const batchFrames = slowSampleRate;
  const sourcePcm = Float32Array.from({ length: slowSampleRate * 21 }, (_, index) => (index % 4096) / 4096);
  const inferencePcm = [];
  let activeInference = 0;
  let maximumConcurrentInference = 0;
  let maximumReadFrames = 0;
  let committedCursorMs = 0;
  const slowRun = {
    async push(samples, rate) {
      assert.equal(rate, slowSampleRate);
      activeInference += 1;
      maximumConcurrentInference = Math.max(maximumConcurrentInference, activeInference);
      maximumReadFrames = Math.max(maximumReadFrames, samples.length);
      await new Promise(resolve => setTimeout(resolve, 5));
      inferencePcm.push(...samples);
      committedCursorMs += samples.length * 1000 / rate;
      activeInference -= 1;
      return {};
    },
    get committedSourceCursorMs() { return committedCursorMs; }
  };
  const progress = [];
  const pump = Stream.createPersistedPcmInferencePump({
    store: opfs, run: slowRun, recordingId: slowRecordingId, sampleRate: slowSampleRate, batchFrames,
    onProgress: value => progress.push(value)
  });
  for (let start = 0; start < sourcePcm.length; start += slowSampleRate) {
    const savedCursor = await opfs.appendMicrophonePcm(slowRecordingId, sourcePcm.slice(start, start + slowSampleRate), slowSampleRate);
    pump.publishSavedCursor(savedCursor);
  }
  await pump.waitUntilCaughtUp();
  pump.close();
  assert.deepEqual(Float32Array.from(inferencePcm), sourcePcm, "slow inference eventually receives every saved PCM sample, in original order");
  assert.equal(pump.savedCursorFrames, sourcePcm.length, "saved cursor advances only after OPFS writes finish");
  assert.equal(pump.inferenceCursorFrames, sourcePcm.length, "inference reader catches up to the saved source cursor");
  assert.equal(maximumConcurrentInference, 1, "inference reads remain sequential while persistence continues independently");
  assert.ok(maximumReadFrames <= batchFrames, "inference memory reads are bounded to one second of PCM");
  assert.equal(progress.at(-1).committedCursorMs, 21000, "progress reports the separate committed inference cursor");
  assert.ok(progress.some(value => value.queuedFrames > 0), "slow inference may lag behind durable OPFS without retaining the backlog in the pump");

  const failingRoot = new FakeDirectoryHandle();
  const failingStore = Stream.createOpfsRunStore({ async getDirectory() { return failingRoot; } });
  await failingStore.initializeMicrophone("mic-storage-failure", { topic_slug: "synthetic-topic", session_id: "synthetic-session" });
  await failingStore.appendMicrophonePcm("mic-storage-failure", new Float32Array([0.25, 0.5, 0.75]), 16000);
  const failingNamespace = await failingRoot.getDirectoryHandle("local-stt-stream-v1");
  const failingDirectory = await failingNamespace.getDirectoryHandle("mic-storage-failure");
  const failingPcmHandle = await failingDirectory.getFileHandle("source-audio.pcm");
  failingPcmHandle.failNextWrite = true;
  await assert.rejects(
    () => failingStore.appendMicrophonePcm("mic-storage-failure", new Float32Array([1, 1]), 16000),
    error => error.savedCursorFrames === 3 && error.savedCursorMs === 0 && /本區塊未確認保存/.test(error.message),
    "storage failure reports the exact previously saved boundary and marks the failed block unconfirmed"
  );
  assert.equal(await failingStore.getMicrophonePcmSavedCursor("mic-storage-failure"), 3, "failed write leaves the durable prefix intact");
  await opfs.removeFinalizedRun("opfs-run", finalCheckpoint);

  const resumedSnapshot = {
    ...snapshot, recording_id: "resume-run", window_seq: 4,
    rows: snapshot.rows.map(row => ({ ...row, transcript_id: row.transcript_id.replace("synthetic-run", "resume-run") }))
  };
  const resumedRequests = [];
  const resumedLiveRun = Stream.createStreamingRun({
    recordingId: "resume-run", store: opfs, initialSnapshot: resumedSnapshot, schedulerOptions: { leftContextMs: 1000 }, startCursorMs: 4000,
    startBufferMs: 2000, startWindowSeq: 4,
    transcribeWindow: async request => { resumedRequests.push(request); return { segments: request.windowSeq === 5 ? [{ text: "continued", start_ms: 2100, end_ms: 2300 }] : [] }; }
  });
  await resumedLiveRun.push(new Float32Array(3000), 1000, { sourceStartMs: 2000 });
  const resumedResult = await resumedLiveRun.finish();
  assert.equal(resumedRequests[0].windowSeq, 5);
  assert.equal(resumedRequests[0].coreStartMs, 4000);
  assert.equal(resumedResult.rows.filter(row => row.text === "continued").length, 1);
  assert.equal(resumedResult.rows.filter(row => row.text === "very").length, 2, "replayed context does not duplicate true repeated words");
  const resumedCheckpoint = await opfs.loadCheckpoint("resume-run");
  assert.equal(resumedCheckpoint.status, "finalized");
  await opfs.removeFinalizedRun("resume-run", resumedCheckpoint);

  await opfs.saveSourceBlob("nonaligned-packet-resume", new Blob(["synthetic"], { type: "audio/mp4" }), { source_name: "packet-start.m4a" });
  const packetResumeRequests = [];
  const packetResumeRun = Stream.createStreamingRun({
    recordingId: "nonaligned-packet-resume", store: opfs,
    schedulerOptions: { leftContextMs: 1000 }, startCursorMs: 4000, startBufferMs: 2000,
    transcribeWindow: async request => { packetResumeRequests.push(request); return { segments: [] }; }
  });
  const packetPcm = Float32Array.from({ length: 120000 }, (_, index) => (index + 1) / 150000);
  await packetResumeRun.push(packetPcm, 16000, { sourceStartMs: 1983.125 });
  await packetResumeRun.finish();
  assert.ok(packetResumeRequests.length > 0, "resumed packet produces an inference window");
  assert.equal(packetResumeRequests[0].analysisStartMs, 3000);
  assert.ok(Math.abs(packetResumeRequests[0].samples[0] - packetPcm[16270]) < 0.000001,
    "non-packet-aligned resume skips audio before 3000ms using the actual 1983.125ms decoder packet start; labeling the packet as the 3000ms seek request would wrongly include frame zero");
  await opfs.removeFinalizedRun("nonaligned-packet-resume", await opfs.loadCheckpoint("nonaligned-packet-resume"));
  assert.ok(opfsCalls > 0, "storage is acquired through browser-managed OPFS only");
  console.log("PASS: OPFS store source/transcript/checkpoint persistence, microphone PCM range reads, exact storage-failure boundary, guarded cleanup, and per-window retry-to-PM continuation using a synthetic storage adapter.");
  console.log("PASS: 21 seconds of known PCM persist while deliberately slow inference drains one-second OPFS ranges sequentially; PCM is byte-for-byte ordered, cursors catch up, and in-memory reads stay bounded.");
  console.log("PASS: checkpoint restoration resumes at the next absolute source window, preserves stable transcript IDs, and ignores reprocessed context already finalized.");
  console.log("PASS: disabling STT during an in-flight window yields a paused checkpoint without recording a failed window or retrying.");
  console.log("PASS: non-packet-aligned checkpoint resume uses the actual decoder packet timestamp to trim preroll exactly.");
  console.log("LIMIT: no microphone recovery, model inference, ASR-quality, automatic crash replay, or performance acceptance in this synthetic verifier.");
}
verifyOpfs().catch(error => { console.error(error); process.exitCode = 1; });
