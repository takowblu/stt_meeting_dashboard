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
const runtime = {
  env: { backends: { onnx: { wasm: {} } } },
  pipeline: async () => async () => nextOutput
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

  nextOutput = { text: "missing timestamp", chunks: [{ text: "missing", timestamp: null }] };
  const malformed = await send(request("transcribe"));
  assert.equal(malformed.type, "error", "a nonempty word without timestamp bounds is rejected");
  assert.equal(malformed.retryable, false);

  nextOutput = { text: "malformed tuple", chunks: [{ text: "malformed", timestamp: [0.1] }] };
  const malformedTuple = await send(request("transcribe"));
  assert.equal(malformedTuple.type, "error", "a timestamp tuple without both numeric endpoints is rejected");
  assert.equal(malformedTuple.retryable, false);

  nextOutput = { text: "zero duration", chunks: [{ text: "zero", timestamp: [0.5, 0.5] }] };
  const zeroLength = await send(request("transcribe"));
  assert.equal(zeroLength.type, "error", "a zero-length word interval is rejected");
  assert.equal(zeroLength.retryable, false);

  nextOutput = { text: "stream out of range", chunks: [{ text: "late", timestamp: [1, 1.2] }] };
  const streamOutOfRange = await send(request("transcribe_window"));
  assert.equal(streamOutOfRange.type, "error", "stream windows reject timestamps outside their own input window");
  assert.equal(streamOutOfRange.streamWindow, true, "stream-window identity is preserved for checkpoint failure handling");
  assert.equal(streamOutOfRange.retryable, false, "invalid streaming timestamps are not retried as transient inference failures");

  console.log("PASS: real Worker handler preserves valid timestamps and fails closed on out-of-range, malformed, zero-length, and stream-window timestamps.");
  console.log("LIMIT: mocked recognizer/runtime only; this does not establish timestamp accuracy or natural-speech STT quality.");
}

main().catch(error => { console.error(error); process.exitCode = 1; });
