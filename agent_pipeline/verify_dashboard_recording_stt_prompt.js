const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.resolve(__dirname, "../Antigravity_Meetings/dashboard.html"), "utf8").replace(/\r\n/g, "\n");
const promptMarkup = html.slice(html.indexOf("<div id=\"recordingSttPromptModal\""), html.indexOf("<!-- 需要工作區直寫功能時顯示", html.indexOf("<div id=\"recordingSttPromptModal\"")));
const copyStart = html.indexOf("    function openRecordingSttPrompt(");
const copyEnd = html.indexOf("\n    function closeRecordingSttPrompt", copyStart);
const promptCopy = promptMarkup + html.slice(copyStart, copyEnd);
assert.doesNotMatch(promptCopy, /模型就緒後，請再次按下錄音|启用|浏览器|文件夹|暂存于|就绪/, "對話框使用繁體中文，且不再要求第二次按錄音");
const toggleStart = html.indexOf("    async function toggleRecording(");
const toggleEnd = html.indexOf("\n    function stopAllRecording()", toggleStart);
assert.ok(toggleStart >= 0 && toggleEnd > toggleStart, "錄音入口與確認對話框函式存在");
const startupHelperStart = html.indexOf("    function beginMicrophoneStartAttempt(");
assert.ok(startupHelperStart >= 0 && startupHelperStart < toggleStart, "麥克風啟動 helper 存在");
const startupHelpers = html.slice(startupHelperStart, toggleStart);
const source = `${startupHelpers}\n${html.slice(toggleStart, toggleEnd)}`;
for (const id of ["recordingSttPromptModal", "recordingSttPromptHeading", "recordingSttPromptHelp", "recordingSttPromptCancel", "recordingSttPromptContinue", "recordingSttPromptEnable"]) {
  assert.match(html, new RegExp(`id="${id}"`));
}
assert.match(html, /id="recordingSttPromptCancel"[^>]*>取消錄音<\/button>/, "取消按鈕明確表示會取消錄音");
assert.match(source, /if \(!localSttEnabled && !mayContinueWithoutStt\) \{\s*openRecordingSttPrompt\(requestedTopicSlug, requestedSessionId\)/,
  "STT 關閉時先詢問，不應直接拒絕或取得麥克風");
assert.match(source, /if \(localSttEnabled && !localSttWorkerReady\)[\s\S]*?return;/,
  "模型載入期間不得啟動麥克風");
assert.match(source, /await startStreamingMicrophone\(startupGeneration, recordingTarget, startAttempt\);\s*\} catch \(error\) \{\s*if \(recordingTarget === startAttempt\.workspaceTarget\) recordingTarget = null;/,
  "本機串流啟動失敗時必須清除本次目的地，讓 PM 可以重試錄音");
assert.match(html, /if \(pendingRecordingStartAfterSttReady\)\s*\{\s*startPendingRecordingAfterSttReady\(\)/,
  "Worker 回報 ready 時必須接續已確認的錄音要求");
const enableStart = html.indexOf("    async function enableLocalStt()");
const enableEnd = html.indexOf("\n    function disableLocalStt()", enableStart);
assert.ok(enableStart >= 0 && enableEnd > enableStart);
assert.match(html.slice(enableStart, enableEnd), /if \(localSttInitializationPromise\) return localSttInitializationPromise;/,
  "並行 STT 啟用請求必須共用同一個初始化工作");
for (const fn of ["switchTopic", "switchSession"]) {
  const start = html.indexOf(`function ${fn}(`);
  const end = html.indexOf("\n    function ", start + 12);
  assert.ok(start >= 0 && end > start, `${fn} 存在`);
  assert.match(html.slice(start, end), /cancelPendingRecordingStart\(/, `${fn} 必須取消尚未啟動的錄音要求`);
}
const pickerStart = html.indexOf("    async function requestWorkspaceDirectory()");
const pickerEnd = html.indexOf("\n    async function ensureDirectoryAuthorized", pickerStart);
assert.ok(pickerStart >= 0 && pickerEnd > pickerStart);
assert.match(html.slice(pickerStart, pickerEnd), /cancelPendingRecordingStart\([\s\S]*?await window\.showDirectoryPicker/,
  "開啟工作區選擇器前必須取消待啟動錄音");
const streamStart = html.indexOf("    async function startStreamingMicrophone(");
const streamEnd = html.indexOf("\n    async function stopStreamingMicrophone", streamStart);
const streamSource = html.slice(streamStart, streamEnd);
assert.ok(streamStart >= 0 && streamEnd > streamStart);
const getUserMediaAt = streamSource.indexOf("requestMicrophoneStream(startAttempt,");
const addModuleAt = streamSource.indexOf("waitForMicrophoneStartStep(startAttempt, context.audioWorklet.addModule(");
const resumeAt = streamSource.indexOf("waitForMicrophoneStartStep(startAttempt, context.resume())");
const initializeAt = streamSource.indexOf("waitForMicrophoneStartStep(startAttempt, store.initializeMicrophone(");
const publishAt = streamSource.indexOf("activeStreamingMicrophone = microphone;");
const finishAt = streamSource.lastIndexOf("finishMicrophoneStartAttempt(startAttempt)", publishAt);
assert.ok(getUserMediaAt >= 0 && addModuleAt > getUserMediaAt && resumeAt > addModuleAt && initializeAt > resumeAt,
  "OPFS run initialization waits until getUserMedia, worklet loading, and AudioContext resume are ready");
assert.ok(finishAt > initializeAt && publishAt > finishAt,
  "startup becomes non-cancelable immediately before publishing active microphone state");
assert.match(streamSource, /store\.initializeMicrophone\([\s\S]*?\),\s*\(\)\s*=>\s*store\.discardEmptyMicrophoneRun\(/,
  "late initialization completion invokes exact-token cleanup after cancellation or timeout");
assert.match(html, /if \(!isMicrophoneStartAttemptCurrent\(attempt\)\) \{\s*try \{ await onLateValue\?\.\(value\); \}/,
  "late initialization cleanup is awaited after the write settles without blocking cancellation itself");
const guardStart = html.indexOf("    function assertStreamingMicrophoneStartupCurrent(");
const guardEnd = html.indexOf("\n    async function startStreamingMicrophone", guardStart);
const guardSource = html.slice(guardStart, guardEnd);
const attemptStart = html.indexOf("    function isMicrophoneStartAttemptCurrent(");
const attemptEnd = html.indexOf("\n    function finishMicrophoneStartAttempt", attemptStart);
const attemptGuardSource = html.slice(attemptStart, attemptEnd);
assert.match(attemptGuardSource, /currentTopicSlug\s*===\s*attempt\.topicSlug\s*&&\s*currentSessionId\s*===\s*attempt\.sessionId\s*&&\s*rootDirHandle\s*===\s*attempt\.rootHandle/,
  "microphone startup identity includes topic, session, and workspace scope");
assert.match(guardSource, /startAttempt\s*&&\s*!isMicrophoneStartAttemptCurrent\(startAttempt\)/,
  "streaming microphone startup rechecks the attempt identity before capture proceeds");

class FakeElement {
  constructor() {
    this.disabled = false;
    this.hidden = false;
    this.textContent = "";
    this.attributes = {};
    this.focused = false;
    this.classList = { values: new Set(), add: value => this.classList.values.add(value), remove: value => this.classList.values.delete(value) };
  }
  setAttribute(name, value) { this.attributes[name] = value; }
  focus() { this.focused = true; }
}

function harness({ rootDirHandle = null, localSttEnabled = false, localSttWorkerReady = false } = {}) {
  const ids = ["btnRecToggle", "btnCutManual", "recDot", "recordingSttPromptModal", "recordingSttPromptHeading", "recordingSttPromptHelp", "recordingSttPromptCancel", "recordingSttPromptContinue", "recordingSttPromptEnable"];
  const elements = new Map(ids.map(id => [id, new FakeElement()]));
  const toasts = [];
  const statuses = [];
  let micCalls = 0;
  let enableCalls = 0;
  let api;
  const enableLocalStt = async () => { enableCalls++; api.setSttEnabled(true); };
  const navigator = { mediaDevices: { getUserMedia: async () => { micCalls++; throw new Error("測試不得開啟麥克風"); } } };
  api = new Function(
    "document", "navigator", "currentTopicSlug", "currentSessionId", "rootDirHandle", "localSttEnabled", "localSttWorkerReady",
    "recordingStartPending", "streamingMicrophoneStarting", "microphoneStartCleanupPending", "microphoneStartCleanupAttemptId", "activeStreamingMicrophone", "isAudioImportActive", "isRecordingActive",
    "recordingTarget", "failedRecordingSave", "recordingSttPromptTarget", "recordingSttBypassTarget", "pendingRecordingStartAfterSttReady", "recordingStartupGeneration",
    "MICROPHONE_STARTUP_TIMEOUT_MS", "microphoneStartAttemptId", "activeMicrophoneStartAttempt", "activeStreamAbortController", "activeStreamRun", "mediaStream",
    "showToast", "setLocalSttStatus",
    "refreshRecordingStatusUI", "enableLocalStt",
    `${source}\nreturn {
      toggleRecording, openRecordingSttPrompt, closeRecordingSttPrompt, confirmRecordingSttEnable, continueRecordingWithoutStt, startPendingRecordingAfterSttReady, cancelPendingRecordingStart,
      setSttEnabled(value) { localSttEnabled = value; },
      setWorkerReady(value) { localSttWorkerReady = value; },
      setScope(topic, session) { currentTopicSlug = topic; currentSessionId = session; },
      setStartupLocks() { recordingStartPending = true; streamingMicrophoneStarting = true; },
      beginAttempt(topic = currentTopicSlug, session = currentSessionId, generation = null) { return beginMicrophoneStartAttempt(topic, session, rootDirHandle, generation); },
      setDeferredPending(generation) { recordingStartupGeneration = generation; pendingRecordingStartAfterSttReady = { topicSlug: currentTopicSlug, sessionId: currentSessionId, rootHandle: rootDirHandle, generation }; },
      getState() { return { localSttEnabled, recordingSttPromptTarget, recordingSttBypassTarget, pendingRecordingStartAfterSttReady, recordingStartupGeneration, rootDirHandle, localSttWorkerReady, recordingStartPending, streamingMicrophoneStarting, microphoneStartCleanupPending, activeMicrophoneStartAttempt }; },
      getElement: id => document.getElementById(id)
    };`
  )(
    { getElementById: id => elements.get(id) }, navigator, "synthetic-topic", "synthetic-session", rootDirHandle, localSttEnabled, localSttWorkerReady,
    false, false, false, 0, null, false, false, null, null, null, null, null, 0,
    60000, 0, null, null, null, null,
    message => toasts.push(message), message => statuses.push(message), () => {}, enableLocalStt
  );
  return { api, elements, toasts, statuses, get micCalls() { return micCalls; }, get enableCalls() { return enableCalls; } };
}

async function verifyOpfsPromptAndExplicitEnable() {
  const h = harness();
  await h.api.toggleRecording();
  assert.ok(h.api.getElement("recordingSttPromptModal").classList.values.has("active"));
  assert.equal(h.api.getElement("recordingSttPromptModal").attributes["aria-hidden"], "false");
  assert.equal(h.api.getElement("recordingSttPromptHeading").textContent, "開始錄音");
  assert.match(h.api.getElement("recordingSttPromptHelp").textContent, /尚未連結工作區資料夾/);
  assert.match(h.api.getElement("recordingSttPromptHelp").textContent, /會自動開啟並開始錄音/);
  assert.equal(h.api.getElement("recordingSttPromptEnable").textContent, "載入並開始錄音");
  assert.equal(h.api.getElement("recordingSttPromptContinue").hidden, true, "沒有工作區時不能略過 STT 開啟必要條件");
  assert.equal(h.micCalls, 0, "顯示提示時不會取得麥克風");
  assert.equal(h.enableCalls, 0, "必須由使用者確認後才啟用 STT");
  assert.equal(h.api.getState().recordingStartPending, false, "詢問期間不佔用錄音啟動鎖");
  h.api.closeRecordingSttPrompt();
  assert.equal(h.api.getElement("recordingSttPromptModal").attributes["aria-hidden"], "true", "取消關閉提示");
  assert.equal(h.enableCalls, 0, "取消不會啟用 STT");

  await h.api.toggleRecording();
  const enabled = await h.api.confirmRecordingSttEnable();
  assert.equal(enabled, true);
  assert.equal(h.enableCalls, 1);
  const pendingTarget = h.api.getState().pendingRecordingStartAfterSttReady;
  await h.api.toggleRecording();
  assert.equal(h.enableCalls, 1, "錄音入口在初始化期間不會再次啟用 STT");
  assert.deepEqual(h.api.getState().pendingRecordingStartAfterSttReady, pendingTarget, "重複按錄音不會覆寫原啟動意圖");
  assert.equal(await h.api.confirmRecordingSttEnable(), false, "已關閉的提示不能重複確認啟用");
  assert.equal(h.enableCalls, 1, "重複確認不能建立第二個初始化請求");
  assert.equal(h.micCalls, 0, "模型尚未就緒前不開啟麥克風");
  assert.deepEqual(h.api.getState().pendingRecordingStartAfterSttReady, { topicSlug: "synthetic-topic", sessionId: "synthetic-session", rootHandle: null, generation: 1 }, "保留使用者已確認的錄音目標與啟動權杖");
  assert.match(h.statuses.at(-1), /模型就緒後會自動開啟麥克風/);
  h.api.setWorkerReady(true);
  let started = 0;
  assert.equal(await h.api.startPendingRecordingAfterSttReady(async () => { started++; }), true);
  assert.equal(started, 1, "模型就緒後自動接續啟動錄音");
  assert.equal(h.api.getState().pendingRecordingStartAfterSttReady, null);
  assert.equal(h.micCalls, 0, "測試替身接收自動啟動要求，不實際取得麥克風");
}

async function verifyWorkspaceChoiceAndLoadingGate() {
  const h = harness({ rootDirHandle: { name: "synthetic-workspace" } });
  await h.api.toggleRecording();
  assert.match(h.api.getElement("recordingSttPromptHelp").textContent, /模型載入完成後會自動開始錄音/);
  assert.equal(h.api.getElement("recordingSttPromptContinue").hidden, false, "有工作區時提供不啟用 STT 的錄音選項");
  assert.equal(h.api.getElement("recordingSttPromptContinue").textContent, "直接錄音");
  assert.equal(h.api.getElement("recordingSttPromptEnable").textContent, "啟用並開始錄音");
  assert.match(h.api.getElement("recordingSttPromptHelp").textContent, /不會即時轉錄/);

  const loading = harness({ rootDirHandle: { name: "synthetic-workspace" }, localSttEnabled: true, localSttWorkerReady: false });
  await loading.api.toggleRecording();
  assert.match(loading.statuses.at(-1), /模型仍在載入/);
  assert.equal(loading.micCalls, 0, "模型尚未就緒時不會啟動麥克風");
}

async function verifyStaleBypassIsConsumed() {
  const h = harness({ rootDirHandle: { name: "synthetic-workspace" } });
  await h.api.toggleRecording();
  h.api.setSttEnabled(true);
  await h.api.continueRecordingWithoutStt();
  assert.equal(h.api.getState().recordingSttBypassTarget, null, "STT 狀態改變時也會消耗一次性略過旗標");
  assert.equal(h.micCalls, 0, "略過選擇遇到模型載入時仍不會開啟麥克風");
}

async function verifyAwayAndBackCannotRestorePendingRecording() {
  const h = harness();
  await h.api.toggleRecording();
  await h.api.confirmRecordingSttEnable();
  h.api.cancelPendingRecordingStart("切換主題，取消錄音");
  h.api.setScope("other-topic", "other-session");
  h.api.setScope("synthetic-topic", "synthetic-session");
  h.api.setWorkerReady(true);
  let started = 0;
  assert.equal(await h.api.startPendingRecordingAfterSttReady(async () => { started++; }), false);
  assert.equal(started, 0, "切走再切回也不會恢復舊錄音意圖");
  assert.equal(h.api.getState().pendingRecordingStartAfterSttReady, null);
}

async function verifyWorkspacePickerCancelsPendingStart() {
  const h = harness();
  await h.api.toggleRecording();
  await h.api.confirmRecordingSttEnable();
  h.api.cancelPendingRecordingStart("選擇工作區期間取消錄音");
  h.api.setWorkerReady(true);
  let started = 0;
  assert.equal(await h.api.startPendingRecordingAfterSttReady(async () => { started++; }), false);
  assert.equal(started, 0, "目錄選擇器等待期間 Worker 就緒不會啟動舊錄音意圖");
}

async function verifyScopeSwitchCancelsActiveMicrophoneAttempts() {
  for (const change of ["topic", "session", "workspace root"]) {
    for (const deferred of [false, true]) {
      const h = harness();
      const generation = deferred ? 7 : null;
      if (deferred) h.api.setDeferredPending(generation);
      const attempt = h.api.beginAttempt("synthetic-topic", "synthetic-session", generation);
      h.api.setStartupLocks();
      assert.equal(h.api.getState().activeMicrophoneStartAttempt, attempt);
      assert.equal(h.api.cancelPendingRecordingStart(`${change} changed`), true, `${change} change cancels active ${deferred ? "deferred" : "ordinary"} startup`);
      const state = h.api.getState();
      assert.equal(state.activeMicrophoneStartAttempt, null, `${change} change releases active startup identity`);
      assert.equal(state.recordingStartPending, false, `${change} change releases recording-start lock`);
      assert.equal(state.streamingMicrophoneStarting, false, `${change} change releases streaming-start lock`);
      if (deferred) {
        assert.equal(state.pendingRecordingStartAfterSttReady, null, `${change} change clears deferred intent`);
        assert.ok(state.recordingStartupGeneration > generation, `${change} change invalidates the deferred generation`);
      }
    }
  }
}

async function verifyStopDuringOpfsInitializationBlocksMicrophone() {
  const state = { enabled: true, ready: true, worker: {}, topic: "synthetic-topic", session: "synthetic-session", generation: 4, pending: { topicSlug: "synthetic-topic", sessionId: "synthetic-session", rootHandle: null, generation: 4 } };
  const guardHarness = new Function(
    "localSttEnabled", "localSttWorkerReady", "localSttWorker", "currentTopicSlug", "currentSessionId", "isDeferredRecordingStartCurrent", "DOMException",
    `${guardSource}\nreturn {
      guard: assertStreamingMicrophoneStartupCurrent,
      stopStt() { localSttEnabled = false; localSttWorkerReady = false; localSttWorker = null; }
    };`
  )(state.enabled, state.ready, state.worker, state.topic, state.session, generation => !!state.pending && state.generation === generation, DOMException);
  await Promise.resolve(); // 模擬 OPFS 初始化期間的非同步等待
  guardHarness.stopStt();
  state.pending = null;
  state.generation++;
  let micCalls = 0;
  try {
    guardHarness.guard(4, "synthetic-topic", "synthetic-session");
    micCalls++;
  } catch (error) {
    assert.equal(error.name, "AbortError");
  }
  assert.equal(micCalls, 0, "STT 停止後，getUserMedia 呼叫不會執行");
}

Promise.all([
  verifyOpfsPromptAndExplicitEnable(), verifyWorkspaceChoiceAndLoadingGate(), verifyStaleBypassIsConsumed(),
  verifyAwayAndBackCannotRestorePendingRecording(), verifyWorkspacePickerCancelsPendingStart(),
  verifyStopDuringOpfsInitializationBlocksMicrophone(), verifyScopeSwitchCancelsActiveMicrophoneAttempts()
]).then(() => {
  console.log("通過：OPFS 錄音在 STT 關閉時先詢問；取消不啟用，確認後模型就緒會自動接續錄音。");
  console.log("通過：工作區錄音可選擇不啟用 STT；模型載入中不會啟動麥克風。");
  console.log("通過：狀態改變時會清除一次性略過狀態，避免後續錄音繞過提示。");
  console.log("通過：切換主題／場次會取消延遲錄音，切回原場次不會恢復舊意圖。");
  console.log("通過：開啟工作區選擇器會取消延遲錄音，即使 Worker 隨後就緒也不會啟動舊目標。");
  console.log("通過：OPFS 初始化等待期間若停止 STT，啟動權杖會阻止後續呼叫麥克風 API。");
  console.log("限制：使用合成 DOM／Worker 替身，未驗證 Chrome 對話框、模型載入或真實麥克風。");
}).catch(error => {
  console.error("失敗：錄音前 STT 詢問流程", error);
  process.exitCode = 1;
});
