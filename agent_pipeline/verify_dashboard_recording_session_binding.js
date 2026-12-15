const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const html = fs.readFileSync(path.resolve(__dirname, "../Antigravity_Meetings/dashboard.html"), "utf8").replace(/\r\n/g, "\n");
const helperStart = html.indexOf("    function beginMicrophoneStartAttempt(");
const start = html.indexOf("    async function toggleRecording(");
const end = html.indexOf("\n    function chunkNumberFromName", start);
assert.ok(helperStart >= 0 && start > helperStart && end > start, "canonical microphone startup helper and recording lifecycle exist");
const startupHelpers = html.slice(helperStart, start);
const routeHelperStart = html.indexOf("    function refreshRecordingRouteStatus(");
const routeHelperEnd = html.indexOf("\n    function refreshRecordingStatusUI()", routeHelperStart);
const routeHelperSource = html.slice(routeHelperStart, routeHelperEnd);
assert.ok(routeHelperStart >= 0 && routeHelperEnd > routeHelperStart, "recording destination status helper exists");
const source = `${routeHelperSource}\n${startupHelpers}\n${html.slice(start, end)}`;
const switchTopicStart = html.indexOf("    function switchTopic(newSlug) {");
const switchSessionStart = html.indexOf("    function switchSession(newSessionId) {");
const renderViewsStart = html.indexOf("    function renderAllViews()", switchSessionStart);
assert.ok(switchTopicStart >= 0 && switchSessionStart > switchTopicStart && renderViewsStart > switchSessionStart);
assert.match(html.slice(switchTopicStart, switchSessionStart), /refreshRecordingRouteStatus\(\)/,
  "changing topic refreshes the recording destination status");
assert.match(html.slice(switchSessionStart, renderViewsStart), /refreshRecordingRouteStatus\(\)/,
  "changing session refreshes the recording destination status");
assert.match(startupHelpers, /currentTopicSlug\s*===\s*attempt\.topicSlug\s*&&\s*currentSessionId\s*===\s*attempt\.sessionId\s*&&\s*rootDirHandle\s*===\s*attempt\.rootHandle/,
  "each microphone startup attempt remains bound to its original topic, session, and workspace");
assert.match(source, /const stream = await requestMicrophoneStream\(startAttempt,\s*constraints\);[\s\S]*?if \(!isMicrophoneStartAttemptCurrent\(startAttempt\)\) return;/,
  "recording setup cannot consume a stream after its captured session attempt becomes stale");

function deferred() {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return { promise, resolve };
}

class FakeElement {
  constructor() { this.disabled = false; this.hidden = false; this.textContent = ""; this.className = ""; this.innerHTML = ""; this.value = ""; }
}

function verifyRecordingDestinationStatusTracksSelection() {
  const routeStatus = new FakeElement();
  let currentTopicSlug = "topic-A";
  let currentSessionId = "session-A";
  let rootDirHandle = { name: "Browser Temporary Workspace" };
  let activeStreamingMicrophone = null;
  let isRecordingActive = false;
  let recordingTarget = null;
  let recordingStopEventPending = false;
  let recordingFinalizing = false;
  let failedRecordingSave = null;
  let deferredRecordingRouteMessages = [];
  const refresh = new Function("document", "activeStreamingMicrophone", "isRecordingActive", "recordingTarget", "recordingStopEventPending", "recordingFinalizing", "failedRecordingSave", "deferredRecordingRouteMessages", "rootDirHandle", "currentTopicSlug", "currentSessionId",
    `${routeHelperSource}\nreturn refreshRecordingRouteStatus;`)({ getElementById: id => id === "recordingRouteStatus" ? routeStatus : null },
    activeStreamingMicrophone, isRecordingActive, recordingTarget, recordingStopEventPending, recordingFinalizing, failedRecordingSave, deferredRecordingRouteMessages, rootDirHandle, currentTopicSlug, currentSessionId);

  refresh();
  assert.equal(routeStatus.textContent, "錄音將保存至 Browser Temporary Workspace · topic-A/session-A");
  currentTopicSlug = "topic-B";
  currentSessionId = "session-B";
  deferredRecordingRouteMessages = [];
  const refreshForSelection = new Function("document", "activeStreamingMicrophone", "isRecordingActive", "recordingTarget", "recordingStopEventPending", "recordingFinalizing", "failedRecordingSave", "deferredRecordingRouteMessages", "rootDirHandle", "currentTopicSlug", "currentSessionId",
    `${routeHelperSource}\nreturn refreshRecordingRouteStatus;`)({ getElementById: id => id === "recordingRouteStatus" ? routeStatus : null },
    activeStreamingMicrophone, isRecordingActive, recordingTarget, recordingStopEventPending, recordingFinalizing, failedRecordingSave, deferredRecordingRouteMessages, rootDirHandle, currentTopicSlug, currentSessionId);
  refreshForSelection();
  assert.equal(routeStatus.textContent, "錄音將保存至 Browser Temporary Workspace · topic-B/session-B", "destination follows the selected session");

  routeStatus.textContent = "OPFS 原始音訊已保存；串流仍在收尾 · topic-B/session-B";
  activeStreamingMicrophone = { topicSlug: "topic-B", sessionId: "session-B" };
  deferredRecordingRouteMessages = [];
  const refreshWhileRecording = new Function("document", "activeStreamingMicrophone", "isRecordingActive", "recordingTarget", "recordingStopEventPending", "recordingFinalizing", "failedRecordingSave", "deferredRecordingRouteMessages", "rootDirHandle", "currentTopicSlug", "currentSessionId",
    `${routeHelperSource}\nreturn refreshRecordingRouteStatus;`)({ getElementById: id => id === "recordingRouteStatus" ? routeStatus : null },
    activeStreamingMicrophone, isRecordingActive, recordingTarget, recordingStopEventPending, recordingFinalizing, failedRecordingSave, deferredRecordingRouteMessages, rootDirHandle, currentTopicSlug, currentSessionId);
  refreshWhileRecording();
  assert.equal(routeStatus.textContent, "OPFS 原始音訊已保存；串流仍在收尾 · topic-B/session-B", "selection refresh does not erase active recording status");
  refreshWhileRecording("A 工作區分段已保存");
  assert.equal(routeStatus.textContent, "OPFS 原始音訊已保存；串流仍在收尾 · topic-B/session-B", "a delayed archive result does not overwrite another active capture");
  const refreshWithNewOwner = (isActive, target) => new Function("document", "activeStreamingMicrophone", "isRecordingActive", "recordingTarget", "recordingStopEventPending", "recordingFinalizing", "failedRecordingSave", "deferredRecordingRouteMessages", "rootDirHandle", "currentTopicSlug", "currentSessionId",
    `${routeHelperSource}\nreturn refreshRecordingRouteStatus;`)({ getElementById: id => id === "recordingRouteStatus" ? routeStatus : null },
    null, isActive, target, false, false, null, deferredRecordingRouteMessages, rootDirHandle, currentTopicSlug, currentSessionId);
  refreshWithNewOwner(true, { topicSlug: "topic-B", sessionId: "session-B" })();
  assert.equal(routeStatus.textContent, "OPFS 原始音訊已保存；串流仍在收尾 · topic-B/session-B", "a new ordinary recording owner keeps its route status");
  refreshWithNewOwner(false, null)();
  assert.equal(routeStatus.textContent, "A 工作區分段已保存；錄音將保存至 Browser Temporary Workspace · topic-B/session-B", "the deferred archive result appears after the new recording settles");
  console.log("PASS: recording destination follows topic/session selection and does not overwrite the active recording route.");
}

async function verifyDelayedOnstopAndWriteStayBoundToRecordingOwner() {
  const ids = ["btnRecToggle", "btnCutManual", "micSelector", "recDot", "btnStopRecordingDuringRefresh", "recTimerText", "recordingRouteStatus", "btnRetryRecordingSave", "chunkCountText", "audioUploadStatus"];
  const elements = new Map(ids.map(id => [id, new FakeElement()]));
  const messages = [];
  const recorders = [];
  const writes = [];
  const pendingWrite = deferred();
  const stream = { getTracks: () => [{ stop() {} }] };
  let getUserMediaCalls = 0;
  class FakeMediaRecorder {
    static isTypeSupported() { return true; }
    constructor(_stream, options = {}) { this.mimeType = options.mimeType || "audio/webm"; this.state = "inactive"; recorders.push(this); }
    start() { this.state = "recording"; }
    stop() { this.state = "inactive"; }
    emitDelayedStop() {
      this.ondataavailable({ data: new Blob(["synthetic-A-segment"], { type: this.mimeType }) });
      return this.onstop();
    }
  }
  const api = new Function(
    "document", "navigator", "MediaRecorder", "Blob", "setInterval", "clearInterval", "setTimeout", "clearTimeout",
    "ensureDirectoryAuthorized", "enumerateAudioInputs", "saveChunkToInbox", "showToast", "alert", "console", "disableLocalStt",
    "currentTopicSlug", "currentSessionId", "rootDirHandle", "isAudioImportActive", "mediaStream", "mediaRecorder",
    "audioChunks", "isRecordingActive", "deferredRecordingRouteMessages", "recordingStartTime", "timerIntervalId", "chunkIntervalSec", "workspaceArchiveSegmentSec", "chunkCounter",
    "autoChunkTimerId", "recordingTarget", "recordingPendingSaves", "recordingFinalizing", "recordingStopEventPending", "failedRecordingSave",
    "recordingStartPending", "streamingMicrophoneStarting", "microphoneStartCleanupPending", "microphoneStartCleanupAttemptId", "activeStreamingMicrophone", "localSttEnabled", "localSttWorkerReady", "localSttStreamingMode", "recordingSttPromptTarget", "recordingSttBypassTarget", "pendingRecordingStartAfterSttReady", "recordingStartupGeneration",
    "MICROPHONE_STARTUP_TIMEOUT_MS", "microphoneStartAttemptId", "activeMicrophoneStartAttempt", "activeStreamAbortController", "activeStreamRun",
    "openRecordingSttPrompt", "setLocalSttStatus",
    `${source}\nreturn {
      toggleRecording, stopAllRecording, triggerManualChunk, retryFailedRecordingSave, refreshRecordingStatusUI,
      setSelected(topic, session) { currentTopicSlug = topic; currentSessionId = session; refreshRecordingStatusUI(); refreshRecordingRouteStatus(); },
      getState() { return { currentTopicSlug, currentSessionId, recordingTarget, recordingPendingSaves, recordingFinalizing, recordingStopEventPending, failedRecordingSave, isRecordingActive }; },
      getElement: id => document.getElementById(id)
    };`
  )(
    { getElementById: id => elements.get(id) },
    { mediaDevices: { getUserMedia: async () => { getUserMediaCalls += 1; return stream; } } },
    FakeMediaRecorder, Blob, () => 1, () => {}, () => 1, () => {},
    async () => true, async () => {},
    async (blob, _metadata, target) => { writes.push({ blob, target }); return writes.length === 1 ? pendingWrite.promise : true; },
    message => messages.push(message), message => { throw new Error(message); }, { warn() {} }, () => {},
    "topic-A", "session-A", { name: "root-A", async queryPermission() { return "granted"; } }, false, null, null, [], false, [], 0, null, 60, 60, 0, null, null, 0, false, false, null,
    false, false, false, 0, null, true, true, false, null, null, null, 0,
    60000, 0, null, null, null,
    () => { throw new Error("STT prompt must not open for a ready workspace route"); }, () => {}
  );

  await api.toggleRecording();
  assert.equal(recorders.length, 1, "first microphone recording starts");
  assert.deepEqual(api.getState().recordingTarget && [api.getState().recordingTarget.topicSlug, api.getState().recordingTarget.sessionId], ["topic-A", "session-A"]);

  api.getElement("recordingRouteStatus").textContent = "錄音進行中 · topic-A/session-A";
  api.triggerManualChunk();
  assert.equal(api.getState().recordingStopEventPending, true, "stop event remains pending after MediaRecorder becomes inactive");
  api.setSelected("topic-B", "session-B");
  assert.match(api.getElement("recTimerText").textContent, /topic-A\/session-A/, "owner remains visible while another session is selected");
  api.stopAllRecording();
  assert.equal(api.getState().recordingTarget.sessionId, "session-A", "Stop during delayed onstop preserves original target");
  assert.equal(api.getElement("btnRecToggle").disabled, true, "new recording remains blocked while onstop is unresolved");
  await api.toggleRecording();
  assert.equal(getUserMediaCalls, 1, "blocked second start does not request a new microphone stream");

  const onstopTask = recorders[0].emitDelayedStop();
  assert.equal(writes.length, 1, "delayed onstop reaches the save callback");
  assert.deepEqual([writes[0].target.topicSlug, writes[0].target.sessionId, writes[0].target.rootHandle.name], ["topic-A", "session-A", "root-A"], "segment bytes are saved only to captured A target");
  assert.equal(api.getState().recordingPendingSaves, 1, "pending final write is tracked");
  assert.equal(api.getElement("btnRecToggle").disabled, true, "new recording stays blocked during final write");

  pendingWrite.resolve(false);
  await onstopTask;
  assert.equal(api.getState().recordingTarget.sessionId, "session-A", "failed final save retains original owner");
  assert.equal(api.getElement("btnRetryRecordingSave").hidden, false, "failed final save exposes retry recovery");
  assert.equal(api.getElement("btnRecToggle").disabled, true, "failed final save continues to block another start");
  await api.retryFailedRecordingSave();
  assert.equal(writes.length, 2, "explicit retry reuses the retained segment");
  assert.deepEqual([writes[1].target.topicSlug, writes[1].target.sessionId, writes[1].target.rootHandle.name], ["topic-A", "session-A", "root-A"], "retry remains bound to the original destination");
  assert.equal(api.getState().recordingTarget, null, "target clears only after final save resolves");
  assert.equal(api.getElement("btnRecToggle").disabled, false, "recording can start after final save completes");
  assert.equal(api.getElement("recordingRouteStatus").textContent, "本次錄音 topic-A/session-A 的分段已全部保存；錄音將保存至 root-A · topic-B/session-B", "the completed A recording and next destination B are both visible");
  await api.toggleRecording();
  assert.equal(recorders.length, 2, "a new recording can then start for selected session B");
  assert.deepEqual([api.getState().recordingTarget.topicSlug, api.getState().recordingTarget.sessionId], ["topic-B", "session-B"]);

  console.log("PASS: delayed onstop after A→B selection change saves bytes with A's captured topic/session/root and displays A as owner.");
  console.log("PASS: Stop during delayed onstop blocks another start; failed final save remains visible and retry writes to A before B may start.");
}

verifyRecordingDestinationStatusTracksSelection();

verifyDelayedOnstopAndWriteStayBoundToRecordingOwner().catch(error => {
  console.error("FAIL: recording session binding:", error);
  process.exitCode = 1;
});
