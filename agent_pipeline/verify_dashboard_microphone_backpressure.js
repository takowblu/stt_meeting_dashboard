const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Stream = require("../Antigravity_Meetings/local_stt_stream.js");
const Capture = require("../Antigravity_Meetings/local_stt_microphone_capture.js");

const html = fs.readFileSync(path.resolve(__dirname, "../Antigravity_Meetings/dashboard.html"), "utf8").replace(/\r\n/g, "\n");
const scriptMatches = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].filter(match => !/\bsrc\s*=/.test(match[1]) && match[2].trim());
assert.equal(scriptMatches.length, 1, "expected one inline Dashboard application script");
new (require("node:vm").Script)(scriptMatches[0][2], { filename: "dashboard-inline.js" });
const source = scriptMatches[0][2];
const enableStart = source.indexOf("    async function enableLocalStt() {");
const disableStart = source.indexOf("\n    function disableLocalStt()", enableStart);
assert.ok(enableStart >= 0 && disableStart > enableStart, "STT enable and disable handlers resolve");
const enableHandler = source.slice(enableStart, disableStart);
assert.match(enableHandler, /localSttStreamingMode\s*=\s*true/, "the local worker enables the live streaming microphone path");
assert.doesNotMatch(enableHandler, /ensureDirectoryAuthorized\s*\(/, "STT initialization does not request File System Access permission");
assert.match(enableHandler, /type:\s*"init",\s*streaming:\s*localSttStreamingMode/, "the worker receives the live-microphone initialization mode");
const pumpStart = source.indexOf("    async function pumpLocalSttQueue()");
const pumpEnd = source.indexOf("\n    function handleLocalSttWorkerMessage", pumpStart);
assert.ok(pumpStart >= 0 && pumpEnd > pumpStart, "the persisted inbox queue pump resolves");
const pumpSource = source.slice(pumpStart, pumpEnd);
assert.match(pumpSource, /!localSttWorkerReady/, "persisted audio waits until the model is ready");
assert.match(pumpSource, /activeStreamingMicrophone\s*\|\|\s*activeStreamRun/, "inbox inference pauses while a live or file stream owns the worker");
assert.doesNotMatch(pumpSource.slice(0, pumpSource.indexOf("localSttPumpActive = true")), /localSttStreamingMode/, "streaming-capable workers still process queued audio while idle");
assert.match(html, /id="btnRecToggle"[^>]*onclick="toggleRecording\(\)"/, "the existing recording control remains the single user entry point");
assert.match(html, /id="btnStartStreamingMicrophone"[^>]*hidden/, "the duplicate temporary recording control is hidden after route integration");
const toggleStart = source.indexOf("    async function toggleRecording(");
const toggleEnd = source.indexOf("\n    function stopAllRecording()", toggleStart);
assert.ok(toggleStart >= 0 && toggleEnd > toggleStart);
const toggleSource = source.slice(toggleStart, toggleEnd);
const startupHelperStart = source.indexOf("    function beginMicrophoneStartAttempt(");
assert.ok(startupHelperStart >= 0 && startupHelperStart < toggleStart, "recording startup helper exists before the main control");
const startupHelpers = source.slice(startupHelperStart, toggleStart);
assert.match(toggleSource, /if\s*\(!rootDirHandle\)[\s\S]*?startStreamingMicrophone\(startupGeneration,\s*null,\s*startAttempt\)/,
  "no configured directory routes the main control to OPFS capture with its per-attempt cancellation token");
assert.match(toggleSource, /queryPermission\(\{\s*mode:\s*"readwrite"\s*\}\)/, "workspace recording checks write permission before capture");
assert.match(toggleSource, /if\s*\(!workspacePermission\)[\s\S]*?未啟動麥克風/, "missing workspace permission fails closed before capture");
assert.match(toggleSource, /localSttEnabled\s*&&\s*localSttStreamingMode[\s\S]*?startStreamingMicrophone\(startupGeneration,\s*recordingTarget,\s*startAttempt\)/,
  "the live microphone uses the streaming path for either OPFS or a selected workspace");
assert.match(startupHelpers, /currentTopicSlug\s*===\s*attempt\.topicSlug\s*&&\s*currentSessionId\s*===\s*attempt\.sessionId\s*&&\s*rootDirHandle\s*===\s*attempt\.rootHandle/,
  "a startup token is bound to its original topic, session, and workspace root");
assert.match(startupHelpers, /waitForMicrophoneStartStep[\s\S]*?Promise\.race\(\[guarded, attempt\.cancelPromise\]\)/,
  "microphone permission and later setup awaits share one cancellation/deadline race");
assert.match(startupHelpers, /if\s*\(!isMicrophoneStartAttemptCurrent\(attempt\)\)\s*\{\s*stream\.getTracks\(\)\.forEach\(track\s*=>\s*track\.stop\(\)\)/,
  "a stream that resolves after cancellation is stopped before it can reach a recorder");
assert.match(startupHelpers, /setTimeout\(\(\)\s*=>\s*cancelMicrophoneStartAttempt\(attempt,\s*true\),\s*MICROPHONE_STARTUP_TIMEOUT_MS\)/,
  "a pending microphone permission request has a bounded startup timeout");
assert.match(source, /discardEmptyMicrophoneRun\(recordingId[\s\S]*?startup_token:\s*startAttempt\.startupToken/, "a cancelled empty microphone startup run is discarded only with its attempt token");
assert.match(source, /finishMicrophoneStartAttempt\(startAttempt\)[\s\S]*?activeStreamingMicrophone\s*=\s*microphone/, "startup is made non-cancelable before active capture is published");
assert.match(source, /pause_reason:\s*String\(error\.message\s*\|\|\s*error\)/, "a microphone-start failure leaves a paused OPFS checkpoint instead of an active empty run");
assert.doesNotMatch(source, /await\s+workspaceArchiveStop/, "an optional workspace archive write cannot gate the bounded OPFS microphone finalization response");
assert.match(source, /sourceStartFrame:\s*durableCursorFrames/, "the pending interval starts at the confirmed durable cursor, including queued PCM blocks");
assert.match(source, /opfsFinalizationStatus\s*=\s*"pending"/, "a workspace archive result preserves the distinct unknown OPFS finalization state");
assert.match(source, /onBackpressureWarning:\s*warning\s*=>[\s\S]*?void stopStreamingMicrophone\(\)/,
  "a rising OPFS append backlog automatically stops microphone capture through the normal stop-confirm path");
assert.match(source, /onCaptureSettled:\s*async state\s*=>\s*\{\s*if\s*\(!Number\.isSafeInteger\(state\.endpointFrames\)\s*\|\|\s*state\.endpointFrames\s*<\s*0\)[\s\S]*?markMicrophoneCaptureEndpointUnknown[\s\S]*?markMicrophoneCaptureEndpoint\(/,
  "an unknown Worklet endpoint is persisted and reported as unknown without passing null to the confirmed-endpoint writer");
assert.match(source, /if\s*\(state\.captureStatus\s*===\s*"endpoint_unknown"\)\s*\{\s*microphone\.opfsFinalizationStatus\s*=\s*"pending";[\s\S]*?收音已停止，但來源終點未知[\s\S]*?\}\s*else\s*\{/,
  "STT drain completion must preserve the unknown microphone endpoint status and durable cursor in the final user message");
assert.match(source, /pending:\s*"收音終點未知；OPFS 最後確認保存游標已保留，run 待恢復"/,
  "the recording route status must continue to identify unknown capture endpoints after STT pauses");
assert.match(html, /if\s*\(activeStreamingMicrophone\s*===\s*microphone\)\s*activeStreamingMicrophone\s*=\s*null;[\s\S]*?refreshRecordingRouteStatus\(\)/,
  "after streaming capture finalization, the route returns to the currently selected next recording destination");
assert.match(html, /refreshRecordingRouteStatus\(`本次錄音\s*\$\{microphone\.topicSlug\}\/\$\{microphone\.sessionId\}[^`]*工作區音訊分段已保存/,
  "workspace archive completion preserves the completed recording outcome and next destination");
assert.match(html, /src="\.\/local_stt_microphone_capture\.js"/, "the Dashboard loads the ordered capture coordinator");
const start = source.indexOf("    function assertStreamingMicrophoneStartupCurrent(");
const end = source.indexOf("\n    let localSttPumpActive", start);
assert.ok(start >= 0 && end > start, "microphone capture and stop handlers resolve");
const handlers = source.slice(start, end);
assert.match(handlers, /let store = null;\s*let opfsInitialized = false;[\s\S]*?store = window\.LocalSttStream\.createOpfsRunStore\(\);/,
  "the temporary run initialization guard must be scoped to one microphone start attempt");

function deferred() {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return { promise, resolve };
}

function waitFor(predicate, message) {
  const deadline = Date.now() + 2000;
  return new Promise((resolve, reject) => {
    const poll = () => {
      if (predicate()) return resolve();
      if (Date.now() > deadline) return reject(new Error(message));
      setTimeout(poll, 1);
    };
    poll();
  });
}

function verifyWorkletBufferOverflowBoundary() {
  const declaration = /const workletSource = (\[[\s\S]*?\])\.join\("\\n"\);/.exec(handlers);
  assert.ok(declaration, "the microphone AudioWorklet source is present in the Dashboard handler");
  const sourceLines = new Function(`return (${declaration[1]});`)();
  const workletSource = sourceLines.join("\n");
  const outboundMessages = [];
  class FakeAudioWorkletProcessor {
    constructor() {
      this.port = {
        onmessage: null,
        postMessage(message) { outboundMessages.push(message); }
      };
    }
  }
  const sampleRate = 48000;
  const Processor = new Function(
    "sampleRate", "AudioWorkletProcessor", "registerProcessor",
    `${workletSource}\nreturn LocalSttPcmStream;`
  )(sampleRate, FakeAudioWorkletProcessor, (_name, processor) => processor);
  const processor = new Processor();
  const quantumFrames = 128;
  const appendQuantum = blockIndex => {
    const input = Float32Array.from({ length: quantumFrames }, (_, offset) => blockIndex * quantumFrames + offset + 1);
    processor.process([[input]], [[new Float32Array(quantumFrames)]]);
  };
  const firstSecondBlocks = sampleRate / quantumFrames;
  for (let index = 0; index < firstSecondBlocks; index++) appendQuantum(index);
  const firstPcm = outboundMessages.find(message => message.type === "pcm");
  assert.equal(firstPcm.sourceStartFrame, 0);
  assert.equal(firstPcm.sourceEndFrame, sampleRate);
  assert.equal(new Float32Array(firstPcm.samples).length, sampleRate);

  const bufferedBlocks = Math.max(sampleRate * 10, 4096) / quantumFrames;
  for (let offset = 0; offset < bufferedBlocks; offset++) appendQuantum(firstSecondBlocks + offset);
  assert.equal(processor.length, Math.max(sampleRate * 10, 4096), "the ring buffer fills to its configured capacity");
  appendQuantum(firstSecondBlocks + bufferedBlocks);
  const overflow = outboundMessages.find(message => message.type === "error");
  assert.ok(overflow, "a Worklet input that exceeds capacity reports an explicit error");
  assert.equal(overflow.sourceStartFrame, sampleRate + Math.max(sampleRate * 10, 4096));
  assert.equal(overflow.sourceEndFrame, overflow.sourceStartFrame + quantumFrames);
  assert.match(overflow.message, /本輸入區塊未保存/);
  assert.equal(processor.failed, true);
  appendQuantum(firstSecondBlocks + bufferedBlocks + 1);
  const stopEndpoint = overflow.sourceEndFrame + quantumFrames;
  assert.equal(processor.receivedFrames, stopEndpoint, "the Worklet keeps bounded frame accounting while the main thread stops capture");
  processor.port.onmessage({ data: { type: "stop-confirm" } });

  let priorPcmCount = outboundMessages.filter(message => message.type === "pcm").length;
  for (let attempts = 0; attempts < bufferedBlocks + 2 && !outboundMessages.some(message => message.type === "aborted"); attempts++) {
    processor.port.onmessage({ data: { type: "ack" } });
    const nextPcmCount = outboundMessages.filter(message => message.type === "pcm").length;
    if (nextPcmCount === priorPcmCount && !outboundMessages.some(message => message.type === "aborted")) {
      assert.fail("Worklet did not drain the previously accepted PCM after acknowledgement");
    }
    priorPcmCount = nextPcmCount;
  }
  const aborted = outboundMessages.find(message => message.type === "aborted");
  assert.ok(aborted, "a failed run reports its endpoint only after stop-confirm");
  assert.equal(aborted.sourceStartFrame, overflow.sourceStartFrame);
  assert.equal(aborted.sourceEndFrame, stopEndpoint);
  assert.equal(outboundMessages.find(message => message.type === "endpoint-confirmed")?.sourceEndFrame, stopEndpoint, "the Worklet publishes its confirmed endpoint before draining persisted PCM");
  assert.equal(outboundMessages.some(message => message.type === "drained"), false, "a failed run is not reported as a normal drain");
  const savedChunks = outboundMessages.filter(message => message.type === "pcm");
  const savedPcm = Float32Array.from(savedChunks.flatMap(message => [...new Float32Array(message.samples)]));
  const acceptedFrames = overflow.sourceStartFrame;
  assert.deepEqual(savedPcm, Float32Array.from({ length: acceptedFrames }, (_, index) => index + 1), "the Worklet preserves exact PCM order through the accepted boundary");
  assert.equal(processor.flushedFrames, acceptedFrames);
  assert.equal(processor.receivedFrames, stopEndpoint);
  assert.equal(processor.length, 0);
  console.log(`PASS: actual Dashboard Worklet fills its ${Math.max(sampleRate * 10, 4096)}-frame ring buffer, identifies the exact unpersisted ${overflow.sourceStartFrame}–${overflow.sourceEndFrame} frame block, and drains all earlier PCM intact.`);
  console.log("PASS: the failed endpoint extends through the bounded stop-confirm window and is not frozen at the first overflow event.");
}

function verifyWorkletPreOverflowWarning() {
  const declaration = /const workletSource = (\[[\s\S]*?\])\.join\("\\n"\);/.exec(handlers);
  assert.ok(declaration, "the microphone AudioWorklet source is present in the Dashboard handler");
  const workletSource = new Function(`return (${declaration[1]});`)().join("\n");
  const outbound = [];
  class FakeAudioWorkletProcessor {
    constructor() { this.port = { onmessage: null, postMessage(message) { outbound.push(message); } }; }
  }
  const sampleRate = 1000;
  const blockFrames = sampleRate;
  const Processor = new Function("sampleRate", "AudioWorkletProcessor", "registerProcessor",
    `${workletSource}\nreturn LocalSttPcmStream;`)(sampleRate, FakeAudioWorkletProcessor, (_name, processor) => processor);
  const processor = new Processor();
  let receivedFrames = 0;
  const appendSecond = () => {
    const input = Float32Array.from({ length: blockFrames }, (_, index) => receivedFrames + index + 1);
    processor.process([[input]], [[new Float32Array(blockFrames)]]);
    receivedFrames += blockFrames;
  };

  appendSecond(); // This PCM is now in an OPFS append that deliberately receives no acknowledgement.
  const firstPcm = outbound.find(message => message.type === "pcm");
  assert.equal(firstPcm.sourceEndFrame, sampleRate);
  while (!outbound.some(message => message.type === "backpressure-warning") && processor.length < processor.capacity) appendSecond();

  const warning = outbound.find(message => message.type === "backpressure-warning");
  assert.ok(warning, "the Worklet warns before the hard ring capacity is reached");
  assert.equal(warning.highWatermarkFrames, Math.floor(processor.capacity * 0.8));
  assert.equal(warning.bufferedFrames, warning.highWatermarkFrames);
  assert.equal(warning.capacityFrames, processor.capacity);
  assert.ok(warning.bufferedFrames < warning.capacityFrames, "the warning leaves reserved capacity for track shutdown and stop-confirm");
  assert.equal(warning.sourceStartFrame, sampleRate);
  assert.equal(warning.sourceEndFrame, receivedFrames);
  assert.equal(outbound.some(message => message.type === "error"), false, "slow persistence is handled before any input block is lost");

  if (!processor.finishConfirmed) {
    processor.port.onmessage({ data: { type: "stop-confirm" } });
  }
  const endpoint = outbound.find(message => message.type === "endpoint-confirmed");
  assert.ok(endpoint, "a simulated Dashboard stop-confirm freezes the source endpoint before draining the accepted PCM");
  assert.equal(endpoint?.sourceEndFrame, receivedFrames);
  assert.equal(processor.receivedFrames, receivedFrames);
  assert.equal(processor.failed, false);

  let priorPcmCount = outbound.filter(message => message.type === "pcm").length;
  for (let attempts = 0; attempts < 12 && !outbound.some(message => message.type === "drained"); attempts++) {
    processor.port.onmessage({ data: { type: "ack" } });
    const nextPcmCount = outbound.filter(message => message.type === "pcm").length;
    if (nextPcmCount === priorPcmCount && !outbound.some(message => message.type === "drained")) {
      assert.fail("Worklet did not drain previously accepted PCM after acknowledgement");
    }
    priorPcmCount = nextPcmCount;
  }
  const chunks = outbound.filter(message => message.type === "pcm");
  const saved = Float32Array.from(chunks.flatMap(message => [...new Float32Array(message.samples)]));
  assert.deepEqual(saved, Float32Array.from({ length: receivedFrames }, (_, index) => index + 1), "all PCM accepted before the confirmed endpoint drains in order");
  assert.equal(processor.flushedFrames, receivedFrames);
  assert.equal(processor.length, 0);
  assert.equal(outbound.some(message => message.type === "drained"), true);
  console.log(`PASS: a stalled OPFS acknowledgement emits the ${warning.bufferedFrames}/${warning.capacityFrames}-frame pre-overflow warning; after simulated stop-confirm, all accepted PCM drains intact.`);
}

async function verifyCoordinatorStopsOnDelayedAppendWarning() {
  const append = deferred();
  const appendStarted = deferred();
  const workletMessages = [];
  let capture;
  let warnings = 0;
  let finishResponse;
  capture = Capture.createPcmCoordinator({
    appendPcm() { appendStarted.resolve(); return append.promise; },
    inferencePump: { inferenceCursorFrames: 0, publishSavedCursor() {}, async waitUntilCaughtUp() {} },
    postToWorklet(message) { workletMessages.push(message); },
    onBackpressureWarning(_warning, state) {
      warnings += 1;
      assert.equal(state.backpressureStopRequested, true);
      // The Dashboard stop-handler integration below verifies tracks stop before this endpoint message.
      capture.handleMessage({ type: "endpoint-confirmed", sourceEndFrame: 9000 });
      finishResponse = capture.finishDrainWithin(1000);
    },
    async finish() { return { finalized: true }; }
  });
  capture.handleMessage({ type: "pcm", sourceStartFrame: 0, sourceEndFrame: 1000, sampleRate: 1000, samples: new Float32Array(1000).buffer });
  await appendStarted.promise;
  capture.handleMessage({ type: "backpressure-warning", sourceStartFrame: 1000, sourceEndFrame: 9000, bufferedFrames: 8000, highWatermarkFrames: 8000, capacityFrames: 10000 });
  capture.handleMessage({ type: "backpressure-warning", sourceStartFrame: 1000, sourceEndFrame: 9000, bufferedFrames: 8000, highWatermarkFrames: 8000, capacityFrames: 10000 });
  assert.equal(warnings, 1, "repeated Worklet warnings cannot start concurrent stop/finalization flows");
  assert.equal(capture.state.endpointFrames, 9000);
  assert.equal(capture.state.savedCursorFrames, 0, "an unresolved OPFS append never advances the durable cursor");
  assert.equal(workletMessages.some(message => message.type === "ack"), false, "the pending append is not acknowledged before it settles");

  append.resolve(1000);
  capture.handleMessage({ type: "drained" });
  const response = await finishResponse;
  assert.equal(response.status, "capture_partial");
  assert.equal(response.value.savedCursorFrames, 1000);
  assert.equal(response.value.endpointFrames, 9000);
  assert.deepEqual(response.value.lostRange, { sourceStartFrame: 1000, sourceEndFrame: 9000 }, "the confirmed endpoint makes the unsaved ring tail explicit");
  assert.equal(workletMessages.filter(message => message.type === "ack").length, 1, "the delayed block is acknowledged only after OPFS append resolves");
  console.log("PASS: the capture coordinator handles one pre-overflow stop, preserves the confirmed endpoint, reports its unsaved tail, and acknowledges delayed PCM only after persistence.");
}

async function verifyCaptureAcknowledgesPersistenceWithoutWaitingForInference() {
  verifyWorkletBufferOverflowBoundary();
  verifyWorkletPreOverflowWarning();
  const elements = new Map();
  const document = { getElementById(id) {
    if (!elements.has(id)) elements.set(id, { value: "", hidden: false, disabled: false, className: "", innerHTML: "", textContent: "" });
    return elements.get(id);
  } };
  const messages = [];
  const lifecycle = [];
  const statusMessages = [];
  const persisted = [];
  const firstInference = deferred();
  const firstInferenceStarted = deferred();
  const inferenceCalls = [];
  let activeInferenceCalls = 0;
  let maxActiveInferenceCalls = 0;
  let maxInferenceBatchFrames = 0;
  let blockFirstInference = true;
  let failAtSavedFrame = null;
  let failManifestAfterWrite = false;
  let lastReceivedFrame = 0;
  let contextInstance = null;
  let audioNode = null;
  let failStoreFactory = false;
  let getUserMediaCount = 0;
  let committedCursorMs = 0;
  const store = {
    async initializeMicrophone() {},
    async getMicrophonePcmSavedCursor() { return persisted.length; },
    async markMicrophoneCaptureEndpoint(_id, endpointFrames) {
      if (persisted.length > endpointFrames) throw new Error("synthetic PCM exceeds endpoint");
      return { actualFrames: persisted.length, endpointFrames, status: persisted.length === endpointFrames ? "capture_saved" : "capture_partial" };
    },
    async appendMicrophonePcm(_id, samples) {
      await new Promise(resolve => setTimeout(resolve, 2));
      if (failManifestAfterWrite && failAtSavedFrame !== null && persisted.length >= failAtSavedFrame) {
        persisted.push(...samples);
        const savedCursorFrames = persisted.length;
        const error = new Error(`OPFS PCM 已保存至 ${savedCursorFrames} frame（${Math.floor(savedCursorFrames * 1000 / 10)} ms），但保存游標索引更新失敗；請保留來源並停止錄音。`);
        error.savedCursorFrames = savedCursorFrames;
        error.savedCursorMs = Math.floor(savedCursorFrames * 1000 / 10);
        error.audioSaved = true;
        throw error;
      }
      if (failAtSavedFrame !== null && persisted.length >= failAtSavedFrame) {
        const savedCursorFrames = persisted.length;
        const error = new Error(`OPFS 麥克風音訊保存失敗；已保存至 ${savedCursorFrames} frame（${Math.floor(savedCursorFrames * 1000 / 10)} ms），本區塊未確認保存。`);
        error.savedCursorFrames = savedCursorFrames;
        error.savedCursorMs = Math.floor(savedCursorFrames * 1000 / 10);
        throw error;
      }
      persisted.push(...samples);
      return persisted.length;
    },
    async readMicrophonePcm(_id, startFrame, frameCount) {
      return Float32Array.from(persisted.slice(startFrame, startFrame + frameCount));
    }
  };
  const run = {
    async push(samples, sampleRate) {
      inferenceCalls.push(Float32Array.from(samples));
      activeInferenceCalls += 1;
      maxActiveInferenceCalls = Math.max(maxActiveInferenceCalls, activeInferenceCalls);
      maxInferenceBatchFrames = Math.max(maxInferenceBatchFrames, samples.length);
      if (inferenceCalls.length === 1 && blockFirstInference) {
        firstInferenceStarted.resolve();
        await firstInference.promise;
      }
      committedCursorMs += samples.length * 1000 / sampleRate;
      activeInferenceCalls -= 1;
      return {};
    },
    get committedSourceCursorMs() { return committedCursorMs; },
    snapshot() { return { rows: [], finalized_rows: [] }; },
    async finish() { return { rows: [], finalized_rows: [] }; },
    async pause() { return { rows: [], finalized_rows: [] }; }
  };
  class FakeAudioContext {
    constructor() {
      this.sampleRate = 10;
      this.state = "running";
      this.audioWorklet = { async addModule() {} };
      contextInstance = this;
    }
    createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
    createMediaStreamDestination() { return { disconnect() {} }; }
    async resume() {}
    async close() { this.state = "closed"; }
  }
  class FakeAudioWorkletNode {
    constructor() {
      audioNode = this;
      let aborted = false;
      this.port = {
        onmessage: null,
        postMessage(message) {
          messages.push(message);
          if (message.type === "stop-confirm") lifecycle.push("stop-confirm");
          if (message.type === "abort") {
            aborted = true;
          }
          if (message.type === "stop-confirm") {
            queueMicrotask(() => this.onmessage?.({ data: { type: "endpoint-confirmed", sourceEndFrame: lastReceivedFrame } }));
            queueMicrotask(() => this.onmessage?.({ data: aborted
              ? { type: "aborted", sourceStartFrame: messages.find(item => item.type === "abort")?.sourceStartFrame ?? 0, sourceEndFrame: lastReceivedFrame }
              : { type: "drained" } }));
          }
        }
      };
    }
    connect() {}
    disconnect() {}
    emit(data) {
      if (data.type === "pcm" && Number.isSafeInteger(data.sourceEndFrame)) lastReceivedFrame = data.sourceEndFrame;
      this.port.onmessage({ data });
    }
  }
  let trackStopCount = 0;
  const mediaStream = { getTracks: () => [{ stop() { trackStopCount += 1; lifecycle.push("track-stop"); } }] };
  const localSttStream = {
    ...Stream,
    createOpfsRunStore() {
      if (failStoreFactory) throw new Error("OPFS unavailable");
      return store;
    }
  };
  const api = new Function(
    "window", "navigator", "AudioContext", "AudioWorkletNode", "document", "Blob", "URL",
    "localSttEnabled", "localSttStreamingMode", "localSttWorkerReady", "localSttWorker", "localSttPumpActive", "localSttPending", "activeStreamRun", "localSttWorkerReadyPromise",
    "currentTopicSlug", "currentSessionId", "activeStreamAbortController", "activeStreamingMicrophone", "streamingMicrophoneStarting", "microphoneStartCleanupPending", "microphoneStartCleanupAttemptId", "currentStreamingRecordingId", "createStreamingRun",
    "setLocalSttStatus", "renderStreamTranscript", "showToast", "isCurrentSessionModelReady", "recordingTarget", "recordingStartTime", "isRecordingActive",
    "recordingFinalizing", "timerIntervalId", "updateRecTimerUI", "refreshRecordingStatusUI", "refreshStreamRunHistory", "rootDirHandle",
    "MICROPHONE_STARTUP_TIMEOUT_MS", "microphoneStartAttemptId", "activeMicrophoneStartAttempt", "recordingStartPending", "mediaStream",
    "setInterval", "clearInterval",
    `${startupHelpers}${handlers}\nreturn { startStreamingMicrophone, stopStreamingMicrophone, getMicrophone: () => activeStreamingMicrophone, getStarting: () => streamingMicrophoneStarting };`
  )(
    { AudioContext: FakeAudioContext, AudioWorkletNode: FakeAudioWorkletNode, LocalSttStream: localSttStream, LocalSttMicrophoneCapture: Capture },
    { mediaDevices: { async getUserMedia() { getUserMediaCount += 1; return mediaStream; } } }, FakeAudioContext, FakeAudioWorkletNode, document, Blob,
    { createObjectURL: () => "blob:synthetic", revokeObjectURL() {} }, true, true, true, {}, false, new Map(), null, null,
    "synthetic-topic", "synthetic-session", null, null, false, false, 0, () => "mic-backpressure-test", () => run,
    message => statusMessages.push(message), () => {}, message => messages.push({ type: "toast", message }), () => true, null, 0, false,
    false, null, () => 1, () => {}, async () => {}, { name: "synthetic-root" },
    60000, 0, null, false, null, () => 1, () => {}
  );

  await api.startStreamingMicrophone();
  const durationSeconds = 12;
  const sampleRate = 10;
  const framesPerBlock = sampleRate;
  const expectedFrames = durationSeconds * sampleRate;
  const expectedPcm = Float32Array.from({ length: expectedFrames }, (_, i) => i + 1);
  audioNode.emit({ type: "pcm", sourceStartFrame: 0, sourceEndFrame: framesPerBlock, samples: expectedPcm.slice(0, framesPerBlock).buffer, sampleRate });
  await firstInferenceStarted.promise;
  await waitFor(() => messages.filter(message => message.type === "ack").length === 1, "first OPFS append was not acknowledged");
  assert.equal(persisted.length, framesPerBlock, "the first PCM chunk is durable before acknowledgement");
  assert.equal(inferenceCalls.length, 1, "the first inference is active and deliberately blocked");

  for (let startFrame = framesPerBlock; startFrame < expectedFrames; startFrame += framesPerBlock) {
    audioNode.emit({
      type: "pcm", sourceStartFrame: startFrame, sourceEndFrame: startFrame + framesPerBlock,
      samples: expectedPcm.slice(startFrame, startFrame + framesPerBlock).buffer, sampleRate
    });
  }
  await waitFor(() => messages.filter(message => message.type === "ack").length === durationSeconds, "OPFS capture stopped acknowledging while inference was blocked");
  assert.equal(persisted.length, expectedFrames, "capture persists more than the 10-second Worklet buffer capacity while inference is blocked");
  assert.equal(inferenceCalls.length, 1, "inference remains sequential while later PCM is already saved");
  assert.ok(statusMessages.some(message => /OPFS 已保存至 12000 ms/.test(message) && /辨識已讀取至/.test(message) && /串流已提交至/.test(message)), "Dashboard reports separate saved, read, and committed cursors");

  const microphoneBeforeStop = api.getMicrophone();
  audioNode.emit({ type: "backpressure-warning", sourceStartFrame: expectedFrames - 10, sourceEndFrame: expectedFrames, bufferedFrames: 8, highWatermarkFrames: 8, capacityFrames: 10 });
  assert.equal(trackStopCount, 1, "stop confirmation releases the microphone track before inference drains");
  assert.ok(lifecycle.indexOf("track-stop") >= 0 && lifecycle.indexOf("stop-confirm") > lifecycle.indexOf("track-stop"), "the main thread stops microphone tracks before confirming the endpoint to the Worklet");
  assert.equal(microphoneBeforeStop.stopRequested, true, "the Worklet backpressure warning enters the normal stop path while the saved backlog drains");
  assert.ok(microphoneBeforeStop, "the run remains represented while durable capture and transcript drain finish");
  await waitFor(() => microphoneBeforeStop.opfsFinalizationStatus === "capture_saved_stt_draining", "stop response did not report saved capture while inference remained blocked");
  assert.equal(microphoneBeforeStop.opfsFinalizationStatus, "capture_saved_stt_draining", "a saved endpoint is reported separately while inference remains blocked");
  assert.equal(microphoneBeforeStop.capture.state.finalizationPending, false, "slow inference does not mark OPFS finalization as unknown");
  assert.ok(statusMessages.some(message => /原始音訊已保存至 12000 ms；逐字稿待完成/.test(message)), "Dashboard reports saved audio with transcript completion pending");
  assert.equal(statusMessages.some(message => /OPFS 收尾待確認，保存狀態未知/.test(message)), false, "inference latency is not labeled as uncertain OPFS persistence");
  firstInference.resolve();
  await waitFor(() => microphoneBeforeStop.inferencePump.inferenceCursorFrames === expectedFrames, "sequential inference pump did not read the saved backlog after the slow call completed");
  await waitFor(() => api.getMicrophone() === null, "warning-triggered microphone stop did not finish after the saved backlog drained");
  assert.deepEqual(Float32Array.from(persisted), expectedPcm, "OPFS receives the complete source PCM sequence");
  assert.deepEqual(Float32Array.from(inferenceCalls.flatMap(chunk => [...chunk])), expectedPcm, "inference receives the exact persisted PCM sequence");
  assert.ok(maxInferenceBatchFrames <= framesPerBlock, "inference retains a bounded one-second read batch");
  assert.equal(maxActiveInferenceCalls, 1, "inference calls remain strictly sequential");
  assert.equal(api.getMicrophone(), null, "stop closes the microphone lifecycle after the saved backlog drains");
  assert.equal(microphoneBeforeStop.capture.state.endpointFrames, expectedFrames, "the Worklet's confirmed source endpoint reaches the main-thread coordinator");
  assert.equal(contextInstance.state, "closed", "stop closes the AudioContext");
  console.log("PASS: 12 seconds of PCM are persisted in order while the first inference call is blocked, exceeding the 10-second Worklet buffer duration.");
  console.log("PASS: inference catches up sequentially in bounded one-second reads with exact PCM integrity and separate saved/read/committed cursors.");

  persisted.length = 0;
  inferenceCalls.length = 0;
  committedCursorMs = 0;
  blockFirstInference = false;
  failAtSavedFrame = framesPerBlock;
  lastReceivedFrame = 0;
  const acknowledgementsBeforeFailure = messages.filter(message => message.type === "ack").length;
  await api.startStreamingMicrophone();
  audioNode.emit({ type: "pcm", sourceStartFrame: 0, sourceEndFrame: framesPerBlock, samples: expectedPcm.slice(0, framesPerBlock).buffer, sampleRate });
  await waitFor(() => messages.filter(message => message.type === "ack").length === acknowledgementsBeforeFailure + 1, "first block was not acknowledged after persistence");
  audioNode.emit({ type: "pcm", sourceStartFrame: framesPerBlock, sourceEndFrame: framesPerBlock * 2, samples: expectedPcm.slice(framesPerBlock, framesPerBlock * 2).buffer, sampleRate });
  await waitFor(() => messages.some(message => message.type === "abort"), "failed OPFS append did not abort the unpersisted Worklet range");
  await waitFor(() => api.getMicrophone() === null, "microphone lifecycle did not stop after OPFS failure");
  assert.equal(persisted.length, framesPerBlock, "the failed second block is not treated as persisted");
  assert.equal(messages.filter(message => message.type === "ack").length, acknowledgementsBeforeFailure + 1, "an unpersisted block is not acknowledged");
  assert.ok(statusMessages.some(message => /OPFS 保存游標 1000 ms/.test(message) && /未保存來源範圍 1000–2000 ms/.test(message)), `Dashboard reports the exact durable cursor and failed source range: ${statusMessages.join(" | ")}`);
  assert.ok(statusMessages.some(message => /已保存至 10 frame（1000 ms）/.test(message) && /本區塊未確認保存/.test(message)), "OPFS error includes the exact prior saved boundary");
  assert.equal(contextInstance.state, "closed", "failure stop closes the AudioContext");
  console.log("PASS: a failed second OPFS append is not acknowledged; Dashboard reports the 10-frame saved boundary and exact 1000–2000 ms unsaved range.");

  persisted.length = 0;
  inferenceCalls.length = 0;
  committedCursorMs = 0;
  failAtSavedFrame = framesPerBlock;
  failManifestAfterWrite = true;
  lastReceivedFrame = 0;
  const acknowledgementsBeforeManifestFailure = messages.filter(message => message.type === "ack").length;
  const abortsBeforeManifestFailure = messages.filter(message => message.type === "abort").length;
  await api.startStreamingMicrophone();
  const microphoneAtManifestFailure = api.getMicrophone();
  audioNode.emit({ type: "pcm", sourceStartFrame: 0, sourceEndFrame: framesPerBlock, samples: expectedPcm.slice(0, framesPerBlock).buffer, sampleRate });
  await waitFor(() => messages.filter(message => message.type === "ack").length === acknowledgementsBeforeManifestFailure + 1, "manifest case first block was not acknowledged");
  audioNode.emit({ type: "pcm", sourceStartFrame: framesPerBlock, sourceEndFrame: framesPerBlock * 2, samples: expectedPcm.slice(framesPerBlock, framesPerBlock * 2).buffer, sampleRate });
  await waitFor(() => messages.filter(message => message.type === "ack").length === acknowledgementsBeforeManifestFailure + 2, "audio-saved manifest failure did not acknowledge its durable PCM block");
  await waitFor(() => api.getMicrophone() === null, "microphone lifecycle did not finish after manifest cursor failure");
  assert.equal(persisted.length, framesPerBlock * 2, "bytes written before the simulated manifest failure remain durable");
  assert.equal(messages.filter(message => message.type === "abort").length, abortsBeforeManifestFailure, "an audio-saved manifest failure does not abort or classify the durable block as lost");
  assert.ok(statusMessages.some(message => /OPFS PCM 已保存至 20 frame（2000 ms）/.test(message) && /保存游標索引更新失敗/.test(message)), "the manifest error preserves its exact durable cursor in the reported error");
  assert.ok(statusMessages.some(message => /OPFS 已保存至 2000 ms；辨識已讀取至 2000 ms，串流已提交至 2000 ms/.test(message)), "saved, inference-read, and committed cursors all report the durable 20-frame boundary");
  assert.ok(statusMessages.some(message => /麥克風串流已暫停：OPFS 保存游標 2000 ms、辨識讀取游標 2000 ms、已提交游標 2000 ms/.test(message) && !/未保存來源範圍/.test(message)), "final status reports the saved and committed boundaries without claiming the durable block was lost");
  assert.equal(microphoneAtManifestFailure.capture.savedCursorFrames, framesPerBlock * 2, "coordinator advances its saved cursor to the exact audio-saved boundary");
  assert.equal(microphoneAtManifestFailure.inferencePump.inferenceCursorFrames, framesPerBlock * 2, "inference reads through the durable bytes despite manifest failure");
  assert.equal(microphoneAtManifestFailure.run.committedSourceCursorMs, framesPerBlock * 1000 / sampleRate * 2, "run committed cursor reflects both persisted one-second chunks");
  assert.equal(contextInstance.state, "closed", "manifest failure stop closes the AudioContext");
  failManifestAfterWrite = false;
  console.log("PASS: manifest cursor failure after PCM bytes are written acknowledges the durable block, preserves the exact 20-frame boundary, and reports 2000 ms saved/read/committed without a lost range.");
  failStoreFactory = true;
  const microphoneRequestsBeforeOpfsFailure = getUserMediaCount;
  await assert.rejects(api.startStreamingMicrophone(), /OPFS unavailable/);
  assert.equal(api.getStarting(), false, "an unavailable OPFS store releases the startup lock");
  assert.equal(getUserMediaCount, microphoneRequestsBeforeOpfsFailure, "OPFS availability is checked before requesting microphone access");
  console.log("PASS: unavailable OPFS releases the startup lock before microphone access.");
  console.log("LIMIT: synthetic AudioWorklet, OPFS, and inference adapters; real desktop Chrome microphone behavior remains a separate acceptance step.");
}

async function verifyBoundedPendingFinalizationResponse() {
  const append = deferred();
  const messages = [];
  let capture;
  let markerSnapshot = null;
  let finishCalls = 0;
  capture = Capture.createPcmCoordinator({
    appendPcm: () => append.promise,
    inferencePump: {
      inferenceCursorFrames: 0,
      publishSavedCursor() {},
      async waitUntilCaughtUp() {}
    },
    postToWorklet(message) {
      messages.push(message);
      if (message.type === "ack") capture.handleMessage({ type: "drained" });
    },
    onFinalizationPending(snapshot) { markerSnapshot = snapshot; return Promise.resolve({ saved: true }); },
    async finish() { finishCalls += 1; return { finalized: true }; }
  });
  capture.handleMessage({
    type: "pcm", sourceStartFrame: 0, sourceEndFrame: 4, sampleRate: 4,
    samples: Float32Array.from([0.1, 0.2, 0.3, 0.4]).buffer
  });
  capture.handleMessage({ type: "endpoint-confirmed", sourceEndFrame: 4 });
  const outcome = await capture.finishDrainWithin(5);
  assert.equal(outcome.status, "finalization_pending", "the caller receives a bounded response while OPFS append is unresolved");
  assert.equal(capture.state.finalizationPending, true, "a timeout is represented as an ongoing pending state");
  assert.equal(outcome.endpointFrames, 4, "the endpoint comes from stop-confirm, independently of append completion");
  assert.deepEqual(outcome.pendingRange, { sourceStartFrame: 0, sourceEndFrame: 4 });
  assert.equal(finishCalls, 0, "timeout does not finalize or discard the run");
  assert.equal(messages.some(message => message.type === "ack"), false, "the in-flight append is never acknowledged before persistence settles");
  assert.ok(markerSnapshot, "the pending persistence marker is started at the bounded response deadline");

  append.resolve(4);
  await capture.state.capturePromise;
  await capture.state.finishPromise;
  assert.equal(capture.state.finalizationPending, false, "late successful finalization clears the pending state");
  assert.equal(capture.state.savedCursorFrames, 4, "a late successful append advances the cursor only when it settles");
  assert.equal(finishCalls, 1, "late persistence resumes finalization exactly once");
  assert.equal(messages.filter(message => message.type === "ack").length, 1, "the block is acknowledged after the late durable write");
  console.log("PASS: a hung append returns `finalization_pending` on the deadline without acking or advancing cursors; late success resumes finalization once.");
}

async function verifyEndpointHandshakePrecedesCaptureClassification() {
  const append = deferred();
  const appendStarted = deferred();
  let capture;
  let settledCapture = null;
  let persistedEndpointStatus = "unset";
  capture = Capture.createPcmCoordinator({
    appendPcm() { appendStarted.resolve(); return append.promise; },
    getDurableCursor: async () => 4,
    inferencePump: {
      inferenceCursorFrames: 0,
      publishSavedCursor() {},
      async waitUntilCaughtUp() {}
    },
    postToWorklet() {},
    onCaptureSettled(state) {
      settledCapture = state;
      persistedEndpointStatus = state.captureStatus;
    },
    onFinalizationPending(snapshot) {
      if (!Number.isSafeInteger(snapshot.endpointFrames)) persistedEndpointStatus = "endpoint_unknown";
      return Promise.resolve({ saved: true });
    },
    async finish(state) { return { captureStatus: state.captureStatus }; }
  });

  capture.handleMessage({
    type: "pcm", sourceStartFrame: 0, sourceEndFrame: 4, sampleRate: 4,
    samples: Float32Array.from([0.1, 0.2, 0.3, 0.4]).buffer
  });
  const boundedResponse = capture.finishDrainWithin(1000);
  await appendStarted.promise;
  append.resolve(4);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(settledCapture, null,
    "a completed OPFS append cannot classify capture before Worklet stop-confirm supplies an endpoint");

  capture.handleMessage({ type: "endpoint-confirmed", sourceEndFrame: 4 });
  capture.handleMessage({ type: "drained" });
  const outcome = await boundedResponse;
  assert.equal(outcome.status, "capture_saved", "a late but confirmed endpoint classifies all durable PCM as saved");
  assert.equal(settledCapture.endpointFrames, 4);
  assert.equal(persistedEndpointStatus, "capture_saved", "the confirmed marker supersedes any earlier unknown pending marker");
  await capture.state.finishPromise;

  const lateEndpointAppend = deferred();
  const lateEndpointStarted = deferred();
  let lateCapture;
  let lateSettled = null;
  let lateEndpointStatus = "unset";
  lateCapture = Capture.createPcmCoordinator({
    appendPcm() { lateEndpointStarted.resolve(); return lateEndpointAppend.promise; },
    getDurableCursor: async () => 4,
    inferencePump: { inferenceCursorFrames: 0, publishSavedCursor() {}, async waitUntilCaughtUp() {} },
    postToWorklet() {},
    onCaptureSettled(state) { lateSettled = state; lateEndpointStatus = state.captureStatus; },
    onFinalizationPending(snapshot) {
      if (!Number.isSafeInteger(snapshot.endpointFrames)) lateEndpointStatus = "endpoint_unknown";
      return Promise.resolve({ saved: true });
    },
    async finish(state) { return { captureStatus: state.captureStatus }; }
  });
  lateCapture.handleMessage({
    type: "pcm", sourceStartFrame: 0, sourceEndFrame: 4, sampleRate: 4,
    samples: Float32Array.from([0.1, 0.2, 0.3, 0.4]).buffer
  });
  const timedOutResponse = lateCapture.finishDrainWithin(5);
  await lateEndpointStarted.promise;
  lateEndpointAppend.resolve(4);
  const timedOut = await timedOutResponse;
  assert.equal(timedOut.status, "finalization_pending", "the existing bounded response remains available while stop-confirm is delayed");
  assert.equal(timedOut.endpointFrames, null, "the timeout never invents an endpoint");
  assert.equal(lateEndpointStatus, "endpoint_unknown", "the timeout path conservatively records the unknown endpoint");
  assert.equal(lateSettled, null, "timeout does not freeze an unknown capture classification");

  lateCapture.handleMessage({ type: "endpoint-confirmed", sourceEndFrame: 4 });
  lateCapture.handleMessage({ type: "drained" });
  await lateCapture.state.capturePromise;
  await lateCapture.state.finishPromise;
  assert.equal(lateSettled.captureStatus, "capture_saved", "a late stop-confirm can complete final classification after the caller receives pending");
  assert.equal(lateEndpointStatus, "capture_saved", "the late confirmed endpoint supersedes the timeout's unknown marker");
  console.log("PASS: capture classification waits for both stop-confirm endpoint and Worklet drain; bounded timeout stays pending and a late endpoint safely replaces unknown status.");
}

async function verifySlowInferenceIsNotOpfsFinalizationPending() {
  const slowInference = deferred();
  let captureSaved = null;
  let pendingMarkerCalls = 0;
  let finishCalls = 0;
  const capture = Capture.createPcmCoordinator({
    appendPcm: async (_samples, _sampleRate) => 4,
    getDurableCursor: async () => 4,
    inferencePump: {
      inferenceCursorFrames: 0,
      publishSavedCursor() {},
      waitUntilCaughtUp() { return slowInference.promise; }
    },
    postToWorklet(message) { if (message.type === "ack") capture.handleMessage({ type: "drained" }); },
    onCaptureSettled(state) { captureSaved = state; },
    onFinalizationPending() { pendingMarkerCalls += 1; },
    async finish(state) { finishCalls += 1; return { captureStatus: state.captureStatus }; }
  });
  capture.handleMessage({
    type: "pcm", sourceStartFrame: 0, sourceEndFrame: 4, sampleRate: 4,
    samples: Float32Array.from([0.1, 0.2, 0.3, 0.4]).buffer
  });
  capture.handleMessage({ type: "endpoint-confirmed", sourceEndFrame: 4 });
  capture.handleMessage({ type: "drained" });
  const outcome = await capture.finishDrainWithin(5);
  assert.equal(outcome.status, "capture_saved", "a fully saved capture returns before slow inference finishes");
  assert.equal(captureSaved.captureStatus, "capture_saved");
  assert.equal(captureSaved.durableCursorFrames, 4);
  assert.equal(pendingMarkerCalls, 0, "slow inference never writes an OPFS finalization-pending marker");
  assert.equal(finishCalls, 0, "transcript finalization remains pending until inference catches up");
  slowInference.resolve();
  await capture.state.finishPromise;
  assert.equal(finishCalls, 1, "transcript finalization continues after the inference pump catches up");
  console.log("PASS: slow inference leaves OPFS capture saved and returns before transcript drain; it does not create a false OPFS-pending state.");
}

verifyCaptureAcknowledgesPersistenceWithoutWaitingForInference()
  .then(verifyCoordinatorStopsOnDelayedAppendWarning)
  .then(verifyEndpointHandshakePrecedesCaptureClassification)
  .then(verifyBoundedPendingFinalizationResponse)
  .then(verifySlowInferenceIsNotOpfsFinalizationPending)
  .catch(error => { console.error(error); process.exitCode = 1; });
