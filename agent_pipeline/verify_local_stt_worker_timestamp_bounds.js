#!/usr/bin/env node
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const workerPath = path.resolve(__dirname, "../Antigravity_Meetings/vendor/local_stt_worker.js");
const workerSource = fs.readFileSync(workerPath, "utf8");
const messages = [];
let nextOutput = null;
const outputSequence = [];
const recognitionOptionsSeen = [];
const runtime = {
  env: { backends: { onnx: { wasm: {} } } },
  pipeline: async () => async (_audio, options) => {
    recognitionOptionsSeen.push(options);
    return outputSequence.length ? outputSequence.shift() : nextOutput;
  }
};
const workerSelf = {
  location: { href: "http://localhost/vendor/local_stt_worker.js?diagnostic-device=wasm" },
  navigator: {},
  isSecureContext: false,
  __TRANSFORMERS_RUNTIME: runtime,
  postMessage: message => messages.push(message)
};
const context = {
  self: workerSelf,
  URL,
  Float32Array,
  performance,
  console,
  WhisperPromptSupport: { prepare: () => ({ enabled: false, terms: [], termIds: [], promptTokenCount: 0 }) }
};
vm.runInNewContext(workerSource, context, { filename: workerPath });

async function send(data) {
  messages.length = 0;
  await workerSelf.onmessage({ data });
  return messages.at(-1);
}

function request(type, audioDurationMs = 1000) {
  return {
    type,
    sampleRate: 16000,
    audioDurationMs,
    audio: new Float32Array(Math.round(audioDurationMs * 16)).buffer,
    ...(type === "transcribe_window" ? { recordingId: "synthetic-run", windowSeq: 1 } : { segmentId: "seg_001" })
  };
}

async function main() {
  const ready = await send({ type: "init", streaming: true });
  assert.equal(ready.type, "ready", "mock runtime initializes the real worker handler");

  nextOutput = { text: "valid", chunks: [{ text: "valid", timestamp: [0.1, 0.6] }] };
  const valid = await send(request("transcribe"));
  assert.equal(valid.type, "complete", "in-range word timestamps remain accepted");
  assert.deepEqual(Array.from(valid.segments, row => [row.start_ms, row.end_ms]), [[100, 600]], "valid timestamps retain their original millisecond values");

  nextOutput = { text: "out of range", chunks: [{ text: "out", timestamp: [29.38, 29.98] }] };
  const outOfRange = await send(request("transcribe", 21720));
  assert.equal(outOfRange.type, "error", "standard STT rejects the observed 29.38s row for a 21.72s segment");
  assert.equal(outOfRange.retryable, false, "invalid timestamp output is reported as non-retryable");
  assert.match(outOfRange.message, /超出 21720 ms 音訊範圍/);
  assert.match(outOfRange.message, /\[29\.38, 29\.98\] 秒/, "diagnostics expose numeric bounds without transcript text");

  outputSequence.push(
    { text: "aligned text", chunks: [{ text: "aligned", timestamp: [29.38, 29.98] }] },
    { text: "recoverable full phrase", chunks: [{ text: "recoverable full phrase", timestamp: [0, 0.9] }] }
  );
  const wordAttemptCount = recognitionOptionsSeen.length;
  const segmentFallback = await send(request("transcribe", 1000));
  assert.equal(segmentFallback.type, "complete", "invalid word timestamps retry once with segment timestamps");
  assert.equal(segmentFallback.timestampGranularity, "segment", "fallback output records its coarser timing precision");
  assert.equal(segmentFallback.timestampReviewRequired, true);
  assert.equal(segmentFallback.rawText, "recoverable full phrase", "the segment retry's transcript is retained");
  assert.deepEqual(Array.from(segmentFallback.segments, row => [row.start_ms, row.end_ms, row.text]), [[0, 900, "recoverable full phrase"]]);
  assert.equal(segmentFallback.segments[0].timestamp_precision, "segment");
  assert.equal(segmentFallback.segments[0].timestamp_review_required, true);
  assert.equal(recognitionOptionsSeen[wordAttemptCount].return_timestamps, "word");
  assert.equal(recognitionOptionsSeen[wordAttemptCount + 1].return_timestamps, true);

  nextOutput = { text: "missing timestamp", chunks: [{ text: "missing", timestamp: null }] };
  const malformed = await send(request("transcribe"));
  assert.equal(malformed.type, "error", "a nonempty word without timestamp bounds is rejected");
  assert.equal(malformed.retryable, false);

  nextOutput = { text: "malformed tuple", chunks: [{ text: "malformed", timestamp: [0.1] }] };
  const malformedTuple = await send(request("transcribe"));
  assert.equal(malformedTuple.type, "error", "a timestamp tuple without both numeric endpoints is rejected");
  assert.equal(malformedTuple.retryable, false);

  outputSequence.push(
    { text: "bad word time", chunks: [{ text: "bad", timestamp: [29, 29.98] }] },
    { text: "bad segment time", chunks: [{ text: "bad", timestamp: [0.9, 1.1] }] }
  );
  const invalidSegmentFallback = await send(request("transcribe", 1000));
  assert.equal(invalidSegmentFallback.type, "error", "segment-level fallback still fails closed when its interval exceeds source audio");
  assert.equal(invalidSegmentFallback.retryable, false);
  assert.match(invalidSegmentFallback.message, /片段級時間戳補救也失敗/);

  nextOutput = { text: "zero duration", chunks: [{ text: "zero", timestamp: [0.5, 0.5] }] };
  const zeroLength = await send(request("transcribe"));
  assert.equal(zeroLength.type, "error", "a zero-length word interval is rejected");
  assert.equal(zeroLength.retryable, false);

  nextOutput = { text: "stream out of range", chunks: [{ text: "late", timestamp: [1, 1.2] }] };
  const streamOutOfRange = await send(request("transcribe_window"));
  assert.equal(streamOutOfRange.type, "error", "stream windows reject timestamps outside their own input window");
  assert.equal(streamOutOfRange.streamWindow, true, "stream-window identity is preserved for checkpoint failure handling");
  assert.equal(streamOutOfRange.retryable, false, "invalid streaming timestamps are not retried as transient inference failures");
  const streamRecognitionCount = recognitionOptionsSeen.length;
  const streamFallbackNotAttempted = await send(request("transcribe_window"));
  assert.equal(streamFallbackNotAttempted.type, "error", "stream windows do not degrade word-level rows into coarse phrase rows");
  assert.equal(recognitionOptionsSeen.length, streamRecognitionCount + 1, "stream-window failure does not launch a segment-level fallback inference");

  console.log("PASS: whole-segment coarse timestamp fallback is flagged for review; malformed fallback and live-window timestamps fail closed.");
  console.log("LIMIT: mocked recognizer/runtime only; this does not establish timestamp accuracy or natural-speech STT quality.");
}

main().catch(error => { console.error(error); process.exitCode = 1; });
