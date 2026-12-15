const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");

const dashboardPath = path.resolve(__dirname, "../Antigravity_Meetings/dashboard.html");
const dashboardHtml = fs.readFileSync(dashboardPath, "utf8");
const inlineScripts = [...dashboardHtml.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
  .filter(match => !/\bsrc\s*=/.test(match[1]) && match[2].trim());
assert.equal(inlineScripts.length, 1, "dashboard has one inline application script");
new vm.Script(inlineScripts[0][2], { filename: "dashboard-inline.js" });

for (const id of ["speakerEditForm", "speakerEditActor", "speakerEditName", "speakerEditRole"]) {
  assert.match(dashboardHtml, new RegExp(`id="${id}"`));
}

const script = inlineScripts[0][2];
const start = script.indexOf("    function promptAddSpeaker()");
const end = script.indexOf("\n    async function writeBackPmState", start);
assert.ok(start >= 0 && end > start, "speaker form function boundaries resolve");
const editorSource = script.slice(start, end);
assert.doesNotMatch(editorSource, /window\.prompt|\bprompt\s*\(|\bconfirm\s*\(/,
  "speaker editing uses the in-page form rather than native dialogs");

function harness() {
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) {
      elements.set(id, {
        value: "", textContent: "", disabled: false, style: {}, focused: false,
        focus() { this.focused = true; },
        reset() {
          for (const key of ["speakerEditId", "speakerEditActor", "speakerEditName", "speakerEditRole"]) element(key).value = "";
        }
      });
    }
    return elements.get(id);
  };
  element("casePmActor").value = "PM-synthetic";
  const sessionData = {
    speakers: [{ id: "EXISTING", name: "既有講者", role: "成員", locked: false }],
    pm_audit_history: []
  };
  const writes = { pm: 0, directory: 0 };
  const toasts = [];
  const context = vm.createContext({
    currentSessionData: sessionData,
    currentTopicSlug: "synthetic-topic",
    currentSessionId: "synthetic-session",
    rootDirHandle: { name: "synthetic-workspace" },
    isCurrentSessionModelReady() { return true; },
    isArchivedSession() { return false; },
    document: { getElementById: element },
    renderSpeakerChips() { writes.render = (writes.render || 0) + 1; },
    async writeBackPmState() { writes.pm += 1; return true; },
    async writeBackSpeakerDirectory() { writes.directory += 1; return true; },
    showToast(...args) { toasts.push(args); },
    Date, JSON
  });
  vm.runInContext(editorSource, context);
  return { context, element, sessionData, writes, toasts };
}

function run() {
  const h = harness();
  const original = JSON.stringify(h.sessionData.speakers);

  vm.runInContext("promptAddSpeaker()", h.context);
  assert.equal(h.element("speakerEditForm").style.display, "grid");
  assert.equal(h.element("speakerEditName").focused, true, "the add form focuses the name field");
  h.element("speakerEditName").value = "取消後不應新增";
  h.element("speakerEditRole").value = "PM";
  vm.runInContext("cancelSpeakerEdit()", h.context);
  assert.equal(h.element("speakerEditForm").style.display, "none");
  assert.equal(h.element("speakerEditName").value, "");
  assert.equal(h.element("speakerEditRole").value, "");
  assert.equal(JSON.stringify(h.sessionData.speakers), original, "canceling add leaves speakers unchanged");
  assert.equal(h.writes.pm, 0);
  assert.equal(h.writes.directory, 0);
  assert.equal(h.writes.render || 0, 0);

  vm.runInContext("renameSpeakerPrompt(currentSessionData.speakers[0])", h.context);
  assert.equal(h.element("speakerEditName").value, "既有講者", "the edit form begins with the current name");
  h.element("speakerEditName").value = "取消後仍保留原名";
  h.element("speakerEditRole").value = "主管";
  vm.runInContext("cancelSpeakerEdit()", h.context);
  assert.equal(h.element("speakerEditForm").style.display, "none");
  assert.deepEqual(JSON.parse(JSON.stringify(h.sessionData.speakers)), JSON.parse(original),
    "canceling edit preserves the stored speaker fields");
  assert.equal(h.writes.pm, 0);
  assert.equal(h.writes.directory, 0);
  assert.equal(h.writes.render || 0, 0);
  assert.equal(h.toasts.length, 0);

  console.log("PASS: adding or editing a speaker uses the in-page form; cancel hides and resets it without changing speakers.");
  console.log("PASS: canceling speaker edits performs no PM write, topic-directory write, render, or toast.");
}

run();
