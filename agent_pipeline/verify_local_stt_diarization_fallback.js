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
        if (failureMode === "webgpu_inference" && model.includes("whisper-small")) throw new Error("synthetic WebGPU execution failed");
        return { chunks: [{ text: "保留的逐字稿", timestamp: [0, 0.8] }], text: "保留的逐字稿" };
      };
      recognizer.model = {};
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
    isSecureContext: failureMode === "webgpu_inference",
    navigator: failureMode === "webgpu_inference" ? { gpu: { async requestAdapter() { return {}; } } } : {},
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
  await self.onmessage({ data: { type: "init" } });
  const ready = messages.find(message => message.type === "ready");
  assert.ok(ready, `${failureMode}: ASR initialization should complete despite diarization failure`);
  if (failureMode === "load") assert.match(ready.diarizationError, /model load failed/);
  if (failureMode === "webgpu_inference") {
    assert.equal(ready.device, "webgpu", "the scenario must start on WebGPU before exercising runtime fallback");
    assert.match(ready.model, /whisper-small/);
  }

  await self.onmessage({ data: {
    type: "transcribe", segmentId: `seg-${failureMode}`, sampleRate: 16000,
    audioDurationMs: 1000, audio: new Float32Array(16000).buffer, caseTerms: []
  } });
  const complete = messages.find(message => message.type === "complete");
  assert.ok(complete, `${failureMode}: successful ASR must be returned to the Dashboard`);
  assert.equal(complete.segments[0].text, "保留的逐字稿");
  assert.equal(complete.segments[0].speaker_id, "unknown");
  assert.equal(complete.diarizationStatus, "unknown");
  if (failureMode === "load" || failureMode === "inference") assert.match(complete.diarizationError, /diarization (model load|inference) failed/);
  else assert.equal(complete.diarizationError, null);
  assert.equal(messages.some(message => message.type === "error"), false, "diarization failure must not fail the whole transcript segment");
  if (failureMode === "webgpu_inference") {
    const fallbackStatus = messages.find(message => message.type === "status" && message.status === "fallback");
    assert.ok(fallbackStatus, "WebGPU inference failure must activate the WASM fallback");
    assert.equal(fallbackStatus.device, "wasm");
    assert.match(fallbackStatus.reason, /synthetic WebGPU execution failed/);
    assert.equal(complete.device, "wasm");
    assert.match(complete.model, /whisper-base/);
    assert.deepEqual(recognitionCalls, ["onnx-community/whisper-small_timestamped", "onnx-community/whisper-base_timestamped"]);
    assert.ok(pipelineCalls.some(call => call.model === "onnx-community/whisper-base_timestamped" && call.device === "wasm" && call.revision === "608c49e61301901684bc36cac8f74b95ff6b5a8e"), "fallback must use the pinned CPU model revision");
  }
}

Promise.all([runScenario("load"), runScenario("inference"), runScenario("webgpu_inference")]).then(() => {
  console.log("PASS: diarization failures preserve ASR; WebGPU inference failure retries the same segment on pinned Whisper-base/WASM and records the fallback runtime.");
  console.log("LIMIT: fake runtime only; this does not verify browser model loading, real inference speed, or transcription quality.");
}).catch(error => { console.error(error); process.exitCode = 1; });
