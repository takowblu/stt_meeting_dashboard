const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { CaseStateStore, createEmptyCaseState } = require("../Antigravity_Meetings/case_state_store.js");

const dashboard = fs.readFileSync(path.join(__dirname, "..", "Antigravity_Meetings", "dashboard.html"), "utf8");
const script = [...dashboard.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
  .filter(match => !/\bsrc\s*=/.test(match[1]) && match[2].trim())[0]?.[2];
assert.ok(script);
new vm.Script(script, { filename: "dashboard-inline.js" });

class MemoryStorage {
  constructor() { this.values = new Map(); }
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, String(value)); }
  removeItem(key) { this.values.delete(key); }
}

function elementMap() {
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, {
      value: "", checked: false, required: false, disabled: false, textContent: "", innerHTML: "", style: {},
      focus() {}, scrollIntoView() {}, replaceChildren() {},
      reset() { this.value = ""; this.checked = false; }
    });
    return elements.get(id);
  };
  return { elements, element };
}

function baseTask(status = "open") {
  return {
    task_id: "TASK-SYNTHETIC", status, source_refs: [], agent: { title: "Synthetic task", closure_suggestions: [] },
    pm: { title_override: null, owner: null, due_date: null, closure_target: null, completion_conditions: [] },
    closure_reviews: [], history: [], status_history: status === "closed"
      ? [{ from: "open", to: "closed", actor: "PM-synthetic", changed_at: "2026-11-25T08:00:00.000Z", reason: "Synthetic prior closure" }]
      : []
  };
}

function contextFor(state, topic) {
  const store = new CaseStateStore({ storage: new MemoryStorage() });
  const { element } = elementMap();
  const toasts = [];
  const context = vm.createContext({
    currentCaseState: state, currentCaseStateIdentity: topic, currentTopicSlug: topic, rootDirHandle: null,
    caseStateStore: store, CASE_STATUS_LABELS: { consult: "諮詢", closed: "已結案" },
    document: { getElementById: element, querySelectorAll() { return []; } },
    renderCaseTasks() {}, renderConfirmedList() {}, renderCaseStatusHistory() {}, switchContentTab() {},
    showToast(message, kind) { toasts.push([message, kind]); }, Date, Math, JSON
  });
  context.isCurrentCaseStateReady = () => context.currentCaseState?.topic_slug === context.currentTopicSlug && context.currentCaseStateIdentity === context.currentTopicSlug;
  return { context, element, store, toasts };
}

function extract(startText, endText) {
  const start = script.indexOf(startText);
  const end = script.indexOf(endText, start + 1);
  assert.ok(start >= 0 && end > start, `source boundaries resolve for ${startText}`);
  return script.slice(start, end);
}

async function verifyTaskClosureConfirmation() {
  const topic = "synthetic-task-close";
  const state = createEmptyCaseState(topic);
  state.case_tasks.push(baseTask("open"));
  const h = contextFor(state, topic);
  const source = extract("    function openCaseTaskEdit(", "\n    function updateCaseStatus(");
  assert.doesNotMatch(source, /\bconfirm\s*\(/, "task status changes must not rely on native confirm");
  vm.runInContext(source, h.context);
  await h.store.load(topic);
  const initialized = await h.store.transact(topic, null, stored => { stored.case_tasks.push(baseTask("open")); });
  h.context.currentCaseState = initialized.state;
  h.element("caseTaskEditStatus").value = "open";
  vm.runInContext("openCaseTaskEdit('TASK-SYNTHETIC')", h.context);
  h.element("caseTaskEditStatus").value = "closed";
  vm.runInContext("updateCaseTaskEditConfirmation()", h.context);
  assert.equal(h.element("caseTaskEditConfirmWrap").style.display, "flex");
  assert.equal(h.element("caseTaskEditConfirm").required, true);
  h.element("caseTaskEditActor").value = "PM-synthetic";
  h.element("caseTaskEditReason").value = "完成條件已核對";
  h.element("caseTaskEditTitle").value = "Synthetic task";
  await vm.runInContext("saveCaseTaskEdit({ preventDefault() {} })", h.context);
  assert.equal(h.context.currentCaseState.case_tasks[0].status, "open", "unchecked confirmation must not close the task");
  assert.match(h.toasts.at(-1)[0], /明確確認/);
  h.element("caseTaskEditConfirm").checked = true;
  await vm.runInContext("saveCaseTaskEdit({ preventDefault() {} })", h.context);
  assert.equal(h.context.currentCaseState.case_tasks[0].status, "closed");
  assert.equal(h.context.currentCaseState.case_tasks[0].status_history.at(-1).reason, "完成條件已核對");
}

async function verifyReopenWithoutNewConditionConfirmation() {
  const topic = "synthetic-task-reopen";
  const state = createEmptyCaseState(topic);
  state.case_tasks.push(baseTask("closed"));
  const h = contextFor(state, topic);
  vm.runInContext(extract("    function openCaseTaskEdit(", "\n    function updateCaseStatus("), h.context);
  await h.store.load(topic);
  const initialized = await h.store.transact(topic, null, stored => { stored.case_tasks.push(baseTask("closed")); });
  h.context.currentCaseState = initialized.state;
  vm.runInContext("openCaseTaskEdit('TASK-SYNTHETIC')", h.context);
  h.element("caseTaskEditStatus").value = "open";
  vm.runInContext("updateCaseTaskEditConfirmation()", h.context);
  assert.equal(h.element("caseTaskEditConfirm").required, true, "reopen without a new target or conditions needs explicit acknowledgement");
  h.element("caseTaskEditActor").value = "PM-synthetic";
  h.element("caseTaskEditReason").value = "恢復追蹤";
  h.element("caseTaskEditTitle").value = "Synthetic task";
  await vm.runInContext("saveCaseTaskEdit({ preventDefault() {} })", h.context);
  assert.equal(h.context.currentCaseState.case_tasks[0].status, "closed", "unchecked acknowledgement must not reopen the task");
  h.element("caseTaskEditConfirm").checked = true;
  await vm.runInContext("saveCaseTaskEdit({ preventDefault() {} })", h.context);
  assert.equal(h.context.currentCaseState.case_tasks[0].status, "open");
  assert.equal(h.context.currentCaseState.case_tasks[0].needs_closure_target, true);
}

async function verifyCaseClosureConfirmation() {
  const topic = "synthetic-case-close";
  const state = createEmptyCaseState(topic);
  const h = contextFor(state, topic);
  const source = extract("    function updateCaseStatus(", "\n    function getPendingOwnerDueSessionIdentity(");
  assert.doesNotMatch(source, /\bconfirm\s*\(/, "case closure must not use native confirm");
  vm.runInContext(source, h.context);
  await h.store.load(topic);
  h.element("caseStatusSelect").value = "closed";
  vm.runInContext("updateCaseStatus()", h.context);
  assert.match(h.element("caseStatusExtraFields").innerHTML, /caseStatusClosedConfirm/);
  h.element("caseStatusActor").value = "PM-synthetic";
  h.element("caseStatusReason").value = "所有代辦已處置";
  await vm.runInContext("submitCaseStatusChange({ preventDefault() {} })", h.context);
  assert.equal(h.context.currentCaseState.case.status, "consult", "unchecked confirmation must not close the case");
  h.element("caseStatusClosedConfirm").checked = true;
  await vm.runInContext("submitCaseStatusChange({ preventDefault() {} })", h.context);
  assert.equal(h.context.currentCaseState.case.status, "closed");
  assert.equal(h.context.currentCaseState.case.status_history.at(-1).actor, "PM-synthetic");

  const raceTopic = "synthetic-case-close-race";
  const raceState = createEmptyCaseState(raceTopic);
  const race = contextFor(raceState, raceTopic);
  vm.runInContext(source, race.context);
  await race.store.load(raceTopic);
  race.element("caseStatusSelect").value = "closed";
  vm.runInContext("updateCaseStatus()", race.context);
  await race.store.transact(raceTopic, null, stored => { stored.case_tasks.push(baseTask("open")); });
  race.element("caseStatusActor").value = "PM-synthetic";
  race.element("caseStatusReason").value = "所有待辦均已確認";
  race.element("caseStatusClosedConfirm").checked = true;
  await vm.runInContext("submitCaseStatusChange({ preventDefault() {} })", race.context);
  assert.equal(race.context.currentCaseState.case.status, "consult", "a newly opened task must block closing at transaction time");
  assert.equal(race.toasts.at(-1)[1], "error");
  assert.match(race.toasts.at(-1)[0], /必須先結案所有案級待辦/);
}

Promise.all([verifyTaskClosureConfirmation(), verifyReopenWithoutNewConditionConfirmation(), verifyCaseClosureConfirmation()]).then(() => {
  console.log("PASS: PM must explicitly confirm task closure and reopening without new closure conditions.");
  console.log("PASS: PM must explicitly confirm case closure; native confirmation dialogs are not used.");
  console.log("LIMIT: synthetic case store only; browser FSA persistence and user operation remain unverified.");
}).catch(error => { console.error(error); process.exitCode = 1; });
