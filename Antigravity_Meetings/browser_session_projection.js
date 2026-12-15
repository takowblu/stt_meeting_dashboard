(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.BrowserSessionProjection = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function fail(message) { throw new Error(message); }
  function clone(value) { return value === undefined ? undefined : JSON.parse(JSON.stringify(value)); }
  function object(value, label) {
    if (!value || typeof value !== "object" || Array.isArray(value)) fail(`${label} 必須是物件。`);
    return value;
  }
  function array(value, label, optional = false) {
    if (value === undefined && optional) return [];
    if (!Array.isArray(value)) fail(`${label} 必須是陣列。`);
    return value;
  }
  function assertSidecarSnapshotUnchanged(initialSnapshot, latestSnapshot, label) {
    if (JSON.stringify(latestSnapshot) !== JSON.stringify(initialSnapshot)) {
      fail(`${label} 在發布期間已變更；dashboard 未覆寫，journal 保留。`);
    }
  }
  function hasPmEdits(item) {
    return !!item && (
      (Array.isArray(item.pm_changes) && item.pm_changes.length > 0) ||
      (Array.isArray(item.pm_category_history) && item.pm_category_history.length > 0) ||
      (Array.isArray(item.conditions) && item.conditions.length > 0) ||
      !!item.conditional_resolution || Object.prototype.hasOwnProperty.call(item, "pm_review_status")
    );
  }

  function buildDashboardProjection(input) {
    object(input, "projection input");
    const { baseData, workerState, pmState, speakersState, snapshot } = input;
    const { topicSlug, sessionId } = input;
    object(baseData, "base dashboard data");
    object(workerState, "worker state");
    object(pmState, "PM state");
    object(snapshot, "analysis snapshot");
    if (baseData.topic_slug !== topicSlug || baseData.session_id !== sessionId ||
        workerState.topic_slug !== topicSlug || workerState.session_id !== sessionId ||
        pmState.topic_slug !== topicSlug || pmState.session_id !== sessionId ||
        snapshot.segment_id !== input.segmentId || snapshot.transcript_revision !== input.transcriptRevision) {
      fail("projection 的工作區、場次或分析 revision 識別不一致。");
    }

    const pmPending = array(pmState.pending_items, "pm_state.pending_items");
    const pmConfirmed = array(pmState.confirmed_items, "pm_state.confirmed_items");
    const pmSpeakers = array(pmState.speakers, "pm_state.speakers");
    const workerPending = array(workerState.pending_items, "session_state.pending_items", true);
    const workerConfirmed = array(workerState.confirmed_items, "session_state.confirmed_items", true);
    const formalRisks = array(pmState.formal_risks, "pm_state.formal_risks", true);
    const escalations = array(pmState.escalations, "pm_state.escalations", true);
    const auditHistory = array(pmState.pm_audit_history, "pm_state.pm_audit_history", true);
    const topicSpeakers = speakersState ? array(speakersState.speakers, "speakers_directory.speakers") : [];

    const projection = clone(baseData);
    projection.version = Number(workerState.version) || Number(baseData.version) || 1;
    projection.pm_state_revision = Number(pmState.revision) || 0;
    projection.session_id = sessionId;
    projection.topic_slug = topicSlug;
    projection.status = pmState.status || workerState.status || "active";
    projection.archived_at = pmState.archived_at ?? null;

    const confirmedById = new Map();
    for (const item of workerConfirmed) if (item && typeof item.id === "string") confirmedById.set(item.id, item);
    for (const item of pmConfirmed) if (item && typeof item.id === "string") confirmedById.set(item.id, item);
    projection.confirmed_items = [...confirmedById.values()].map(clone);

    const pendingById = new Map();
    for (const item of workerPending) if (item && typeof item.id === "string") pendingById.set(item.id, item);
    for (const item of pmPending) if (item && typeof item.id === "string") pendingById.set(item.id, item);
    const resolvedPendingIds = new Set(projection.confirmed_items.map(item => item.source_pending_id).filter(Boolean));
    const riskResolvedPendingIds = new Set(formalRisks.map(item => item?.source_pending_id).filter(Boolean));
    const supersededIds = new Set(array(workerState.superseded_agent_candidate_ids, "session_state.superseded_agent_candidate_ids", true));
    projection.pending_items = [...pendingById.values()].filter(item =>
      !resolvedPendingIds.has(item.id) && !riskResolvedPendingIds.has(item.id) && !supersededIds.has(item.id)
    ).map(clone);

    const pmPendingById = new Map(pmPending.filter(item => item && typeof item.id === "string").map(item => [item.id, item]));
    const notices = [];
    for (const pendingId of supersededIds) {
      const pmItem = pmPendingById.get(pendingId);
      const edited = hasPmEdits(pmItem);
      if (edited && !resolvedPendingIds.has(pendingId) && !riskResolvedPendingIds.has(pendingId)) {
        const preserved = clone(pmItem);
        preserved.needs_revision_review = true;
        if (!projection.pending_items.some(item => item.id === pendingId)) projection.pending_items.push(preserved);
      }
      for (const confirmed of projection.confirmed_items) {
        if (confirmed.source_pending_id === pendingId) confirmed.needs_revision_review = true;
      }
      notices.push({
        pending_id: String(pendingId), pm_edited: edited,
        decision_status: resolvedPendingIds.has(pendingId) ? "confirmed" : "superseded"
      });
    }
    projection.analysis_revision_notices = notices;

    const speakersById = new Map();
    for (const speaker of topicSpeakers) if (speaker && typeof speaker.id === "string") speakersById.set(speaker.id, clone(speaker));
    for (const speaker of pmSpeakers) {
      if (speaker && typeof speaker.id === "string") speakersById.set(speaker.id, { ...speakersById.get(speaker.id), ...clone(speaker) });
    }
    const lockedSpeakers = pmState.locked_speakers && typeof pmState.locked_speakers === "object" && !Array.isArray(pmState.locked_speakers)
      ? pmState.locked_speakers : {};
    for (const [id, name] of Object.entries(lockedSpeakers)) {
      if (typeof name !== "string" || !name) continue;
      const speaker = speakersById.get(id);
      if (speaker) { speaker.name = name; speaker.locked = true; }
    }
    projection.speakers = [...speakersById.values()];
    const lockedNames = new Map(projection.speakers.filter(item => item.locked && item.id && item.name).map(item => [item.id, item.name]));
    const segmentPrefix = `${input.segmentId}-r`;
    projection.live_transcripts = array(baseData.live_transcripts, "base dashboard live_transcripts", true)
      .filter(row => !String(row.id || "").startsWith(segmentPrefix)).map(row => {
        const copy = clone(row);
        if (copy.speaker_id) {
          copy.speaker = lockedNames.get(copy.speaker_id) ||
            (copy.speaker_id === "unknown" ? "未知講者" : copy.speaker_id === "overlap" ? "重疊發言" : copy.speaker_id);
        }
        return copy;
      });
    projection.live_transcripts.push(...array(snapshot.transcripts, "snapshot.transcripts").map(row => ({
      id: row.id,
      time: row.time,
      speaker_id: row.speaker_id,
      speaker: lockedNames.get(row.speaker_id) || (row.speaker_id === "unknown" ? "未知講者" : row.speaker_id === "overlap" ? "重疊發言" : row.speaker_id),
      text: row.text,
      tags: ["Agent 分析", `${input.segmentId} r${input.transcriptRevision}`]
    })));

    const outputId = `${input.segmentId}:${snapshot.transcript_id}:r${input.transcriptRevision}`;
    projection.case_progress_updates = array(baseData.case_progress_updates, "base case_progress_updates", true)
      .filter(item => item.segment_id !== input.segmentId).map(clone);
    projection.case_progress_updates.push({
      output_id: outputId, session_id: sessionId, segment_id: input.segmentId,
      transcript_id: snapshot.transcript_id, transcript_revision: input.transcriptRevision,
      summary: snapshot.case_progress.summary, bullets: clone(snapshot.case_progress.bullets),
      generated_at: snapshot.created_at
    });
    projection.case_task_closure_updates = array(baseData.case_task_closure_updates, "base case_task_closure_updates", true)
      .filter(item => item.segment_id !== input.segmentId).map(clone);
    if (snapshot.case_task_context) projection.case_task_closure_updates.push({
      output_id: outputId, session_id: sessionId, segment_id: input.segmentId,
      transcript_id: snapshot.transcript_id, transcript_revision: input.transcriptRevision,
      case_task_context: clone(snapshot.case_task_context),
      candidates: clone(snapshot.case_task_closure_candidates || []), generated_at: snapshot.created_at
    });
    projection.key_summaries = array(baseData.key_summaries, "base key_summaries", true)
      .filter(item => !String(item.output_id || "").startsWith(`${input.segmentId}:`)).map(clone);
    projection.key_summaries.push({
      output_id: outputId, stage: snapshot.stage_summary.stage,
      time: new Date(snapshot.created_at).toLocaleTimeString().slice(0, 5),
      bullets: clone(snapshot.stage_summary.bullets)
    });

    // PM-owned fields come only from the validated workspace sidecar. Local-only edits in baseData never reach this projection.
    projection.formal_risks = clone(formalRisks);
    projection.escalations = clone(escalations);
    projection.pm_audit_history = clone(auditHistory);
    projection.updated_at = input.updatedAt || new Date().toISOString();
    return projection;
  }

  return { assertSidecarSnapshotUnchanged, buildDashboardProjection };
});
