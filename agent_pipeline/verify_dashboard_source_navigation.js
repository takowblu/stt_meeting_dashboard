const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");

const html = fs.readFileSync(path.resolve(__dirname, "../Antigravity_Meetings/dashboard.html"), "utf8");
const start = html.indexOf("    function resolveTranscriptSource(");
const end = html.indexOf("\n    function summaryReasonLabel(", start);
assert.notEqual(start, -1);
assert.notEqual(end, -1);

const row0 = { scrolls: 0, highlights: 0, scrollIntoView() { this.scrolls++; }, classList: { add(name) { if (name === "source-highlight") row0.highlights++; } } };
const row1 = { scrolls: 0, highlights: 0, scrollIntoView() { this.scrolls++; }, classList: { add(name) { if (name === "source-highlight") row1.highlights++; } } };
const tabButton = {};
const toastMessages = [];
const escapeHtmlStub = value => String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[ch]);
const context = vm.createContext({
  document: { getElementById(id) { return id === "transcriptTabButton" ? tabButton : id === "transcript-segment-0" ? row0 : id === "transcript-segment-1" ? row1 : null; } },
  escapeHtml: escapeHtmlStub,
  escapeJsArgument(value) { return escapeHtmlStub(JSON.stringify(String(value ?? ""))); },
  switchContentTab(name, button) { context.lastTab = [name, button]; },
  showToast(message) { toastMessages.push(message); },
  currentSessionData: null,
  isUserScrolledUp: false
});
vm.runInContext(`${html.slice(start, end)}\nglobalThis.testApi = { resolveTranscriptSource, summarySourceDetails, sourceAttributionHtml, openTranscriptSource };`, context);

const data = {
  live_transcripts: [
    { id: "transcript-001", segment_id: "seg_001", time: "00:01:10", speaker_id: "SPK_01", speaker: "unlocked secret", text: "確認排程" },
    { id: "transcript-002", segment_id: "seg_002", time: "00:02:10", speaker_id: "SPK_02", speaker: "another unlocked secret", text: "另一段" }
  ],
  speakers: [
    { id: "SPK_01", name: "林小姐", locked: true },
    { id: "SPK_02", name: "未確認姓名", locked: false }
  ]
};
context.currentSessionData = data;
const api = context.testApi;

assert.equal(api.resolveTranscriptSource({ source_transcript_id: "transcript-001", source_segment_id: "seg_001" }, data).transcript.id, "transcript-001", "transcript ID resolves even though it is distinct from the audio chunk ID");
assert.equal(api.resolveTranscriptSource({ source_transcript_id: "wrong-id", source_time: "00:01:10" }, data).transcript, null, "an explicit but invalid transcript ID must not fall back to a different row");
assert.equal(api.resolveTranscriptSource({ source_segment_id: "seg_001" }, data).transcript, null, "an audio chunk ID is not treated as a transcript row ID");
assert.equal(api.resolveTranscriptSource({ source_segment_id: "seg_001", source_time: "00:02:10" }, data).transcript.id, "transcript-002", "a chunk ID cannot override the precise legacy source time");
assert.equal(api.resolveTranscriptSource({ source_time: "00:01:10" }, data).transcript.id, "transcript-001", "legacy time uniquely resolves");

const duplicates = { live_transcripts: [
  { id: "a", time: "00:03:00", speaker_id: "SPK_01" },
  { id: "b", time: "00:03:00", speaker_id: "SPK_02" }
], speakers: [] };
assert.equal(api.resolveTranscriptSource({ source_time: "00:03:00", source_speaker_id: "SPK_02" }, duplicates).transcript.id, "b", "speaker ID disambiguates duplicate timestamps");
assert.equal(api.resolveTranscriptSource({ source_time: "00:03:00" }, duplicates).ambiguous, true, "duplicate timestamps without speaker evidence are ambiguous");
assert.equal(api.resolveTranscriptSource({ source_time: "00:04:00" }, duplicates).transcript, null, "missing source does not resolve");

const locked = api.summarySourceDetails({ source_transcript_id: "transcript-001", source_speaker_id: "SPK_01" }, data);
assert.equal(locked.speaker, "林小姐");
const unlocked = api.summarySourceDetails({ source_transcript_id: "transcript-002", source_speaker_id: "SPK_02" }, data);
assert.equal(unlocked.speaker, "SPK_02", "unlocked display name is not exposed");
const noSpeakerData = { live_transcripts: [{ id: "no-speaker", time: "00:05:00", speaker: "unverified transcript name", text: "無識別碼" }], speakers: [] };
assert.match(api.sourceAttributionHtml({ source_time: "00:05:00", source_speaker: "unverified name" }, noSpeakerData), /發言者：未提供/, "unidentified speaker labels are not presented as verified identities on cards");
const sourceMarkup = api.sourceAttributionHtml({ source_transcript_id: "transcript-001", source_speaker_id: "SPK_01", source_time: "00:01:10" }, data);
assert.match(sourceMarkup, /林小姐/);
assert.doesNotMatch(sourceMarkup, /unlocked secret/);
assert.match(sourceMarkup, /openTranscriptSource\(&quot;transcript-001&quot;/);

assert.equal(api.openTranscriptSource("transcript-002", null, null, "SPK_02"), true);
assert.equal(context.lastTab[0], "transcript");
assert.equal(row1.scrolls, 1);
assert.equal(row1.highlights, 1);
assert.equal(row0.scrolls, 0);
assert.equal(api.openTranscriptSource(null, null, "00:03:00", null), false, "ambiguous source cannot navigate");
assert.equal(api.openTranscriptSource(null, null, "00:04:00", null), false, "missing source cannot navigate");
assert.equal(toastMessages.length, 2);

const maliciousMarkup = api.sourceAttributionHtml({ source_transcript_id: "x\");alert(1);//", source_time: "<img src=x>", source_speaker_id: "SPK_01" }, data);
assert.doesNotMatch(maliciousMarkup, /<img src=x>/);
assert.match(maliciousMarkup, /&lt;img src=x&gt;/);
const hostileId = `x");alert(1);//`;
data.live_transcripts.push({ id: hostileId, time: "<img src=x>", speaker_id: "SPK_01", text: "hostile id" });
const hostileLink = api.sourceAttributionHtml({ source_transcript_id: hostileId, source_time: "<img src=x>", source_speaker_id: "SPK_01" }, data);
assert.match(hostileLink, /onclick="openTranscriptSource\(&quot;x\\&quot;\);alert\(1\);\/\/&quot;/);
assert.doesNotMatch(hostileLink, /onclick="openTranscriptSource\("x"/);

console.log("PASS: exact transcript ID, legacy fallback, ambiguity and speaker disambiguation resolve safely.");
console.log("PASS: locked names display, unlocked names stay hidden, and navigation highlights the matched row.");
console.log("PASS: missing or ambiguous sources cannot navigate; source HTML is escaped.");
