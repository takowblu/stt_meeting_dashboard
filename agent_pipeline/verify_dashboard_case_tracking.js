const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { CaseStateStore } = require("../Antigravity_Meetings/case_state_store.js");

const root = path.resolve(__dirname, "..");
const dashboard = fs.readFileSync(path.join(root, "Antigravity_Meetings", "dashboard.html"), "utf8");
const store = fs.readFileSync(path.join(root, "Antigravity_Meetings", "case_state_store.js"), "utf8");
const contract = fs.readFileSync(path.join(root, "docs", "CASE_STATE_CONTRACT.md"), "utf8");

const inlineScripts = [...dashboard.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
  .filter(match => !/\bsrc\s*=/.test(match[1]) && match[2].trim())
  .map(match => match[2]);
assert.equal(inlineScripts.length, 1, "Dashboard must retain one inline application script plus the external case-state store");
for (const script of inlineScripts) new vm.Script(script, { filename: "dashboard-inline.js" });
assert.ok(dashboard.indexOf("case_state_store.js") < dashboard.indexOf("let currentWorkspaceIndex"), "case-state store must load before Dashboard initialization");

for (const id of ["tabCase", "caseStatusSelect", "casePmActor", "caseTaskList", "caseTaskFilter", "caseTaskEditForm", "caseTaskLinkForm", "caseAgentProgressList", "casePmSupplementList", "caseProgressSupplementForm", "caseProgressSupplementText", "caseProgressSupplementSource", "caseTermForm", "caseTermInput", "caseTermEditForm", "caseTermEditActor", "caseTermEditValue", "caseTermList", "caseClosureReviewStatus", "caseClosureReviewForm", "caseClosureReviewReason", "caseClosureReviewCorrection"]) {
  assert.match(dashboard, new RegExp(`id=\"${id}\"`), `missing case-tracking control ${id}`);
}
for (const fn of ["loadCurrentCaseState", "renderCaseTasks", "renderCaseProgress", "renderCaseTerms", "renderCaseClosureReviewStatus", "reviewAgentClosureCandidate", "cancelCaseClosureReview", "submitCaseClosureReview", "collectCaseTermCandidates", "addCaseTerm", "updateCaseTerm", "cancelCaseTermEdit", "submitCaseTermEdit", "saveCaseTerm", "submitCaseProgressSupplement", "addConfirmedItemToCase", "beginCaseTaskLink", "submitCaseTaskLink", "saveCaseTaskEdit", "submitCaseStatusChange", "exportCaseSummaryMarkdown"]) {
  assert.match(dashboard, new RegExp(`function ${fn}\\b`), `missing case-tracking operation ${fn}`);
}
assert.match(store, /case_state\.json/);
assert.match(dashboard, /topic_slug: topicSlug/);
assert.match(store, /工作區 case_state\.json 已由其他編輯端更新/);
assert.match(dashboard, /逐項記錄未結代辦處置/);
assert.match(dashboard, /所有未結代辦/);
assert.match(dashboard, /重開待辦時保留原結案事件/);
assert.match(dashboard, /task\.source_refs\.push\(pending\.sourceRef\)/);
assert.match(dashboard, /confirmed_item_id: item\.id/);
assert.match(dashboard, /task\.history\.push\(\{ action: "source_linked"/);
assert.match(dashboard, /renderCaseTasks\(\);\s*renderConfirmedList\(\);/);
assert.doesNotMatch(store, /session_state\.json|pm_state\.json/, "case store must not write Worker or session PM state");
assert.match(store, /schema_version: 1/);
assert.match(store, /createWritable\(\)/);
assert.match(contract, /topics\/<topic_slug>\/case_state\.json/);
assert.match(contract, /revision 不符時必須停止覆寫並提示重新載入/);
assert.match(dashboard, /buildCaseSummaryMarkdown/);
assert.match(dashboard, /state\.case\.progress\.pm_supplements\.push\(supplement\)/, "PM progress updates are append-only");
assert.match(dashboard, /PM 進度補充已追加至工作區/);
assert.match(dashboard, /PM：\$\{label\(entry\.actor\)\}；時間：\$\{label\(entry\.created_at\)\}/, "PM progress export includes attribution and time");
assert.match(contract, /Agent 產出與 PM 補充分開追加／保存/);
assert.match(store, /PM 進度補充/);
assert.match(dashboard, /case_progress_updates/);
assert.match(dashboard, /case_task_closure_updates/);
assert.match(dashboard, /caseStateStore\.appendAgentClosureCandidates\(state, \{ \.\.\.update, candidates \}\)/);
assert.match(dashboard, /superseded_by_transcript_revision/);
assert.match(dashboard, /filter\(candidate => !candidate\.superseded_by_transcript_revision/);
assert.match(store, /agent_case_progress_imported/);
assert.match(dashboard, /supersedes_output_id/);
assert.match(store, /output_id/);
assert.match(store, /case_terms/);
assert.match(store, /appendCaseTermSources/);
assert.match(dashboard, /專有詞彙候選未同步/);
assert.match(dashboard, /caseStateStore\.appendCaseTermSources/);
assert.match(dashboard, /PM 可新增、修訂或停用/);
assert.match(dashboard, /if \(action === "added" \|\| action === "activate"\) entry\.status = "active"/);
assert.match(store, /appendCaseClosureReview/);
assert.match(dashboard, /自動結案仍未放行/);
assert.match(dashboard, /採納結案/);

async function verifyDashboardClosureFlow(decision) {
  class MemoryStorage {
    constructor() { this.values = new Map(); }
    getItem(key) { return this.values.get(key) ?? null; }
    setItem(key, value) { this.values.set(key, String(value)); }
    removeItem(key) { this.values.delete(key); }
  }
  const topic = `synthetic-${decision}`;
  const storeInstance = new CaseStateStore({ storage: new MemoryStorage() });
  await storeInstance.load(topic);
  const task = {
    task_id: "task-dashboard-review", status: "open", source_refs: [],
    agent: { title: "Synthetic task", closure_suggestions: [{ suggestion_id: "candidate-dashboard-review", rationale: "Synthetic closure rationale.", source_ref: { session_id: "meeting-synthetic", transcript_id: "transcript-synthetic-r1", quote: "Synthetic transcript evidence." } }] },
    pm: { title_override: null, owner: null, due_date: null, closure_target: null, completion_conditions: [] },
    closure_reviews: [], history: []
  };
  const saved = await storeInstance.transact(topic, null, state => state.case_tasks.push(task));
  const toasts = [];
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, { value: "", textContent: "", required: false, disabled: false, style: {}, firstChild: { textContent: "" }, focus() {}, reset() { this.value = ""; }, querySelector() { return elements.get("closureSubmitButton"); } });
    return elements.get(id);
  };
  element("casePmActor").value = "PM-synthetic";
  element("caseClosureReviewForm").querySelector = () => element("closureSubmitButton");
  const context = vm.createContext({
    currentCaseState: saved.state, currentCaseStateIdentity: topic, currentTopicSlug: topic, rootDirHandle: null,
    isCurrentCaseStateReady() { return true; },
    caseStateStore: storeInstance,
    document: { getElementById: element },
    renderCaseTasks() {}, renderCaseClosureReviewStatus() {}, showToast(...args) { toasts.push(args); }
  });
  const source = inlineScripts[0];
  const functionIndex = source.indexOf("let pendingCaseClosureReview = null;");
  const start = source.lastIndexOf("\n", functionIndex) + 1;
  const end = source.indexOf("\n    async function addConfirmedItemToCase(", start + 1);
  assert.ok(start >= 0 && end > start, `closure handler source boundaries must resolve (index ${functionIndex}, start ${start}, end ${end})`);
  const handlerSource = source.slice(start, end);
  assert.doesNotMatch(handlerSource, /window\.prompt|\bconfirm\s*\(/, "closure review must not depend on unsupported browser prompt dialogs");
  vm.runInContext(handlerSource, context);
  context.decision = decision;
  vm.runInContext("reviewAgentClosureCandidate('task-dashboard-review', 'candidate-dashboard-review', decision)", context);
  assert.equal(element("caseClosureReviewForm").style.display, "flex", "PM decision opens the in-page review form");
  assert.equal(element("caseClosureReviewDecision").value, decision);
  element("caseClosureReviewReason").value = "PM review reason";
  if (decision === "corrected") element("caseClosureReviewCorrection").value = "Corrected evidence.";
  await vm.runInContext("submitCaseClosureReview({ preventDefault() {} })", context);
  const result = vm.runInContext("currentCaseState", context);
  assert.equal(result.case_tasks[0].closure_reviews.length, 1);
  assert.equal(result.closure_review.reviewed_decision_count, 1);
  assert.equal(result.case_tasks[0].status, decision === "rejected" ? "open" : "closed");
  assert.equal(result.case_tasks[0].closure_reviews[0].decision, decision);
  if (decision === "corrected") assert.equal(result.case_tasks[0].closure_reviews[0].correction, "Corrected evidence.");
  assert.match(toasts[0][0], /結案複核已保存/);
}

async function verifyDashboardClosureCancel() {
  const source = inlineScripts[0];
  const start = source.lastIndexOf("\n", source.indexOf("let pendingCaseClosureReview = null;")) + 1;
  const end = source.indexOf("\n    async function addConfirmedItemToCase(", start + 1);
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, { value: "", textContent: "", required: false, disabled: false, style: {}, firstChild: { textContent: "" }, focus() {}, reset() { this.value = ""; }, querySelector() { return null; } });
    return elements.get(id);
  };
  const context = vm.createContext({ currentCaseState: { case_tasks: [{ task_id: "task", status: "open", agent: { title: "Task", closure_suggestions: [{ suggestion_id: "candidate", rationale: "Reason" }] }, pm: {} }] }, currentTopicSlug: "topic", currentCaseStateIdentity: "topic", rootDirHandle: null, isCurrentCaseStateReady() { return true; }, document: { getElementById: element }, showToast() {} });
  vm.runInContext(source.slice(start, end), context);
  vm.runInContext("reviewAgentClosureCandidate('task', 'candidate', 'accepted'); cancelCaseClosureReview()", context);
  assert.equal(element("caseClosureReviewForm").style.display, "none");
  assert.equal(vm.runInContext("currentCaseState.case_tasks[0].status", context), "open", "cancel leaves the task unchanged");
}

function verifyCaseSummaryExportTraceability() {
  const source = inlineScripts[0];
  const start = source.indexOf("    function buildCaseSummaryMarkdown(");
  const end = source.indexOf("\n    function exportCaseSummaryMarkdown(", start);
  assert.ok(start >= 0 && end > start, "case summary builder source boundaries must resolve");
  const context = vm.createContext({ CASE_STATUS_LABELS: { in_progress: "進行中" }, summaryMarkdownText(value, fallback) { return value == null || value === "" ? fallback : String(value).replace(/[\r\n]+/g, " "); } });
  vm.runInContext(source.slice(start, end), context);
  context.exportState = {
    case_id: "case-synthetic", revision: 3, case: { status: "in_progress", progress: { agent_outputs: [], pm_supplements: [] }, status_history: [] },
    case_tasks: [
      { task_id: "TASK-1", status: "closed", agent: { title: "Synthetic task" }, pm: { title_override: null }, source_refs: [{ session_id: "meeting-1", transcript_id: "transcript-r2", segment_id: "seg-001", source_time: "00:00:12", speaker_id: "S1", quote: "Synthetic evidence" }], status_history: [{ from: "open", to: "closed", actor: "PM", changed_at: "2026-11-25T00:00:00Z", reason: "Completed" }], closure_reviews: [{ decision: "corrected", actor: "PM-synthetic", reviewed_at: "2026-11-25T00:01:00Z", reason: "Review reason", correction: "Corrected closure", candidate_snapshot: { source_ref: { session_id: "meeting-1", transcript_id: "transcript-r2", segment_id: "seg-001", quote: "Synthetic evidence" } } }] },
      { task_id: "TASK-2", status: "open", agent: { title: "Still open task" }, pm: { title_override: null }, source_refs: [], closure_reviews: [{ decision: "rejected", actor: "PM-synthetic", reviewed_at: "2026-11-25T00:02:00Z", reason: "Insufficient evidence", candidate_snapshot: { source_ref: { session_id: "meeting-1", transcript_id: "transcript-r2", segment_id: "seg-002", quote: "Follow-up still pending" } } }] }
    ], closure_review: { mode: "manual", reviewed_decision_count: 2 }, case_terms: []
  };
  const markdown = vm.runInContext("buildCaseSummaryMarkdown(exportState, 'Synthetic case', 'now')", context);
  for (const value of ["TASK-1", "TASK-2", "transcript-r2", "seg-001", "seg-002", "PM-synthetic", "Review reason", "Corrected closure", "Synthetic evidence", "Insufficient evidence", "Follow-up still pending", "修訂後採納", "否決"]) assert.ok(markdown.includes(value), `case export includes ${value}`);
}

async function verifyCaseTermEditFlow() {
  class MemoryStorage {
    constructor() { this.values = new Map(); }
    getItem(key) { return this.values.get(key) ?? null; }
    setItem(key, value) { this.values.set(key, String(value)); }
    removeItem(key) { this.values.delete(key); }
  }
  const topic = "synthetic-term-edit";
  const storeInstance = new CaseStateStore({ storage: new MemoryStorage() });
  await storeInstance.load(topic);
  const term = { term_id: "TERM-SYNTHETIC", term: "舊專有詞", status: "active", source_refs: [{ session_id: "meeting-synthetic", transcript_id: "transcript-r1", segment_id: null, transcript_revision: null }], history: [] };
  const initialized = await storeInstance.transact(topic, null, state => state.case_terms.push(term));
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, { value: "", textContent: "", disabled: false, style: {}, focus() {}, reset() { this.value = ""; } });
    return elements.get(id);
  };
  element("casePmActor").value = "PM-default";
  const toasts = [];
  const context = vm.createContext({
    currentCaseState: initialized.state, currentCaseStateIdentity: topic, currentTopicSlug: topic, rootDirHandle: null,
    caseStateStore: storeInstance, document: { getElementById: element }, renderCaseTerms() {}, showToast(...args) { toasts.push(args); }
  });
  context.isCurrentCaseStateReady = () => context.currentCaseState?.topic_slug === context.currentTopicSlug && context.currentCaseStateIdentity === context.currentTopicSlug;
  const source = inlineScripts[0];
  const start = source.indexOf("    async function addCaseTerm(event)");
  const end = source.indexOf("\n    async function submitCaseProgressSupplement(", start);
  assert.ok(start >= 0 && end > start, "case term form source boundaries must resolve");
  const termSource = source.slice(start, end);
  assert.doesNotMatch(termSource, /window\.prompt|\bprompt\s*\(/, "case term edits must not rely on native prompts");
  vm.runInContext(termSource, context);
  vm.runInContext("updateCaseTerm('TERM-SYNTHETIC', 'edit')", context);
  assert.equal(element("caseTermEditForm").style.display, "grid");
  assert.equal(element("caseTermEditValue").value, "舊專有詞");
  element("caseTermEditActor").value = "PM-synthetic";
  element("caseTermEditValue").value = "新專有詞";
  const saved = await vm.runInContext("submitCaseTermEdit({ preventDefault() {} })", context);
  assert.equal(saved, true);
  const result = vm.runInContext("currentCaseState", context);
  assert.equal(result.case_terms[0].term, "新專有詞");
  assert.equal(result.case_terms[0].status, "active");
  assert.equal(result.case_terms[0].source_refs.length, 1, "term correction preserves meeting sources");
  assert.equal(result.case_terms[0].history.at(-1).actor, "PM-synthetic");
  assert.equal(result.audit_history.at(-1).action, "pm_case_term_edit");
  assert.equal(element("caseTermEditForm").style.display, "none");
  assert.match(toasts[0][0], /詞彙已保存/);
}

async function verifyCaseTermEditSwitchGuard() {
  const source = inlineScripts[0];
  const start = source.indexOf("    async function addCaseTerm(event)");
  const end = source.indexOf("\n    async function submitCaseProgressSupplement(", start);
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, { value: "", textContent: "", disabled: false, style: {}, focus() {}, reset() { this.value = ""; } });
    return elements.get(id);
  };
  const state = { topic_slug: "topic-a", case_terms: [{ term_id: "TERM-1", term: "原詞", status: "active", source_refs: [], history: [] }] };
  const context = vm.createContext({ currentCaseState: state, currentCaseStateIdentity: "topic-a", currentTopicSlug: "topic-a", rootDirHandle: null, caseStateStore: { async transact() { throw new Error("must not transact after topic switch"); } }, document: { getElementById: element }, renderCaseTerms() {}, showToast() {} });
  context.isCurrentCaseStateReady = () => context.currentCaseState?.topic_slug === context.currentTopicSlug && context.currentCaseStateIdentity === context.currentTopicSlug;
  vm.runInContext(source.slice(start, end), context);
  vm.runInContext("updateCaseTerm('TERM-1', 'edit')", context);
  element("caseTermEditValue").value = "Should not save";
  context.currentTopicSlug = "topic-b";
  context.currentCaseStateIdentity = "topic-b";
  const saved = await vm.runInContext("submitCaseTermEdit({ preventDefault() {} })", context);
  assert.equal(saved, false);
  assert.equal(state.case_terms[0].term, "原詞");
  assert.equal(element("caseTermEditForm").style.display, "none");
}

Promise.all(["accepted", "corrected", "rejected"].map(verifyDashboardClosureFlow)).then(async () => {
await verifyDashboardClosureCancel();
verifyCaseSummaryExportTraceability();
await verifyCaseTermEditFlow();
await verifyCaseTermEditSwitchGuard();
console.log("PASS: Dashboard case overview, task creation/link/edit/status controls, and source references are wired.");
console.log("PASS: Dashboard closure form persists PM accept/correct/reject decisions without native prompt dialogs; accept/correct close the task while reject leaves it open.");
console.log("PASS: cancelling closure review leaves the case task unchanged.");
console.log("PASS: case summary export includes task IDs, transcript/segment provenance, and PM closure review history.");
console.log("PASS: case glossary term edit is form-based, attributable, source-preserving, and rejects saves after a case switch.");
console.log("PASS: case sidecar store is isolated from Worker/session PM state and enforces case revision checks.");
console.log("LIMIT: this verifier is static; browser FSA persistence and independent PM workflow remain unverified.");
}).catch(error => { console.error(error); process.exitCode = 1; });
