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
for (const id of ["localTranscriptCorrectionForm", "localTranscriptCorrectionActor", "localTranscriptCorrectionOriginalText", "localTranscriptCorrectionText", "localTranscriptCorrectionSpeaker", "localTranscriptCorrectionStartMs", "localTranscriptCorrectionEndMs"]) {
  assert.match(dashboard, new RegExp(`id="${id}"`), `missing transcript correction field ${id}`);
}
assert.match(dashboard, /correction\.addEventListener\("click", \(\) => beginLocalTranscriptCorrection\(t\.id\)\.catch/);

const start = scripts[0].indexOf("    async function beginLocalTranscriptCorrection(");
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
      value: "", textContent: "", disabled: false, hidden: false, style: {}, currentTime: 0,
      played: { length: 0, start() { return 0; }, end() { return 0; } }, focus() {}, pause() {},
      removeAttribute(name) { delete this[name]; },
      reset() { for (const key of ["localTranscriptCorrectionId", "localTranscriptCorrectionActor", "localTranscriptCorrectionOriginalText", "localTranscriptCorrectionText", "localTranscriptCorrectionSpeaker", "localTranscriptCorrectionStartMs", "localTranscriptCorrectionEndMs"]) element(key).value = ""; element("localTranscriptTimestampConfirmed").checked = false; }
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
    async getSessionDirectoryHandle() {
      const inbox = { async getFileHandle() { return { async getFile() { return new Blob(["synthetic audio"]); } }; } };
      const audio = { async getDirectoryHandle() { return inbox; } };
      return { async getDirectoryHandle() { return audio; } };
    },
    async getLocalSttDirectories() { return { transcripts: "transcripts", handoff: "handoff" }; },
    async caseStateStoreLoad() { return { state: { topic_slug: "synthetic-topic", revision: 1, case_tasks: [] } }; },
    caseStateStore: { async load() { return { state: { topic_slug: "synthetic-topic", revision: 1, case_tasks: [] } }; } },
    async writeLocalSttImmutableJson(directory, name, value) { values.set(`${directory}/${name}`, structuredClone(value)); },
    async persistLocalSttQueue() {},
    setLocalSttStatus(message) { status.push(message); },
    URL: { createObjectURL() { return "blob:synthetic-audio"; }, revokeObjectURL() {} },
    window: { LocalSttTranscriptRecovery: { buildHandoff(transcript, topic, caseState) { if (transcript.timestamp_review_required) throw new Error("timestamp review pending"); return { transcript_id: transcript.transcript_id, transcript_revision: transcript.transcript_revision, topic, case_revision: caseState.state.revision }; } } },
    JSON, Date, structuredClone
  });
  vm.runInContext(handlerSource, context);
  return { context, element, root, original, sessionState, values, status, get loadCount() { return loadCount; } };
}

async function testCorrectionCreatesImmutableRevision() {
  const h = createHarness();
  await vm.runInContext("beginLocalTranscriptCorrection('seg_001-t0001')", h.context);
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
  await vm.runInContext("beginLocalTranscriptCorrection('seg_001-t0001')", h.context);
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
  await vm.runInContext("beginLocalTranscriptCorrection('seg_001-t0001'); cancelLocalTranscriptCorrection()", h.context);
  assert.equal(h.element("localTranscriptCorrectionForm").style.display, "none");
  assert.equal(h.values.size, 0);
  assert.equal(h.sessionState.transcripts.length, 1);
}

async function testInvalidCorrectionRejected() {
  const h = createHarness();
  await vm.runInContext("beginLocalTranscriptCorrection('seg_001-t0001')", h.context);
  h.element("localTranscriptCorrectionActor").value = "PM-synthetic";
  h.element("localTranscriptCorrectionText").value = "Updated text";
  h.element("localTranscriptCorrectionSpeaker").value = "human-name-not-allowed";
  const saved = await vm.runInContext("submitLocalTranscriptCorrection({ preventDefault() {} })", h.context);
  assert.equal(saved, false);
  assert.equal(h.values.size, 0);
  assert.match(h.status.at(-1), /有效的通用講者 ID/);
}

async function testCoarseTimestampRowsRequirePmTimingBeforeHandoff() {
  const h = createHarness();
  h.original.audio_duration_ms = 9000;
  h.original.timestamp_review_required = true;
  h.original.timestamp_precision = "segment";
  for (const row of h.original.segments) {
    row.timestamp_precision = "segment";
    row.timestamp_review_required = true;
  }
  await vm.runInContext("beginLocalTranscriptCorrection('seg_001-t0001')", h.context);
  assert.equal(h.element("localTranscriptTimestampCorrection").hidden, false);
  h.element("localTranscriptCorrectionActor").value = "PM-synthetic";
  h.element("localTranscriptCorrectionText").value = "第一句校正";
  h.element("localTranscriptCorrectionSpeaker").value = "speaker_1";
  h.element("localTranscriptCorrectionStartMs").value = "900";
  h.element("localTranscriptCorrectionEndMs").value = "1800";
  h.element("localTranscriptTimestampConfirmed").checked = true;
  assert.equal(await vm.runInContext("submitLocalTranscriptCorrection({ preventDefault() {} })", h.context), false, "the checked box alone cannot clear timestamp review");
  assert.equal(h.values.size, 0);
  h.element("localTranscriptReviewAudio").played = { length: 1, start() { return 0.9; }, end() { return 1.8; } };
  assert.equal(await vm.runInContext("submitLocalTranscriptCorrection({ preventDefault() {} })", h.context), true);
  assert.equal(h.sessionState.queue.segments.seg_001.status, "failed_pm");
  assert.equal(h.values.has("handoff/seg_001.r2.json"), false, "partially reviewed coarse rows cannot be handed to an Agent");

  await vm.runInContext("beginLocalTranscriptCorrection('seg_001-t0002')", h.context);
  h.element("localTranscriptCorrectionActor").value = "PM-synthetic";
  h.element("localTranscriptCorrectionText").value = "第二句校正";
  h.element("localTranscriptCorrectionSpeaker").value = "speaker_2";
  h.element("localTranscriptCorrectionStartMs").value = "2100";
  h.element("localTranscriptCorrectionEndMs").value = "2800";
  h.element("localTranscriptTimestampConfirmed").checked = true;
  h.element("localTranscriptReviewAudio").played = { length: 1, start() { return 2.1; }, end() { return 2.8; } };
  assert.equal(await vm.runInContext("submitLocalTranscriptCorrection({ preventDefault() {} })", h.context), true);
  const revised = h.sessionState.transcripts.at(-1);
  assert.equal(revised.timestamp_review_required, false);
  assert.equal(revised.timestamp_precision, "pm-reviewed");
  assert.equal(revised.segments.every(row => row.timestamp_review_required === false), true);
  assert.equal(h.values.get("handoff/seg_001.r3.json").transcript_revision, 3);
  assert.equal(h.sessionState.queue.segments.seg_001.status, "done");
}

Promise.all([testCorrectionCreatesImmutableRevision(), testStaleCorrectionRejected(), testCancelDoesNotPersist(), testInvalidCorrectionRejected(), testCoarseTimestampRowsRequirePmTimingBeforeHandoff()]).then(() => {
  console.log("PASS: PM transcript correction uses an in-page form, preserves the original STT, and creates revisioned text handoff.");
  console.log("PASS: correction form rejects a stale transcript revision before any immutable writes.");
  console.log("PASS: cancelling transcript correction leaves transcript, handoff, and queue unchanged.");
  console.log("PASS: correction rejects non-generic speaker names and other invalid fields before writing.");
  console.log("PASS: coarse timing rows stay out of Agent handoff until the PM plays each interval, confirms it, and timestamps all rows within the saved audio duration.");
  console.log("LIMIT: fake File System Access handles only; Chrome persistence and model reanalysis remain unverified.");
}).catch(error => { console.error(error); process.exitCode = 1; });
