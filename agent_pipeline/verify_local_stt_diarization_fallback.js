const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const workerSource = fs.readFileSync(path.join(__dirname, "..", "Antigravity_Meetings", "vendor", "local_stt_worker.js"), "utf8");

async function runScenario(failureMode) {
  const messages = [];
  const pipelineCalls = [];
  const recognitionCalls = [];
  const runtime = {
    pipeline: async (_task, model, options) => {
      pipelineCalls.push({ model, device: options.device, revision: options.revision });
      const recognizer = async () => {
        recognitionCalls.push(model);
        if (failureMode === "webgpu_inference" && options.device === "webgpu") throw new Error("synthetic WebGPU execution failed");
        const malformed = (failureMode === "webgpu_output_replacement" && options.device === "webgpu") ||
          (failureMode === "wasm_output_replacement" && options.device === "wasm");
        const text = malformed ? "�rivs�" : "保留的逐字稿";
        return { chunks: [{ text, timestamp: [0, 0.8] }], text };
      };
      recognizer.model = { config: { max_source_positions: 1500 }, generate: async options => options };
      recognizer.processor = { feature_extractor: { config: { chunk_length: 30, sampling_rate: 16000, hop_length: 160 } } };
      recognizer.tokenizer = null;
      return recognizer;
    },
    env: { backends: { onnx: { wasm: {} } } },
    AutoProcessor: {
      async from_pretrained() {
        if (failureMode === "load") throw new Error("synthetic diarization model load failed");
        const processor = async () => {
          if (failureMode === "inference") throw new Error("synthetic diarization inference failed");
          return {};
        };
        processor.post_process_speaker_diarization = () => [[]];
        return processor;
      }
    },
    AutoModelForAudioFrameClassification: {
      async from_pretrained() { return async () => ({ logits: [] }); }
    }
  };
  const self = {
    __TRANSFORMERS_RUNTIME: runtime,
    isSecureContext: failureMode === "webgpu_inference" || failureMode === "webgpu_output_replacement",
    navigator: failureMode === "webgpu_inference" || failureMode === "webgpu_output_replacement" ? { gpu: { async requestAdapter() { return {}; } } } : {},
    location: { href: "file:///synthetic/vendor/local_stt_worker.js" },
    postMessage(message) { messages.push(message); }
  };
  const context = {
    self,
    importScripts() {},
    WhisperPromptSupport: { prepare() { return { enabled: false, terms: [], termIds: [], promptTokenCount: 0, reason: null }; } },
    performance: { now: () => 10 },
    URL,
    console
  };
  vm.runInNewContext(workerSource, context, { filename: "local_stt_worker.js" });
  await self.onmessage({ data: { type: "init", streaming: true } });
  const ready = messages.find(message => message.type === "ready");
  assert.ok(ready, `${failureMode}: streaming ASR should initialize without eagerly loading diarization`);
  assert.equal(ready.diarizationStatus, "skipped");
  assert.match(ready.diarizationError, /尚未載入/);
  if (failureMode === "webgpu_inference" || failureMode === "webgpu_output_replacement") {
    assert.equal(ready.device, "webgpu", "the scenario must start on WebGPU before exercising runtime fallback");
    assert.match(ready.model, /whisper-large-v3-turbo/);
  }

  await self.onmessage({ data: {
    type: "transcribe", segmentId: `seg-${failureMode}`, sampleRate: 16000,
    audioDurationMs: 1000, audio: Float32Array.from({ length: 16000 }, () => 0.1).buffer, caseTerms: []
  } });
  const complete = messages.find(message => message.type === "complete");
  if (failureMode === "wasm_output_replacement") {
    const error = messages.find(message => message.type === "error");
    assert.ok(error, "a malformed WASM result must fail closed");
    assert.match(error.message, /U\+FFFD/);
    assert.equal(error.retryable, false, "a malformed WASM result must not be retried endlessly");
    assert.equal(complete, undefined, "a malformed transcript must never be published");
    assert.equal(messages.some(message => message.type === "status" && message.status === "fallback"), false, "WASM must not retry itself");
    assert.equal(recognitionCalls.length, 1);
    return;
  }
  assert.ok(complete, `${failureMode}: successful ASR must be returned to the Dashboard`);
  assert.equal(complete.segments[0].text, "保留的逐字稿");
  assert.equal(complete.segments[0].speaker_id, "unknown");
  assert.equal(complete.diarizationStatus, "unknown");
  if (failureMode === "load" || failureMode === "inference") assert.match(complete.diarizationError, /diarization (model load|inference) failed/);
  else assert.equal(complete.diarizationError, null);
  assert.equal(messages.some(message => message.type === "error"), false, "diarization failure must not fail the whole transcript segment");
  if (failureMode === "webgpu_inference" || failureMode === "webgpu_output_replacement") {
    const fallbackStatus = messages.find(message => message.type === "status" && message.status === "fallback");
    assert.ok(fallbackStatus, "WebGPU failure or malformed output must activate the WASM fallback");
    assert.equal(fallbackStatus.device, "wasm");
    assert.match(fallbackStatus.reason, failureMode === "webgpu_inference" ? /synthetic WebGPU execution failed/ : /U\+FFFD/);
    assert.equal(complete.device, "wasm");
    assert.match(complete.model, /whisper-large-v3-turbo_timestamped/);
    assert.deepEqual(recognitionCalls, ["onnx-community/whisper-large-v3-turbo_timestamped", "onnx-community/whisper-large-v3-turbo_timestamped"]);
    assert.deepEqual(pipelineCalls.map(call => [call.model, call.device, call.revision]), [
      ["onnx-community/whisper-large-v3-turbo_timestamped", "webgpu", "b3f77bf9a8c4d5ea3415827033d1ffea7955fd9a"],
      ["onnx-community/whisper-large-v3-turbo_timestamped", "wasm", "b3f77bf9a8c4d5ea3415827033d1ffea7955fd9a"]
    ], "WebGPU failure retries the selected adapter revision on WASM");
  }
}

Promise.all([
  runScenario("load"), runScenario("inference"), runScenario("webgpu_inference"),
  runScenario("webgpu_output_replacement"), runScenario("wasm_output_replacement")
]).then(() => {
  console.log("PASS: lazy diarization failures preserve ASR; WebGPU errors or U+FFFD output retry the pinned model on WASM.");
  console.log("PASS: U+FFFD output from the WASM retry fails closed and is never published.");
  console.log("LIMIT: fake runtime only; this does not verify browser model loading, real inference speed, or transcription quality.");
}).catch(error => { console.error(error); process.exitCode = 1; });
