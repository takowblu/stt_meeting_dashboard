(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.LocalSttAgentSrtPackage = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const SPEAKER_STATUS = new Set(["unknown", "overlap", "inferred", "pm_corrected"]);

  function requiredText(value, name) {
    if (typeof value !== "string" || value.trim().length === 0) throw new Error(`${name} 必須是非空字串`);
    return value.trim();
  }

  function formatSrtTime(milliseconds) {
    if (!Number.isSafeInteger(milliseconds) || milliseconds < 0) throw new Error("SRT 時間必須是非負安全整數毫秒");
    const hours = Math.floor(milliseconds / 3600000);
    const minutes = Math.floor(milliseconds % 3600000 / 60000);
    const seconds = Math.floor(milliseconds % 60000 / 1000);
    const millis = milliseconds % 1000;
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")},${String(millis).padStart(3, "0")}`;
  }

  function parseSrtTime(value) {
    const match = /^(\d{2,}):(\d{2}):(\d{2})[,.](\d{3})$/.exec(value.trim());
    if (!match) throw new Error(`SRT 時間格式無效：${value}`);
    const [, hours, minutes, seconds, millis] = match;
    const h = Number(hours), m = Number(minutes), s = Number(seconds), ms = Number(millis);
    if (m > 59 || s > 59) throw new Error(`SRT 時間欄位超出範圍：${value}`);
    const result = h * 3600000 + m * 60000 + s * 1000 + ms;
    if (!Number.isSafeInteger(result)) throw new Error(`SRT 時間超出安全整數範圍：${value}`);
    return result;
  }

  function parseSrt(text) {
    if (typeof text !== "string" || text.trim().length === 0) throw new Error("原生 SRT 必須是非空文字");
    const blocks = text.replace(/^\uFEFF/, "").trim().split(/\r?\n\s*\r?\n/);
    const cues = blocks.map((block, index) => {
      const lines = block.split(/\r?\n/);
      const cueNumber = Number(lines[0]?.trim());
      const timing = /^(\d{2,}:\d{2}:\d{2}[,.]\d{3})\s+-->\s+(\d{2,}:\d{2}:\d{2}[,.]\d{3})(?:\s+.*)?$/.exec(lines[1]?.trim() || "");
      if (!Number.isSafeInteger(cueNumber) || cueNumber < 1 || !timing || lines.length < 3) {
        throw new Error(`原生 SRT 第 ${index + 1} 個 cue 格式無效`);
      }
      const startMs = parseSrtTime(timing[1]);
      const endMs = parseSrtTime(timing[2]);
      const cueText = lines.slice(2).join("\n").trim();
      if (endMs <= startMs || cueText.length === 0) throw new Error(`原生 SRT cue ${cueNumber} 時間或文字無效`);
      return { cue_number: cueNumber, start_ms: startMs, end_ms: endMs, text: cueText };
    });
    if (new Set(cues.map(cue => cue.cue_number)).size !== cues.length) throw new Error("原生 SRT cue 編號重複");
    return cues;
  }

  function normalizeCueText(text) {
    return text.replace(/\r/g, "").split("\n").map(line => line.trim()).filter(Boolean).join(" ").replace(/\s+/g, " ");
  }

  function splitSpeakerPrefix(text) {
    const match = /^\[([^\]]+)\]\s+([\s\S]+)$/.exec(text.trim());
    return match ? { speakerId: match[1], text: match[2] } : { speakerId: null, text: text.trim() };
  }

  function validateTranscript(transcript) {
    if (!transcript || typeof transcript !== "object" || Array.isArray(transcript) || transcript.schema_version !== 1) {
      throw new Error("canonical transcript schema_version 必須為 1");
    }
    const segmentId = requiredText(transcript.segment_id, "segment_id");
    if (!/^seg_\d+$/i.test(segmentId)) throw new Error("segment_id 格式無效");
    const transcriptId = requiredText(transcript.transcript_id, "transcript_id");
    const revision = transcript.transcript_revision;
    if (!Number.isSafeInteger(revision) || revision < 1 || transcriptId !== `${segmentId}-r${revision}`) {
      throw new Error("canonical transcript ID／revision 不一致");
    }
    if (!/^[a-f0-9]{64}$/.test(String(transcript.audio_sha256 || ""))) throw new Error("audio_sha256 格式無效");
    for (const field of ["runtime_version", "model_id", "model_revision", "diarization_model_id", "diarization_model_revision", "device", "recognition_language"]) {
      requiredText(transcript[field], field);
    }
    if (transcript.recognition_timestamp_frame_scale !== undefined && transcript.recognition_timestamp_frame_scale !== null &&
        (!Number.isFinite(transcript.recognition_timestamp_frame_scale) || transcript.recognition_timestamp_frame_scale <= 0)) {
      throw new Error("recognition_timestamp_frame_scale 必須為正有限數值或 null");
    }
    if (!Array.isArray(transcript.segments) || transcript.segments.length === 0) throw new Error("canonical transcript 必須至少有一列 segments");
    const rowIds = new Set();
    const rows = transcript.segments.map((row, index) => {
      if (!row || typeof row !== "object" || Array.isArray(row)) throw new Error(`transcript row ${index + 1} 格式無效`);
      const rowId = requiredText(row.transcript_id, `transcript row ${index + 1} ID`);
      if (!new RegExp(`^${segmentId}-t\\d+$`).test(rowId)) throw new Error(`transcript row ${rowId} 不屬於 segment ${segmentId}`);
      if (rowIds.has(rowId)) throw new Error(`transcript row ID 重複：${rowId}`);
      rowIds.add(rowId);
      if (!Number.isSafeInteger(row.start_ms) || row.start_ms < 0 || !Number.isSafeInteger(row.end_ms) || row.end_ms <= row.start_ms) {
        throw new Error(`transcript row ${rowId} 時間範圍無效`);
      }
      const speakerId = requiredText(row.speaker_id, `transcript row ${rowId} speaker_id`);
      const speakerStatus = row.speaker_status === undefined ? "unknown" : row.speaker_status;
      if (!SPEAKER_STATUS.has(speakerStatus)) throw new Error(`transcript row ${rowId} speaker_status 無效`);
      const text = requiredText(row.text, `transcript row ${rowId} text`);
      return {
        transcript_id: rowId,
        start_ms: row.start_ms,
        end_ms: row.end_ms,
        speaker_id: speakerId,
        speaker_status: speakerStatus,
        timestamp_precision: row.timestamp_precision || transcript.timestamp_precision || "segment",
        timestamp_review_required: row.timestamp_review_required === true || transcript.timestamp_review_required === true ||
          (!row.timestamp_precision && !transcript.timestamp_precision),
        text
      };
    });
    const source = transcript.source_audio ?? null;
    if (source !== null) {
      if (!source || typeof source !== "object" || Array.isArray(source) || source.schema_version !== 1 || source.segment_id !== segmentId ||
          source.file_name !== `${segmentId}.webm` || typeof source.source_file_name !== "string" || source.source_file_name.trim().length === 0 ||
          !/^[a-f0-9]{64}$/.test(String(source.source_sha256 || "")) ||
          !Number.isSafeInteger(source.source_start_ms) || source.source_start_ms < 0 ||
          !Number.isSafeInteger(source.source_end_ms) || source.source_end_ms <= source.source_start_ms) {
        throw new Error("source_audio sidecar 身分或來源時間範圍無效");
      }
      if (source.source_duration_ms !== null && (!Number.isSafeInteger(source.source_duration_ms) || source.source_duration_ms < source.source_end_ms)) {
        throw new Error("source_audio source_duration_ms 無效");
      }
      const duration = source.source_end_ms - source.source_start_ms;
      if (rows.some(row => row.end_ms > duration || !Number.isSafeInteger(source.source_start_ms + row.end_ms))) {
        throw new Error("transcript row 超出 sidecar 支援的片段範圍");
      }
    }
    return { segment_id: segmentId, transcript_id: transcriptId, revision, audio_sha256: transcript.audio_sha256, rows, source };
  }

  function validateNativeSrt(cues, rows, timeOffsetMs) {
    if (cues.length !== rows.length) throw new Error("原生 SRT cue 數量與 canonical transcript rows 不一致，無法安全建立映射");
    return cues.map((cue, index) => {
      const row = rows[index];
      const body = splitSpeakerPrefix(cue.text);
      if (cue.start_ms !== timeOffsetMs + row.start_ms || cue.end_ms !== timeOffsetMs + row.end_ms ||
          (body.speakerId !== null && body.speakerId !== row.speaker_id) ||
          normalizeCueText(body.text) !== normalizeCueText(row.text)) {
        throw new Error(`原生 SRT cue ${cue.cue_number} 與 canonical transcript row ${row.transcript_id} 不一致`);
      }
      return {
        cue_number: cue.cue_number,
        transcript_row_ids: [row.transcript_id],
        start_ms: cue.start_ms,
        end_ms: cue.end_ms,
        speaker_id: row.speaker_id,
        speaker_status: row.speaker_status,
        timestamp_precision: row.timestamp_precision,
        timestamp_review_required: row.timestamp_review_required
      };
    });
  }

  function buildAgentSrtPackage({ project_id, meeting_id, recording_id, transcript, native_srt = null, prompt_version = null } = {}) {
    const projectId = requiredText(project_id, "project_id");
    const meetingId = requiredText(meeting_id, "meeting_id");
    const recordingId = requiredText(recording_id, "recording_id");
    const source = validateTranscript(transcript);
    const timeOffsetMs = source.source ? source.source.source_start_ms : 0;
    const timeBasis = source.source ? "recording_local" : "segment_local";
    const speakerPrefix = row => `[${row.speaker_id}] `;
    let srtText;
    let cueMap;
    let srtOrigin;
    if (native_srt !== null) {
      if (typeof native_srt !== "string") throw new Error("native_srt 必須為文字或 null");
      const cues = parseSrt(native_srt);
      cueMap = validateNativeSrt(cues, source.rows, timeOffsetMs);
      srtText = native_srt;
      srtOrigin = "native";
    } else {
      cueMap = source.rows.map((row, index) => ({
        cue_number: index + 1,
        transcript_row_ids: [row.transcript_id],
        start_ms: timeOffsetMs + row.start_ms,
        end_ms: timeOffsetMs + row.end_ms,
        speaker_id: row.speaker_id,
        speaker_status: row.speaker_status,
        timestamp_precision: row.timestamp_precision,
        timestamp_review_required: row.timestamp_review_required
      }));
      srtText = source.rows.map((row, index) =>
        `${index + 1}\n${formatSrtTime(timeOffsetMs + row.start_ms)} --> ${formatSrtTime(timeOffsetMs + row.end_ms)}\n${speakerPrefix(row)}${row.text}\n`
      ).join("\n");
      srtOrigin = "derived";
    }
    return {
      schema_version: 1,
      package_id: `${projectId}/${meetingId}/${recordingId}/${source.transcript_id}`,
      prompt_version: prompt_version === null ? null : requiredText(prompt_version, "prompt_version"),
      project_id: projectId,
      meeting_id: meetingId,
      recording_id: recordingId,
      transcript_ref: {
        transcript_id: source.transcript_id,
        transcript_revision: source.revision,
        segment_id: source.segment_id,
        audio_sha256: source.audio_sha256,
        timestamp_precision: transcript.timestamp_precision || source.rows[0].timestamp_precision,
        timestamp_review_required: transcript.timestamp_review_required === true || source.rows.some(row => row.timestamp_review_required)
      },
      source_audio: source.source ? { ...source.source } : null,
      model_provenance: {
        runtime_version: transcript.runtime_version,
        model_id: transcript.model_id,
        model_revision: transcript.model_revision,
        diarization_model_id: transcript.diarization_model_id,
        diarization_model_revision: transcript.diarization_model_revision,
        device: transcript.device,
        recognition_language: transcript.recognition_language,
        recognition_timestamp_frame_scale: transcript.recognition_timestamp_frame_scale ?? null
      },
      time_basis: timeBasis,
      srt_origin: srtOrigin,
      srt_text: srtText,
      cue_map: cueMap
    };
  }

  return { buildAgentSrtPackage, formatSrtTime, parseSrt };
});
