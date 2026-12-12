(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.LocalSttTranscriptRecovery = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const SOURCE_FIELDS = ["schema_version", "segment_id", "file_name", "source_file_name", "source_sha256", "source_start_ms", "source_end_ms", "source_duration_ms"];

  function sameSourceAudio(left, right) {
    if (left == null || right == null) return left == null && right == null;
    return SOURCE_FIELDS.every(field => String(left[field] ?? "") === String(right[field] ?? ""));
  }

  function findRecoverableTranscript(records, job) {
    const forSegment = (Array.isArray(records) ? records : []).filter(record => record?.segment_id === job?.segment_id);
    if (!forSegment.length) return null;
    const matching = forSegment.filter(record => record.audio_sha256 === job.audio_sha256);
    if (!matching.length) throw new Error("既有逐字稿 revision 的音檔 SHA-256 與佇列不符，拒絕覆寫或重新分析。");
    for (const record of matching) {
      if (!sameSourceAudio(record.source_audio, job.source_audio || null) ||
          !Number.isInteger(record.transcript_revision) || record.transcript_revision < 1 ||
          record.transcript_id !== `${job.segment_id}-r${record.transcript_revision}` ||
          !Array.isArray(record.segments) || record.segments.length === 0) {
        throw new Error("既有逐字稿 revision 不完整或來源 sidecar 不符，拒絕自動恢復。");
      }
    }
    return matching.sort((a, b) => b.transcript_revision - a.transcript_revision)[0];
  }

  function buildHandoff(transcript, topicSlug, caseState) {
    const state = caseState?.state;
    if (!state || state.topic_slug !== topicSlug || !Array.isArray(state.case_tasks)) {
      throw new Error("無法安全恢復 transcript handoff：案級 sidecar 識別或待辦清單無效。");
    }
    return {
      schema_version: 1,
      adapter: "local-stt-transcript",
      segment_id: transcript.segment_id,
      audio_sha256: transcript.audio_sha256,
      source_audio: transcript.source_audio || null,
      transcript_id: transcript.transcript_id,
      transcript_revision: transcript.transcript_revision,
      transcript_text: transcript.segments.map(item => ({ ...item })),
      diarization_status: transcript.diarization_status || "unknown",
      recognition_language: transcript.recognition_language || "chinese",
      recognition_timestamp_frame_scale: Number.isFinite(transcript.recognition_timestamp_frame_scale)
        ? transcript.recognition_timestamp_frame_scale : null,
      created_at: transcript.created_at,
      case_task_context: {
        schema_version: 1,
        status: "ready",
        topic_slug: topicSlug,
        case_state_revision: Number(state.revision) || 0,
        open_tasks: state.case_tasks.filter(task => task.status === "open").map(task => ({
          task_id: task.task_id,
          title: task.pm.title_override || task.agent.title,
          closure_target: task.pm.closure_target || null,
          completion_conditions: [...(task.pm.completion_conditions || [])]
        }))
      },
      instruction: "Analyze transcript text only. Do not request, locate, or transmit audio bytes."
    };
  }

  function assertHandoffMatchesTranscript(handoff, transcript, topicSlug) {
    if (!handoff || handoff.schema_version !== 1 || handoff.adapter !== "local-stt-transcript" ||
        handoff.segment_id !== transcript.segment_id || handoff.audio_sha256 !== transcript.audio_sha256 ||
        handoff.transcript_id !== transcript.transcript_id || handoff.transcript_revision !== transcript.transcript_revision ||
        !sameSourceAudio(handoff.source_audio, transcript.source_audio || null) ||
        (handoff.recognition_timestamp_frame_scale ?? null) !== (transcript.recognition_timestamp_frame_scale ?? null) ||
        !handoff.case_task_context || handoff.case_task_context.status !== "ready" ||
        !Number.isInteger(handoff.case_task_context.case_state_revision) || handoff.case_task_context.case_state_revision < 0 ||
        handoff.case_task_context.topic_slug !== topicSlug || !Array.isArray(handoff.case_task_context.open_tasks) ||
        !String(handoff.instruction || "").includes("transcript text only") ||
        !Array.isArray(handoff.transcript_text) || handoff.transcript_text.length !== transcript.segments.length) {
      throw new Error("既有 transcript handoff 與逐字稿 revision 不一致，拒絕覆寫。");
    }
    for (const task of handoff.case_task_context.open_tasks) {
      if (!task || typeof task.task_id !== "string" || !task.task_id || typeof task.title !== "string" || !task.title ||
          !(task.closure_target == null || typeof task.closure_target === "string") ||
          !Array.isArray(task.completion_conditions) || task.completion_conditions.some(item => typeof item !== "string")) {
        throw new Error("既有 transcript handoff 的案級待辦欄位不完整，拒絕自動恢復。");
      }
    }
    for (let index = 0; index < transcript.segments.length; index++) {
      const source = transcript.segments[index];
      const handed = handoff.transcript_text[index];
      if (!handed || handed.transcript_id !== source.transcript_id || handed.start_ms !== source.start_ms ||
          handed.end_ms !== source.end_ms || handed.speaker_id !== source.speaker_id || handed.text !== source.text) {
        throw new Error("既有 transcript handoff 已變更逐字稿列，拒絕自動恢復。");
      }
    }
    return true;
  }

  return { sameSourceAudio, findRecoverableTranscript, buildHandoff, assertHandoffMatchesTranscript };
});
