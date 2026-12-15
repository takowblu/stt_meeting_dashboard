const assert = require("node:assert/strict");
const Stream = require("../Antigravity_Meetings/local_stt_stream.js");
const Capture = require("../Antigravity_Meetings/local_stt_microphone_capture.js");

class FakeFileHandle {
  constructor() { this.kind = "file"; this.bytes = new Uint8Array(0); this.failNextWrite = false; }
  async getFile() { return new Blob([this.bytes]); }
  async createWritable({ keepExistingData = false } = {}) {
    let bytes = keepExistingData ? this.bytes.slice() : new Uint8Array(0);
    let position = keepExistingData ? bytes.length : 0;
    const handle = this;
    return {
      async seek(value) { position = value; },
      async write(value) {
        if (handle.failNextWrite) { handle.failNextWrite = false; throw new Error("synthetic OPFS write failure"); }
        const chunk = value instanceof Blob ? new Uint8Array(await value.arrayBuffer())
          : new Uint8Array(value.buffer || value, value.byteOffset || 0, value.byteLength);
        const next = new Uint8Array(Math.max(bytes.length, position + chunk.length));
        next.set(bytes); next.set(chunk, position); bytes = next; position += chunk.length;
      },
      async close() { handle.bytes = bytes; },
      async abort() {}
    };
  }
}

class FakeDirectoryHandle {
  constructor() { this.kind = "directory"; this.directories = new Map(); this.files = new Map(); }
  async getDirectoryHandle(name, { create = false } = {}) {
    if (!this.directories.has(name)) {
      if (!create) throw Object.assign(new Error("missing directory"), { name: "NotFoundError" });
      this.directories.set(name, new FakeDirectoryHandle());
    }
    return this.directories.get(name);
  }
  async getFileHandle(name, { create = false } = {}) {
    if (!this.files.has(name)) {
      if (!create) throw Object.assign(new Error("missing file"), { name: "NotFoundError" });
      this.files.set(name, new FakeFileHandle());
    }
    return this.files.get(name);
  }
  async *entries() {
    for (const entry of this.directories) yield entry;
    for (const entry of this.files) yield entry;
  }
}

async function verifyMicrophoneRecoveryOutcomes() {
  const sampleRate = 4;
  const makeOptions = (durableFrames, endpointFrames = null, useManifestEndpoint = false) => {
    const source = Float32Array.from({ length: durableFrames }, (_, index) => index + 0.25);
    const pushed = [];
    let finishCalled = false;
    let pauseMetadata = null;
    const store = {
      async reconcileMicrophonePcmManifest() { return { actualFrames: durableFrames, manifest: { saved_cursor_frames: durableFrames } }; },
      async readMicrophonePcm(_id, start, count) { return source.slice(start, start + count); }
    };
    const finalizationMarker = endpointFrames === null || useManifestEndpoint ? null : {
      recording_id: "mic-recovery", status: "finalization_pending", source_endpoint_frames: endpointFrames,
      durable_cursor_frames: Math.min(durableFrames, endpointFrames), sample_rate: sampleRate
    };
    return {
      pushed, get finishCalled() { return finishCalled; }, get pauseMetadata() { return pauseMetadata; },
      options: {
        store, recordingId: "mic-recovery", manifest: {
          recording_id: "mic-recovery", source_kind: "microphone_pcm", sample_rate: sampleRate,
          ...(useManifestEndpoint && endpointFrames !== null ? { capture_endpoint_frames: endpointFrames, capture_status: durableFrames === endpointFrames ? "capture_saved" : "capture_partial" } : {})
        },
        checkpoint: { recording_id: "mic-recovery", source_cursor_ms: 0, window_seq: 0 },
        initialSnapshot: { recording_id: "mic-recovery", window_seq: 0 }, finalizationMarker,
        leftContextMs: 0,
        createRun() {
          return {
            async push(samples) { pushed.push(...samples); },
            async finish() { finishCalled = true; return { finalized: true }; },
            async pause(_reason, metadata) { pauseMetadata = metadata; return { paused: true }; }
          };
        }
      }
    };
  };

  const complete = makeOptions(8, 8);
  const completed = await Stream.recoverMicrophonePcmRun(complete.options);
  assert.equal(completed.status, "finalized", "a confirmed endpoint fully present in OPFS can be finalized after reload");
  assert.equal(complete.finishCalled, true);
  assert.equal(complete.pushed.length, 8);

  const manifestComplete = makeOptions(8, 8, true);
  const manifestRecovered = await Stream.recoverMicrophonePcmRun(manifestComplete.options);
  assert.equal(manifestRecovered.status, "finalized", "a confirmed manifest endpoint survives reload without a pending sidecar");
  assert.equal(manifestComplete.finishCalled, true);
  assert.equal(manifestComplete.pushed.length, 8);

  const endpointSidecar = makeOptions(8);
  endpointSidecar.options.captureEndpoint = {
    recording_id: "mic-recovery", status: "capture_saved", endpoint_frames: 8,
    durable_cursor_frames: 8, sample_rate: sampleRate
  };
  const sidecarRecovered = await Stream.recoverMicrophonePcmRun(endpointSidecar.options);
  assert.equal(sidecarRecovered.status, "finalized", "a separately persisted capture endpoint survives a failed manifest update");
  assert.equal(endpointSidecar.finishCalled, true);
  assert.equal(endpointSidecar.pushed.length, 8);

  const knownTail = makeOptions(5, 8);
  const paused = await Stream.recoverMicrophonePcmRun(knownTail.options);
  assert.equal(paused.status, "paused_with_unsaved_tail");
  assert.deepEqual(paused.lostRange, { start_frame: 5, end_frame: 8 }, "a confirmed unsaved endpoint range remains explicit");
  assert.equal(knownTail.pauseMetadata.endpoint_status, "confirmed_with_unsaved_tail");

  const unknownEnd = makeOptions(5);
  const interrupted = await Stream.recoverMicrophonePcmRun(unknownEnd.options);
  assert.equal(interrupted.status, "endpoint_unknown", "a page interruption without a marker cannot be called a complete recording");
  assert.equal(unknownEnd.finishCalled, false);
  assert.equal(unknownEnd.pauseMetadata.endpoint_status, "unknown_after_interruption");
  console.log("PASS: microphone reload recovery finalizes only a confirmed complete endpoint, preserves confirmed unsaved tails, and leaves unknown interruption endpoints incomplete.");
}

async function verify() {
  const root = new FakeDirectoryHandle();
  const store = Stream.createOpfsRunStore({ async getDirectory() { return root; } });
  const sampleRate = 1000;
  const recordingId = "mic-slow-pcm";
  const totalFrames = sampleRate * 12;
  const source = Float32Array.from({ length: totalFrames }, (_, frame) => ((frame * 37) % 997) / 997);
  await store.initializeMicrophone(recordingId, { topic_slug: "synthetic", session_id: "slow-inference", sample_rate: sampleRate });

  const inferred = [];
  let active = 0;
  let maxActive = 0;
  let maxRead = 0;
  let committedCursorMs = 0;
  const run = {
    async push(samples, rate) {
      active += 1; maxActive = Math.max(maxActive, active); maxRead = Math.max(maxRead, samples.length);
      await new Promise(resolve => setTimeout(resolve, 2));
      inferred.push(...samples);
      committedCursorMs += samples.length * 1000 / rate;
      active -= 1;
    },
    get committedSourceCursorMs() { return committedCursorMs; }
  };
  const pump = Stream.createPersistedPcmInferencePump({ store, run, recordingId, sampleRate, batchFrames: 100 });
  for (let start = 0; start < totalFrames; start += 100) {
    const end = Math.min(totalFrames, start + 100);
    const savedCursor = await store.appendMicrophonePcm(recordingId, source.slice(start, end), sampleRate);
    pump.publishSavedCursor(savedCursor);
  }
  await pump.waitUntilCaughtUp();
  assert.deepEqual(Float32Array.from(inferred), source, "all 12 seconds of PCM reach inference in exact source order");
  assert.equal(pump.savedCursorFrames, totalFrames, "saved cursor reflects completed OPFS writes");
  await store.saveFinalizationPending(recordingId, {
    source_endpoint_frames: totalFrames + sampleRate, durable_cursor_frames: totalFrames, sample_rate: sampleRate,
    pending_range: { sourceStartFrame: totalFrames }, checkpoint_window_seq: 3, transcript_revision: 3
  });
  const pendingRun = (await store.listRuns()).find(runInfo => runInfo.recording_id === recordingId);
  assert.equal(pendingRun.finalization_pending, true, "an unknown end state has a distinct recoverable sidecar marker");
  assert.equal(pendingRun.finalization.source_endpoint_frames, totalFrames + sampleRate);
  assert.equal(pendingRun.finalization.durable_cursor_frames, totalFrames);
  assert.equal(pendingRun.finalization.pending_range.source_start_frame, totalFrames);
  const reconciled = await store.reconcileMicrophonePcmManifest(recordingId, sampleRate);
  assert.equal(reconciled.actualFrames, totalFrames, "reload recovery derives the durable cursor from actual PCM bytes");
  assert.equal(reconciled.manifest.saved_cursor_frames, totalFrames, "the manifest is rebased only to actual complete OPFS frames");
  assert.equal(pump.inferenceCursorFrames, totalFrames, "inference cursor catches the saved cursor");
  assert.equal(maxActive, 1, "inference remains sequential");
  assert.ok(maxRead <= 100, "the pump reads at most one bounded 100-frame batch into memory");
  assert.equal(committedCursorMs, 12000, "the committed inference cursor is tracked independently");
  pump.close();
  await verifyMicrophoneRecoveryOutcomes();

  const failureRoot = new FakeDirectoryHandle();
  const failureStore = Stream.createOpfsRunStore({ async getDirectory() { return failureRoot; } });
  const failureRunId = "mic-opfs-failure";
  await failureStore.initializeMicrophone(failureRunId, { topic_slug: "synthetic", session_id: "storage-failure" });
  await failureStore.appendMicrophonePcm(failureRunId, new Float32Array([0.1, 0.2, 0.3]), sampleRate);
  const namespace = await failureRoot.getDirectoryHandle("local-stt-stream-v1");
  const directory = await namespace.getDirectoryHandle(failureRunId);
  (await directory.getFileHandle("source-audio.pcm")).failNextWrite = true;
  await assert.rejects(() => failureStore.appendMicrophonePcm(failureRunId, new Float32Array([0.4, 0.5]), sampleRate), error => {
    assert.equal(error.savedCursorFrames, 3);
    assert.equal(error.savedCursorMs, 3);
    assert.match(error.message, /本區塊未確認保存/);
    return true;
  });
  assert.equal(await failureStore.getMicrophonePcmSavedCursor(failureRunId), 3, "failed append leaves its earlier durable prefix intact");

  const indexFailureRoot = new FakeDirectoryHandle();
  const indexFailureStore = Stream.createOpfsRunStore({ async getDirectory() { return indexFailureRoot; } });
  const indexFailureRunId = "mic-manifest-index-failure";
  await indexFailureStore.initializeMicrophone(indexFailureRunId, { topic_slug: "synthetic", session_id: "manifest-index-failure" });
  await indexFailureStore.appendMicrophonePcm(indexFailureRunId, new Float32Array([0.1, 0.2, 0.3]), sampleRate);
  const indexNamespace = await indexFailureRoot.getDirectoryHandle("local-stt-stream-v1");
  const indexDirectory = await indexNamespace.getDirectoryHandle(indexFailureRunId);
  (await indexDirectory.getFileHandle("recording-manifest.json")).failNextWrite = true;
  await assert.rejects(() => indexFailureStore.appendMicrophonePcm(indexFailureRunId, new Float32Array([0.4, 0.5]), sampleRate), error => {
    assert.equal(error.savedCursorFrames, 5);
    assert.equal(error.savedCursorMs, 5);
    assert.equal(error.audioSaved, true, "source PCM is durable even though its manifest cursor update failed");
    assert.match(error.message, /OPFS PCM 已保存至 5 frame/);
    return true;
  });
  assert.equal(await indexFailureStore.getMicrophonePcmSavedCursor(indexFailureRunId), 5, "the actual saved prefix includes audio whose manifest update failed");
  assert.deepEqual(await indexFailureStore.readMicrophonePcm(indexFailureRunId, 3, 2), new Float32Array([0.4, 0.5]), "the exact saved-audio boundary remains readable");
  const endpointRunId = "mic-capture-endpoint";
  await indexFailureStore.initializeMicrophone(endpointRunId, { topic_slug: "synthetic", session_id: "capture-endpoint", sample_rate: sampleRate });
  await indexFailureStore.appendMicrophonePcm(endpointRunId, Float32Array.from([0.1, 0.2, 0.3, 0.4]), sampleRate);
  const captureState = await indexFailureStore.markMicrophoneCaptureEndpoint(endpointRunId, 4, sampleRate);
  assert.equal(captureState.status, "capture_saved", "a fully durable endpoint is recorded in the source manifest");
  assert.equal(captureState.manifest.capture_endpoint_frames, 4);
  assert.equal(captureState.manifest.saved_cursor_frames, 4);
  await assert.rejects(() => indexFailureStore.markMicrophoneCaptureEndpoint(endpointRunId, null, sampleRate), /endpoint/, "null is not a valid confirmed endpoint even when the durable cursor is zero");
  const endpointDirectory = await indexFailureRoot.getDirectoryHandle("local-stt-stream-v1").then(namespace => namespace.getDirectoryHandle(endpointRunId));
  endpointDirectory.files.delete("capture-endpoint.json");
  const legacyEndpoint = await indexFailureStore.markMicrophoneCaptureEndpointUnknown(endpointRunId, sampleRate, "late unknown callback");
  assert.equal(legacyEndpoint.status, "capture_saved", "a legacy manifest's confirmed endpoint is not downgraded by a late unknown marker");
  assert.equal(legacyEndpoint.captureEndpoint.endpoint_frames, 4);
  const unknownEndpointRunId = "mic-unknown-endpoint";
  await indexFailureStore.initializeMicrophone(unknownEndpointRunId, { topic_slug: "synthetic", session_id: "unknown-endpoint", sample_rate: sampleRate });
  const unknownEndpointState = await indexFailureStore.markMicrophoneCaptureEndpointUnknown(unknownEndpointRunId, sampleRate, "missing stop-confirm");
  assert.equal(unknownEndpointState.status, "endpoint_unknown");
  await indexFailureStore.saveCheckpoint(unknownEndpointRunId, {
    recording_id: unknownEndpointRunId, window_seq: 0, transcript_revision: 0,
    finalized_through_ms: 0, source_cursor_ms: 0, status: "paused", transcript_durable: true
  });
  const listedUnknownEndpoint = (await indexFailureStore.listRuns()).find(item => item.recording_id === unknownEndpointRunId);
  assert.equal(listedUnknownEndpoint.capture_endpoint_unknown, true, "unknown capture remains visible after a terminal transcript checkpoint");
  assert.equal(listedUnknownEndpoint.capture_endpoint_confirmed, false, "unknown endpoint never becomes a confirmed endpoint");
  const sidecarRunId = "mic-endpoint-sidecar";
  await indexFailureStore.initializeMicrophone(sidecarRunId, { topic_slug: "synthetic", session_id: "endpoint-sidecar", sample_rate: sampleRate });
  await indexFailureStore.appendMicrophonePcm(sidecarRunId, Float32Array.from([0.5, 0.6, 0.7, 0.8]), sampleRate);
  const sidecarNamespace = await indexFailureRoot.getDirectoryHandle("local-stt-stream-v1");
  const sidecarDirectory = await sidecarNamespace.getDirectoryHandle(sidecarRunId);
  (await sidecarDirectory.getFileHandle("recording-manifest.json")).failNextWrite = true;
  const sidecarCapture = await indexFailureStore.markMicrophoneCaptureEndpoint(sidecarRunId, 4, sampleRate);
  assert.ok(sidecarCapture.manifestError, "manifest-index failure is reported after the independent endpoint sidecar is durable");
  const sidecarJson = JSON.parse(await (await sidecarDirectory.getFileHandle("capture-endpoint.json")).getFile().then(file => file.text()));
  assert.equal(sidecarJson.endpoint_frames, 4);
  const listedSidecarRun = (await indexFailureStore.listRuns()).find(item => item.recording_id === sidecarRunId);
  assert.equal(listedSidecarRun.capture_endpoint_confirmed, true, "run listing recognizes the endpoint sidecar after manifest failure");
  assert.equal(listedSidecarRun.capture_saved_stt_draining, true, "saved audio remains recoverable after manifest failure");

  const lateEndpointRoot = new FakeDirectoryHandle();
  const lateEndpointStore = Stream.createOpfsRunStore({ async getDirectory() { return lateEndpointRoot; } });
  const lateEndpointRunId = "mic-late-stop-confirm";
  await lateEndpointStore.initializeMicrophone(lateEndpointRunId, { topic_slug: "synthetic", session_id: "late-stop-confirm", sample_rate: sampleRate });
  let resolveAppendStarted;
  const appendStarted = new Promise(resolve => { resolveAppendStarted = resolve; });
  let releaseAppend;
  const appendGate = new Promise(resolve => { releaseAppend = resolve; });
  let pendingMarkerWrite;
  const lateCapture = Capture.createPcmCoordinator({
    appendPcm: async (samples, rate) => {
      resolveAppendStarted();
      await appendGate;
      return lateEndpointStore.appendMicrophonePcm(lateEndpointRunId, samples, rate);
    },
    getDurableCursor: () => lateEndpointStore.getMicrophonePcmSavedCursor(lateEndpointRunId),
    onCaptureSettled: state => lateEndpointStore.markMicrophoneCaptureEndpoint(lateEndpointRunId, state.endpointFrames, sampleRate),
    inferencePump: { inferenceCursorFrames: 0, publishSavedCursor() {}, async waitUntilCaughtUp() {} },
    postToWorklet() {},
    onFinalizationPending: () => {
      pendingMarkerWrite = lateEndpointStore.markMicrophoneCaptureEndpointUnknown(lateEndpointRunId, sampleRate, "synthetic delayed stop-confirm");
      return pendingMarkerWrite;
    },
    async finish() {
      return lateEndpointStore.saveCheckpoint(lateEndpointRunId, {
        recording_id: lateEndpointRunId, window_seq: 0, transcript_revision: 0,
        finalized_through_ms: 0, source_cursor_ms: 4, status: "finalized", transcript_durable: true
      });
    }
  });
  lateCapture.handleMessage({
    type: "pcm", sourceStartFrame: 0, sourceEndFrame: 4, sampleRate,
    samples: Float32Array.from([0.1, 0.2, 0.3, 0.4]).buffer
  });
  await appendStarted;
  const pendingCapture = lateCapture.finishDrainWithin(5);
  releaseAppend();
  const pendingOutcome = await pendingCapture;
  assert.equal(pendingOutcome.status, "finalization_pending", "a delayed stop-confirm returns the bounded pending state");
  await pendingMarkerWrite;
  const unknownBeforeLateAck = (await lateEndpointStore.listRuns()).find(item => item.recording_id === lateEndpointRunId);
  assert.equal(unknownBeforeLateAck.capture_endpoint_unknown, true, "deadline state is durably visible while the endpoint is unknown");
  lateCapture.handleMessage({ type: "endpoint-confirmed", sourceEndFrame: 4 });
  lateCapture.handleMessage({ type: "drained" });
  await lateCapture.state.capturePromise;
  await lateCapture.state.finishPromise;
  const confirmedAfterLateAck = (await lateEndpointStore.listRuns()).find(item => item.recording_id === lateEndpointRunId);
  assert.equal(confirmedAfterLateAck.capture_endpoint_confirmed, true, "a late stop-confirm replaces the durable unknown sidecar");
  assert.equal(confirmedAfterLateAck.capture_endpoint.status, "capture_saved");
  assert.equal(confirmedAfterLateAck.capture_endpoint.endpoint_frames, 4);
  assert.equal(confirmedAfterLateAck.capture_endpoint.durable_cursor_frames, 4);
  assert.equal(confirmedAfterLateAck.checkpoint.status, "finalized", "the late confirmation can finish transcript checkpointing");
  console.log("PASS: 12 seconds of synthetic PCM persist during deliberately slow inference; bounded sequential OPFS reads reproduce every sample and both cursors converge.");
  console.log("PASS: simulated OPFS write failure reports the exact saved frame/time boundary and does not claim the failed block is recoverable.");
  console.log("PASS: a manifest-index failure reports audio that reached OPFS as saved and exposes its exact frame/time cursor.");
  console.log("PASS: a separate finalization marker records endpoint and durable cursor without overwriting the transcript checkpoint.");
  console.log("PASS: reload reconciliation derives complete Float32 frames from the PCM file and safely rebases the manifest cursor.");
  console.log("PASS: a confirmed capture endpoint and durable frame cursor are persisted in the manifest for reload recovery.");
  console.log("PASS: an independent capture-endpoint sidecar survives manifest-index failure and remains available to reload recovery.");
  console.log("PASS: a delayed stop-confirm first persists endpoint-unknown, then replaces it with the exact capture-saved sidecar and finalizes the checkpoint.");
  console.log("LIMIT: synthetic storage and inference only; no real microphone, browser OPFS, Chrome timing, or ASR model behavior is covered.");
}

verify().catch(error => { console.error(error); process.exitCode = 1; });
