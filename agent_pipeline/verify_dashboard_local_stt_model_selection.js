const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const dashboard = fs.readFileSync(path.resolve(__dirname, "../Antigravity_Meetings/dashboard.html"), "utf8");
const worker = fs.readFileSync(path.resolve(__dirname, "../Antigravity_Meetings/vendor/local_stt_worker.js"), "utf8");
const approvedModel = "onnx-community/whisper-large-v3-turbo_timestamped";
const approvedRevision = "b3f77bf9a8c4d5ea3415827033d1ffea7955fd9a";

assert.match(dashboard, new RegExp(`${approvedModel}.*${approvedRevision}`), "Dashboard pins the approved large-v3-turbo model and revision");
assert.match(dashboard, /workerUrl\.searchParams\.set\("adapter",\s*resolveLocalSttAdapterQuery\(document\.location\.href\)\)/, "Dashboard passes the selected pinned adapter to the worker");
assert.match(dashboard, /new Worker\(workerUrl,\s*\{\s*type:\s*"module"\s*\}\)/, "worker uses module loading for the dynamic runtime imports");
assert.match(worker, /DEFAULT_ASR_ADAPTER_ID\s*=\s*"large-v3-turbo"/, "large-v3-turbo is the initial adapter");
assert.match(worker, new RegExp(`model:\\s*"${approvedModel}",\\s*revision:\\s*"${approvedRevision}"`), "worker pins the approved model revision");
const whisperAdapter = worker.match(/"large-v3-turbo": Object\.freeze\(\{([\s\S]*?)\}\)/)?.[1] || "";
assert.match(whisperAdapter, /webgpuDtype:\s*"q4"/, "WebGPU selects the q4 mode verified with the pinned Whisper revision");
assert.match(whisperAdapter, /wasmDtype:\s*"q8"/, "WASM fallback retains q8 for the same pinned Whisper model");
assert.match(worker, /message\.type\s*===\s*"init"\)\s*return\s*await initialize\(\{\s*streaming:\s*message\.streaming\s*===\s*true\s*\}\)/, "streaming initialization reaches the worker model loader");
assert.match(worker, /if\s*\(streaming\)\s*\{\s*diarizationProcessor\s*=\s*null;\s*diarizationModel\s*=\s*null;/, "streaming mode does not load a second speaker model");
assert.match(worker, /const fallback\s*=\s*\{[^}]*model:\s*ACTIVE_ASR_ADAPTER\.model[^}]*revision:\s*ACTIVE_ASR_ADAPTER\.revision/, "WASM fallback keeps the selected model and revision");
assert.doesNotMatch(worker, /whisper-small_timestamped|whisper-base_timestamped/, "legacy small/base defaults are absent");

console.log("PASS: Dashboard and worker select pinned large-v3-turbo by default, keep one ASR adapter through fallback, and skip diarization loading for streaming runs.");
console.log("LIMIT: static adapter wiring check; model download, runtime initialization, and inference require separate Chrome evidence.");
