const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const dashboard = fs.readFileSync(path.join(__dirname, "..", "Antigravity_Meetings", "dashboard.html"), "utf8");
const script = [...dashboard.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
  .filter(match => !/\bsrc\s*=/.test(match[1]) && match[2].trim())[0]?.[2];
assert.ok(script, "dashboard inline application script exists");
new vm.Script(script, { filename: "dashboard-inline.js" });
for (const id of ["manualPendingForm", "manualPendingTitle", "manualPendingOwner", "manualPendingDue"]) assert.match(dashboard, new RegExp(`id="${id}"`));
const start = script.indexOf("    function promptNewPendingItem()");
const end = script.indexOf("\n    function loadScriptDynamically(", start);
assert.ok(start >= 0 && end > start, "manual pending form handlers resolve");
const handlers = script.slice(start, end);
assert.doesNotMatch(handlers, /window\.prompt|\bprompt\s*\(/, "manual pending creation must not use native prompts");

function createHarness() {
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, { value: "", style: {}, disabled: false, focus() {}, reset() { for (const key of ["manualPendingTitle", "manualPendingOwner", "manualPendingDue"]) element(key).value = ""; } });
    return elements.get(id);
  };
  const sessionData = { pending_items: [{ id: "EXISTING", title: "既有事項" }], confirmed_items: [], speakers: [], pm_audit_history: [] };
  const calls = { render: 0, write: 0, toasts: [] };
  const context = vm.createContext({
    currentTopicSlug: "synthetic-topic", currentSessionId: "synthetic-session", currentSessionData: sessionData, rootDirHandle: { name: "workspace" },
    isCurrentSessionModelReady() { return true; }, isArchivedSession() { return false; },
    document: { getElementById: element }, renderPendingWorkshop() { calls.render++; },
    async writeBackPmState() { calls.write++; return true; }, showToast(message) { calls.toasts.push(message); },
    Date, Math
  });
  vm.runInContext(handlers, context);
  return { context, element, sessionData, calls };
}

async function run() {
  const h = createHarness();
  const initial = JSON.stringify(h.sessionData);
  vm.runInContext("promptNewPendingItem(); cancelManualPendingItem()", h.context);
  assert.equal(JSON.stringify(h.sessionData), initial, "cancel must not create a pending item");
  assert.equal(h.calls.render, 0);
  assert.equal(h.calls.write, 0);
  assert.equal(h.element("manualPendingForm").style.display, "none");

  vm.runInContext("promptNewPendingItem()", h.context);
  h.element("manualPendingTitle").value = "明確未定";
  h.element("manualPendingOwner").value = "";
  h.element("manualPendingDue").value = "";
  const savedUnspecified = await vm.runInContext("submitManualPendingItem({ preventDefault() {} })", h.context);
  assert.equal(savedUnspecified, true);
  let state = h.sessionData;
  assert.equal(state.pending_items[0].owner, "未定");
  assert.equal(state.pending_items[0].due, "未定");
  assert.deepEqual(Array.from(state.pending_items[0].issue_reasons), ["MISSING_OWNER", "VAGUE_DEADLINE"]);
  assert.equal(state.pm_audit_history[0].action, "pending_item_created");
  assert.equal(h.calls.render, 1);
  assert.equal(h.calls.write, 1);

  vm.runInContext("promptNewPendingItem()", h.context);
  h.element("manualPendingTitle").value = "明確新增";
  h.element("manualPendingOwner").value = "王先生";
  h.element("manualPendingDue").value = "2027-01-10";
  const savedExplicit = await vm.runInContext("submitManualPendingItem({ preventDefault() {} })", h.context);
  assert.equal(savedExplicit, true);
  state = h.sessionData;
  assert.equal(state.pending_items[0].owner, "王先生");
  assert.equal(state.pending_items[0].due, "2027-01-10");
  assert.deepEqual(Array.from(state.pending_items[0].issue_reasons), ["AMBIGUOUS_SCOPE"]);
  assert.equal(h.calls.render, 2);
  assert.equal(h.calls.write, 2);

  vm.runInContext("promptNewPendingItem()", h.context);
  h.element("manualPendingTitle").value = "場次切換後不可新增";
  h.context.currentSessionId = "other-session";
  const savedStale = await vm.runInContext("submitManualPendingItem({ preventDefault() {} })", h.context);
  assert.equal(savedStale, false);
  assert.equal(h.sessionData.pending_items.some(item => item.title === "場次切換後不可新增"), false);
  assert.equal(h.calls.write, 2);

  console.log("PASS: manual pending creation uses an in-page form and cancel changes no data.");
  console.log("PASS: blank owner/due remain explicitly 未定 and receive priority reasons; explicit values preserve existing semantics.");
  console.log("PASS: PM creation is audited and session switches reject a stale form before persistence.");
}

run().catch(error => { console.error("FAIL: manual pending item form:", error); process.exitCode = 1; });
