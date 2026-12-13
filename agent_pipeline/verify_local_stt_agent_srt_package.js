const assert = require("node:assert/strict");
const { buildAgentSrtPackage, parseSrt } = require("../Antigravity_Meetings/local_stt_agent_srt_package.js");

const sourceAudio = {
  schema_version: 1,
  segment_id: "seg_001",
  file_name: "seg_001.webm",
  source_file_name: "meeting-a.m4a",
  source_sha256: "b".repeat(64),
  source_start_ms: 1000,
  source_end_ms: 9000,
  source_duration_ms: 12000
};
const transcript = {
  schema_version: 1,
  segment_id: "seg_001",
  transcript_id: "seg_001-r1",
  transcript_revision: 1,
  audio_sha256: "a".repeat(64),
  runtime_version: "synthetic-runtime-v1",
  model_id: "synthetic-asr",
  model_revision: "asr-revision-1",
  diarization_model_id: "synthetic-diarization",
  diarization_model_revision: "diarization-revision-1",
  device: "webgpu",
  recognition_language: "chinese",
  recognition_timestamp_frame_scale: 0.5,
  timestamp_precision: "word",
  timestamp_review_required: false,
  source_audio: sourceAudio,
  segments: [
    { transcript_id: "seg_001-t001", start_ms: 20, end_ms: 800, speaker_id: "speaker_1", speaker_status: "inferred", text: "Synthetic first line" },
    { transcript_id: "seg_001-t002", start_ms: 850, end_ms: 1500, speaker_id: "unknown", speaker_status: "unknown", text: "Synthetic second line" }
  ]
};

const derived = buildAgentSrtPackage({
  project_id: "project-a", meeting_id: "meeting-a", recording_id: "recording-a", transcript, prompt_version: "prompt-v1"
});
assert.equal(derived.schema_version, 1);
assert.equal(derived.srt_origin, "derived");
assert.equal(derived.time_basis, "recording_local");
assert.equal(derived.prompt_version, "prompt-v1");
assert.equal(derived.model_provenance.model_id, "synthetic-asr");
assert.equal(derived.model_provenance.recognition_timestamp_frame_scale, 0.5, "export package preserves timestamp alignment provenance");
assert.match(derived.srt_text, /00:00:01,020 --> 00:00:01,800/);
assert.match(derived.srt_text, /\[speaker_1\] Synthetic first line/);
assert.deepEqual(derived.cue_map, [
  { cue_number: 1, transcript_row_ids: ["seg_001-t001"], start_ms: 1020, end_ms: 1800, speaker_id: "speaker_1", speaker_status: "inferred", timestamp_precision: "word", timestamp_review_required: false },
  { cue_number: 2, transcript_row_ids: ["seg_001-t002"], start_ms: 1850, end_ms: 2500, speaker_id: "unknown", speaker_status: "unknown", timestamp_precision: "word", timestamp_review_required: false }
]);

const nativeSrt = "1\r\n00:00:01,020 --> 00:00:01,800\r\nSynthetic first line\r\n\r\n2\r\n00:00:01,850 --> 00:00:02,500\r\nSynthetic second line\r\n";
const native = buildAgentSrtPackage({
  project_id: "project-a", meeting_id: "meeting-a", recording_id: "recording-a", transcript, native_srt: nativeSrt
});
assert.equal(native.srt_origin, "native");
assert.equal(native.srt_text, nativeSrt, "native SRT bytes-as-text must pass through unchanged");
assert.deepEqual(native.cue_map.map(cue => cue.transcript_row_ids), [["seg_001-t001"], ["seg_001-t002"]]);
assert.deepEqual(parseSrt(nativeSrt).map(cue => cue.cue_number), [1, 2]);

assert.throws(() => buildAgentSrtPackage({ project_id: "p", meeting_id: "m", recording_id: "r", transcript: {
  ...transcript, segments: [{ ...transcript.segments[0], end_ms: transcript.segments[0].start_ms }]
} }), /時間範圍無效/);
assert.throws(() => buildAgentSrtPackage({ project_id: "p", meeting_id: "m", recording_id: "r", transcript: {
  ...transcript, segments: [{ ...transcript.segments[0], transcript_id: "" }]
} }), /transcript row 1 ID/);
assert.throws(() => buildAgentSrtPackage({ project_id: "p", meeting_id: "m", recording_id: "r", transcript: {
  ...transcript, recognition_timestamp_frame_scale: 0
} }), /recognition_timestamp_frame_scale/);
assert.throws(() => buildAgentSrtPackage({ project_id: "p", meeting_id: "m", recording_id: "r", transcript, native_srt: nativeSrt.replace("Synthetic first line", "Changed text") }), /不一致/);
assert.throws(() => buildAgentSrtPackage({ project_id: "p", meeting_id: "m", recording_id: "r", transcript, native_srt: "1\n00:00:00,000 --> 00:00:00,000\ninvalid\n" }), /時間或文字無效/);

const noSidecar = buildAgentSrtPackage({
  project_id: "project-a", meeting_id: "meeting-a", recording_id: "recording-b",
  transcript: { ...transcript, source_audio: null, audio_sha256: "c".repeat(64) }
});
assert.equal(noSidecar.time_basis, "segment_local", "missing source offset must not be fabricated");
assert.match(noSidecar.srt_text, /00:00:00,020 --> 00:00:00,800/);

const anotherRecordingTranscript = {
  ...transcript,
  segment_id: "seg_002",
  transcript_id: "seg_002-r1",
  audio_sha256: "d".repeat(64),
  source_audio: { ...sourceAudio, segment_id: "seg_002", file_name: "seg_002.webm", source_file_name: "meeting-b.m4a", source_sha256: "e".repeat(64), source_start_ms: 0 },
  segments: [{ ...transcript.segments[0], transcript_id: "seg_002-t001", text: "Other recording line" }]
};
const secondRecording = buildAgentSrtPackage({
  project_id: "project-a", meeting_id: "meeting-a", recording_id: "recording-b", transcript: anotherRecordingTranscript
});
assert.notEqual(derived.recording_id, secondRecording.recording_id);
assert.deepEqual(secondRecording.cue_map, [{ cue_number: 1, transcript_row_ids: ["seg_002-t001"], start_ms: 20, end_ms: 800, speaker_id: "speaker_1", speaker_status: "inferred", timestamp_precision: "word", timestamp_review_required: false }]);
assert.ok(!secondRecording.cue_map.some(cue => cue.transcript_row_ids.includes("seg_001-t001")), "recording manifests must not cross-link transcript rows");

console.log("local STT Agent SRT package synthetic verification passed");
