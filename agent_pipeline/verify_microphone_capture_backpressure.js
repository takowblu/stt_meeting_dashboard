const assert = require("node:assert/strict");
const Capture = require("../Antigravity_Meetings/local_stt_microphone_capture.js");
const Stream = require("../Antigravity_Meetings/local_stt_stream.js");

function deferred() {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return { promise, resolve };
}

async function waitFor(predicate, message) {
  const deadline = Date.now() + 3000;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error(message);
    await new Promise(resolve => setTimeout(resolve, 1));
  }
}

function makeRun({ blockFirst = null } = {}) {
  const calls = [];
  let active = 0;
  let maxActive = 0;
  let committedSourceCursorMs = 0;
  const firstStarted = deferred();
  return {
    calls,
    firstStarted,
    get maxActive() { return maxActive; },
    get committedSourceCursorMs() { return committedSourceCursorMs; },
    async push(samples, sampleRate, metadata) {
      active += 1;
      maxActive = Math.max(maxActive, active);
      calls.push({ samples: Float32Array.from(samples), metadata });
      if (calls.length === 1) {
        firstStarted.resolve();
        if (blockFirst) await blockFirst.promise;
      }
      committedSourceCursorMs += samples.length * 1000 / sampleRate;
      active -= 1;
    },
    async finish() { return { committedSourceCursorMs }; }
  };
}

function makeCoordinator({ store, run, onPersistenceError = () => {}, onSavedBlockError = () => {}, onStop = () => {} }) {
  const messages = [];
  const progress = [];
  const pump = Stream.createPersistedPcmInferencePump({
    store, run, recordingId: "synthetic-microphone", sampleRate: 10, batchFrames: 10,
    onProgress: item => progress.push(item)
  });
  const coordinator = Capture.createPcmCoordinator({
    appendPcm: (samples, sampleRate) => store.appendMicrophonePcm("synthetic-microphone", samples, sampleRate),
    inferencePump: pump,
    postToWorklet: message => messages.push(message),
    onPersistenceError, onSavedBlockError, onStop,
    finish: async state => ({ ...state })
  });
  return { coordinator, pump, messages, progress };
}

function chunk(samples, startFrame, sampleRate = 10) {
  return {
    type: "pcm", sourceStartFrame: startFrame, sourceEndFrame: startFrame + samples.length,
    samples: samples.slice().buffer, sampleRate
  };
}

async function verifySlowInferenceDoesNotBlockDurableCapture() {
  const persisted = [];
  const store = {
    async appendMicrophonePcm(_id, samples) {
      await new Promise(resolve => setTimeout(resolve, 1));
      persisted.push(...samples);
      return persisted.length;
    },
    async readMicrophonePcm(_id, start, count) {
      return Float32Array.from(persisted.slice(start, start + count));
    }
  };
  const slowFirstInference = deferred();
  const run = makeRun({ blockFirst: slowFirstInference });
  const { coordinator, pump, messages } = makeCoordinator({ store, run });
  const expected = Float32Array.from({ length: 120 }, (_, index) => index + 1);

  for (let start = 0; start < expected.length; start += 10) {
    coordinator.handleMessage(chunk(expected.subarray(start, start + 10), start));
  }
  await run.firstStarted.promise;
  await waitFor(() => messages.filter(item => item.type === "ack").length === 12,
    "capture acknowledgements stopped while inference was blocked");

  assert.deepEqual(Float32Array.from(persisted), expected, "all 12 seconds persist before slow inference completes");
  assert.equal(run.calls.length, 1, "only the first inference call is active during the deliberate delay");
  assert.equal(pump.inferenceCursorFrames, 0, "inference cursor remains behind while the first call is blocked");
  assert.equal(pump.savedCursorFrames, 120, "the durable cursor advances independently to 12 seconds");
  assert.equal(pump.queuedFrames, 120, "the backlog remains represented by saved frames, not pending RAM inference calls");

  slowFirstInference.resolve();
  await pump.waitUntilCaughtUp();
  coordinator.handleMessage({ type: "endpoint-confirmed", sourceEndFrame: expected.length });
  coordinator.handleMessage({ type: "drained" });
  await coordinator.finishDrain();

  assert.deepEqual(Float32Array.from(run.calls.flatMap(item => [...item.samples])), expected,
    "inference reads the exact persisted PCM in order without drops or duplicates");
  assert.ok(run.calls.every(item => item.samples.length <= 10), "inference reads remain bounded to one-second batches");
  assert.equal(run.maxActive, 1, "inference reads remain strictly sequential");
  assert.equal(pump.inferenceCursorFrames, 120, "the inference cursor catches up to the saved cursor");
  assert.equal(run.committedSourceCursorMs, 12000, "the streaming run commits the exact 12-second source interval");
  console.log("PASS: 12 seconds persist in exact PCM order while the first inference is blocked; bounded sequential reads catch up afterward.");
}

async function verifyStorageFailuresReportExactDurableBoundary() {
  for (const failureKind of ["append", "manifest"]) {
    const persisted = [];
    const savedErrors = [];
    const persistenceErrors = [];
    const stopped = [];
    let secondAppend = false;
    const store = {
      async appendMicrophonePcm(_id, samples) {
        if (secondAppend && failureKind === "append") {
          const error = new Error("synthetic PCM append failure");
          error.savedCursorFrames = persisted.length;
          throw error;
        }
        persisted.push(...samples);
        secondAppend = true;
        if (failureKind === "manifest" && persisted.length === 20) {
          const error = new Error("synthetic manifest write failure after PCM durability");
          error.savedCursorFrames = persisted.length;
          error.audioSaved = true;
          throw error;
        }
        return persisted.length;
      },
      async readMicrophonePcm(_id, start, count) {
        return Float32Array.from(persisted.slice(start, start + count));
      }
    };
    const run = makeRun();
    const { coordinator, pump, messages } = makeCoordinator({
      store, run,
      onPersistenceError: (error, state) => persistenceErrors.push({ error, state: { ...state } }),
      onSavedBlockError: (error, state) => savedErrors.push({ error, state: { ...state } }),
      onStop: error => stopped.push(error)
    });

    coordinator.handleMessage(chunk(Float32Array.from({ length: 10 }, (_, i) => i + 1), 0));
    await waitFor(() => messages.filter(item => item.type === "ack").length === 1, "first durable PCM block was not acknowledged");
    coordinator.handleMessage(chunk(Float32Array.from({ length: 10 }, (_, i) => i + 11), 10));

    if (failureKind === "append") {
      await waitFor(() => messages.some(item => item.type === "abort"), "unpersisted PCM failure did not abort capture");
      const abort = messages.find(item => item.type === "abort");
      assert.equal(abort.sourceStartFrame, 10, "append failure stops at the prior durable boundary");
      assert.equal(messages.filter(item => item.type === "ack").length, 1, "unpersisted PCM is not acknowledged");
      coordinator.handleMessage({ type: "endpoint-confirmed", sourceEndFrame: 20 });
      coordinator.handleMessage({ type: "aborted", sourceStartFrame: 10, sourceEndFrame: 20 });
      await coordinator.finishDrain();
      assert.equal(persisted.length, 10, "failed PCM append leaves only the first block durable");
      assert.deepEqual(coordinator.state.lostRange, { sourceStartFrame: 10, sourceEndFrame: 20 });
      assert.equal(persistenceErrors.length, 1);
    } else {
      await waitFor(() => messages.filter(item => item.type === "ack").length === 2,
        "audio-durable block with manifest failure was not acknowledged");
      assert.equal(persisted.length, 20, "PCM bytes remain durable despite the manifest error");
      assert.equal(coordinator.savedCursorFrames, 20, "saved cursor reports the exact post-write boundary");
      assert.equal(messages.some(item => item.type === "abort"), false, "audio-durable PCM is not mislabeled as lost");
      assert.equal(savedErrors.length, 1);
      coordinator.handleMessage({ type: "endpoint-confirmed", sourceEndFrame: 20 });
      coordinator.handleMessage({ type: "drained" });
      await coordinator.finishDrain();
      assert.equal(pump.inferenceCursorFrames, 20, "the inference pump receives the exact audio-durable boundary");
    }
    assert.equal(stopped.length, 1, "storage failure stops capture");
    console.log(`PASS: ${failureKind} failure reports its exact durable boundary and stops without claiming lost PCM is recoverable.`);
  }
}

async function main() {
  await verifySlowInferenceDoesNotBlockDurableCapture();
  await verifyStorageFailuresReportExactDurableBoundary();
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
