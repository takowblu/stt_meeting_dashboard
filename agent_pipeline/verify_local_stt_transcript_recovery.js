const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const recovery = require("../Antigravity_Meetings/local_stt_transcript_recovery.js");

const sourceAudio = {
  schema_version: 1, segment_id: "seg_001", file_name: "seg_001.webm", source_file_name: "full.m4a",
  source_sha256: "b".repeat(64), source_start_ms: 0, source_end_ms: 60000, source_duration_ms: 120000
};
const job = { segment_id: "seg_001", audio_sha256: "a".repeat(64), source_audio: sourceAudio };
const row = { transcript_id: "seg_001-r1-t001", start_ms: 0, end_ms: 800, speaker_id: "unknown", text: "synthetic transcript" };
const transcript = {
  schema_version: 1, segment_id: "seg_001", transcript_id: "seg_001-r1", transcript_revision: 1,
  audio_sha256: job.audio_sha256, source_audio: sourceAudio, created_at: "2026-11-25T00:00:00.000Z",
  recognition_language: "chinese", diarization_status: "unknown", segments: [row]
};
const caseState = { state: { topic_slug: "synthetic-case", revision: 7, case_tasks: [{
  task_id: "task-1", status: "open", agent: { title: "Agent title" },
  pm: { title_override: "PM title", closure_target: "Confirm outcome", completion_conditions: ["Synthetic proof"] }
}] } };

assert.equal(recovery.findRecoverableTranscript([], job), null);
assert.equal(recovery.findRecoverableTranscript([transcript], job), transcript);
assert.throws(() => recovery.findRecoverableTranscript([{ ...transcript, audio_sha256: "c".repeat(64) }], job), /SHA-256/);
assert.throws(() => recovery.findRecoverableTranscript([{ ...transcript, source_audio: { ...sourceAudio, source_start_ms: 1 } }], job), /sidecar/);
const latest = { ...transcript, transcript_id: "seg_001-r2", transcript_revision: 2, segments: [{ ...row, transcript_id: "seg_001-r2-t001" }] };
assert.equal(recovery.findRecoverableTranscript([transcript, latest], job), latest, "recovery must select the newest immutable revision");

const handoff = recovery.buildHandoff(transcript, "synthetic-case", caseState);
assert.deepEqual(handoff.case_task_context.open_tasks, [{
  task_id: "task-1", title: "PM title", closure_target: "Confirm outcome", completion_conditions: ["Synthetic proof"]
}]);
assert.equal(recovery.assertHandoffMatchesTranscript(handoff, transcript, "synthetic-case"), true);
assert.throws(() => recovery.buildHandoff(transcript, "another-case", caseState), /sidecar/);
assert.throws(() => recovery.buildHandoff({
  ...transcript,
  timestamp_review_required: true
}, "synthetic-case", caseState), /尚待 PM 校時/);
assert.throws(() => recovery.buildHandoff({
  ...transcript,
  segments: transcript.segments.map((row, index) => index === 0 ? { ...row, timestamp_review_required: true } : row)
}, "synthetic-case", caseState), /尚待 PM 校時/);
assert.throws(() => recovery.assertHandoffMatchesTranscript({ ...handoff, transcript_revision: 2 }, transcript, "synthetic-case"), /不一致/);
assert.throws(() => recovery.assertHandoffMatchesTranscript({ ...handoff, transcript_text: [{ ...row, text: "tampered" }] }, transcript, "synthetic-case"), /變更逐字稿列/);
assert.throws(() => recovery.assertHandoffMatchesTranscript({ ...handoff, case_task_context: { ...handoff.case_task_context, open_tasks: [{ task_id: "task-1" }] } }, transcript, "synthetic-case"), /案級待辦欄位/);

const dashboard = fs.readFileSync(path.join(__dirname, "..", "Antigravity_Meetings", "dashboard.html"), "utf8");
const recoveryStart = dashboard.indexOf("async function recoverLocalSttTranscriptCommits(");
const recoveryEnd = dashboard.indexOf("\n    function formatTranscriptTime", recoveryStart);
assert.ok(recoveryStart >= 0 && recoveryEnd > recoveryStart, "Dashboard recovery coordinator must be present");
const recoverySource = dashboard.slice(recoveryStart, recoveryEnd) + "\nglobalThis.runRecovery = recoverLocalSttTranscriptCommits;";

function fakeDirectory(initial = {}) {
  const files = new Map(Object.entries(initial).map(([name, value]) => [name, JSON.stringify(value)]));
  return {
    files,
    async getFileHandle(name, options = {}) {
      if (!files.has(name) && !options.create) {
        const error = new Error("Not found"); error.name = "NotFoundError"; throw error;
      }
      if (!files.has(name)) files.set(name, "");
      return { async getFile() { return { async text() { return files.get(name); } }; } };
    }
  };
}

async function runDashboardRecovery({ existingHandoff, alteredTranscript = false } = {}) {
  const savedTranscript = alteredTranscript
    ? { ...transcript, audio_sha256: "c".repeat(64) }
    : transcript;
  const transcripts = [savedTranscript];
  const handoffDirectory = fakeDirectory(existingHandoff ? { "seg_001.r1.json": existingHandoff } : {});
  const queueState = { segments: { seg_001: { ...job, status: "queued", attempts: 1 } } };
  const writes = [];
  const context = {
    window: { LocalSttTranscriptRecovery: recovery },
    caseStateStore: { async load() { return caseState; } },
    getLocalSttSessionState() { return { transcripts }; },
    async writeLocalSttImmutableJson(directory, name, value) {
      if (directory.files.has(name) && directory.files.get(name) !== "") throw new Error(`exists: ${name}`);
      directory.files.set(name, JSON.stringify(value)); writes.push(name);
    },
    async persistLocalSttQueue() {},
    async loadLocalSttState() { throw new Error("must not reload another visible session"); },
    currentTopicSlug: "different-visible-topic", currentSessionId: "different-visible-session"
  };
  vm.runInNewContext(recoverySource, context, { timeout: 1000 });
  const recovered = await context.runRecovery({ rootHandle: {}, topicSlug: "synthetic-case", sessionId: "synthetic-session" }, { handoff: handoffDirectory }, queueState);
  return { recovered, job: queueState.segments.seg_001, handoffDirectory, writes };
}

(async () => {
  const rebuilt = await runDashboardRecovery();
  assert.equal(rebuilt.recovered, 1);
  assert.equal(rebuilt.job.status, "done");
  assert.equal(rebuilt.job.attempts, 1, "recovery must not consume an STT attempt");
  assert.equal(rebuilt.writes.length, 1, "missing handoff should be written once");
  const rebuiltHandoff = JSON.parse(rebuilt.handoffDirectory.files.get("seg_001.r1.json"));
  assert.equal(rebuiltHandoff.case_task_context.open_tasks[0].task_id, "task-1");

  const matching = await runDashboardRecovery({ existingHandoff: handoff });
  assert.equal(matching.recovered, 1);
  assert.equal(matching.job.status, "done");
  assert.equal(matching.writes.length, 0, "valid immutable handoff must not be rewritten");

  const tampered = await runDashboardRecovery({ existingHandoff: { ...handoff, transcript_text: [{ ...row, text: "tampered" }] } });
  assert.equal(tampered.job.status, "failed_pm");
  assert.equal(tampered.job.recovery_error, true);
  assert.equal(tampered.writes.length, 0, "invalid handoff must remain untouched for PM review");

  const wrongSource = await runDashboardRecovery({ alteredTranscript: true });
  assert.equal(wrongSource.job.status, "failed_pm");
  assert.equal(wrongSource.job.recovery_error, true);
  assert.equal(wrongSource.writes.length, 0);
  console.log("PASS: Dashboard recovery coordinator rebuilds missing handoffs, preserves valid immutable files, and flags tampered or mismatched revisions for PM without retrying STT.");
})().catch(error => { console.error(error); process.exitCode = 1; });

console.log("PASS: synthetic transcript revision selection, source checks, handoff reconstruction, and tamper rejection.");
