const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");

const dashboardPath = path.resolve(__dirname, "../Antigravity_Meetings/dashboard.html");
const dashboardHtml = fs.readFileSync(dashboardPath, "utf8");
const scriptBlocks = [...dashboardHtml.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(match => match[1]).filter(script => script.trim());
assert.equal(scriptBlocks.length, 1, "dashboard has one inline application script");
for (const script of scriptBlocks) new Function(script);

const context = vm.createContext({
  console,
  Date,
  localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
  document: { getElementById() { return null; } },
  window: { addEventListener() {} },
  setTimeout() {}
});
vm.runInContext(scriptBlocks[0], context);

const markdown = context.buildSummaryMarkdown({
  title: "合成摘要 *測試*\n第二行",
  topic_name: "合成專案",
  session_id: "synthetic-session",
  confirmed_items: [{
    id: "CONF-01",
    title: "提交檢查表",
    owner: "陳小姐",
    due: "2026-12-03",
    source_time: "09:03:10",
    source_segment_id: "seg-001",
    pm_changes: [{ field: "owner", ai_original: "未定", pm_value: "陳小姐", changed_at: "2026-11-24T01:00:00Z" }],
    conditional_resolution: { pm_value: "法務已同意後依新條款處理", changed_at: "2026-11-24T01:01:00Z" }
  }],
  pending_items: [{
    id: "PEND-01",
    title: "確認資料保留期限",
    owner: "未定",
    due: "未定",
    issue_reasons: ["MISSING_OWNER", "VAGUE_DEADLINE", "CONDITIONAL_COMMITMENT"],
    source_time: "09:04:30",
    source_segment_id: "seg-002",
    prompt: "請確認負責人與期限。"
  }],
  risk_prompts: [{
    id: "PROMPT-01",
    title: "測試環境可能間歇逾時",
    source_time: "09:06:12",
    source_speaker: "陳先生"
  }],
  speakers: [{ id: "SPK-01", name: "陳小姐", locked: true }],
  live_transcripts: [
    { time: "09:03:10", segment_id: "seg-001", speaker: "陳小姐", speaker_id: "SPK-01", text: "我會提交檢查表。" },
    { time: "09:04:30", segment_id: "seg-002", speaker_name: "周先生", text: "若法務同意，請確認期限。" }
  ]
}, "2026-11-24 12:00");

assert.match(markdown, /## 一、 已拍板確認事項 \(1\)/);
assert.match(markdown, /負責人：陳小姐/);
assert.match(markdown, /適用期限：2026-12-03/);
assert.match(markdown, /來源時間：09:03:10；發言者：陳小姐；段落：seg-001/);
assert.match(markdown, /引文：「我會提交檢查表。」/);
assert.match(markdown, /PM 補充：負責人「陳小姐」/);
assert.match(markdown, /舊式單段條件說明：法務已同意後依新條款處理/);
assert.match(markdown, /舊式單段條件說明不代表逐條 PM 確認/);
assert.match(markdown, /期限不明/);
assert.match(markdown, /條件式待確認/);
assert.match(markdown, /來源時間：09:04:30；發言者：未提供；段落：seg-002/);
assert.match(markdown, /## 四、 AI 風險提示／待 PM 確認 \(1\)/);
assert.match(markdown, /測試環境可能間歇逾時/);
assert.match(markdown, /發言者：陳先生/);
assert.ok(markdown.includes("合成摘要 \\*測試\\* 第二行"));
assert.doesNotMatch(markdown, /PM 拍板|本週驗收/);

const emptyMarkdown = context.buildSummaryMarkdown({ title: "Empty", session_id: "empty" }, "fixed");
assert.match(emptyMarkdown, /已拍板確認事項 \(0\)/);
assert.match(emptyMarkdown, /待確認與待處理事項 \(0\)/);
assert.match(emptyMarkdown, /AI 風險提示／待 PM 確認 \(0\)/);
assert.match(emptyMarkdown, /正式風險 \(0\)/);
assert.match(emptyMarkdown, /待升級事項 \(0\)/);
const missingFieldMarkdown = context.buildSummaryMarkdown({
  title: "No source",
  pending_items: [{ title: "待確認事項" }]
}, "fixed");
assert.match(missingFieldMarkdown, /負責人：未提供/);
assert.match(missingFieldMarkdown, /適用期限：未提供/);
assert.match(missingFieldMarkdown, /來源時間：未提供；發言者：未提供/);
const missingConfirmedMarkdown = context.buildSummaryMarkdown({
  title: "Confirmed item with missing fields",
  confirmed_items: [{ title: "缺值舊事項", owner: "", due: "   " }]
}, "fixed");
assert.match(missingConfirmedMarkdown, /負責人：未提供/);
assert.match(missingConfirmedMarkdown, /適用期限：未提供/);
assert.doesNotMatch(missingConfirmedMarkdown, /全體|本場次拍板/);

const speakerIdMarkdown = context.buildSummaryMarkdown({
  title: "Speaker ID",
  pending_items: [{ title: "有通用講者 ID", source_time: "10:00", source_speaker_id: "SPK-04", source_speaker: "未鎖來源姓名", speaker: "未鎖項目姓名" }],
  live_transcripts: [{ time: "10:00", speaker_id: "SPK-04", speaker: "未鎖 transcript 名稱", speaker_name: "未鎖定目錄姓名", text: "合成發言" }],
  speakers: [{ id: "SPK-04", name: "未經 PM 鎖定的目錄姓名", locked: false }]
}, "fixed");
assert.match(speakerIdMarkdown, /發言者：SPK-04/);
assert.doesNotMatch(speakerIdMarkdown, /未經 PM 鎖定的目錄姓名|未鎖來源姓名|未鎖項目姓名|未鎖 transcript 名稱/);

const lockedSpeakerMarkdown = context.buildSummaryMarkdown({
  title: "Locked speaker",
  pending_items: [{ title: "已鎖定講者", source_time: "10:01", source_speaker_id: "SPK-05" }],
  live_transcripts: [{ time: "10:01", speaker_id: "SPK-05", text: "另一段合成發言" }],
  speakers: [{ id: "SPK-05", name: "PM 已鎖定姓名", locked: true }]
}, "fixed");
assert.match(lockedSpeakerMarkdown, /發言者：PM 已鎖定姓名/);

console.log("PASS: summary export includes owners, deadlines, source time/speaker, PM audit notes, and optional AI risk prompts.");
console.log("PASS: missing summary data is labelled as unavailable; no owner or deadline defaults are invented.");
console.log("PASS: source speaker IDs remain visible unless a PM-locked speaker name is available.");
