const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const html = fs.readFileSync(path.resolve(__dirname, "../Antigravity_Meetings/dashboard.html"), "utf8");
const inlineScripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
  .filter(match => !/\bsrc\s*=/.test(match[1]) && match[2].trim());
assert.equal(inlineScripts.length, 1, "dashboard has one inline application script");
const script = inlineScripts[0][2];
assert.ok(script, "dashboard inline script exists");
new Function(script);

function extract(name, next) {
  const matches = [`    function ${name}(`, `    async function ${name}(`].map(value => script.indexOf(value)).filter(value => value >= 0);
  const start = Math.min(...matches);
  assert.ok(Number.isFinite(start), `${name} exists`);
  const ends = [`\n    function ${next}(`, `\n    async function ${next}(`].map(value => script.indexOf(value, start)).filter(value => value >= 0);
  const end = Math.min(...ends);
  assert.ok(Number.isFinite(end), `${name} boundary exists`);
  return script.slice(start, end);
}

const item = {
  id: "PEND-CAT-01", title: "Synthetic source item", owner: "", due: "",
  issue_reasons: ["MISSING_OWNER", "VAGUE_DEADLINE"],
  conditions: [{ id: "COND-1", text: "Synthetic condition", status: "pending" }],
  source_time: "10:15", source_speaker_id: "SPK-01", source_segment_id: "seg_001", source_quote: "synthetic quote"
};
const state = { topic_slug: "synthetic-topic", session_id: "synthetic-session", pending_items: [item], confirmed_items: [], formal_risks: [], escalations: [], pm_audit_history: [], speakers: [] };
const audit = (action, type, recordId, sourceId, details) => state.pm_audit_history.push({ action, record_type: type, record_id: recordId, source_id: sourceId, ...details });
const fakeClasses = () => ({ values: new Set(), add(value) { this.values.add(value); }, remove(value) { this.values.delete(value); }, contains(value) { return this.values.has(value); } });
const modal = { id: "pendingCategoryModal", tagName: "DIV", isConnected: true, classList: fakeClasses(), dataset: {}, attrs: {}, setAttribute(name, value) { this.attrs[name] = value; } };
const background = { id: "appRoot", isConnected: true, inert: false };
const toastRegion = { id: "toastContainer", isConnected: true, inert: false };
const focusable = Array.from({ length: 5 }, () => ({ isConnected: true, focus() { document.activeElement = this; } }));
modal.querySelectorAll = () => focusable;
const categorySelect = { value: "", isConnected: true, focus() { this.focused = true; document.activeElement = this; } };
const actorInput = { value: "" };
const returnFocus = { isConnected: true, focus() { this.focused = true; document.activeElement = this; } };
const elements = { pendingCategoryModal: modal, pendingCategorySelect: categorySelect, pendingCategoryActor: actorInput };
const document = { activeElement: returnFocus, body: { children: [background, modal, toastRegion] }, getElementById: id => elements[id] || null };
const showToast = (message, type) => toasts.push({ message, type });
const toasts = [];
const sessionIdentity = { topicSlug: "synthetic-topic", sessionId: "synthetic-session" };
const categoryFlow = new Function(
  "currentSessionData", "currentTopicSlug", "currentSessionId", "currentSessionModelIdentity", "isCurrentSessionModelReady", "isArchivedSession", "document", "recordPmAuditEvent", "renderPendingWorkshop", "writeBackPmState", "showToast",
  `let pendingCategoryReturnFocus = null; let pendingCategoryBackgroundState = null;\n${extract("getPendingCategorySessionIdentity", "setPendingCategoryBackgroundInert")}\n${extract("setPendingCategoryBackgroundInert", "handlePendingCategoryModalKeydown")}\n${extract("handlePendingCategoryModalKeydown", "editPendingCategory")}\n${extract("editPendingCategory", "closePendingCategoryModal")}\n${extract("closePendingCategoryModal", "submitPendingCategory")}\n${extract("submitPendingCategory", "promotePendingRiskCandidate")}\nreturn { editPendingCategory, closePendingCategoryModal, submitPendingCategory, handlePendingCategoryModalKeydown };`
)(state, "synthetic-topic", "synthetic-session", sessionIdentity, () => true, () => false, document, audit, () => {}, async () => true, showToast);
const { editPendingCategory: classify, closePendingCategoryModal: close, submitPendingCategory: submit, handlePendingCategoryModalKeydown: handleKeydown } = categoryFlow;
assert.match(html, /role="dialog" aria-modal="true" aria-labelledby="pendingCategoryModalTitle"/,
  "category edit uses an accessible in-page dialog");
assert.match(html, /<option value="decision">決議<\/option>[\s\S]*<option value="action">行動<\/option>[\s\S]*<option value="risk_candidate">風險候選<\/option>/,
  "dialog exposes exactly the three supported PM categories");
assert.doesNotMatch(extract("editPendingCategory", "closePendingCategoryModal"), /\bprompt\s*\(/,
  "category edit does not depend on native prompt support");

let recordId = 0;
let riskForm = null;
const promote = new Function(
  "currentSessionData", "isCurrentSessionModelReady", "isArchivedSession", "openPmReviewModal", "createPmRecordId", "pmRecordSourceFields", "recordPmAuditEvent", "renderPendingWorkshop", "renderRiskManagement", "writeBackPmState",
  `${extract("promotePendingRiskCandidate", "pmReviewIdentity")}\nreturn promotePendingRiskCandidate;`
)(state, () => true, () => false, config => { riskForm = config; }, prefix => `${prefix}-${++recordId}`,
  source => ({ source_time: source.source_time, source_speaker_id: source.source_speaker_id, source_segment_id: source.source_segment_id, source_quote: source.source_quote }),
  audit, () => {}, () => {}, async () => true);

(async () => {
  await classify(item.id);
  assert.equal(modal.classList.contains("active"), true, "classification opens the in-page dialog");
  assert.equal(modal.attrs["aria-hidden"], "false");
  assert.equal(background.inert, true, "background is inert while dialog is open");
  document.activeElement = focusable[0];
  let prevented = false;
  handleKeydown({ key: "Tab", shiftKey: true, preventDefault() { prevented = true; } });
  assert.equal(prevented, true, "reverse tab from first control is trapped");
  assert.equal(document.activeElement, focusable.at(-1));
  document.activeElement = focusable.at(-1);
  prevented = false;
  handleKeydown({ key: "Tab", shiftKey: false, preventDefault() { prevented = true; } });
  assert.equal(prevented, true, "forward tab from last control is trapped");
  assert.equal(document.activeElement, focusable[0]);
  categorySelect.value = "risk_candidate";
  actorInput.value = " ";
  await submit({ preventDefault() {} });
  assert.equal(item.pm_category, undefined, "missing PM identity leaves category unchanged");
  assert.equal(modal.classList.contains("active"), true, "validation feedback keeps dialog open");
  handleKeydown({ key: "Escape", preventDefault() { this.prevented = true; } });
  assert.equal(modal.classList.contains("active"), false, "Escape cancels without saving");
  assert.equal(background.inert, false, "cancelling restores background interaction");
  assert.equal(item.pm_category, undefined, "cancel leaves the original category unchanged");
  await classify(item.id);
  categorySelect.value = "risk_candidate";
  actorInput.value = "Synthetic PM";
  await submit({ preventDefault() {} });
  assert.equal(modal.classList.contains("active"), false, "successful save closes the dialog");
  assert.equal(returnFocus.focused, true, "closing restores focus to the invoking control");
  assert.equal(item.pm_category, "risk_candidate");
  assert.deepEqual(item.issue_reasons, ["MISSING_OWNER", "VAGUE_DEADLINE"], "classification does not bypass owner/deadline gates");
  assert.equal(item.conditions[0].status, "pending", "classification does not satisfy the condition gate");
  assert.equal(state.formal_risks.length, 0, "classification does not promote a formal risk");
  assert.deepEqual(item.pm_category_history[0], {
    action: "classified", previous: "unclassified", category: "risk_candidate", actor: "Synthetic PM", changed_at: item.pm_category_history[0].changed_at
  });
  assert.equal(state.pm_audit_history[0].action, "pending_category_changed");
  assert.equal(state.pm_audit_history[0].actor, "Synthetic PM");

  const collisionItem = { id: item.id, title: "Same ID in another session" };
  state.pending_items = [collisionItem];
  await classify(collisionItem.id);
  assert.equal(modal.dataset.topicSlug, "synthetic-topic");
  returnFocus.isConnected = false;
  returnFocus.focused = false;
  sessionIdentity.topicSlug = "another-topic";
  state.topic_slug = "another-topic";
  state.pending_items = [collisionItem];
  const auditCountBeforeStaleSubmit = state.pm_audit_history.length;
  await submit({ preventDefault() {} });
  assert.equal(collisionItem.pm_category, undefined, "same-ID item in another session is not mutated");
  assert.equal(state.pm_audit_history.length, auditCountBeforeStaleSubmit, "stale dialog adds no audit event");
  assert.equal(modal.classList.contains("active"), false, "stale dialog closes after session change");
  assert.equal(returnFocus.focused, false, "detached trigger is not focused after session change");
  assert.match(toasts.at(-1).message, /場次已切換/);
  sessionIdentity.topicSlug = "synthetic-topic";
  state.topic_slug = "synthetic-topic";
  state.pending_items = [item];

  const build = new Function(`${extract("buildPmStateSnapshot", "hasMatchingPmStateIdentity")}\nreturn buildPmStateSnapshot;`)();
  const sidecar = build(state, "synthetic-session", "synthetic-topic", 1);
  const reloaded = { pending_items: [{ ...item, pm_category: undefined, pm_category_history: undefined }], confirmed_items: [], speakers: [] };
  const apply = new Function(`${extract("applyPmStateToSessionData", "loadPmStateFromWorkspace")}\nreturn applyPmStateToSessionData;`)();
  apply(reloaded, sidecar);
  assert.equal(reloaded.pending_items[0].pm_category, "risk_candidate", "PM category reloads from sidecar");
  assert.equal(reloaded.pending_items[0].pm_category_history[0].actor, "Synthetic PM");

  await promote(item.id);
  assert.equal(state.formal_risks.length, 0, "opening risk promotion form does not commit the candidate");
  assert.equal(state.pending_items.length, 1, "candidate stays pending until explicit form submission");
  assert.deepEqual(riskForm.fields.map(field => field.key), ["title", "owner", "due", "reason", "actor"]);
  await riskForm.onSubmit({ title: "Synthetic formal risk", owner: "", due: "", reason: "PM reviewed the risk candidate", actor: "Synthetic PM" });
  assert.equal(state.formal_risks.length, 1);
  const risk = state.formal_risks[0];
  assert.equal(risk.source_pending_id, item.id);
  assert.equal(risk.source_pending_title, item.title);
  assert.equal(risk.source_time, "10:15");
  assert.equal(risk.source_speaker_id, "SPK-01");
  assert.equal(risk.history[0].actor, "Synthetic PM");
  assert.equal(risk.history[0].reason, "PM reviewed the risk candidate");
  assert.equal(state.pending_items.length, 0, "explicit promotion resolves PM pending item");
  assert.equal(state.pm_audit_history.at(-1).action, "risk_candidate_promoted");
  assert.equal(state.pm_audit_history.at(-1).source_id, item.id);

  const workerView = { pending_items: [{ ...item }], confirmed_items: [], speakers: [] };
  apply(workerView, build(state, "synthetic-session", "synthetic-topic", 2));
  assert.equal(workerView.pending_items.length, 0, "Worker candidate does not reappear after PM risk promotion");
  assert.equal(workerView.formal_risks[0].source_pending_id, item.id);
  console.log("PASS: PM category and history persist through sidecar snapshot and reload.");
  console.log("PASS: categorizing a risk candidate leaves formal risk empty and preserves owner/deadline/condition gates.");
  console.log("PASS: explicit PM promotion creates a source-linked formal risk and resolves the Worker pending item.");
})().catch(error => { console.error(error); process.exitCode = 1; });
