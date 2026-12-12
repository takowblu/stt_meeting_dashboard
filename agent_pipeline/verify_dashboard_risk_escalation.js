const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const dashboardPath = path.resolve(__dirname, "../Antigravity_Meetings/dashboard.html");
const html = fs.readFileSync(dashboardPath, "utf8");
const inlineScripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
  .filter(match => !/\bsrc\s*=/.test(match[1]) && match[2].trim());
assert.equal(inlineScripts.length, 1, "dashboard has one inline application script");
const inlineScript = inlineScripts[0][2];
assert.ok(inlineScript, "dashboard inline script exists");
new Function(inlineScript);

function extractFunction(name, nextName) {
  const plainStart = inlineScript.indexOf(`    function ${name}(`);
  const asyncStart = inlineScript.indexOf(`    async function ${name}(`);
  const start = plainStart < 0 ? asyncStart : asyncStart < 0 ? plainStart : Math.min(plainStart, asyncStart);
  const plainEnd = inlineScript.indexOf(`\n    function ${nextName}(`, start);
  const asyncEnd = inlineScript.indexOf(`\n    async function ${nextName}(`, start);
  const end = plainEnd < 0 ? asyncEnd : asyncEnd < 0 ? plainEnd : Math.min(plainEnd, asyncEnd);
  assert.notEqual(start, -1, `${name} exists`);
  assert.notEqual(end, -1, `${name} boundary exists`);
  return inlineScript.slice(start, end);
}

const applyPm = new Function(`${extractFunction("applyPmStateToSessionData", "loadPmStateFromWorkspace")}\nreturn applyPmStateToSessionData;`)();
const workerView = {
  session_id: "synthetic-session",
  topic_slug: "synthetic-topic",
  risk_prompts: [{ id: "PROMPT-01", title: "AI prompt remains separate" }],
  formal_risks: [],
  escalations: [],
  pm_audit_history: [],
  pending_items: [],
  confirmed_items: [],
  speakers: []
};
const sidecar = {
  formal_risks: [{ id: "RISK-01", title: "Formal risk", source_prompt_id: "PROMPT-01", status: "active" }],
  escalations: [{ id: "ESC-01", title: "Escalation", source_type: "pending_item", source_id: "PEND-01", status: "pending" }],
  pm_audit_history: [{ id: "AUDIT-01", action: "risk_promoted", source_id: "PROMPT-01", actor: "Synthetic PM" }]
};
applyPm(workerView, sidecar);
assert.equal(workerView.formal_risks[0].source_prompt_id, "PROMPT-01");
assert.equal(workerView.escalations[0].source_id, "PEND-01");
assert.equal(workerView.pm_audit_history[0].actor, "Synthetic PM");
assert.equal(workerView.risk_prompts[0].id, "PROMPT-01", "PM overlay never mutates or consumes the source AI prompt");

const buildSnapshot = new Function(`${extractFunction("buildPmStateSnapshot", "hasMatchingPmStateIdentity")}\nreturn buildPmStateSnapshot;`)();
const savedSidecar = buildSnapshot(workerView, "synthetic-session", "synthetic-topic", 9);
assert.deepEqual(savedSidecar.formal_risks.map(item => item.id), ["RISK-01"]);
assert.deepEqual(savedSidecar.escalations.map(item => item.id), ["ESC-01"]);
assert.deepEqual(savedSidecar.pm_audit_history.map(item => item.id), ["AUDIT-01"]);
const reloadedView = { risk_prompts: [{ id: "PROMPT-01", title: "AI prompt remains separate" }], pending_items: [], confirmed_items: [], speakers: [] };
applyPm(reloadedView, savedSidecar);
assert.equal(reloadedView.formal_risks[0].source_prompt_id, "PROMPT-01");
assert.equal(reloadedView.risk_prompts[0].title, "AI prompt remains separate");

const summaryVm = require("node:vm").createContext({
  console,
  Date,
  localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
  document: { getElementById() { return null; } },
  window: { addEventListener() {} },
  setTimeout() {}
});
require("node:vm").runInContext(inlineScript, summaryVm);
const summary = summaryVm.buildSummaryMarkdown({
  title: "Synthetic risk/escalation",
  session_id: "synthetic-session",
  confirmed_items: [{ id: "CONF-01", title: "ordinary confirmation tagged risk in legacy text", type: "risk" }],
  risk_prompts: [{ id: "PROMPT-01", title: "Unpromoted prompt", source_time: "10:00", source_speaker_id: "SPK-01" }],
  formal_risks: [{
    id: "RISK-01", title: "PM confirmed risk", status: "active", owner: "", due: "", created_by: "Synthetic PM",
    created_at: "2026-11-25T01:00:00Z", source_prompt_id: "PROMPT-01", source_prompt_title: "Unpromoted prompt",
    source_time: "10:00", source_speaker_id: "SPK-01", history: [{ action: "created", actor: "Synthetic PM", reason: "PM review", changed_at: "2026-11-25T01:00:00Z" }]
  }],
  escalations: [{
    id: "ESC-01", title: "A separate escalation", reason: "Needs executive decision", target: "Department lead",
    status: "pending", owner: "", due: "", source_type: "pending_item", source_id: "PEND-01",
    source_time: "10:02", source_speaker_id: "SPK-02", created_by: "Synthetic PM", created_at: "2026-11-25T01:02:00Z",
    history: [{ action: "created", actor: "Synthetic PM", reason: "Needs executive decision", changed_at: "2026-11-25T01:02:00Z" }]
  }]
}, "fixed");
assert.match(summary, /## 三、 正式風險 \(1\)/);
assert.match(summary, /## 四、 AI 風險提示／待 PM 確認 \(1\)/);
assert.match(summary, /## 五、 待升級事項 \(1\)/);
assert.match(summary, /PM 確認者：Synthetic PM/);
assert.match(summary, /原 AI 風險提示：Unpromoted prompt；來源提示 ID：PROMPT-01/);
assert.match(summary, /升級理由：Needs executive decision；負責人：未提供；適用期限：未提供/);
assert.match(summary, /來源類型：pending\\_item；來源 ID：PEND-01/);
assert.doesNotMatch(summary, /正式風險 \(2\)/, "legacy confirmed item metadata is not automatically migrated into formal risks");

let generatedId = 0;
const stableId = new Function(`${extractFunction("riskPromptStableId", "findUniqueRiskPrompt")}\nreturn riskPromptStableId;`)();
const findUnique = new Function(
  "currentSessionData", "riskPromptStableId",
  `${extractFunction("findUniqueRiskPrompt", "riskPromptDecision")}\nreturn findUniqueRiskPrompt;`
);
assert.equal(stableId({ source_id: "not-an-explicit-prompt-id" }), "", "a source_id is not a substitute for a stable prompt ID");
assert.equal(stableId({ id: "PROMPT-EXPLICIT" }), "PROMPT-EXPLICIT");
const actionState = {
  risk_prompts: [{ id: "PROMPT-02", title: "Original AI prompt", source_time: "10:10", source_speaker_id: "SPK-03" }],
  formal_risks: [], escalations: [], pm_audit_history: []
};
const auditEvent = (action, recordType, recordId, sourceId, details) => actionState.pm_audit_history.push({ action, recordType, recordId, sourceId, ...details });
let pendingConfig = null;
const captureModal = config => { pendingConfig = config; pendingContext = { config, originalSnapshot: typeof config.snapshot === "function" ? JSON.stringify(config.snapshot()) : undefined, topicSlug: "synthetic-topic", sessionId: "synthetic-session" }; return true; };
let pendingContext = null;
const promoteSource = extractFunction("promoteRiskPrompt", "rejectRiskPrompt");
const promote = new Function(
  "currentSessionData", "isCurrentSessionModelReady", "isArchivedSession", "riskPromptDecision", "riskPromptStableId", "findUniqueRiskPrompt",
  "openPmReviewModal", "createPmRecordId", "pmRecordSourceFields", "recordPmAuditEvent", "renderRiskManagement", "writeBackPmState",
  `${promoteSource}\nreturn promoteRiskPrompt;`
)(
  actionState,
  () => true,
  () => false,
  () => null,
  item => item.id,
  id => findUnique(actionState, stableId)(id),
  captureModal,
  prefix => `${prefix}-${++generatedId}`,
  source => ({ source_time: source.source_time, source_speaker_id: source.source_speaker_id }),
  auditEvent,
  () => {},
  async () => true
);
(async () => {
  await promote("PROMPT-02");
  assert.equal(actionState.formal_risks.length, 0, "opening the PM form has no side effect");
  assert.equal(pendingConfig.title, "確認 AI 風險提示為正式風險");
  assert.deepEqual(pendingConfig.fields.map(field => field.key), ["title", "owner", "due", "reason", "actor"]);
  await pendingConfig.onSubmit({ title: "PM reviewed risk", owner: "", due: "", reason: "Confirmed after review", actor: "Synthetic PM" });
  assert.equal(actionState.formal_risks.length, 1);
  assert.equal(actionState.formal_risks[0].source_prompt_id, "PROMPT-02");
  assert.equal(actionState.formal_risks[0].source_prompt_title, "Original AI prompt");
  assert.equal(actionState.formal_risks[0].history[0].reason, "Confirmed after review");
  assert.equal(actionState.formal_risks[0].owner, "", "missing values are preserved as missing");
  assert.equal(actionState.risk_prompts[0].title, "Original AI prompt", "promotion creates a linked record without rewriting the AI prompt");
  assert.equal(actionState.pm_audit_history[0].action, "risk_promoted");

  const duplicateState = { risk_prompts: [{ id: "PROMPT-DUPE" }, { id: "PROMPT-DUPE" }], formal_risks: [], pm_audit_history: [] };
  let duplicateWrites = 0;
  let duplicateModalCalls = 0;
  const duplicatePromote = new Function(
    "currentSessionData", "isCurrentSessionModelReady", "isArchivedSession", "riskPromptDecision", "riskPromptStableId", "findUniqueRiskPrompt",
    "openPmReviewModal", "createPmRecordId", "pmRecordSourceFields", "recordPmAuditEvent", "renderRiskManagement", "writeBackPmState", "showToast",
    `${promoteSource}\nreturn promoteRiskPrompt;`
  )(
    duplicateState, () => true, () => false, () => null, stableId, id => findUnique(duplicateState, stableId)(id),
    () => { duplicateModalCalls++; }, prefix => `${prefix}-${++generatedId}`,
    () => ({}), () => {}, () => {}, async () => { duplicateWrites++; }, () => {}
  );
  await duplicatePromote("PROMPT-DUPE");
  assert.equal(duplicateModalCalls, 0, "duplicate prompt IDs stay read-only before opening the PM form");
  assert.equal(duplicateWrites, 0, "duplicate prompt IDs are not persisted");
  assert.equal(duplicateState.formal_risks.length, 0);

  const missingIdState = { risk_prompts: [{ source_id: "SOURCE-ONLY" }], formal_risks: [], pm_audit_history: [] };
  const missingPrompt = findUnique(missingIdState, stableId)("SOURCE-ONLY");
  assert.equal(missingPrompt, null, "missing explicit IDs cannot be resolved through source_id fallback");
  let missingWrites = 0;
  let missingModalCalls = 0;
  const missingPromote = new Function(
    "currentSessionData", "isCurrentSessionModelReady", "isArchivedSession", "riskPromptDecision", "riskPromptStableId", "findUniqueRiskPrompt",
    "openPmReviewModal", "createPmRecordId", "pmRecordSourceFields", "recordPmAuditEvent", "renderRiskManagement", "writeBackPmState", "showToast",
    `${promoteSource}\nreturn promoteRiskPrompt;`
  )(
    missingIdState, () => true, () => false, () => null, stableId, id => findUnique(missingIdState, stableId)(id),
    () => { missingModalCalls++; }, prefix => `${prefix}-${++generatedId}`,
    () => ({}), () => {}, () => {}, async () => { missingWrites++; }, () => {}, () => {}
  );
  await missingPromote("SOURCE-ONLY");
  assert.equal(missingModalCalls, 0, "missing prompt IDs stay read-only before opening the PM form");
  assert.equal(missingWrites, 0, "missing prompt IDs are not persisted");
  assert.equal(missingIdState.formal_risks.length, 0);

  const rejectSource = extractFunction("rejectRiskPrompt", "promptNewEscalation");
  const rejectionState = { risk_prompts: [{ id: "PROMPT-REJECT", title: "Original prompt" }], formal_risks: [], pm_audit_history: [] };
  const reject = new Function(
    "currentSessionData", "isCurrentSessionModelReady", "isArchivedSession", "riskPromptDecision", "findUniqueRiskPrompt", "openPmReviewModal",
    "recordPmAuditEvent", "renderRiskManagement", "writeBackPmState",
    `${rejectSource}\nreturn rejectRiskPrompt;`
  )(
    rejectionState, () => true, () => false, () => null,
    id => findUnique(rejectionState, stableId)(id),
    captureModal,
    (action, type, recordId, sourceId, details) => rejectionState.pm_audit_history.push({ action, type, recordId, sourceId, ...details }),
    () => {}, async () => true
  );
  await reject("PROMPT-REJECT");
  assert.equal(rejectionState.pm_audit_history.length, 0, "opening rejection form has no side effect");
  await pendingConfig.onSubmit({ reason: "PM rejected after review", actor: "Synthetic PM" });
  assert.equal(rejectionState.risk_prompts[0].title, "Original prompt");
  assert.equal(rejectionState.pm_audit_history[0].action, "risk_prompt_rejected");
  assert.equal(rejectionState.pm_audit_history[0].sourceId, "PROMPT-REJECT");

  const escalationState = {
    pending_items: [{ id: "PEND-ESC", title: "Pending source", source_time: "10:20", source_speaker_id: "SPK-04" }],
    escalations: [], pm_audit_history: []
  };
  const createEscalationSource = extractFunction("promptNewEscalation", "updatePmRecordStatus");
  const createEscalation = new Function(
    "currentSessionData", "isCurrentSessionModelReady", "isArchivedSession", "riskPromptStableId", "findUniqueRiskPrompt", "openPmReviewModal",
    "createPmRecordId", "pmRecordSourceFields", "recordPmAuditEvent", "renderRiskManagement", "writeBackPmState", "showToast",
    `${createEscalationSource}\nreturn promptNewEscalation;`
  )(
    escalationState, () => true, () => false, stableId,
    id => findUnique(escalationState, stableId)(id), captureModal, prefix => `${prefix}-${++generatedId}`,
    source => ({ source_time: source.source_time, source_speaker_id: source.source_speaker_id }),
    (action, type, recordId, sourceId, details) => escalationState.pm_audit_history.push({ action, type, recordId, sourceId, ...details }),
    () => {}, async () => true, () => {}
  );
  await createEscalation("pending_item", "PEND-ESC");
  assert.equal(escalationState.escalations.length, 0, "opening escalation form has no side effect");
  assert.deepEqual(pendingConfig.fields.map(field => field.key), ["title", "reason", "target", "owner", "due", "actor"]);
  await pendingConfig.onSubmit({ title: "Escalate pending", reason: "PM needs a decision", target: "Project lead", owner: "", due: "", actor: "Synthetic PM" });
  assert.equal(escalationState.escalations[0].source_id, "PEND-ESC");
  assert.equal(escalationState.escalations[0].source_time, "10:20");
  assert.equal(escalationState.pm_audit_history[0].action, "escalation_created");

  const statusSource = extractFunction("updatePmRecordStatus", "renderRiskManagement");
  const updateStatus = new Function(
    "currentSessionData", "isCurrentSessionModelReady", "isArchivedSession", "openPmReviewModal", "recordPmAuditEvent", "renderRiskManagement", "writeBackPmState",
    `${statusSource}\nreturn updatePmRecordStatus;`
  )(
    escalationState, () => true, () => false, captureModal,
    (action, type, recordId, sourceId, details) => escalationState.pm_audit_history.push({ action, type, recordId, sourceId, ...details }),
    () => {}, async () => true
  );
  await updateStatus("escalation", escalationState.escalations[0].id, "resolved");
  assert.equal(escalationState.escalations[0].status, "pending", "opening status form does not mutate the record");
  await pendingConfig.onSubmit({ reason: "Resolved by leadership", actor: "Synthetic PM" });
  assert.equal(escalationState.escalations[0].status, "resolved");
  assert.equal(escalationState.escalations[0].history.at(-1).reason, "Resolved by leadership");
  assert.equal(escalationState.pm_audit_history.at(-1).action, "escalation_resolved");
  await updateStatus("escalation", escalationState.escalations[0].id, "active");
  await pendingConfig.onSubmit({ reason: "Decision reopened for review", actor: "Synthetic PM" });
  assert.equal(escalationState.escalations[0].status, "active");
  assert.equal(escalationState.escalations[0].history.at(-1).action, "reopened");

  const manualState = { escalations: [], pm_audit_history: [] };
  const manualCreate = new Function(
    "currentSessionData", "isCurrentSessionModelReady", "isArchivedSession", "riskPromptStableId", "findUniqueRiskPrompt", "openPmReviewModal",
    "createPmRecordId", "pmRecordSourceFields", "recordPmAuditEvent", "renderRiskManagement", "writeBackPmState", "showToast",
    `${createEscalationSource}\nreturn promptNewEscalation;`
  )(
    manualState, () => true, () => false, stableId, () => null, captureModal, prefix => `${prefix}-${++generatedId}`,
    source => ({ source_time: source.source_time || "", source_speaker_id: source.source_speaker_id || "" }),
    (action, type, recordId, sourceId, details) => manualState.pm_audit_history.push({ action, type, recordId, sourceId, ...details }),
    () => {}, async () => true, () => {}
  );
  await manualCreate();
  assert.equal(pendingConfig.fields[0].key, "sourceId", "manual escalation requires a source identifier in its form");
  assert.equal(manualState.escalations.length, 0, "manual escalation form open is side-effect free");
  await pendingConfig.onSubmit({ sourceId: "MINUTES-REF-1", title: "Manual escalation", reason: "Needs decision", target: "Director", owner: "", due: "", actor: "Synthetic PM" });
  assert.equal(manualState.escalations[0].source_id, "MINUTES-REF-1");
  assert.equal(manualState.escalations[0].source_type, "manual");

  const pendingState = { pending_items: [{ id: "PEND-RISK", title: "Pending risk candidate", pm_category: "risk_candidate" }], formal_risks: [], pm_audit_history: [] };
  const promotePendingSource = extractFunction("promotePendingRiskCandidate", "pmReviewIdentity");
  const promotePending = new Function(
    "currentSessionData", "isCurrentSessionModelReady", "isArchivedSession", "openPmReviewModal", "createPmRecordId", "pmRecordSourceFields",
    "recordPmAuditEvent", "renderPendingWorkshop", "renderRiskManagement", "writeBackPmState",
    `${promotePendingSource}\nreturn promotePendingRiskCandidate;`
  )(
    pendingState, () => true, () => false, captureModal, prefix => `${prefix}-${++generatedId}`,
    () => ({ source_time: "10:12", source_speaker_id: "SPK-05" }), () => {}, () => {}, () => {}, async () => true
  );
  await promotePending("PEND-RISK");
  assert.equal(pendingState.pending_items.length, 1, "opening candidate promotion form keeps the candidate pending");
  assert.equal(pendingConfig.fields[3].key, "reason");
  assert.equal(pendingConfig.fields[3].required, true);
  const pendingSourceContext = pendingContext;
  const sourceSnapshotMatches = new Function(
    "context", `${extractFunction("pmReviewSourceSnapshotMatches", "handlePmReviewModalKeydown")}\nreturn pmReviewSourceSnapshotMatches(context);`
  );
  assert.equal(sourceSnapshotMatches(pendingSourceContext), true, "source snapshot matches when the form opens");
  await pendingConfig.onSubmit({ title: "Formal risk", owner: "", due: "", reason: "PM confirmed risk", actor: "Synthetic PM" });
  assert.equal(pendingState.formal_risks[0].source_pending_id, "PEND-RISK");
  assert.equal(pendingState.pending_items.length, 0);
  assert.equal(sourceSnapshotMatches(pendingSourceContext), false, "source changes make the open form stale");

  const snapshotFunction = new Function(
    "currentSessionModelIdentity", "currentTopicSlug", "currentSessionId", "currentSessionData",
    `${extractFunction("pmReviewIdentity", "setPmReviewModalBackgroundInert")}\n${extractFunction("pmReviewContextIsCurrent", "pmReviewSourceSnapshotMatches")}\nreturn { pmReviewContextIsCurrent, pmReviewIdentity };`
  )({ topicSlug: "synthetic-topic", sessionId: "synthetic-session" }, "synthetic-topic", "synthetic-session", { topic_slug: "synthetic-topic", session_id: "synthetic-session" });
  assert.equal(snapshotFunction.pmReviewContextIsCurrent(pendingContext), true);
  assert.equal(snapshotFunction.pmReviewContextIsCurrent({ ...pendingContext, sessionId: "stale-session" }), false, "stale session identity is rejected");
  const staleTopicCheck = new Function(
    "currentSessionModelIdentity", "currentTopicSlug", "currentSessionId", "currentSessionData", "context",
    `${extractFunction("pmReviewIdentity", "setPmReviewModalBackgroundInert")}\n${extractFunction("pmReviewContextIsCurrent", "pmReviewSourceSnapshotMatches")}\nreturn pmReviewContextIsCurrent(context);`
  )({ topicSlug: "other-topic", sessionId: "synthetic-session" }, "other-topic", "synthetic-session", { topic_slug: "other-topic", session_id: "synthetic-session" }, pendingContext);
  assert.equal(staleTopicCheck, false, "cross-topic same-session IDs are rejected");

  class FakeElement {
    constructor(doc, tagName = "div", id = "") {
      this.doc = doc; this.tagName = tagName.toUpperCase(); this.id = id; this.children = []; this.dataset = {};
      this.attrs = {}; this.className = ""; this.value = ""; this.required = false; this.disabled = false;
      this.hidden = false; this.inert = false; this.isConnected = true; this.focused = false; this._inputs = [];
      const classes = new Set();
      this.classList = { add: value => classes.add(value), remove: value => classes.delete(value), contains: value => classes.has(value) };
    }
    append(...children) { children.forEach(child => this.appendChild(child)); }
    appendChild(child) {
      this.children.push(child);
      if (this.id === "pmReviewModalFields" && ["INPUT", "TEXTAREA"].includes(child.tagName)) this._inputs.push(child);
      if (this.id === "pmReviewModalFields") this._inputs.push(...child.children.filter(item => ["INPUT", "TEXTAREA"].includes(item.tagName)));
      return child;
    }
    replaceChildren(...children) { this.children = []; this._inputs = []; children.forEach(child => this.appendChild(child)); }
    setAttribute(name, value) { this.attrs[name] = value; }
    focus() { this.doc.activeElement = this; this.focused = true; }
    querySelector(selector) {
      if (this.id === "pmReviewModalFields" && /input|textarea/.test(selector)) return this._inputs[0] || null;
      return null;
    }
    querySelectorAll(selector) {
      if (this.id === "pmReviewModal" && /button|input|textarea/.test(selector)) return [this.doc.closeButton, ...this.doc.fields._inputs, this.doc.cancelButton, this.doc.submitButton];
      return [];
    }
  }
  const modalDoc = { activeElement: null, body: { children: [] }, toasts: [] };
  modalDoc.modal = new FakeElement(modalDoc, "div", "pmReviewModal");
  modalDoc.heading = new FakeElement(modalDoc, "h2", "pmReviewModalHeading");
  modalDoc.help = new FakeElement(modalDoc, "p", "pmReviewModalHelp");
  modalDoc.fields = new FakeElement(modalDoc, "div", "pmReviewModalFields");
  modalDoc.submitButton = new FakeElement(modalDoc, "button", "pmReviewModalSubmit");
  modalDoc.cancelButton = new FakeElement(modalDoc, "button", "pmReviewCancel");
  modalDoc.closeButton = new FakeElement(modalDoc, "button", "pmReviewClose");
  modalDoc.feed = new FakeElement(modalDoc, "div", "riskManagementFeed");
  modalDoc.page = new FakeElement(modalDoc, "main", "page");
  modalDoc.toast = new FakeElement(modalDoc, "div", "toastContainer");
  modalDoc.script = new FakeElement(modalDoc, "script", "script");
  modalDoc.body.children = [modalDoc.page, modalDoc.modal, modalDoc.toast, modalDoc.script];
  modalDoc.createElement = tagName => new FakeElement(modalDoc, tagName);
  modalDoc.getElementById = id => ({
    pmReviewModal: modalDoc.modal, pmReviewModalHeading: modalDoc.heading, pmReviewModalHelp: modalDoc.help,
    pmReviewModalFields: modalDoc.fields, pmReviewModalSubmit: modalDoc.submitButton, riskManagementFeed: modalDoc.feed
  })[id] || null;
  modalDoc.querySelectorAll = selector => selector === "#pmReviewModalFields [data-pm-review-field]" ? modalDoc.fields._inputs : [];
  const modalHarnessSource = [
    extractFunction("pmReviewIdentity", "setPmReviewModalBackgroundInert"),
    extractFunction("setPmReviewModalBackgroundInert", "openPmReviewModal"),
    extractFunction("openPmReviewModal", "closePmReviewModal"),
    extractFunction("closePmReviewModal", "pmReviewContextIsCurrent"),
    extractFunction("pmReviewContextIsCurrent", "pmReviewSourceSnapshotMatches"),
    extractFunction("pmReviewSourceSnapshotMatches", "handlePmReviewModalKeydown"),
    extractFunction("handlePmReviewModalKeydown", "focusPmReviewResult"),
    extractFunction("focusPmReviewResult", "submitPmReviewModal"),
    extractFunction("submitPmReviewModal", "resolveConditionalCommitment")
  ].join("\n");
  const modalHarness = new Function(
    "document", "currentSessionModelIdentity", "currentTopicSlug", "currentSessionId", "currentSessionData", "isCurrentSessionModelReady", "isArchivedSession", "showToast",
    `let pmReviewModalContext = null; let pmReviewModalReturnFocus = null; let pmReviewModalBackgroundState = null;\n${modalHarnessSource}\nreturn { openPmReviewModal, closePmReviewModal, handlePmReviewModalKeydown, submitPmReviewModal, setSession(topicSlug, sessionId) { currentSessionModelIdentity = { topicSlug, sessionId }; currentTopicSlug = topicSlug; currentSessionId = sessionId; currentSessionData.topic_slug = topicSlug; currentSessionData.session_id = sessionId; } };`
  )(
    modalDoc, { topicSlug: "synthetic-topic", sessionId: "synthetic-session" }, "synthetic-topic", "synthetic-session",
    { topic_slug: "synthetic-topic", session_id: "synthetic-session" }, () => true, () => false,
    message => modalDoc.toasts.push(message)
  );
  const trigger = new FakeElement(modalDoc, "button", "riskActionTrigger");
  let submitCount = 0;
  const modalConfig = {
    title: "Synthetic PM review", fields: [
      { key: "reason", label: "理由", required: true, type: "textarea" },
      { key: "actor", label: "PM 身分", required: true }
    ],
    onSubmit: async values => { submitCount++; assert.equal(values.reason, "Reviewed"); assert.equal(values.actor, "Synthetic PM"); trigger.isConnected = false; }
  };
  modalDoc.activeElement = trigger;
  assert.equal(modalHarness.openPmReviewModal(modalConfig), true);
  assert.equal(modalDoc.page.inert, true, "modal makes the background inert");
  const modalFocusable = modalDoc.modal.querySelectorAll("button,input,textarea");
  let keyPrevented = false;
  modalDoc.activeElement = modalFocusable[0];
  modalHarness.handlePmReviewModalKeydown({ key: "Tab", shiftKey: true, preventDefault() { keyPrevented = true; } });
  assert.equal(keyPrevented, true, "Shift+Tab is trapped at the first control");
  assert.equal(modalDoc.activeElement, modalFocusable.at(-1));
  keyPrevented = false;
  modalDoc.activeElement = modalFocusable.at(-1);
  modalHarness.handlePmReviewModalKeydown({ key: "Tab", shiftKey: false, preventDefault() { keyPrevented = true; } });
  assert.equal(keyPrevented, true, "Tab is trapped at the last control");
  assert.equal(modalDoc.activeElement, modalFocusable[0]);
  modalHarness.handlePmReviewModalKeydown({ key: "Escape", preventDefault() {} });
  assert.equal(modalDoc.modal.classList.contains("active"), false, "Escape closes the dialog");
  assert.equal(modalDoc.page.inert, false, "Escape restores background interactivity");
  assert.equal(modalDoc.activeElement, trigger, "Escape restores focus to the trigger");
  assert.equal(submitCount, 0, "Escape cancellation has no side effect");

  trigger.isConnected = true;
  modalDoc.activeElement = trigger;
  modalHarness.openPmReviewModal(modalConfig);
  modalHarness.closePmReviewModal();
  assert.equal(submitCount, 0, "explicit Cancel has no side effect");
  assert.equal(modalDoc.activeElement, trigger, "Cancel restores focus to the trigger");

  trigger.isConnected = true;
  modalDoc.activeElement = trigger;
  modalHarness.openPmReviewModal(modalConfig);
  let submitPrevented = false;
  const invalidResult = await modalHarness.submitPmReviewModal({ preventDefault() { submitPrevented = true; } });
  assert.equal(submitPrevented, true, "submit prevents native form navigation");
  assert.equal(invalidResult, false, "missing required fields are rejected");
  assert.equal(modalDoc.modal.classList.contains("active"), true, "invalid submission keeps the dialog open");
  assert.equal(submitCount, 0, "missing required fields do not invoke the commit callback");
  assert.match(modalDoc.toasts.at(-1), /理由、PM 身分/);

  modalDoc.fields._inputs[0].value = "Reviewed";
  modalDoc.fields._inputs[1].value = "Synthetic PM";
  const submitResult = await modalHarness.submitPmReviewModal({ preventDefault() {} });
  assert.equal(submitResult, true, "valid submission is accepted");
  assert.equal(submitCount, 1);
  assert.equal(modalDoc.modal.classList.contains("active"), false);
  assert.equal(modalDoc.page.inert, false);
  assert.equal(modalDoc.feed.tabIndex, -1, "result container receives programmatic focusability");
  assert.equal(modalDoc.activeElement, modalDoc.feed, "submission focuses a stable result container after the trigger is removed");

  let staleSource = { id: "SOURCE-1", revision: 1 };
  let staleSubmitCount = 0;
  const staleConfig = {
    ...modalConfig,
    snapshot: () => staleSource,
    onSubmit: async () => { staleSubmitCount++; }
  };
  trigger.isConnected = true;
  modalDoc.activeElement = trigger;
  modalHarness.openPmReviewModal(staleConfig);
  modalDoc.fields._inputs[0].value = "Reviewed";
  modalDoc.fields._inputs[1].value = "Synthetic PM";
  modalHarness.setSession("other-topic", "other-session");
  const staleSessionResult = await modalHarness.submitPmReviewModal({ preventDefault() {} });
  assert.equal(staleSessionResult, false, "session switch rejects actual submit");
  assert.equal(staleSubmitCount, 0, "stale session never invokes commit callback");
  assert.equal(modalDoc.modal.classList.contains("active"), false, "stale session closes the dialog");
  assert.match(modalDoc.toasts.at(-1), /場次已切換/);

  modalHarness.setSession("synthetic-topic", "synthetic-session");
  trigger.isConnected = true;
  modalDoc.activeElement = trigger;
  modalHarness.openPmReviewModal(staleConfig);
  modalDoc.fields._inputs[0].value = "Reviewed";
  modalDoc.fields._inputs[1].value = "Synthetic PM";
  staleSource = { id: "SOURCE-1", revision: 2 };
  const staleSourceResult = await modalHarness.submitPmReviewModal({ preventDefault() {} });
  assert.equal(staleSourceResult, false, "source mutation rejects actual submit");
  assert.equal(staleSubmitCount, 0, "stale source never invokes commit callback");
  assert.equal(modalDoc.modal.classList.contains("active"), false, "stale source closes the dialog");
  assert.match(modalDoc.toasts.at(-1), /來源資料已更新/);

  for (const [name, next] of [
    ["promotePendingRiskCandidate", "resolveConditionalCommitment"],
    ["promoteRiskPrompt", "rejectRiskPrompt"],
    ["rejectRiskPrompt", "promptNewEscalation"],
    ["promptNewEscalation", "updatePmRecordStatus"],
    ["updatePmRecordStatus", "renderRiskManagement"]
  ]) assert.doesNotMatch(extractFunction(name, next), /\bprompt\s*\(/, `${name} does not depend on native prompt()`);
  console.log("PASS: PM risk/escalation sidecar overlay, write snapshot, and rehydration retain separate collections and audit history.");
  console.log("PASS: summary separates formal risks, AI prompts, and escalations; legacy confirmed items are not inferred as risks.");
  console.log("PASS: PM risk forms open without mutations; unique prompt/source identity, reasons, PM identity, and audit history are preserved on submit.");
  console.log("PASS: source-based/manual escalations and resolve/reopen forms retain source, status, actor, reason, and audit events.");
  console.log("PASS: pending risk candidate promotion stays pending until submit; risk/escalation paths contain no native prompt().");
  console.log("PASS: actual PM Review form submission rejects stale session/topic and source snapshots without calling the commit callback.");
  console.log("PASS: PM Review dialog validates required fields, supports cancel/Escape/Tab focus trapping, and restores focus after submit to the stable result container.");
})().catch(error => { console.error(error); process.exitCode = 1; });
