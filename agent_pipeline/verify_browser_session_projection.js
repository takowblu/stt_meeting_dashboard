"use strict";

const assert = require("node:assert/strict");
const { buildDashboardProjection } = require("../Antigravity_Meetings/browser_session_projection.js");

const baseData = {
  topic_slug: "synthetic-topic", session_id: "session_synthetic", version: 3, pm_state_revision: 0,
  status: "active", archived_at: null,
  live_transcripts: [
    { id: "seg_a-r1-t001", speaker: "old", text: "old revision" },
    { id: "seg_b-r1-t001", speaker: "speaker_02", text: "other segment" }
  ],
  pending_items: [{ id: "LOCAL-ONLY", title: "unsynced local edit" }],
  confirmed_items: [{ id: "LOCAL-CONFIRMED", title: "unsynced local confirmation" }],
  formal_risks: [{ id: "LOCAL-RISK" }], escalations: [{ id: "LOCAL-ESCALATION" }],
  pm_audit_history: [{ action: "local-only" }],
  speakers: [{ id: "speaker_01", name: "unsynced local speaker", locked: true }],
  case_progress_updates: [{ segment_id: "seg_a", output_id: "old-progress" }, { segment_id: "seg_b", output_id: "other-progress" }],
  case_task_closure_updates: [{ segment_id: "seg_a", output_id: "old-closure" }],
  key_summaries: [{ output_id: "seg_a:old:r1", stage: "old" }, { stage: "worker count summary" }]
};
const workerState = {
  topic_slug: "synthetic-topic", session_id: "session_synthetic", version: 4,
  pending_items: [
    { id: "AI-NEW", title: "new Agent item", analysis_source: "agent_session_result" },
    { id: "AI-OLD", title: "superseded Agent item", analysis_source: "agent_session_result" },
    { id: "AI-CLEAN", title: "unmodified superseded item", analysis_source: "agent_session_result" }
  ],
  superseded_agent_candidate_ids: ["AI-OLD", "AI-CLEAN"]
};
const pmState = {
  schema_version: 1, revision: 7, topic_slug: "synthetic-topic", session_id: "session_synthetic",
  status: "active", archived_at: null,
  pending_items: [
    { id: "AI-OLD", title: "PM-edited", pm_changes: [{ field: "title" }] },
    { id: "AI-CLEAN", title: "not edited" },
    { id: "AI-NEW", title: "PM version of new item" }
  ],
  confirmed_items: [{ id: "CONFIRMED", title: "disk confirmed", source_pending_id: "AI-CONFIRMED" }],
  speakers: [{ id: "speaker_01", name: "PM name", locked: true }], locked_speakers: { speaker_01: "PM locked name" }
  // Older identity-valid PM sidecars may omit formal_risks/escalations/audit arrays.
};
const speakersState = {
  topic_slug: "synthetic-topic", speakers: [{ id: "speaker_01", name: "topic name", locked: false }, { id: "speaker_02", name: "topic only", locked: false }]
};
const snapshot = {
  segment_id: "seg_a", transcript_id: "seg_a-r2", transcript_revision: 2, created_at: "2026-12-12T10:00:00.000Z",
  transcripts: [{ id: "seg_a-r2-t001", time: "00:00:03", speaker_id: "speaker_01", text: "latest transcript" }],
  stage_summary: { stage: "latest stage", bullets: ["latest summary"] },
  case_progress: { summary: "latest case progress", bullets: ["latest bullet"] },
  case_task_context: { schema_version: 1, status: "ready", topic_slug: "synthetic-topic", open_tasks: [] },
  case_task_closure_candidates: []
};

const input = {
  baseData: structuredClone(baseData), workerState: structuredClone(workerState), pmState: structuredClone(pmState),
  speakersState: structuredClone(speakersState), snapshot: structuredClone(snapshot),
  topicSlug: "synthetic-topic", sessionId: "session_synthetic", segmentId: "seg_a", transcriptRevision: 2,
  updatedAt: "2026-12-12T10:01:00.000Z"
};
const projection = buildDashboardProjection(input);

assert.equal(projection.version, 4);
assert.equal(projection.pm_state_revision, 7);
assert.equal(projection.pending_items.some(item => item.id === "LOCAL-ONLY"), false, "local-only PM data must not leak into the workspace projection");
assert.equal(projection.confirmed_items.some(item => item.id === "LOCAL-CONFIRMED"), false);
assert.equal(projection.formal_risks.length, 0, "omitted legacy PM arrays normalize to empty instead of retaining stale base data");
assert.equal(projection.escalations.length, 0);
assert.equal(projection.pm_audit_history.length, 0);
assert.equal(projection.pending_items.find(item => item.id === "AI-NEW").title, "PM version of new item");
assert.equal(projection.pending_items.find(item => item.id === "AI-OLD").needs_revision_review, true);
assert.equal(projection.pending_items.some(item => item.id === "AI-CLEAN"), false);
assert.equal(projection.analysis_revision_notices.find(item => item.pending_id === "AI-OLD").pm_edited, true);
assert.equal(projection.analysis_revision_notices.find(item => item.pending_id === "AI-CLEAN").pm_edited, false);
assert.equal(projection.speakers.find(item => item.id === "speaker_01").name, "PM locked name");
assert.equal(projection.speakers.find(item => item.id === "speaker_02").name, "topic only");
assert.equal(projection.live_transcripts.some(item => item.id === "seg_a-r1-t001"), false);
assert.equal(projection.live_transcripts.some(item => item.id === "seg_b-r1-t001"), true);
assert.equal(projection.live_transcripts.find(item => item.id === "seg_a-r2-t001").speaker, "PM locked name");
assert.equal(projection.case_progress_updates.some(item => item.segment_id === "seg_a"), true);
assert.equal(projection.case_progress_updates.find(item => item.segment_id === "seg_a").transcript_revision, 2);
assert.equal(projection.case_progress_updates.some(item => item.segment_id === "seg_b"), true);
assert.equal(projection.case_task_closure_updates.some(item => item.segment_id === "seg_a"), true);
assert.equal(projection.key_summaries.some(item => item.output_id === "seg_a:old:r1"), false);
assert.deepEqual(input.baseData, baseData, "projection generation must not mutate loaded session data");

assert.throws(() => buildDashboardProjection({ ...input, sessionId: "different-session" }), /識別不一致/);
console.log("Browser session projection: PM precedence, revision replacement, legacy normalization, and immutable input cases passed.");
