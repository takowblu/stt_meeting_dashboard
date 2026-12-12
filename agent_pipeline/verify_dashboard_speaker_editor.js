const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const dashboard = fs.readFileSync(path.join(__dirname, "..", "Antigravity_Meetings", "dashboard.html"), "utf8");
const scripts = [...dashboard.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
  .filter(match => !/\bsrc\s*=/.test(match[1]) && match[2].trim())
  .map(match => match[2]);
assert.equal(scripts.length, 1);
new vm.Script(scripts[0], { filename: "dashboard-inline.js" });
for (const id of ["speakerEditForm", "speakerEditActor", "speakerEditName", "speakerEditRole"]) assert.match(dashboard, new RegExp(`id="${id}"`));

const start = scripts[0].indexOf("    function promptAddSpeaker()");
const end = scripts[0].indexOf("\n    async function writeBackPmState(", start);
assert.ok(start >= 0 && end > start, "speaker editor function boundaries resolve");
const editorSource = scripts[0].slice(start, end);
assert.doesNotMatch(editorSource, /window\.prompt|\bprompt\s*\(|\bconfirm\s*\(/, "speaker editing must not depend on native dialogs");

function harness(speakers = []) {
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, { value: "", textContent: "", disabled: false, style: {}, focus() {}, reset() { for (const key of ["speakerEditId", "speakerEditActor", "speakerEditName", "speakerEditRole"]) element(key).value = ""; } });
    return elements.get(id);
  };
  element("casePmActor").value = "PM-default";
  const sessionData = { speakers: JSON.parse(JSON.stringify(speakers)), pm_audit_history: [] };
  const writes = { pm: 0, directory: [] };
  const toasts = [];
  const context = vm.createContext({
    currentSessionData: sessionData, currentTopicSlug: "synthetic-topic", currentSessionId: "synthetic-session", rootDirHandle: { name: "workspace" },
    isCurrentSessionModelReady() { return true; }, isArchivedSession() { return false; },
    document: { getElementById: element }, renderSpeakerChips() {},
    async writeBackPmState() { writes.pm++; return true; },
    async writeBackSpeakerDirectory(speaker) { writes.directory.push(structuredClone(speaker)); return true; },
    showToast(...args) { toasts.push(args); }, Date, JSON, structuredClone
  });
  vm.runInContext(editorSource, context);
  return { context, element, sessionData, writes, toasts };
}

async function verifyAddSpeaker() {
  const h = harness();
  vm.runInContext("promptAddSpeaker()", h.context);
  assert.equal(h.element("speakerEditForm").style.display, "grid");
  h.element("speakerEditActor").value = "PM-synthetic";
  h.element("speakerEditName").value = "王小姐";
  h.element("speakerEditRole").value = "導入負責人";
  const saved = await vm.runInContext("submitSpeakerEdit({ preventDefault() {} })", h.context);
  assert.equal(saved, true);
  assert.equal(h.sessionData.speakers.length, 1);
  assert.equal(h.sessionData.speakers[0].name, "王小姐");
  assert.equal(h.sessionData.speakers[0].role, "導入負責人");
  assert.equal(h.sessionData.speakers[0].locked, true);
  assert.equal(h.sessionData.pm_audit_history[0].actor, "PM-synthetic");
  assert.equal(h.sessionData.pm_audit_history[0].action, "speaker_added");
  assert.equal(h.writes.pm, 1);
  assert.equal(h.writes.directory[0].role, "導入負責人");
  assert.equal(h.element("speakerEditForm").style.display, "none");
}

async function verifyRenameSpeaker() {
  const h = harness([{ id: "speaker_1", name: "未知講者", role: "成員", locked: false }]);
  vm.runInContext("renameSpeakerPrompt(currentSessionData.speakers[0])", h.context);
  h.element("speakerEditActor").value = "PM-synthetic";
  h.element("speakerEditName").value = "林小姐";
  h.element("speakerEditRole").value = "PM";
  const saved = await vm.runInContext("submitSpeakerEdit({ preventDefault() {} })", h.context);
  assert.equal(saved, true);
  assert.deepEqual(JSON.parse(JSON.stringify(h.sessionData.speakers[0])), { id: "speaker_1", name: "林小姐", role: "PM", locked: true });
  assert.deepEqual(JSON.parse(JSON.stringify(h.sessionData.pm_audit_history[0].before)), { name: "未知講者", role: "成員", locked: false });
  assert.equal(h.sessionData.pm_audit_history[0].action, "speaker_corrected");
  assert.equal(h.writes.directory[0].name, "林小姐");
  assert.equal(h.writes.directory[0].role, "PM");
}

async function verifySwitchAndCancelGuards() {
  const h = harness([{ id: "speaker_1", name: "未知講者", role: "成員", locked: false }]);
  vm.runInContext("renameSpeakerPrompt(currentSessionData.speakers[0])", h.context);
  h.element("speakerEditName").value = "不應保存";
  h.context.currentSessionId = "another-session";
  const saved = await vm.runInContext("submitSpeakerEdit({ preventDefault() {} })", h.context);
  assert.equal(saved, false);
  assert.equal(h.sessionData.speakers[0].name, "未知講者");
  assert.equal(h.writes.pm, 0);

  vm.runInContext("promptAddSpeaker(); cancelSpeakerEdit()", h.context);
  assert.equal(h.element("speakerEditForm").style.display, "none");
  assert.equal(h.sessionData.speakers.length, 1);
}

Promise.all([verifyAddSpeaker(), verifyRenameSpeaker(), verifySwitchAndCancelGuards()]).then(() => {
  console.log("PASS: speaker add and PM rename use an in-page form and append attributable PM audit events.");
  console.log("PASS: speaker name/role and lock state are written to PM and topic-directory persistence paths.");
  console.log("PASS: session switch and cancel prevent speaker edits from persisting.");
  console.log("LIMIT: synthetic persistence only; target browser FSA behavior remains unverified.");
}).catch(error => { console.error(error); process.exitCode = 1; });
