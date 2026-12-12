const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const Traditional = require("../Antigravity_Meetings/local_stt_traditional.js");
globalThis.LocalSttTraditional = Traditional;
const Stream = require("../Antigravity_Meetings/local_stt_stream.js");

assert.equal(Traditional.ready, true, "the local OpenCC converter is available");
assert.equal(
  Traditional.toTraditionalText("这个数据库连接池配置有问题，请打开服务器的文件夹，检查鼠标和软件。"),
  "這個資料庫連線池配置有問題，請開啟伺服器的資料夾，檢查滑鼠和軟體。"
);
assert.equal(Traditional.toTraditionalText("Hello 123"), "Hello 123", "English and numbers remain intact");

const sourceSegments = [{ transcript_id: "t1", text: "数据库", start_ms: 10, end_ms: 300, speaker_id: "unknown" }];
assert.deepEqual(Traditional.toTraditionalSegments(sourceSegments), [
  { transcript_id: "t1", text: "資料庫", start_ms: 10, end_ms: 300, speaker_id: "unknown" }
], "worker segments are converted while metadata and timing are preserved");
assert.equal(sourceSegments[0].text, "数据库", "conversion does not mutate the worker response");

const grouped = Stream.groupTranscriptRowsIntoSentences([
  { text: "数据", start_ms: 0, end_ms: 180, speaker_id: "unknown", status: "final" },
  { text: "库", start_ms: 190, end_ms: 280, speaker_id: "unknown", status: "final" },
  { text: "鼠标", start_ms: 320, end_ms: 500, speaker_id: "unknown", status: "final" }
]);
assert.deepEqual(grouped.map(row => row.text), ["資料庫滑鼠"], "phrase-aware Taiwan conversion runs after sentence stitching");

const dashboard = fs.readFileSync(path.join(__dirname, "../Antigravity_Meetings/dashboard.html"), "utf8");
assert.match(dashboard, /<script src="\.\/vendor\/opencc-js-1\.4\.2\.js\?v=1\.4\.2"><\/script>\s*<script src="\.\/local_stt_traditional\.js\?v=20261211-twp"><\/script>/, "local converter assets load before the dashboard application");
const handlerStart = dashboard.indexOf("function handleLocalSttWorkerMessage(event)");
const handlerEnd = dashboard.indexOf("async function enableLocalStt()", handlerStart);
const handler = dashboard.slice(handlerStart, handlerEnd);
assert.equal((handler.match(/toTraditionalSegments\(/g) || []).length, 2, "streaming and batch STT results both convert before persistence");
assert.match(dashboard, /繁體中文轉換器未載入；為避免產生簡體逐字稿/, "STT fails closed if the converter asset is missing");

console.log("PASS: local OpenCC converts Simplified Chinese to Taiwan Traditional Chinese, preserves non-Chinese text and transcript metadata, applies phrase conversion after sentence stitching, and is wired into live and batch STT.");
