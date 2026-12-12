const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const dashboard = fs.readFileSync(path.join(__dirname, "..", "Antigravity_Meetings", "dashboard.html"), "utf8");
const scripts = [...dashboard.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
  .filter(match => !/\bsrc\s*=/.test(match[1]) && match[2].trim())
  .map(match => match[2]);
assert.equal(scripts.length, 1);
new vm.Script(scripts[0], { filename: "dashboard-inline.js" });
for (const id of ["localTranscriptCorrectionForm", "localTranscriptCorrectionActor", "localTranscriptCorrectionOriginalText", "localTranscriptCorrectionText", "localTranscriptCorrectionSpeaker"]) {
  assert.match(dashboard, new RegExp(`id="${id}"`), `missing transcript correction field ${id}`);
}
assert.match(dashboard, /correction\.addEventListener\("click", \(\) => beginLocalTranscriptCorrection\(t\.id\)\)/);

const start = scripts[0].indexOf("    function beginLocalTranscriptCorrection(");
const end = scripts[0].indexOf("\n    function renderSummaries(", start);
assert.ok(start >= 0 && end > start, "transcript correction function boundaries resolve");
const handlerSource = scripts[0].slice(start, end);
assert.doesNotMatch(handlerSource, /\bprompt\s*\(|window\.prompt|\bconfirm\s*\(/, "transcript correction must not use native dialogs");

function createHarness() {
  const root = { id: "workspace" };
  const original = {
    schema_version: 1, transcript_id: "seg_001-r1", segment_id: "seg_001", audio_sha256: "a".repeat(64),
    transcript_revision: 1, created_at: "2026-11-25T00:00:00.000Z", raw_stt_text: "原始辨識文字",
    source_audio: { source_start_ms: 0 }, diarization_status: "complete", segments: [
      { transcript_id: "seg_001-t0001", start_ms: 1000, end_ms: 2000, speaker_id: "speaker_1", text: "原始辨識文字" },
      { transcript_id: "seg_001-t0002", start_ms: 2100, end_ms: 2800, speaker_id: "speaker_2", text: "第二句原文" }
    ], corrections: []
  };
  const sessionState = { transcripts: [original], queue: { segments: { seg_001: { segment_id: "seg_001", transcript_revision: 1 } } } };
  const values = new Map();
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, {
      value: "", textContent: "", disabled: false, style: {}, focus() {},
      reset() { for (const key of ["localTranscriptCorrectionId", "localTranscriptCorrectionActor", "localTranscriptCorrectionOriginalText", "localTranscriptCorrectionText", "localTranscriptCorrectionSpeaker"]) element(key).value = ""; }
    });
    return elements.get(id);
  };
  element("casePmActor").value = "PM-form-default";
  const status = [];
  let loadCount = 0;
  const context = vm.createContext({
    rootDirHandle: root, currentTopicSlug: "synthetic-topic", currentSessionId: "synthetic-session", currentSessionData: {},
    pendingLocalTranscriptCorrection: null,
    isCurrentSessionModelReady() { return true; },
    getLocalSttSessionState() { return sessionState; },
    formatTranscriptTime(ms) { return `00:00:${String(Math.floor(ms / 1000)).padStart(2, "0")}`; },
    document: { getElementById: element },
    async loadLocalSttState() { loadCount++; },
    async getLocalSttDirectories() { return { transcripts: "transcripts", handoff: "handoff" }; },
    async caseStateStoreLoad() { return { state: { topic_slug: "synthetic-topic", revision: 1, case_tasks: [] } }; },
    caseStateStore: { async load() { return { state: { topic_slug: "synthetic-topic", revision: 1, case_tasks: [] } }; } },
    async writeLocalSttImmutableJson(directory, name, value) { values.set(`${directory}/${name}`, structuredClone(value)); },
    async persistLocalSttQueue() {},
    setLocalSttStatus(message) { status.push(message); },
    window: { LocalSttTranscriptRecovery: { buildHandoff(transcript, topic, caseState) { return { transcript_id: transcript.transcript_id, transcript_revision: transcript.transcript_revision, topic, case_revision: caseState.state.revision }; } } },
    JSON, Date, structuredClone
  });
  vm.runInContext(handlerSource, context);
  return { context, element, root, original, sessionState, values, status, get loadCount() { return loadCount; } };
}

async function testCorrectionCreatesImmutableRevision() {
  const h = createHarness();
  vm.runInContext("beginLocalTranscriptCorrection('seg_001-t0001')", h.context);
  assert.equal(h.element("localTranscriptCorrectionForm").style.display, "flex");
  assert.equal(h.element("localTranscriptCorrectionActor").value, "PM-form-default");
  assert.equal(h.element("localTranscriptCorrectionOriginalText").value, "原始辨識文字");
  h.element("localTranscriptCorrectionActor").value = "PM-synthetic";
  h.element("localTranscriptCorrectionText").value = "PM 修訂後文字";
  h.element("localTranscriptCorrectionSpeaker").value = "speaker_2";
  const saved = await vm.runInContext("submitLocalTranscriptCorrection({ preventDefault() {} })", h.context);
  assert.equal(saved, true);
  assert.equal(h.sessionState.transcripts.length, 2);
  const revised = h.sessionState.transcripts[1];
  assert.equal(revised.transcript_id, "seg_001-r2");
  assert.equal(revised.transcript_revision, 2);
  assert.equal(revised.raw_stt_text, "原始辨識文字", "the original STT text remains immutable");
  assert.equal(revised.segments[0].text, "PM 修訂後文字");
  assert.equal(revised.segments[0].speaker_id, "speaker_2");
  assert.equal(revised.segments[1].text, "第二句原文", "unmodified transcript rows are retained");
  assert.equal(revised.corrections[0].corrected_by, "PM-synthetic");
  assert.equal(h.values.get("transcripts/seg_001.r2.json").transcript_revision, 2);
  assert.equal(h.values.get("handoff/seg_001.r2.json").transcript_revision, 2);
  assert.equal(h.values.get("handoff/seg_001.r2.json").case_revision, 1);
  assert.equal(h.sessionState.queue.segments.seg_001.transcript_revision, 2);
  assert.equal(h.loadCount, 2, "the form loads current FSA state before revision and after save");
  assert.match(h.status.at(-1), /原始 STT 與舊版本未覆寫/);
  assert.equal(h.element("localTranscriptCorrectionForm").style.display, "none");
}

async function testStaleCorrectionRejected() {
  const h = createHarness();
  vm.runInContext("beginLocalTranscriptCorrection('seg_001-t0001')", h.context);
  h.element("localTranscriptCorrectionActor").value = "PM-synthetic";
  h.element("localTranscriptCorrectionText").value = "Should not overwrite";
  h.element("localTranscriptCorrectionSpeaker").value = "speaker_1";
  h.sessionState.transcripts.push({ ...structuredClone(h.original), transcript_id: "seg_001-r2", transcript_revision: 2 });
  const saved = await vm.runInContext("submitLocalTranscriptCorrection({ preventDefault() {} })", h.context);
  assert.equal(saved, false);
  assert.equal(h.values.size, 0, "stale form cannot write transcript or handoff files");
  assert.equal(h.sessionState.queue.segments.seg_001.transcript_revision, 1);
  assert.match(h.status.at(-1), /較新 revision/);
}

async function testCancelDoesNotPersist() {
  const h = createHarness();
  vm.runInContext("beginLocalTranscriptCorrection('seg_001-t0001'); cancelLocalTranscriptCorrection()", h.context);
  assert.equal(h.element("localTranscriptCorrectionForm").style.display, "none");
  assert.equal(h.values.size, 0);
  assert.equal(h.sessionState.transcripts.length, 1);
}

async function testInvalidCorrectionRejected() {
  const h = createHarness();
  vm.runInContext("beginLocalTranscriptCorrection('seg_001-t0001')", h.context);
  h.element("localTranscriptCorrectionActor").value = "PM-synthetic";
  h.element("localTranscriptCorrectionText").value = "Updated text";
  h.element("localTranscriptCorrectionSpeaker").value = "human-name-not-allowed";
  const saved = await vm.runInContext("submitLocalTranscriptCorrection({ preventDefault() {} })", h.context);
  assert.equal(saved, false);
  assert.equal(h.values.size, 0);
  assert.match(h.status.at(-1), /有效的通用講者 ID/);
}

Promise.all([testCorrectionCreatesImmutableRevision(), testStaleCorrectionRejected(), testCancelDoesNotPersist(), testInvalidCorrectionRejected()]).then(() => {
  console.log("PASS: PM transcript correction uses an in-page form, preserves the original STT, and creates revisioned text handoff.");
  console.log("PASS: correction form rejects a stale transcript revision before any immutable writes.");
  console.log("PASS: cancelling transcript correction leaves transcript, handoff, and queue unchanged.");
  console.log("PASS: correction rejects non-generic speaker names and other invalid fields before writing.");
  console.log("LIMIT: fake File System Access handles only; Chrome persistence and model reanalysis remain unverified.");
}).catch(error => { console.error(error); process.exitCode = 1; });
