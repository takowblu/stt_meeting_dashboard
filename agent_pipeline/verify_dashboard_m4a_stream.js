const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const dashboardPath = path.resolve(__dirname, "../Antigravity_Meetings/dashboard.html");
const dashboard = fs.readFileSync(dashboardPath, "utf8");
const inlineScripts = [...dashboard.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
  .filter(match => !/\bsrc\s*=/.test(match[1]) && match[2].trim());
assert.equal(inlineScripts.length, 1, "expected one inline Dashboard application script");
const app = inlineScripts[0][2];
new vm.Script(app, { filename: "dashboard-inline.js" });

const uploadStart = app.indexOf("    async function handleAudioFileUpload(files)");
const uploadEnd = app.indexOf("    function promptManualTranscript()", uploadStart);
assert.ok(uploadStart >= 0 && uploadEnd > uploadStart, "audio upload handler resolves");
const uploadHandler = app.slice(uploadStart, uploadEnd);
const m4aRouteIndex = uploadHandler.indexOf("await processM4aAsStream(file)");
const legacyRouteIndex = uploadHandler.indexOf("if (!target.rootHandle)");
assert.ok(m4aRouteIndex >= 0 && legacyRouteIndex > m4aRouteIndex, "M4A is routed to OPFS streaming before the legacy FSA/WebM splitter");
assert.match(uploadHandler, /const legacyAudioFiles = audioFiles\.filter\(file => !m4aFiles\.includes\(file\)\)/);
assert.match(uploadHandler, /legacyAudioFiles\.length/);
assert.doesNotMatch(uploadHandler, /video\/webm/, "pending WebM MIME behavior is not changed in this slice");
const historyStart = app.indexOf("    async function refreshStreamRunHistory()");
const historyEnd = app.indexOf("    async function restoreStreamRunFromHistory()", historyStart);
const historyFunction = app.slice(historyStart, historyEnd);
assert.match(historyFunction, /manifest\?\.topic_slug === currentTopicSlug && run\.manifest\?\.session_id === currentSessionId/,
  "OPFS history is scoped to the selected topic and session");
const restoreStart = app.indexOf("    async function restoreStreamRunFromHistory()");
const restoreEnd = app.indexOf("    function createStreamingRun(", restoreStart);
assert.match(app.slice(restoreStart, restoreEnd), /run\.manifest\?\.topic_slug !== currentTopicSlug \|\| run\.manifest\?\.session_id !== currentSessionId/,
  "restore revalidates the run target before reading its transcript");
const disableStart = app.indexOf("    function disableLocalStt()");
const disableEnd = app.indexOf("    async function exportLocalTranscriptSrt()", disableStart);
const disableFunction = app.slice(disableStart, disableEnd);
assert.match(disableFunction, /activeStreamRun\.pause\(/, "stopping STT pauses the current stream checkpoint");
assert.match(disableFunction, /DOMException\([^\n]*AbortError/,
  "stopping STT rejects pending stream work as deliberate cancellation");
assert.match(disableFunction, /pending\.reject\(abortError\)/);
const renderStart = app.indexOf("    function renderStreamTranscript(");
const renderEnd = app.indexOf("    async function refreshStreamRunHistory()", renderStart);
assert.match(app.slice(renderStart, renderEnd), /const topicSlug = identity\.topicSlug \|\| identity\.topic_slug;[\s\S]*const sessionId = identity\.sessionId \|\| identity\.session_id;[\s\S]*if \(topicSlug !== currentTopicSlug \|\| sessionId !== currentSessionId\) return;/,
  "a late snapshot from a run bound to another session cannot replace the current transcript");
const exportStart = app.indexOf("    async function exportLocalTranscriptSrt()");
const exportEnd = app.indexOf("    function ", exportStart + 20);
assert.match(app.slice(exportStart, exportEnd), /latestStreamIdentity\?\.topicSlug === currentTopicSlug && latestStreamIdentity\?\.sessionId === currentSessionId/,
  "stream SRT is only used for the current topic and session");

const processStart = app.indexOf("    async function processM4aAsStream(file)");
const processEnd = app.indexOf("    async function resumeStreamRunFromHistory()", processStart);
assert.ok(processStart >= 0 && processEnd > processStart, "M4A stream coordinator resolves");
const processFunction = app.slice(processStart, processEnd);

const events = [];
const pcmChunks = [];
const savedSources = [];
const status = [];
const rendered = [];
const samplePcm = Float32Array.from([0.25, -0.5, 0.75]);
const snapshot = { recording_id: "run-m4a-test", rows: [], finalized_rows: [], provisional_rows: [], failed_windows: [], finalized_through_ms: 0 };
const store = {
  async saveSourceBlob(recordingId, file, metadata) { events.push("save-source"); savedSources.push({ recordingId, file, metadata }); },
  async listRuns() { return []; }
};
const fakeRun = {
  snapshot() { return snapshot; },
  async push(samples, sampleRate, metadata) { events.push("push-pcm"); pcmChunks.push({ samples: Float32Array.from(samples), sampleRate, metadata }); return snapshot; },
  async finish() { events.push("finish"); return snapshot; },
  async pause() { events.push("pause"); return snapshot; }
};
const file = { name: "synthetic.m4a", size: 3, lastModified: 123 };
const windowObject = {
  LocalSttStream: { createOpfsRunStore: () => store },
  M4aStreamDecoder: {
    async decodeM4aToPcm(source, onPcm, options) {
      assert.equal(source, file);
      events.push("decode");
      options.onProgress({ samplesDecoded: 1, sampleCount: 1 });
      await onPcm(samplePcm, 48000, { timestampUs: 1234567 });
      return { sampleCount: 1 };
    }
  }
};
const document = { getElementById: () => ({ hidden: true, textContent: "" }) };
const processHarness = new Function(
  "localSttEnabled", "localSttWorkerReady", "localSttWorker", "window", "navigator", "localSttPumpActive", "localSttPending",
  "activeStreamRun", "currentTopicSlug", "currentSessionId", "isCurrentSessionModelReady", "currentStreamingRecordingId",
  "activeStreamAbortController", "createStreamingRun", "renderStreamTranscript", "setLocalSttStatus", "refreshStreamRunHistory",
  "document", "AbortController",
  `${processFunction}\nreturn { processM4aAsStream, get activeRun() { return activeStreamRun; }, get abortController() { return activeStreamAbortController; } };`
)(
  true, true, {}, windowObject, { storage: { async estimate() { return { quota: 1000, usage: 0 }; } } }, false, new Map(), null,
  "synthetic-topic", "synthetic-session", () => true, () => "run-m4a-test", null, () => fakeRun,
  (value, label) => rendered.push({ value, label }), value => status.push(value), async () => { events.push("refresh-history"); }, document, AbortController
);

(async () => {
  await processHarness.processM4aAsStream(file);
  assert.deepEqual(events, ["save-source", "decode", "push-pcm", "finish", "refresh-history"], "source is durable before decode, decoded PCM enters the stream, and EOF finalizes the run");
  assert.equal(savedSources.length, 1);
  assert.equal(savedSources[0].recordingId, "run-m4a-test");
  assert.equal(savedSources[0].metadata.source_kind, undefined, "OPFS store owns the source kind discriminator");
  assert.equal(savedSources[0].metadata.topic_slug, "synthetic-topic");
  assert.equal(savedSources[0].metadata.session_id, "synthetic-session");
  assert.equal(pcmChunks.length, 1);
  assert.deepEqual(pcmChunks[0].samples, samplePcm);
  assert.equal(pcmChunks[0].sampleRate, 48000);
  assert.deepEqual(pcmChunks[0].metadata, { sourceStartMs: 1234.567 }, "fresh M4A stream uses the decoder packet timestamp");
  const resumeStart = app.indexOf("    async function resumeStreamRunFromHistory()");
  const resumeEnd = app.indexOf("    let localSttPumpActive", resumeStart);
  const resumeFunction = app.slice(resumeStart, resumeEnd);
  assert.match(resumeFunction, /decodeM4aToPcm\(source, \(samples, sampleRate, packet = \{\}\) =>/);
assert.match(resumeFunction, /packet\.timestampUs != null && Number\.isFinite\(Number\(packet\.timestampUs\)\)[\s\S]*sourceStartMs: Number\(packet\.timestampUs\) \/ 1000/,
    "checkpoint resume labels decoder output with its actual packet timestamp, not the seek request");
assert.doesNotMatch(resumeFunction, /Number\(packet\.timestampUs \|\| 0\)/,
  "a decoder without packet timestamps leaves the scheduler's existing position fallback intact");
const loadSessionStart = app.indexOf("    function loadCurrentSession(");
const loadSessionEnd = app.indexOf("\n    function refreshDashboardData(", loadSessionStart);
assert.ok(loadSessionStart >= 0 && loadSessionEnd > loadSessionStart, "workspace session loader resolves");
const loadSessionFunction = app.slice(loadSessionStart, loadSessionEnd);
assert.match(app, /async function detectAndPromptDirectoryAuthorization\(\)[\s\S]*createTemporaryRootHandle\(\)[\s\S]*await onDirectoryGranted\(\)/,
  "bootstrap initializes the browser workspace and passes it through workspace loading");
const workspaceGrantStart = app.indexOf("    async function onDirectoryGranted()");
const workspaceGrantEnd = app.indexOf("\n    async function ", workspaceGrantStart + 10);
const workspaceGrantFunction = app.slice(workspaceGrantStart, workspaceGrantEnd);
assert.match(workspaceGrantFunction, /await workspaceStore\.loadWorkspaceIndex\(grantedRoot\)[\s\S]*renderTopicAndSessionSelectors\(\)[\s\S]*loadCurrentSession\(\)/,
  "workspace bootstrap selects the active session after loading its index");
assert.match(loadSessionFunction, /window\.BrowserWorkspaceStore\.loadSessionData\(capturedRoot, topicSlug, sessionId\)[\s\S]*await loadCurrentCaseState\(topicSlug\)[\s\S]*setSessionLoadState\("ready", "", generation\);[\s\S]*refreshStreamRunHistory\(\)\.catch\(/,
  "selected-session load reaches ready after case-state loading, then refreshes OPFS history");
const dashboardRefreshStart = app.indexOf("    function refreshDashboardData(");
const dashboardRefreshEnd = app.indexOf("\n    function renderTopicAndSessionSelectors(", dashboardRefreshStart);
assert.match(app.slice(dashboardRefreshStart, dashboardRefreshEnd), /loadCurrentSession\(isManual\)/,
  "manual reload uses the same selected-session loader and OPFS history lifecycle");
assert.match(app, /function switchTopic\(newSlug\)[\s\S]*?refreshStreamRunHistory\(\)[\s\S]*?function switchSession\(newSessionId\)[\s\S]*?refreshStreamRunHistory\(\)/,
  "topic and session changes refresh the selected scope's run history");

function extractFunction(source, signature, nextSignature) {
  const start = source.indexOf(signature);
  const end = source.indexOf(nextSignature, start);
  assert.ok(start >= 0 && end > start, `function bounds resolve for ${signature}`);
  return source.slice(start, end);
}

function makeSelect(initialValue = "") {
  return {
    value: initialValue,
    options: [],
    replaceChildren() { this.options = []; this.value = ""; },
    appendChild(option) { this.options.push(option); if (!this.value) this.value = option.value; }
  };
}

function makeDocument(select) {
  const elements = new Map([
    ["streamRunHistory", select],
    ["streamTranscriptPanel", { hidden: false }],
    ["streamTranscriptRows", { replaceChildren() {} }],
    ["streamTranscriptGaps", { replaceChildren() {} }]
  ]);
  return {
    getElementById(id) { return elements.get(id) || null; },
    createElement(tag) { assert.equal(tag, "option"); return { value: "", textContent: "" }; }
  };
}

const historyFunctionForHarness = extractFunction(app, "    async function refreshStreamRunHistory()", "    async function restoreStreamRunFromHistory()");
const historySelect = makeSelect("other-session-run");
const scopedRuns = [
  { recording_id: "current-run", manifest: { topic_slug: "current-topic", session_id: "current-session", source_name: "current.m4a" }, transcript_revision: 4, checkpoint: { status: "paused" } },
  { recording_id: "other-session-run", manifest: { topic_slug: "current-topic", session_id: "other-session", source_name: "other.m4a" }, transcript_revision: 2, checkpoint: { status: "active" } },
  { recording_id: "other-topic-run", manifest: { topic_slug: "other-topic", session_id: "current-session", source_name: "other-topic.m4a" }, transcript_revision: 1, checkpoint: { status: "active" } }
];
const historyHarness = new Function(
  "window", "navigator", "document", "currentTopicSlug", "currentSessionId", "streamRunHistory", "latestStreamIdentity", "latestStreamSnapshot",
  `${historyFunctionForHarness}\nreturn { refreshStreamRunHistory, get history() { return streamRunHistory; } };`
)(
  { LocalSttStream: { createOpfsRunStore: () => ({ async listRuns() { return scopedRuns; } }) } },
  { storage: { getDirectory() {} } }, makeDocument(historySelect), "current-topic", "current-session", [], null, null
);

const restoreFunctionForHarness = extractFunction(app, "    async function restoreStreamRunFromHistory()", "    function createStreamingRun(");
let mismatchedTranscriptLoads = 0;
const restoreStatuses = [];
const restoreHarness = new Function(
  "document", "streamRunHistory", "currentTopicSlug", "currentSessionId", "window", "setLocalSttStatus", "renderStreamTranscript",
  `${restoreFunctionForHarness}\nreturn { restoreStreamRunFromHistory };`
)(
  makeDocument(Object.assign(makeSelect("other-session-run"), { value: "other-session-run" })),
  [{ recording_id: "other-session-run", transcript_revision: 8, manifest: { topic_slug: "current-topic", session_id: "other-session" } }],
  "current-topic", "current-session",
  { LocalSttStream: { createOpfsRunStore: () => ({ async loadTranscript() { mismatchedTranscriptLoads++; return {}; } }) } },
  message => restoreStatuses.push(message), () => assert.fail("mismatched run should not render")
);

function createExportHarness(latestIdentity, latestSnapshot) {
  const links = [];
  const blobs = [];
  const loadedTargets = [];
  let streamSrtCalls = 0;
  class SyntheticBlob { constructor(parts, options) { this.parts = parts; this.options = options; blobs.push(this); } }
  const exportSelectDocument = { createElement(tag) { assert.equal(tag, "a"); const link = { click() { links.push(this); } }; return link; } };
  const harness = new Function(
    "latestStreamSnapshot", "latestStreamIdentity", "window", "URL", "Blob", "document", "currentTopicSlug", "currentSessionId", "rootDirHandle", "loadLocalSttState", "setLocalSttStatus", "getLocalSttSessionState",
    `${exportFunctionForHarness}\nreturn { exportLocalTranscriptSrt };`
  )(
    latestSnapshot, latestIdentity,
    { LocalSttStream: { finalizedRowsToSrt() { streamSrtCalls++; return "stream SRT"; } } },
    { createObjectURL(blob) { return `blob:${blobs.indexOf(blob)}`; }, revokeObjectURL() {} }, SyntheticBlob, exportSelectDocument,
    "current-topic", "current-session", { name: "synthetic-root" },
    async target => { loadedTargets.push({ topicSlug: target.topicSlug, sessionId: target.sessionId }); },
    () => {},
    () => ({ transcripts: [{ segment_id: "legacy-current", transcript_revision: 1, source_audio: { source_start_ms: 0 }, segments: [{ start_ms: 100, end_ms: 400, speaker_id: "S1", text: "current legacy transcript" }] }] })
  );
  return { harness, links, blobs, loadedTargets, get streamSrtCalls() { return streamSrtCalls; } };
}
const exportFunctionForHarness = extractFunction(app, "    async function exportLocalTranscriptSrt()", "    function promptNewPendingItem()");
  await historyHarness.refreshStreamRunHistory();
  assert.deepEqual(historyHarness.history.map(run => run.recording_id), ["current-run"],
    "history behavior exposes only OPFS runs bound to the selected topic and session");
  assert.deepEqual(historySelect.options.map(option => option.value), ["current-run"],
    "selector behavior excludes runs from another session or topic");

  await restoreHarness.restoreStreamRunFromHistory();
  assert.equal(mismatchedTranscriptLoads, 0, "restore refuses a mismatched manifest before calling loadTranscript");
  assert.ok(restoreStatuses.some(message => /不屬於目前選取/.test(message)), "restore reports the scope mismatch to the user");

  const matchingExport = createExportHarness(
    { topicSlug: "current-topic", sessionId: "current-session" },
    { recording_id: "current-run", finalized_rows: [{ text: "current stream" }] }
  );
  await matchingExport.harness.exportLocalTranscriptSrt();
  assert.equal(matchingExport.streamSrtCalls, 1, "a matching stream identity uses finalized OPFS rows for SRT");
  assert.equal(matchingExport.loadedTargets.length, 0, "matching stream export does not load legacy session state");
  assert.equal(matchingExport.links[0].download, "current-run-transcript.srt");
  assert.equal(matchingExport.blobs[0].parts[0], "stream SRT");

  const staleExport = createExportHarness(
    { topicSlug: "current-topic", sessionId: "other-session" },
    { recording_id: "stale-run", finalized_rows: [{ text: "stale stream" }] }
  );
  await staleExport.harness.exportLocalTranscriptSrt();
  assert.equal(staleExport.streamSrtCalls, 0, "a stale stream identity is never exported for the current session");
  assert.deepEqual(staleExport.loadedTargets, [{ topicSlug: "current-topic", sessionId: "current-session" }],
    "stale stream falls back to transcript state loaded for the current session");
  assert.equal(staleExport.links[0].download, "current-session-transcript.srt");
  assert.match(staleExport.blobs[0].parts[0], /current legacy transcript/);
  console.log("PASS: history behavior filters current-session runs and restore rejects a mismatched manifest without loading its transcript.");
  console.log("PASS: SRT behavior exports a matching stream snapshot and falls back to current-session legacy state for a stale identity.");
  assert.equal(processHarness.activeRun, null, "run reference clears after completion");
  assert.equal(processHarness.abortController, null, "abort controller clears after completion");
  assert.ok(rendered.some(item => item.value === snapshot && item.label === "已完成"));
  assert.ok(status.some(value => /增量解碼/.test(value)));

  const workerPath = path.resolve(__dirname, "../Antigravity_Meetings/vendor/local_stt_worker.js");
  const workerSource = fs.readFileSync(workerPath, "utf8");
  const posted = [];
  const fakeSelf = { postMessage(message) { posted.push(message); }, navigator: {}, isSecureContext: false, location: { href: "https://example.invalid/worker.js" } };
  const worker = new Function("self", "performance", "WhisperPromptSupport", `${workerSource}\nreturn {
    onMessage: message => self.onmessage({ data: message }),
    setRecognizer(value) { recognizer = value; activeConfig = { device: "wasm", model: "synthetic-model", revision: "synthetic-revision" }; },
    setDiarization(value) { diarizationProcessor = value; diarizationModel = value; }
  };`)(
    fakeSelf, { now: () => 1 }, { prepare: () => ({ enabled: false, terms: [], termIds: [], promptTokenCount: 0, reason: null }) }
  );
  const recognizer = async () => ({ text: "hello", chunks: [{ text: " hello", timestamp: [0.1, 0.4] }] });
  recognizer.processor = { feature_extractor: { config: { sampling_rate: 16000 } } };
  worker.setRecognizer(recognizer);
  worker.setDiarization(null);
  await worker.onMessage({
    type: "transcribe_window", recordingId: "run-m4a-test", windowSeq: 2, analysisStartMs: 1000,
    sampleRate: 16000, audioDurationMs: 1000, audio: Float32Array.from([0.1, 0.2]).buffer
  });
  const completion = posted.find(message => message.type === "complete");
  assert.ok(completion, "Worker completes a stream window");
  assert.equal(completion.streamWindow, true);
  assert.equal(completion.recordingId, "run-m4a-test");
  assert.equal(completion.windowSeq, 2);
  assert.equal(completion.segments[0].start_ms, 100);
  assert.equal(completion.segments[0].end_ms, 400);
  assert.equal(completion.segments[0].speaker_id, "unknown");
  assert.equal(completion.segments[0].speaker_status, "unknown");
  console.log("PASS: Dashboard routes M4A to source-first OPFS streaming, forwards decoder PCM to the stream run, and completes EOF.");
  console.log("PASS: OPFS history/restore and SRT remain scoped to the selected topic/session; fresh and resumed decode forward packet timestamps.");
  console.log("PASS: stopping STT pauses the stream checkpoint and marks pending stream inference as AbortError cancellation.");
  console.log("PASS: Worker accepts transcribe_window and returns window identity, local timestamps, and unknown speaker labels.");
  console.log("LIMIT: synthetic OPFS/decoder/Worker adapters; no browser, real M4A, Chrome/FSA, model, or ASR quality validation.");
})().catch(error => { console.error(error); process.exitCode = 1; });
