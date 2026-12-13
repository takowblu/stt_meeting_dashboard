"use strict";

const assert = require("node:assert/strict");
const { validateAgentResult } = require("../Antigravity_Meetings/agent_result_validation.js");

const audioHash = "a".repeat(64);
const sourceHash = "b".repeat(64);
const sourceAudio = {
  schema_version: 1, segment_id: "seg_synthetic", file_name: "seg_synthetic.webm",
  source_file_name: "synthetic.m4a", source_sha256: sourceHash,
  source_start_ms: 60000, source_end_ms: 120000, source_duration_ms: 60000
};
const handoff = {
  schema_version: 1, adapter: "local-stt-transcript", segment_id: "seg_synthetic", audio_sha256: audioHash,
  transcript_id: "seg_synthetic-r2", transcript_revision: 2, source_audio: structuredClone(sourceAudio),
  transcript_text: [{ transcript_id: "t001", start_ms: 5000, end_ms: 9000, speaker_id: "unknown", text: "Synthetic transcript citation." }],
  case_task_context: {
    schema_version: 1, status: "ready", topic_slug: "synthetic-topic", case_state_revision: 4,
    open_tasks: [{ task_id: "task_synthetic", title: "Synthetic open task" }]
  },
  instruction: "Analyze transcript text only. Do not request, locate, or transmit audio bytes."
};
const result = {
  schema_version: 1, adapter: "agent-session-result", segment_id: "seg_synthetic", audio_sha256: audioHash,
  transcript_id: "seg_synthetic-r2", transcript_revision: 2, source_audio: structuredClone(sourceAudio),
  transcripts: [{ id: "t001", time: "00:01:05", start_ms: 5000, end_ms: 9000, speaker_id: "unknown", speaker: "unknown", text: "Synthetic transcript citation." }],
  stage_summary: { stage: "Synthetic review", bullets: ["Synthetic stage detail"] },
  case_progress: { summary: "Synthetic case progress.", bullets: ["Synthetic progress detail"] },
  extracted_actions: [{ type: "PENDING", id_hint: "PEND_SYNTHETIC", title: "Synthetic action", prompt: "Synthetic clarification prompt.", source_transcript_id: "t001", source_time: "00:01:05", source_speaker_id: "unknown", source_quote: "transcript citation" }],
  case_task_closure_candidates: [{ task_id: "task_synthetic", rationale: "Synthetic completion evidence.", source_transcript_id: "t001", source_quote: "Synthetic transcript citation." }]
};

function input(overrides = {}) {
  return {
    result: structuredClone(result), segmentId: "seg_synthetic", sessionId: "session_synthetic",
    topicSlug: "synthetic-topic", audioSha256: audioHash, sourceAudio: structuredClone(sourceAudio),
    handoff: structuredClone(handoff), resultFileName: "seg_synthetic.r2.json", ...overrides
  };
}
function rejects(label, mutate, overrides = {}) {
  const value = input(overrides);
  if (mutate) mutate(value);
  assert.throws(() => validateAgentResult(value), Error, label);
}
function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

const accepted = validateAgentResult(input());
assert.equal(accepted.analysis_source, "agent_session_result");
assert.equal(accepted.result_file_name, "seg_synthetic.r2.json");
assert.equal(accepted.case_task_closure_candidates[0].suggestion_id, "seg_synthetic:t001:r2");
assert.equal(accepted.case_task_closure_candidates[0].source_ref.case_state_revision, 4);
assert.equal(accepted.case_task_closure_candidates[0].source_ref.start_ms, 5000);
validateAgentResult(deepFreeze(input())); // The validator must not mutate its input.

const sourceRefInput = input();
const sourceRefCandidate = sourceRefInput.result.case_task_closure_candidates[0];
sourceRefCandidate.source_ref = {
  transcript_id: sourceRefCandidate.source_transcript_id,
  quote: sourceRefCandidate.source_quote
};
delete sourceRefCandidate.source_transcript_id;
delete sourceRefCandidate.source_quote;
const sourceRefAccepted = validateAgentResult(sourceRefInput);
assert.equal(sourceRefAccepted.case_task_closure_candidates[0].source_ref.transcript_id, "t001");
assert.equal(sourceRefAccepted.case_task_closure_candidates[0].source_ref.quote, "Synthetic transcript citation.");

rejects("result schema version", (v) => { v.result.schema_version = 2; });
rejects("result adapter", (v) => { v.result.adapter = "other"; });
rejects("result segment", (v) => { v.result.segment_id = "other"; });
rejects("caller SHA format", null, { audioSha256: "bad" });
rejects("result SHA mismatch", (v) => { v.result.audio_sha256 = "c".repeat(64); });
rejects("handoff required", null, { handoff: null });
rejects("handoff schema/adapter", (v) => { v.handoff.adapter = "other"; });
rejects("handoff segment", (v) => { v.handoff.segment_id = "other"; });
rejects("handoff SHA", (v) => { v.handoff.audio_sha256 = "c".repeat(64); });
rejects("handoff text-only instruction", (v) => { v.handoff.instruction = "Analyze the recording."; });
rejects("stale transcript revision", (v) => { v.result.transcript_revision = 1; });
rejects("stale transcript ID", (v) => { v.result.transcript_id = "other"; });
rejects("invalid sidecar range", null, { sourceAudio: { ...sourceAudio, source_end_ms: 60000 } });
rejects("result source sidecar mismatch", (v) => { v.result.source_audio.source_file_name = "other.m4a"; });
rejects("handoff source sidecar mismatch", (v) => { v.handoff.source_audio.source_sha256 = "c".repeat(64); });
const unexpectedSourceClaim = input({ sourceAudio: null });
unexpectedSourceClaim.handoff.source_audio = null;
unexpectedSourceClaim.result.transcripts[0].time = "00:00:05";
unexpectedSourceClaim.result.extracted_actions[0].source_time = "00:00:05";
assert.throws(() => validateAgentResult(unexpectedSourceClaim), /unvalidated source manifest/);
rejects("row count mismatch", (v) => { v.result.transcripts = []; });
rejects("transcript ID missing", (v) => { v.result.transcripts[0].id = ""; });
rejects("speaker mapping", (v) => { v.result.transcripts[0].speaker = "Alice"; });
rejects("transcript text missing", (v) => { v.result.transcripts[0].text = " "; });
rejects("negative transcript start", (v) => { v.result.transcripts[0].start_ms = -1; });
rejects("invalid transcript range", (v) => { v.result.transcripts[0].end_ms = 5000; });
rejects("transcript beyond source segment", (v) => { v.result.transcripts[0].end_ms = 60001; });
rejects("wrong source time", (v) => { v.result.transcripts[0].time = "00:00:05"; });
rejects("duplicate transcript IDs", (v) => { v.result.transcripts.push({ ...v.result.transcripts[0] }); v.handoff.transcript_text.push({ ...v.handoff.transcript_text[0] }); });
rejects("altered transcript handoff text", (v) => { v.result.transcripts[0].text = "Changed synthetic words"; });
rejects("altered transcript handoff time", (v) => { v.result.transcripts[0].start_ms = 5001; });
rejects("duplicate handoff IDs", (v) => { v.handoff.transcript_text.push({ ...v.handoff.transcript_text[0] }); v.result.transcripts.push({ ...v.result.transcripts[0], id: "t002" }); });
rejects("stage summary required", (v) => { v.result.stage_summary.stage = ""; });
rejects("stage bullets type", (v) => { v.result.stage_summary.bullets = "not-array"; });
rejects("stage bullets string elements", (v) => { v.result.stage_summary.bullets = [1]; });
rejects("case progress required", (v) => { delete v.result.case_progress; });
rejects("case progress trimmed", (v) => { v.result.case_progress.summary = " padded "; });
rejects("case progress summary bound", (v) => { v.result.case_progress.summary = "x".repeat(2001); });
rejects("case progress bullets required", (v) => { v.result.case_progress.bullets = []; });
rejects("case progress bullet count", (v) => { v.result.case_progress.bullets = Array(21).fill("synthetic"); });
rejects("case progress bullet length", (v) => { v.result.case_progress.bullets = ["x".repeat(1001)]; });
rejects("case progress bullet empty", (v) => { v.result.case_progress.bullets = [" "]; });
rejects("action array required", (v) => { v.result.extracted_actions = null; });
rejects("pending only", (v) => { v.result.extracted_actions[0].type = "CONFIRMED"; });
for (const field of ["id_hint", "title", "prompt", "source_transcript_id", "source_quote"]) {
  rejects(`action required ${field}`, (v) => { v.result.extracted_actions[0][field] = ""; });
}
rejects("duplicate action id", (v) => { v.result.extracted_actions.push({ ...v.result.extracted_actions[0] }); });
rejects("action citation transcript", (v) => { v.result.extracted_actions[0].source_transcript_id = "missing"; });
rejects("action citation time", (v) => { v.result.extracted_actions[0].source_time = "00:01:06"; });
rejects("action citation speaker", (v) => { v.result.extracted_actions[0].source_speaker_id = "speaker_2"; });
rejects("action quote", (v) => { v.result.extracted_actions[0].source_quote = "not in text"; });
rejects("case context schema", (v) => { v.handoff.case_task_context.schema_version = 2; });
rejects("case context status", (v) => { v.handoff.case_task_context.status = "pending"; });
rejects("case context topic", null, { topicSlug: "different-topic" });
rejects("open tasks array", (v) => { v.handoff.case_task_context.open_tasks = {}; });
rejects("open task identity", (v) => { v.handoff.case_task_context.open_tasks[0].task_id = ""; });
rejects("closure candidate task outside open list", (v) => { v.result.case_task_closure_candidates[0].task_id = "other"; });
rejects("duplicate closure task", (v) => { v.result.case_task_closure_candidates.push({ ...v.result.case_task_closure_candidates[0] }); });
rejects("closure rationale bound", (v) => { v.result.case_task_closure_candidates[0].rationale = "x".repeat(2001); });
rejects("closure quote bound", (v) => { v.result.case_task_closure_candidates[0].source_quote = "x".repeat(1001); });
rejects("closure transcript", (v) => { v.result.case_task_closure_candidates[0].source_transcript_id = "missing"; });
rejects("closure quote exact evidence", (v) => { v.result.case_task_closure_candidates[0].source_quote = "fabricated"; });
rejects("closure candidates need task context", (v) => { v.handoff.case_task_context = null; });
rejects("case state revision integer", (v) => { v.handoff.case_task_context.case_state_revision = "4"; });

// Validate the source-free path used for segments without a sidecar; the handoff is still required.
const sourceFree = input({ sourceAudio: null });
sourceFree.handoff.source_audio = null;
sourceFree.result.source_audio = null;
sourceFree.result.transcripts[0].time = "00:00:05";
sourceFree.result.extracted_actions[0].source_time = "00:00:05";
assert.equal(validateAgentResult(sourceFree).transcripts[0].time, "00:00:05");

const detachedInput = input();
const detachedSnapshot = validateAgentResult(detachedInput);
detachedSnapshot.transcripts[0].text = "mutated after validation";
assert.equal(detachedInput.result.transcripts[0].text, "Synthetic transcript citation.", "validated snapshot must be detached from caller input");

console.log("Browser Agent result validator: synthetic positive and negative contract cases passed.");
