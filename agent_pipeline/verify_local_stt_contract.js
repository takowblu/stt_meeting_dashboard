const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const dashboard = fs.readFileSync(path.join(root, "Antigravity_Meetings", "dashboard.html"), "utf8");
const worker = fs.readFileSync(path.join(root, "Antigravity_Meetings", "vendor", "local_stt_worker.js"), "utf8");
const localSttStream = fs.readFileSync(path.join(root, "Antigravity_Meetings", "local_stt_stream.js"), "utf8");
const agentAdapter = fs.readFileSync(path.join(root, "agent_pipeline", "agent_result_adapter.psm1"), "utf8");
const runtimePath = path.join(root, "Antigravity_Meetings", "vendor", "transformers-3.8.1-ort-1.30.0.mjs");
const runtime = fs.readFileSync(runtimePath, "utf8");
const runtimeManifest = JSON.parse(fs.readFileSync(path.join(root, "Antigravity_Meetings", "vendor", "local_stt_runtime_manifest.json"), "utf8"));
const whisperPromptSupport = fs.readFileSync(path.join(root, "Antigravity_Meetings", "vendor", "whisper_prompt_support.js"), "utf8");
const sessionState = fs.readFileSync(path.join(root, "Antigravity_Meetings", "local_stt_session_state.js"), "utf8");
const queuePolicy = fs.readFileSync(path.join(root, "Antigravity_Meetings", "local_stt_queue_policy.js"), "utf8");
const transcriptRecovery = fs.readFileSync(path.join(root, "Antigravity_Meetings", "local_stt_transcript_recovery.js"), "utf8");
const dataContract = fs.readFileSync(path.join(root, "docs", "LOCAL_STT_DATA_CONTRACT.md"), "utf8");

let inlineScriptIndex = 0;
for (const match of dashboard.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
  const code = match[1].trim();
  if (code) new vm.Script(code, { filename: `dashboard-inline-${++inlineScriptIndex}.js` });
}

for (const control of ["enableLocalStt", "disableLocalStt", "exportLocalTranscriptSrt", "persistTranscriptRevision", "beginLocalTranscriptCorrection", "submitLocalTranscriptCorrection", "cancelLocalTranscriptCorrection"]) {
  assert.match(dashboard, new RegExp(`function ${control}\\b`), `Dashboard must define ${control}`);
}
assert.match(dashboard, /stt_state\.json/);
assert.match(dashboard, /LocalSttQueuePolicy\.beginAttempt\(activeJob\)/);
assert.match(dashboard, /LocalSttQueuePolicy\.failAttempt\(activeJob/);
assert.match(dashboard, /if \(message\.retryable === false\) error\.retryable = false/,
  "Dashboard must preserve the worker's non-retryable error marker");
assert.match(dashboard, /LocalSttQueuePolicy\.failAttempt\(activeJob, error\)/,
  "Dashboard must pass error metadata to the retry policy");
assert.match(dashboard, /LocalSttQueuePolicy\.recoverInterruptedJobs\(queueState\)/);
assert.match(queuePolicy, /MAX_ATTEMPTS = 3/);
assert.doesNotMatch(dashboard, /attempts = Math\.max\(0, Number\(pending\.job\.attempts/);
assert.match(dashboard, /function renderLocalSttQueue\(/);
assert.match(dashboard, /需 PM 處理 \$\{count\("failed_pm"\)\}/);
assert.match(dashboard, /已重試 \$\{item\.attempts\}\/3 次/);
assert.match(dashboard, /rootHandle: rootDirHandle, topicSlug: currentTopicSlug, sessionId: currentSessionId/);
const directoryDetectionStart = dashboard.indexOf("async function detectAndPromptDirectoryAuthorization()");
const directoryDetectionEnd = dashboard.indexOf("function openAuthPromptModal()", directoryDetectionStart);
assert.ok(directoryDetectionStart >= 0 && directoryDetectionEnd > directoryDetectionStart);
assert.doesNotMatch(dashboard.slice(directoryDetectionStart, directoryDetectionEnd), /openAuthPromptModal\(\)|setTimeout/,
  "an unconfigured workspace must not force a directory picker prompt on page load");
assert.match(dashboard, /本次將暫存於瀏覽器 OPFS/);
assert.match(dashboard, /本次將保存至 \$\{workspaceRootHandle\.name\} · \$\{requestedTopicSlug\}\/\$\{requestedSessionId\}/);
assert.match(dashboard, /rootDirHandle = await window\.BrowserWorkspaceStore\.createTemporaryRootHandle\(\)/,
  "the browser temporary workspace is the active no-folder root, so microphone recording does not require a local directory selection");
const disableStart = dashboard.indexOf("function disableLocalStt()");
const disableEnd = dashboard.indexOf("async function exportLocalTranscriptSrt", disableStart);
assert.ok(disableStart >= 0 && disableEnd > disableStart);
assert.match(dashboard.slice(disableStart, disableEnd), /const target = \{ rootHandle: rootDirHandle, topicSlug: currentTopicSlug, sessionId: currentSessionId \}/, "stopping STT must persist against the current authorized workspace key");
assert.match(transcriptRecovery, /adapter: "local-stt-transcript"/);
assert.match(transcriptRecovery, /instruction: "Analyze transcript text only/);
assert.match(dashboard, /raw_stt_text: typeof inference\.rawText === "string" \? inference\.rawText : segments\.map/);
assert.match(dashboard, /corrected_by: actor/);
assert.match(dashboard, /transcript_revision: revision/);
assert.match(dashboard, /recognition_language: inference\.recognitionLanguage \|\| "chinese"/);
assert.match(dashboard, /glossary_prompt_status: inference\.glossaryPromptStatus \|\| "no_active_terms"/);
assert.match(dashboard, /case_term_ids_used: Array\.isArray\(inference\.glossaryTermIds\)/);
assert.match(dashboard, /caseTerms = \(caseState\.state\.case_terms \|\| \[\]\)\.filter\(item => item\.status === "active"\)/);
assert.match(dashboard, /caseTerms, caseTermsLoadError, audio: audio\.buffer/);
assert.match(dashboard, /currentTopicSlug !== pending\.target\.topicSlug \|\| currentSessionId !== pending\.target\.sessionId/);
assert.match(dashboard, /new window\.LocalSttSessionStateRegistry/);
assert.match(dashboard, /localSttPending\.set\(activeJob\.segment_id, \{ job: activeJob, target, queueState/);
assert.match(dashboard, /const queueState = getLocalSttSessionState\(captured\)\.queue/);
assert.match(dashboard, /segment\.segment_id !== id/);
assert.match(dashboard, /\.srt/);
assert.doesNotMatch(dashboard, /fonts\.googleapis\.com|fonts\.gstatic\.com/, "The local-first Dashboard must not fetch remote fonts");
for (const [name, source] of [["Dashboard", dashboard], ["local STT worker", worker], ["transcript handoff builder", transcriptRecovery]]) {
  assert.doesNotMatch(source, /\bfetch\s*\(|\bXMLHttpRequest\b|\bsendBeacon\s*\(|\bWebSocket\b/, `${name} must not implement an audio/network transport`);
}
assert.match(dashboard, /localSttWorker\.postMessage\(\{[\s\S]*?audio: audio\.buffer \}, \[audio\.buffer\]\)/, "Audio must cross only the same-origin worker boundary via transferable memory");
assert.match(dashboard, /LocalSttStream\.resampleMonoLinear\(source, buffer\.sampleRate, 16000\)/, "Queued audio must be resampled from the decoded AudioBuffer rate to the model rate");
assert.match(dashboard, /sampleRate: 16000, audioDurationMs: Math\.max\(1, Math\.round\(decoded\.duration \* 1000\)\)/, "Queued audio must report the original duration and resampled model rate");
assert.match(localSttStream, /resampleMonoLinear\(window\.samples, lastInputRate, 16000\)/, "Streaming audio must be resampled before it reaches the model");
assert.match(localSttStream, /sampleRate: 16000/, "Streaming inference requests must declare the resampled sample rate");
assert.match(worker, /const audio = new Float32Array\(message\.audio\)/, "The local worker must consume transferred audio memory directly");
assert.match(worker, /inputSampleRate !== expectedSampleRate/, "The worker must reject a declared sample rate that differs from the model rate");
assert.match(worker, /const measuredDurationMs = audio\.length \* 1000 \/ expectedSampleRate/);
assert.match(worker, /Math\.abs\(measuredDurationMs - reportedDurationMs\) > 5/, "The worker must reject sample buffers whose duration contradicts the supplied source duration");
assert.match(worker, /error\.retryable = false/, "Invalid audio sample rate/duration inputs must not be retried as model failures");
assert.match(worker, /output = await recognizer\(audio, recognitionOptions\)/, "Recognition must run against in-memory audio in the local worker");
assert.match(transcriptRecovery, /transcript_text: transcript\.segments\.map/, "Agent handoff must serialize transcript text rather than audio");
assert.doesNotMatch(transcriptRecovery, /arrayBuffer|Blob|audio_bytes|base64/i, "Agent handoff builder must not serialize audio bytes");

assert.match(worker, /__TRANSFORMERS_RUNTIME\s*=\s*await import\("\.\/transformers-3\.8\.1-ort-1\.30\.0\.mjs"\)/);
assert.match(worker, /b3f77bf9a8c4d5ea3415827033d1ffea7955fd9a/);
assert.match(worker, /0b36e70f4eeb88a5c0c14124cdf530511bb222e3/);
assert.match(worker, /733a93b6473d019a773298e08cefa686894b1854/);
assert.match(worker, /AutoModelForAudioFrameClassification/);
assert.match(worker, /async function fallbackToWasm\(error\)/);
assert.match(worker, /activeConfig\?\.device !== "webgpu"/);
assert.match(worker, /await fallbackToWasm\(error\)/);
assert.match(worker, /post_process_speaker_diarization/);
assert.match(worker, /confidence < 0\.55/);
assert.match(worker, /const ASR_LANGUAGE = ACTIVE_ASR_ADAPTER\.language/);
assert.match(worker, /language: ASR_LANGUAGE/);
assert.match(worker, /recognitionLanguage: ASR_LANGUAGE/);
assert.match(worker, /import\("\.\/whisper_prompt_support\.js"\)/);
assert.match(worker, /WhisperPromptSupport\.prepare\(/);
assert.match(worker, /new Float32Array\(message\.audio\)/);
assert.match(worker, /speaker_status: "unknown"/);
assert.match(agentAdapter, /TranscriptHandoffDirectory/);
assert.match(agentAdapter, /resultRevision -ne \[int64\]\$handoff\.transcript_revision/);
assert.match(runtime, /version\s*=\s*"1\.30\.0"/, "Vendored ONNX Runtime Web must be the LayerNormFusion-fixed version");
assert.match(runtime, /version:\s*"3\.8\.1"/, "Transformers.js must remain on the model-compatible 3.8.1 line");
assert.match(runtime, /export\s*\{/, "Vendored runtime must expose its ESM API to the module worker");
assert.ok(fs.existsSync(path.join(root, "Antigravity_Meetings", "vendor", "ort-wasm-simd-threaded.jsep.mjs")), "Matching JSEP ESM runtime is served by the website");
assert.doesNotMatch(runtime, /1\.22\.0-dev\.20250409/, "Old ONNX Runtime must not be bundled alongside the fixed runtime");
assert.equal(runtimeManifest.transformersJs, "3.8.1");
assert.equal(runtimeManifest.onnxRuntimeWeb, "1.30.0");
for (const [asset, expectedHash] of Object.entries(runtimeManifest.assets)) {
  const assetPath = path.join(root, "Antigravity_Meetings", "vendor", asset);
  const actualHash = crypto.createHash("sha256").update(fs.readFileSync(assetPath)).digest("hex");
  assert.equal(actualHash, expectedHash, `Vendored runtime asset hash mismatch: ${asset}`);
}
assert.match(dataContract, /Dashboard 是 `stt\/queue\/stt_state\.json`/);
assert.match(dataContract, /It contains no base64/);
assert.match(dataContract, /confidence 低於 0\.55 標記 `unknown`/);
assert.match(dataContract, /glossary_prompt_status/);
new vm.Script(whisperPromptSupport, { filename: "whisper_prompt_support.js" });
assert.match(dashboard, /local_stt_session_state\.js/);
assert.match(dashboard, /local_stt_queue_policy\.js/);
new vm.Script(sessionState, { filename: "local_stt_session_state.js" });
new vm.Script(queuePolicy, { filename: "local_stt_queue_policy.js" });

new vm.Script(transcriptRecovery, { filename: "local_stt_transcript_recovery.js" });
assert.match(dashboard, /LocalSttTranscriptRecovery\.buildHandoff\(transcript, captured\.topicSlug, caseState\)/);
assert.match(dashboard, /function recoverLocalSttTranscriptCommits\(/);
assert.match(dashboard, /findRecoverableTranscript\(sessionState\.transcripts, job\)/);
assert.match(dashboard, /assertHandoffMatchesTranscript\(handoff, transcript, target\.topicSlug\)/);
assert.match(transcriptRecovery, /closure_target: task\.pm\.closure_target \|\| null/);
assert.match(transcriptRecovery, /completion_conditions: \[\.\.\.\(task\.pm\.completion_conditions \|\| \[\]\)\]/);
assert.match(transcriptRecovery, /title: task\.pm\.title_override \|\| task\.agent\.title/);
assert.doesNotMatch(transcriptRecovery, /\.pm\.(owner|due_date)|history|otherTopic|otherCase/);
assert.doesNotMatch(transcriptRecovery, /arrayBuffer|Blob|audio_bytes|base64/i, "Handoff must not contain audio bytes");
const persistStart = dashboard.indexOf("async function persistTranscriptRevision(");
const persistEnd = dashboard.indexOf("async function recoverLocalSttTranscriptCommits(", persistStart);
const persistCode = dashboard.slice(persistStart, persistEnd);
assert.ok(persistStart >= 0 && persistEnd > persistStart);
assert.ok(persistCode.indexOf("caseStateStore.load(captured.topicSlug") < persistCode.indexOf("writeLocalSttImmutableJson(dirs.transcripts"), "case state must load before transcript commit");
assert.ok(persistCode.indexOf("writeLocalSttImmutableJson(dirs.transcripts") < persistCode.indexOf("sessionState.transcripts.push(transcript)") && persistCode.indexOf("sessionState.transcripts.push(transcript)") < persistCode.indexOf("writeLocalSttImmutableJson(dirs.handoff"), "memory recovery index must update between transcript and handoff commits");
assert.match(dashboard, /writeLocalSttImmutableJson\(directory, name, value\)/);
assert.match(dashboard, /recoverLocalSttTranscriptCommits\(target, dirs, queueState\)/);
const enableStart = dashboard.indexOf("async function enableLocalStt()");
const enableEnd = dashboard.indexOf("\n    function disableLocalStt()", enableStart);
assert.ok(enableStart >= 0 && enableEnd > enableStart, "Expected the Dashboard STT activation function");
const enableSource = dashboard.slice(enableStart, enableEnd);
async function verifyActivationRollback(failureMode) {
  const buttons = { btnEnableLocalStt: { disabled: false }, btnDisableLocalStt: { disabled: true } };
  const statuses = [];
  let workerTerminated = false;
  function FailingWorker() {
    if (failureMode === "constructor") throw new Error("SecurityError: Worker blocked");
    this.terminate = () => { workerTerminated = true; };
    this.postMessage = () => { throw new Error("DataCloneError: init message failed"); };
  }
  const context = {
    rootDirHandle: {}, currentTopicSlug: "synthetic-topic", currentSessionId: "synthetic-session",
    localSttEnabled: false, localSttWorker: null, localSttPumpActive: true, localSttInitializationPromise: null,
    isCurrentSessionModelReady() { return true; },
    window: { isSecureContext: true, Worker: FailingWorker, AudioContext: function AudioContext() {}, LocalSttTraditional: { ready: true } },
    Worker: FailingWorker, AudioContext: function AudioContext() {}, URL,
    crypto: { subtle: {} },
    document: {
      location: { href: "file:///synthetic/dashboard.html" },
      getElementById(id) { return buttons[id]; }
    },
    async loadLocalSttState() {},
    resolveLocalSttAdapterQuery() { return "large-v3-turbo"; },
    setLocalSttStatus(message) { statuses.push(message); }
  };
  vm.runInNewContext(`${enableSource}; globalThis.runEnableLocalStt = enableLocalStt;`, context);
  await context.runEnableLocalStt();
  assert.equal(context.localSttEnabled, false, `${failureMode}: failed activation must restore the disabled state`);
  assert.equal(context.localSttWorker, null, `${failureMode}: failed activation must release the worker reference`);
  assert.equal(context.localSttPumpActive, false, `${failureMode}: failed activation must stop the queue pump`);
  assert.equal(buttons.btnEnableLocalStt.disabled, false, `${failureMode}: PM must be able to retry activation`);
  assert.equal(buttons.btnDisableLocalStt.disabled, true, `${failureMode}: disable must not remain enabled`);
  assert.match(statuses.at(-1), /無法啟用本機 STT/);
  if (failureMode === "postMessage") assert.equal(workerTerminated, true, "partially initialized worker must be terminated");
}

async function verifyWorkerRejectsMislabeledSampleDuration() {
  const messages = [];
  const self = {
    location: { href: "http://localhost/Antigravity_Meetings/vendor/local_stt_worker.js" },
    postMessage(message) { messages.push(message); }
  };
  const context = { self, URL, performance: { now: () => 0 } };
  vm.runInNewContext(`${worker}\nrecognizer = { processor: { feature_extractor: { config: { sampling_rate: 16000 } } } };`, context);
  await self.onmessage({ data: {
    type: "transcribe",
    segmentId: "synthetic-mislabeled-rate",
    sampleRate: 16000,
    audioDurationMs: 1000,
    audio: new Float32Array(48000).buffer
  } });
  assert.equal(messages.length, 1);
  assert.equal(messages[0].type, "error");
  assert.equal(messages[0].retryable, false);
  assert.match(messages[0].message, /樣本推算時長 3000\.00 ms 與來源時長 1000 ms 不符/);
}

Promise.all([
  verifyActivationRollback("constructor"),
  verifyActivationRollback("postMessage"),
  verifyWorkerRejectsMislabeledSampleDuration()
]).then(() => {
  console.log("PASS: Worker construction and init-message failures roll back Dashboard STT activation and leave retry available.");
  console.log("PASS: Worker rejects synthetic 48 kHz PCM mislabeled as 16 kHz before inference.");
}).catch(error => { console.error(error); process.exitCode = 1; });

const wasm = fs.statSync(path.join(root, "Antigravity_Meetings", "vendor", "ort-wasm-simd-threaded.jsep.wasm"));
assert.ok(wasm.size > 1_000_000, "Expected the pinned ONNX Runtime WASM asset");
assert.ok(fs.statSync(runtimePath).size > 1_000_000, "Expected the bundled browser ESM runtime");
console.log("PASS: Dashboard-to-STT audio stays in transferable worker memory; app-owned code exposes no direct network transport; Agent handoff serializes transcript text only.");
console.log("LIMIT: vendored runtime downloads models/WASM; this static check does not inspect runtime network requests or packet contents.");
console.log("PASS local STT static data-contract checks (does not verify browser inference or real transcription)");
