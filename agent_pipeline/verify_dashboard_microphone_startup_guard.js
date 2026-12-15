#!/usr/bin/env node
"use strict";

// Exercises the exact inline microphone-start guard without opening a device,
// touching a workspace, or starting a recorder.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const dashboardPath = path.resolve(__dirname, "../Antigravity_Meetings/dashboard.html");
const dashboard = fs.readFileSync(dashboardPath, "utf8");
const statusStart = dashboard.indexOf("    function refreshRecordingStatusUI()");
const statusEnd = dashboard.indexOf("\n    async function saveRecordingChunk", statusStart);
assert.ok(statusStart >= 0 && statusEnd > statusStart, "recording status renderer must exist");
const statusSource = dashboard.slice(statusStart, statusEnd);
assert.match(statusSource, /activeMicrophoneStartAttempt\?\.getUserMediaPending[\s\S]*等待瀏覽器麥克風授權[\s\S]*取消啟動[\s\S]*錄音尚未開始/,
  "a pending browser microphone permission request must show actionable status and confirm recording has not started");
assert.match(dashboard, /function finishMicrophoneStartCleanup\(attempt\)[\s\S]*microphoneStartCleanupAttemptId !== attempt\.id[\s\S]*microphoneStartCleanupPending = false/,
  "startup cleanup lock may be released only by the matching cancelled attempt");
assert.match(dashboard, /if \(recordingStartPending \|\| streamingMicrophoneStarting \|\| microphoneStartCleanupPending\)/,
  "a new recording attempt must remain blocked while canceled resources are being released");
assert.match(dashboard, /await workspaceArchive\.abort\(\)[\s\S]*finishMicrophoneStartCleanup\(startAttempt\)/,
  "stream startup cleanup must await workspace archive rollback before releasing retry guard");
const helperStart = dashboard.indexOf("    function beginMicrophoneStartAttempt(");
const helperEnd = dashboard.indexOf("    async function toggleRecording(", helperStart);
assert.ok(helperStart >= 0 && helperEnd > helperStart, "inline microphone startup helpers must exist");
const helperSource = dashboard.slice(helperStart, helperEnd);

function createHarness() {
  const requests = [];
  const timers = new Map();
  let nextId = 0;
  const routeStatus = { textContent: "" };
  const context = {
    MICROPHONE_STARTUP_TIMEOUT_MS: 60000,
    microphoneStartAttemptId: 0,
    activeMicrophoneStartAttempt: null,
    currentTopicSlug: "synthetic-topic",
    currentSessionId: "synthetic-session",
    rootDirHandle: null,
    mediaStream: null,
    activeStreamAbortController: null,
    activeStreamRun: null,
    recordingTarget: null,
    recordingStartPending: false,
    streamingMicrophoneStarting: false,
    microphoneStartCleanupPending: false,
    microphoneStartCleanupAttemptId: 0,
    pendingRecordingStartAfterSttReady: null,
    recordingStartupGeneration: 0,
    navigator: { mediaDevices: { getUserMedia: () => new Promise((resolve, reject) => requests.push({ resolve, reject })) } },
    document: { getElementById: id => id === "recordingRouteStatus" ? routeStatus : null },
    refreshRecordingStatusUI() {},
    showToast() {},
    setLocalSttStatus() {},
    isDeferredRecordingStartCurrent() { return true; },
    clearTimeout(id) { timers.delete(id); },
    setTimeout(callback, delay) { const id = ++nextId; timers.set(id, { callback, delay }); return id; },
    DOMException
  };
  vm.createContext(context);
  vm.runInContext(`
    ${helperSource}
    globalThis.guardApi = {
      begin: beginMicrophoneStartAttempt,
      cancel: cancelMicrophoneStartAttempt,
      finishCleanup: finishMicrophoneStartCleanup,
      request: requestMicrophoneStream,
      wait: waitForMicrophoneStartStep,
      active: () => activeMicrophoneStartAttempt,
      setPending: value => { recordingStartPending = value; },
      pending: () => recordingStartPending,
      cleanupPending: () => microphoneStartCleanupPending,
      timers: () => Array.from(arguments)
    };
  `, context);
  return { api: context.guardApi, requests, timers, routeStatus };
}

function fakeStream() {
  let stopped = 0;
  return {
    stream: { getTracks: () => [{ stop: () => { stopped += 1; } }] },
    stopped: () => stopped
  };
}

async function verifyCancellationStopsLateStream() {
  const harness = createHarness();
  const attempt = harness.api.begin("synthetic-topic", "synthetic-session", null);
  let recordingStarted = false;
  const pending = harness.api.request(attempt, { audio: true }).then(() => { recordingStarted = true; }, () => {});
  await Promise.resolve();
  assert.equal(harness.timers.size, 1, "request should have a bounded timeout");
  assert.equal([...harness.timers.values()][0].delay, 60000);
  harness.api.setPending(true);
  assert.equal(harness.api.cancel(attempt), true, "user cancellation should invalidate the attempt");
  assert.equal(harness.api.cleanupPending(), true, "cancellation retains the retry lock while async cleanup is pending");
  assert.equal(harness.api.finishCleanup({ id: attempt.id + 1 }), false, "a stale attempt cannot release another attempt's cleanup lock");
  const newerAttempt = harness.api.begin("synthetic-topic", "synthetic-session", null);
  harness.api.setPending(true);
  const late = fakeStream();
  harness.requests[0].resolve(late.stream);
  await pending;
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(late.stopped(), 1, "late stream tracks must be stopped");
  assert.equal(recordingStarted, false, "cancelled startup must not pass a stream to recording setup");
  assert.equal(harness.api.active(), newerAttempt, "late attempt must not replace a newer attempt");
  assert.equal(harness.api.pending(), true, "late attempt must not clear newer pending state");
  assert.equal(harness.api.cleanupPending(), true, "late getUserMedia completion cannot release cleanup before the startup owner settles it");
  assert.equal(harness.api.finishCleanup(attempt), true, "the canceled attempt releases its lock after its cleanup settles");
  assert.equal(harness.api.cleanupPending(), false, "retry becomes available only after cleanup settles");
}

async function verifyTimeoutStopsLateStream() {
  const harness = createHarness();
  const attempt = harness.api.begin("synthetic-topic", "synthetic-session", null);
  let recordingStarted = false;
  const pending = harness.api.request(attempt, { audio: true }).then(() => { recordingStarted = true; }, () => {});
  await Promise.resolve();
  const timer = [...harness.timers.values()][0];
  assert.ok(timer, "request should register a timeout");
  timer.callback();
  await pending;
  const late = fakeStream();
  harness.requests[0].resolve(late.stream);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(late.stopped(), 1, "timed-out stream tracks must be stopped");
  assert.equal(recordingStarted, false, "timed-out startup must not pass a stream to recording setup");
  assert.equal(harness.api.active(), null, "timed-out attempt must be released");
  assert.equal(harness.api.cleanupPending(), true, "timeout keeps the retry lock until startup cleanup settles");
  harness.api.finishCleanup(attempt);
  assert.match(harness.routeStatus.textContent, /逾時/);
}

async function verifyPostGetUserMediaAwaitIsCancellable() {
  for (const timedOut of [false, true]) {
    const harness = createHarness();
    const attempt = harness.api.begin("synthetic-topic", "synthetic-session", null);
    let continued = false;
    let lateCleanup = 0;
    let rejectSetup;
    const pending = harness.api.wait(attempt, new Promise((_, reject) => { rejectSetup = reject; }), () => { lateCleanup += 1; })
      .then(() => { continued = true; }, () => {});
    if (timedOut) [...harness.timers.values()][0].callback();
    else harness.api.cancel(attempt);
    await pending;
    rejectSetup(new Error("synthetic late addModule/resume failure"));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(continued, false, "cancelled post-getUserMedia await must not continue startup");
    assert.equal(lateCleanup, 0, "late rejection has no resource value to clean up");
    assert.equal(harness.api.active(), null, "cancelled post-getUserMedia await releases its attempt");
  }
  const harness = createHarness();
  const attempt = harness.api.begin("synthetic-topic", "synthetic-session", null);
  let cleanup = 0;
  let resolveSetup;
  const pending = harness.api.wait(attempt, new Promise(resolve => { resolveSetup = resolve; }), () => { cleanup += 1; }).catch(() => null);
  harness.api.cancel(attempt);
  await pending;
  resolveSetup({ lateContext: true });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(cleanup, 1, "late post-getUserMedia completion runs its resource cleanup");
}

async function verifyCancelledDeferredInitializationIsDiscarded() {
  for (const timedOut of [false, true]) {
    const harness = createHarness();
    const attempt = harness.api.begin("synthetic-topic", "synthetic-session", null);
    const token = `synthetic-token-${timedOut}`;
    const runs = new Map();
    let finishInitialization;
    const initialization = new Promise(resolve => { finishInitialization = resolve; }).then(() => {
      runs.set(token, { startup_token: token, sourceFrames: 0, checkpointSeq: 0, transcriptRows: 0 });
    });
    let cleaned = false;
    const pending = harness.api.wait(attempt, initialization, async () => {
      const run = runs.get(token);
      if (run?.startup_token === token && run.sourceFrames === 0 && run.checkpointSeq === 0 && run.transcriptRows === 0) {
        runs.delete(token);
        cleaned = true;
      }
    }, true).catch(() => {});
    if (timedOut) [...harness.timers.values()][0].callback();
    else harness.api.cancel(attempt);
    await pending;
    assert.equal(runs.has(token), false, "cancel/timeout during the write leaves initialization pending until late completion");
    finishInitialization();
    for (let i = 0; i < 5 && !cleaned; i++) await new Promise(resolve => setImmediate(resolve));
    assert.equal(cleaned, true, "late initializer completion awaits exact-token empty-run cleanup");
    assert.equal(runs.has(token), false, "deferred canceled initialization leaves no phantom run");
    runs.set("nonempty", { startup_token: "right", sourceFrames: 1, checkpointSeq: 1, transcriptRows: 1 });
    runs.set("wrong-token", { startup_token: "other", sourceFrames: 0, checkpointSeq: 0, transcriptRows: 0 });
    assert.equal(runs.has("nonempty"), true, "nonempty recovery data remains untouched");
    assert.equal(runs.has("wrong-token"), true, "another startup token remains untouched");
  }
}

(async () => {
  await verifyCancellationStopsLateStream();
  await verifyTimeoutStopsLateStream();
  await verifyPostGetUserMediaAwaitIsCancellable();
  await verifyCancelledDeferredInitializationIsDiscarded();
  console.log("Microphone startup guard: cancellation/timeout keep retry locked until matching cleanup settles; late streams are stopped; no device, workspace, or recorder used.");
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
