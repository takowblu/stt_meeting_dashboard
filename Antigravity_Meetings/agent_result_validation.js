(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.AgentResultValidation = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const HASH_RE = /^[0-9a-f]{64}$/;

  function fail(message) { throw new Error(message); }
  function object(value, label) {
    if (value === null || typeof value !== "object" || Array.isArray(value)) fail(`${label} must be an object.`);
    return value;
  }
  function nonEmpty(value, label) {
    if (typeof value !== "string" || !value.trim()) fail(`${label} must be a non-empty string.`);
    return value;
  }
  function integer(value, label) {
    if (!Number.isSafeInteger(value)) fail(`${label} must be a safe integer.`);
    return value;
  }
  function array(value, label) {
    if (!Array.isArray(value)) fail(`${label} must be an array.`);
    return value;
  }
  function jsonCopy(value) {
    return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  }
  function sourceTime(milliseconds) {
    const seconds = Math.floor(milliseconds / 1000);
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remainingSeconds = seconds % 60;
    return [hours, minutes, remainingSeconds].map((n) => String(n).padStart(2, "0")).join(":");
  }
  function sameSourceAudio(actual, expected, segmentId, label) {
    if (!expected) {
      if (actual !== null && actual !== undefined) fail(`${label} claims an unvalidated source manifest.`);
      return;
    }
    object(expected, "validated source sidecar");
    const start = integer(expected.source_start_ms, "source sidecar source_start_ms");
    const end = integer(expected.source_end_ms, "source sidecar source_end_ms");
    if (start < 0 || end <= start) fail("validated source sidecar range is invalid.");
    nonEmpty(expected.file_name, "source sidecar file_name");
    nonEmpty(expected.source_file_name, "source sidecar source_file_name");
    if (typeof expected.source_sha256 !== "string" || !HASH_RE.test(expected.source_sha256)) fail("source sidecar source_sha256 is invalid.");
    integer(expected.source_duration_ms, "source sidecar source_duration_ms");
    if (expected.source_duration_ms <= 0) fail("source sidecar source_duration_ms is invalid.");
    object(actual, `${label} source_audio`);
    const fields = ["file_name", "source_file_name", "source_sha256", "source_start_ms", "source_end_ms", "source_duration_ms"];
    if (actual.schema_version !== 1 || actual.segment_id !== segmentId || fields.some((key) => actual[key] !== expected[key])) {
      fail(`${label} source manifest does not match the validated sidecar.`);
    }
    if (expected.segment_id !== undefined && expected.segment_id !== segmentId) fail("validated source sidecar segment_id does not match.");
    if (expected.schema_version !== undefined && expected.schema_version !== 1) fail("validated source sidecar schema_version is invalid.");
  }

  /** Purely validates caller-provided JSON and returns a normalized snapshot; performs no I/O or writes. */
  function validateAgentResult(input) {
    object(input, "validation input");
    const { result, segmentId, sessionId, topicSlug, audioSha256, sourceAudio, handoff } = input;
    object(result, "Agent result");
    nonEmpty(segmentId, "segmentId");
    nonEmpty(sessionId, "sessionId");
    if (typeof audioSha256 !== "string" || !HASH_RE.test(audioSha256)) fail("caller-provided audio SHA-256 is invalid.");
    if (result.schema_version !== 1 || result.adapter !== "agent-session-result" || result.segment_id !== segmentId) {
      fail("Agent result schema, adapter, or segment ID is invalid.");
    }
    if (result.audio_sha256 !== audioSha256) fail("Agent result audio SHA-256 does not match the supplied audio hash.");

    object(handoff, "current transcript handoff");
    if (handoff.schema_version !== 1 || handoff.adapter !== "local-stt-transcript" || handoff.segment_id !== segmentId || handoff.audio_sha256 !== audioSha256) {
      fail("current transcript handoff schema, adapter, segment ID, or audio SHA-256 is invalid.");
    }
    if (typeof handoff.instruction !== "string" || !/text only|逐字稿文字/i.test(handoff.instruction)) {
      fail("current transcript handoff must include a text-only instruction.");
    }
    const transcriptRevision = integer(handoff.transcript_revision, "handoff transcript_revision");
    if (transcriptRevision < 1 || !nonEmpty(handoff.transcript_id, "handoff transcript_id")) fail("current transcript handoff identity is invalid.");
    if (result.transcript_id !== handoff.transcript_id || result.transcript_revision !== transcriptRevision) {
      fail("Agent result transcript ID/revision is stale or does not match the current handoff.");
    }
    sameSourceAudio(handoff.source_audio, sourceAudio, segmentId, "transcript handoff");
    sameSourceAudio(result.source_audio, sourceAudio, segmentId, "Agent result");

    const sourceStart = sourceAudio ? integer(sourceAudio.source_start_ms, "source sidecar source_start_ms") : 0;
    const segmentDuration = sourceAudio ? sourceAudio.source_end_ms - sourceStart : Number.MAX_SAFE_INTEGER;
    const handedRows = array(handoff.transcript_text, "handoff transcript_text");
    const transcripts = array(result.transcripts, "Agent result transcripts");
    if (!handedRows.length || transcripts.length !== handedRows.length) fail("Agent result transcript rows do not match the current handoff.");
    const transcriptById = new Map();
    for (const row of transcripts) {
      object(row, "Agent transcript row");
      const id = nonEmpty(row.id, "transcript id");
      const speakerId = nonEmpty(row.speaker_id, `transcript ${id} speaker_id`);
      if (row.speaker !== speakerId) fail(`transcript ${id} speaker must equal its generic speaker_id.`);
      nonEmpty(row.text, `transcript ${id} text`);
      const start = integer(row.start_ms, `transcript ${id} start_ms`);
      const end = integer(row.end_ms, `transcript ${id} end_ms`);
      if (start < 0 || end <= start || end > segmentDuration) fail(`transcript ${id} time range is outside its source segment.`);
      if (row.time !== sourceTime(sourceStart + start)) fail(`transcript ${id} source time does not match its segment-local start_ms.`);
      if (transcriptById.has(id)) fail(`duplicate transcript id: ${id}`);
      transcriptById.set(id, row);
    }
    const handedIds = new Set();
    for (const handed of handedRows) {
      object(handed, "handoff transcript row");
      const id = nonEmpty(handed.transcript_id, "handoff transcript_id");
      if (handedIds.has(id)) fail(`duplicate handoff transcript id: ${id}`);
      handedIds.add(id);
      const row = transcriptById.get(id);
      const offset = sourceAudio ? sourceStart : 0;
      if (!row || row.start_ms !== handed.start_ms || row.end_ms !== handed.end_ms || row.speaker_id !== handed.speaker_id || row.speaker !== handed.speaker_id || row.text !== handed.text || row.time !== sourceTime(offset + handed.start_ms)) {
        fail(`Agent result altered local STT transcript row ${id}.`);
      }
    }

    const stageSummary = object(result.stage_summary, "stage_summary");
    nonEmpty(stageSummary.stage, "stage_summary.stage");
    for (const bullet of array(stageSummary.bullets, "stage_summary.bullets")) {
      if (typeof bullet !== "string") fail("stage_summary.bullets must contain only strings.");
    }
    const caseProgress = object(result.case_progress, "case_progress");
    const progressSummary = nonEmpty(caseProgress.summary, "case_progress.summary");
    const progressBullets = array(caseProgress.bullets, "case_progress.bullets");
    if (progressSummary !== progressSummary.trim() || progressSummary.length > 2000 || progressBullets.length < 1 || progressBullets.length > 20) fail("case_progress exceeds the supported size or is incomplete.");
    for (const bullet of progressBullets) {
      if (typeof bullet !== "string" || !bullet.trim() || bullet.length > 1000) fail("case_progress bullets must be non-empty strings up to 1000 characters.");
    }

    const actions = array(result.extracted_actions, "extracted_actions");
    const actionIds = new Set();
    for (const action of actions) {
      object(action, "pending action");
      if (action.type !== "PENDING") fail("Agent result may contain only PENDING actions.");
      for (const field of ["id_hint", "title", "prompt", "source_transcript_id", "source_quote"]) nonEmpty(action[field], `pending action ${field}`);
      const id = action.id_hint;
      if (actionIds.has(id)) fail(`duplicate action id_hint: ${id}`);
      actionIds.add(id);
      const row = transcriptById.get(action.source_transcript_id);
      if (!row || action.source_time !== row.time || action.source_speaker_id !== row.speaker_id || !row.text.includes(action.source_quote)) {
        fail(`pending action citation does not resolve to its transcript: ${id}`);
      }
    }

    let caseTaskContext = handoff.case_task_context ?? null;
    const openTaskIds = new Set();
    if (caseTaskContext !== null) {
      object(caseTaskContext, "handoff case_task_context");
      if (caseTaskContext.schema_version !== 1 || caseTaskContext.status !== "ready" || (topicSlug && caseTaskContext.topic_slug !== topicSlug)) fail("transcript handoff case_task_context is invalid.");
      for (const task of array(caseTaskContext.open_tasks, "case_task_context.open_tasks")) {
        object(task, "open task");
        const taskId = nonEmpty(task.task_id, "open task task_id");
        nonEmpty(task.title, `open task ${taskId} title`);
        openTaskIds.add(taskId);
      }
    }
    const rawCandidates = result.case_task_closure_candidates === undefined ? [] : array(result.case_task_closure_candidates, "case_task_closure_candidates");
    const closureIds = new Set();
    const closureCandidates = rawCandidates.map((candidate) => {
      object(candidate, "case-task closure candidate");
      const taskId = nonEmpty(candidate.task_id, "closure candidate task_id");
      const rationale = nonEmpty(candidate.rationale, `closure candidate ${taskId} rationale`);
      const ref = candidate.source_ref && typeof candidate.source_ref === "object" ? candidate.source_ref : null;
      const transcriptId = nonEmpty(ref ? ref.transcript_id : candidate.source_transcript_id, `closure candidate ${taskId} transcript_id`);
      const quote = nonEmpty(ref ? ref.quote : candidate.source_quote, `closure candidate ${taskId} quote`);
      const row = transcriptById.get(transcriptId);
      if (!caseTaskContext || !openTaskIds.has(taskId) || closureIds.has(taskId) || rationale.length > 2000 || quote.length > 1000 || !row || !row.text.includes(quote)) {
        fail(`case-task closure candidate is invalid or lacks exact open-task transcript evidence: ${taskId}`);
      }
      closureIds.add(taskId);
      return {
        task_id: taskId,
        suggestion_id: `${segmentId}:${transcriptId}:r${transcriptRevision}`,
        rationale,
        source_ref: {
          session_id: sessionId,
          segment_id: segmentId,
          transcript_id: transcriptId,
          transcript_revision: transcriptRevision,
          case_state_revision: integer(caseTaskContext.case_state_revision, "case_task_context.case_state_revision"),
          start_ms: row.start_ms,
          end_ms: row.end_ms,
          quote
        }
      };
    });

    return {
      analysis_source: "agent_session_result",
      analysis_schema_version: 1,
      result_file_name: input.resultFileName || `${segmentId}.json`,
      audio_sha256: audioSha256,
      transcript_id: handoff.transcript_id,
      transcript_revision: transcriptRevision,
      transcripts: jsonCopy(transcripts),
      stage_summary: jsonCopy(stageSummary),
      case_progress: jsonCopy(caseProgress),
      extracted_actions: jsonCopy(actions),
      case_task_context: jsonCopy(caseTaskContext),
      case_task_closure_candidates: jsonCopy(closureCandidates)
    };
  }

  return { validateAgentResult, sourceTime };
});
