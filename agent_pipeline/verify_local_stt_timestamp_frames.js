"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const workerSource = fs.readFileSync(path.join(__dirname, "../Antigravity_Meetings/vendor/local_stt_worker.js"), "utf8");
const WHISPER_REVISION = "b3f77bf9a8c4d5ea3415827033d1ffea7955fd9a";
const BREEZE_REVISION = "0b36e70f4eeb88a5c0c14124cdf530511bb222e3";

async function runScenario(adapter) {
  const messages = [];
  const generateCalls = [];
  const promptReference = { token: "unchanged" };
  const tokens = [11, 29, 31];
  let recognitionCalls = 0;
  const model = {
    config: { model_type: "whisper", max_source_positions: 1500 },
    async generate(options) {
      generateCalls.push(options);
      return { sequences: tokens, options };
    }
  };
  const recognizer = async (_audio, options) => {
    recognitionCalls += 1;
    assert.equal(options.return_timestamps, "word", "word timing remains enabled for transcript provenance");
    const partial = await model.generate({ num_frames: 1457, inputs: promptReference });
    const full = await model.generate({ num_frames: 3000, inputs: promptReference });
    assert.deepEqual(partial.sequences, tokens, "frame normalization does not change generated token IDs");
    assert.deepEqual(full.sequences, tokens, "full-window frame normalization does not change generated token IDs");
    return { chunks: [{ text: "保留的逐字稿", timestamp: [0.125, 0.425] }], text: "保留的逐字稿" };
  };
  recognizer.model = model;
  recognizer.processor = { feature_extractor: { config: { chunk_length: 30, sampling_rate: 16000, hop_length: 160 } } };
  recognizer.tokenizer = null;

  const runtime = {
    pipeline: async () => recognizer,
    env: { backends: { onnx: { wasm: {} } } }
  };
  const adapterQuery = adapter === "breeze"
    ? `?adapter=markno5/Breeze-ASR-25-ONNX@${BREEZE_REVISION}`
    : "";
  const self = {
    __TRANSFORMERS_RUNTIME: runtime,
    isSecureContext: false,
    navigator: {},
    location: { href: `https://synthetic.invalid/vendor/local_stt_worker.js${adapterQuery}` },
    postMessage(message) { messages.push(message); }
  };
  const context = {
    self, URL, console,
    WhisperPromptSupport: { prepare: () => ({ enabled: false, terms: [], termIds: [], promptTokenCount: 0, reason: null }) },
    performance: { now: () => 10 }
  };
  vm.runInNewContext(workerSource, context, { filename: "local_stt_worker.js" });
  await self.onmessage({ data: { type: "init", streaming: true } });
  await self.onmessage({ data: {
    type: "transcribe_window", recordingId: `synthetic-${adapter}`, windowSeq: 1,
    sampleRate: 48000, audio: Float32Array.from({ length: 48000 }, () => 0.25).buffer
  } });
  const sampleRateError = messages.find(message => message.type === "error");
  assert.match(sampleRateError?.message || "", /48000 Hz.*16000 Hz.*重採樣/);
  assert.equal(recognitionCalls, 0, "sample-rate mismatch is rejected before model inference");
  messages.length = 0;
  await self.onmessage({ data: {
    type: "transcribe_window", recordingId: `synthetic-${adapter}`, windowSeq: 1,
    sampleRate: 16000, audio: Float32Array.from({ length: 16000 }, () => 0.25).buffer
  } });

  const complete = messages.find(message => message.type === "complete");
  assert.ok(complete, `${adapter}: worker returns a completed transcript window`);
  assert.equal(complete.segments[0].text, "保留的逐字稿");
  assert.deepEqual(generateCalls.map(call => call.num_frames), adapter === "whisper" ? [728, 1500] : [1457, 3000]);
  assert.ok(generateCalls.every(call => call.inputs === promptReference), "feature input references are preserved");
  assert.equal(complete.segments[0].start_ms, 125, "timestamps returned by the aligner are not post-scaled");
  assert.equal(complete.segments[0].end_ms, 425, "timestamps returned by the aligner are not clamped");
  return complete;
}

Promise.all([runScenario("whisper"), runScenario("breeze")]).then(([whisper, breeze]) => {
  assert.equal(whisper.recognitionTimestampFrameScale, 0.5);
  assert.equal(whisper.revision, WHISPER_REVISION);
  assert.equal(breeze.recognitionTimestampFrameScale, 1);
  assert.equal(breeze.revision, BREEZE_REVISION);
  console.log("PASS: pinned Whisper timestamp alignment receives encoder-frame counts; mismatched input sample rates fail before inference.");
  console.log("LIMIT: deterministic fake recognizer only; real model timestamp and transcription quality still require target-browser validation.");
}).catch(error => { console.error(error); process.exitCode = 1; });
