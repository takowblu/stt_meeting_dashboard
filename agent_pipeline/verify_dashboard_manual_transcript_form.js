const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const dashboard = fs.readFileSync(path.join(__dirname, "..", "Antigravity_Meetings", "dashboard.html"), "utf8");
const script = [...dashboard.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
  .filter(match => !/\bsrc\s*=/.test(match[1]) && match[2].trim())[0]?.[2];
assert.ok(script);
new vm.Script(script, { filename: "dashboard-inline.js" });
const start = script.indexOf("    function promptManualTranscript()");
const end = script.indexOf("\n    const LOCAL_STT_MODEL_IDS", start);
assert.ok(start >= 0 && end > start);
const handlers = script.slice(start, end);
assert.doesNotMatch(handlers, /window\.prompt|\bprompt\s*\(/);

function harness() {
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, { value: "", style: {}, reset() { element("manualTranscriptSpeaker").value = ""; element("manualTranscriptText").value = ""; }, focus() {}, });
    return elements.get(id);
  };
  const sessionData = { speakers: [{ name: "PM" }], live_transcripts: [] };
  const calls = { render: 0, scroll: 0, toasts: [] };
  const context = vm.createContext({
    currentTopicSlug: "synthetic-topic", currentSessionId: "synthetic-session", currentSessionData: sessionData,
    isCurrentSessionModelReady() { return true; }, isArchivedSession() { return false; },
    document: { getElementById: element }, renderTranscripts() { calls.render++; }, scrollToTranscriptBottom() { calls.scroll++; }, showToast(message) { calls.toasts.push(message); }, Date
  });
  vm.runInContext(handlers, context);
  return { context, element, sessionData, calls };
}

async function run() {
  const h = harness();
  vm.runInContext("promptManualTranscript()", h.context);
  assert.equal(h.element("manualTranscriptSpeaker").value, "PM");
  vm.runInContext("cancelManualTranscript()", h.context);
  assert.equal(h.sessionData.live_transcripts.length, 0, "cancel adds no transcript row");

  vm.runInContext("promptManualTranscript()", h.context);
  h.element("manualTranscriptSpeaker").value = "林小姐";
  h.element("manualTranscriptText").value = "合成手動發言";
  const saved = await vm.runInContext("submitManualTranscript({ preventDefault() {} })", h.context);
  assert.equal(saved, true);
  assert.equal(h.sessionData.live_transcripts.length, 1);
  assert.equal(h.sessionData.live_transcripts[0].speaker, "林小姐");
  assert.equal(h.sessionData.live_transcripts[0].text, "合成手動發言");
  assert.deepEqual(Array.from(h.sessionData.live_transcripts[0].tags), ["手動補充"]);
  assert.equal(h.calls.render, 1);
  assert.equal(h.calls.scroll, 1);

  vm.runInContext("promptManualTranscript()", h.context);
  h.element("manualTranscriptText").value = "不應追加";
  h.context.currentSessionId = "other-session";
  const stale = await vm.runInContext("submitManualTranscript({ preventDefault() {} })", h.context);
  assert.equal(stale, false);
  assert.equal(h.sessionData.live_transcripts.length, 1);
  console.log("PASS: manual transcript uses a form; cancel and session switch do not append data.");
  console.log("PASS: valid manual speech retains speaker, text, and manual tag semantics.");
}

run().catch(error => { console.error(error); process.exitCode = 1; });
