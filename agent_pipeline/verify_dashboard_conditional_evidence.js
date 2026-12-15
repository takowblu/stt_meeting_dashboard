const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");

const dashboardPath = path.resolve(__dirname, "../Antigravity_Meetings/dashboard.html");
const dashboardHtml = fs.readFileSync(dashboardPath, "utf8");
const script = [...dashboardHtml.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(match => match[1]).filter(block => block.trim());
assert.equal(script.length, 1, "dashboard has one inline app script");
for (const block of script) new Function(block);
assert.match(dashboardHtml, /id="conditionalConditionModal"[^>]*aria-hidden="true"/);
assert.match(dashboardHtml, /role="dialog" aria-modal="true" aria-labelledby="conditionalConditionModalHeading"/);
for (const functionName of ["addConditionalCondition", "editConditionalCondition", "recordConditionalConditionOutcome"]) {
  const functionMatch = dashboardHtml.match(new RegExp(`function ${functionName}\\([^\\n]*`));
  assert.ok(functionMatch, `${functionName} exists`);
  assert.doesNotMatch(functionMatch[0], /prompt\s*\(/, `${functionName} does not call native prompt()`);
}

const localData = new Map();
const localStorage = {
  getItem: key => localData.get(key) ?? null,
  setItem: (key, value) => localData.set(key, String(value)),
  removeItem: key => localData.delete(key)
};
const syncText = { textContent: "" };
const uiElements = new Map();
let activeElement = null;
function uiElement(id) {
  if (uiElements.has(id)) return uiElements.get(id);
  const element = {
    id, value: "", textContent: "", hidden: false, disabled: false, inert: false, isConnected: true,
    dataset: {}, attributes: {}, classList: { add() {}, remove() {} },
    setAttribute(name, value) { this.attributes[name] = value; },
    focus() { activeElement = this; },
    querySelectorAll(selector) { return selector === "input, textarea, select" ? this.controls || [] : this.focusables || []; }
  };
  uiElements.set(id, element);
  return element;
}
const document = {
  get activeElement() { return activeElement; },
  set activeElement(element) { activeElement = element; },
  body: { children: [uiElement("dashboardRoot"), uiElement("conditionalConditionModal"), uiElement("toastContainer"), { tagName: "SCRIPT", isConnected: true }] },
  getElementById: id => id === "syncText" ? syncText : uiElement(id),
  querySelectorAll(selector) { return selector === "[data-conditional-action]" && conditionFocusFallback ? [conditionFocusFallback] : []; },
  createElement() { return { className: "", innerHTML: "" }; }
};
let conditionFocusFallback = null;
const conditionModal = uiElement("conditionalConditionModal");
conditionModal.querySelectorAll = () => conditionModal.focusables || [];
conditionModal.focusables = ["conditionalConditionClose", "conditionalConditionText", "conditionalConditionSource", "conditionalConditionReason", "conditionalConditionStatus", "conditionalConditionEvidenceReference", "conditionalConditionEvidenceDetail", "conditionalConditionActor", "conditionalConditionCancel", "conditionalConditionSubmit"].map(uiElement);
for (const groupId of ["conditionalConditionTextGroup", "conditionalConditionSourceGroup", "conditionalConditionReasonGroup", "conditionalConditionStatusGroup", "conditionalConditionEvidenceReferenceGroup", "conditionalConditionEvidenceDetailGroup"]) {
  uiElement(groupId).controls = [uiElement(groupId.replace("Group", ""))];
}
const ownerDueModal = uiElement("pendingOwnerDueModal");
ownerDueModal.focusables = ["pendingOwnerInput", "pendingDueInput", "pendingOwnerDueSubmit"].map(uiElement);
for (const groupId of ["pendingOwnerFieldGroup", "pendingDueFieldGroup"]) uiElement(groupId).controls = [uiElement(groupId === "pendingOwnerFieldGroup" ? "pendingOwnerInput" : "pendingDueInput")];
const context = vm.createContext({
  console,
  Date,
  localStorage,
  document,
  window: { addEventListener() {} },
  setTimeout() {}
});
vm.runInContext(script[0], context);
const realRenderPendingWorkshop = context.renderPendingWorkshop;
vm.runInContext(`
  currentSessionId = "synthetic-session-036";
  currentTopicSlug = "synthetic-topic-036";
  rootDirHandle = null;
  prompt = () => { throw new Error("conditional condition flow must not use prompt()"); };
  renderPendingWorkshop = () => {};
  renderConfirmedList = () => {};
  renderAllViews = () => {};
  showToast = () => {};
  currentSessionModelIdentity = { topicSlug: currentTopicSlug, sessionId: currentSessionId };
  sessionModelReady = true;
  currentSessionData = {
    topic_slug: currentTopicSlug,
    session_id: currentSessionId,
    status: "active",
    pending_items: [{
      id: "PEND-036",
      title: "條件式合成承諾",
      owner: "未定",
      due: "未定",
      issue_reasons: ["MISSING_OWNER", "VAGUE_DEADLINE", "CONDITIONAL_COMMITMENT"],
      source_transcript_id: "transcript-036-01",
      source_time: "10:00:00",
      source_speaker_id: "SPK-036-01",
      source_quote: "若法務批准並且預算到位，我們才會啟動。",
      conditional_resolution: { pm_value: "舊式一句話自述說條件都好了", changed_at: "2026-11-20T10:00:00Z" }
    }],
    confirmed_items: [],
    speakers: []
  };
`, context);

const legacyConfirmedSession = {
  pending_items: [],
  confirmed_items: [{
    id: "CONF-LEGACY-036",
    source_pending_id: "PEND-LEGACY-036",
    title: "Legacy confirmed conditional item",
    owner: "PM owner",
    due: "2026-12-31",
    issue_reasons: [],
    conditional_resolution: { pm_value: "Legacy one-line note says satisfied", changed_at: "2026-11-20T10:00:00Z" },
    confirmed_at: "2026-11-20T10:05:00Z"
  }],
  speakers: []
};
context.applyPmStateToSessionData(legacyConfirmedSession, {
  pending_items: [], confirmed_items: legacyConfirmedSession.confirmed_items,
  speakers: [], locked_speakers: {}
});
assert.equal(legacyConfirmedSession.confirmed_items.length, 0, "legacy confirmed record is no longer represented as formal confirmation");
assert.equal(legacyConfirmedSession.pending_items[0].id, "PEND-LEGACY-036");
assert.ok(legacyConfirmedSession.pending_items[0].issue_reasons.includes("CONDITIONAL_COMMITMENT"));
assert.equal(legacyConfirmedSession.pending_items[0].conditions, undefined, "legacy notes do not auto-create conditions");
assert.equal(legacyConfirmedSession.pending_items[0].prior_confirmation_history[0].confirmed_item_id, "CONF-LEGACY-036");
const legacySummary = context.buildSummaryMarkdown({
  title: "Legacy conditional migration fixture", session_id: "synthetic-legacy-036",
  pending_items: legacyConfirmedSession.pending_items, confirmed_items: legacyConfirmedSession.confirmed_items
}, "fixed");
assert.match(legacySummary, /已拍板確認事項 \(0\)/);
assert.match(legacySummary, /待確認與待處理事項 \(1\)/);
assert.match(legacySummary, /舊式單段條件說明不代表逐條 PM 確認/);

async function run() {
  let state = vm.runInContext("currentSessionData", context);
  const modalInputIds = {
    text: "conditionalConditionText", source: "conditionalConditionSource", reason: "conditionalConditionReason",
    status: "conditionalConditionStatus", evidenceReference: "conditionalConditionEvidenceReference",
    evidenceDetail: "conditionalConditionEvidenceDetail", actor: "conditionalConditionActor"
  };
  function fillModal(values) { for (const [key, value] of Object.entries(values)) uiElement(modalInputIds[key]).value = value; }
  async function saveCondition(mode, itemId, conditionId, values) {
    const opener = { isConnected: true, focused: false, focus() { this.focused = true; } };
    document.activeElement = opener;
    const opened = mode === "add" ? context.addConditionalCondition(itemId) : mode === "edit" ? context.editConditionalCondition(itemId, conditionId) : context.recordConditionalConditionOutcome(itemId, conditionId);
    assert.equal(opened, true, `${mode} opens accessible in-page condition form`);
    fillModal(values);
    const saved = await context.submitConditionalConditionModal({ preventDefault() {} });
    return { saved, opener };
  }
  const initialControl = { checked: true };
  await context.confirmPendingItem("PEND-036", initialControl);
  assert.equal(state.pending_items.length, 1, "legacy conditional_resolution is not proof of satisfaction");
  assert.equal(initialControl.checked, false);

  const untouchedSource = { ...state.pending_items[0] };
  const addedOne = await saveCondition("add", "PEND-036", null, { text: "法務正式核准此採購", source: "transcript-036-01 10:00:00", actor: "Synthetic PM" });
  assert.equal(addedOne.saved, true);
  assert.equal(addedOne.opener.focused, true, "submit restores focus to the invoking control");
  const addedTwo = await saveCondition("add", "PEND-036", null, { text: "本季預算已核定", source: "budget-register row 36", actor: "Synthetic PM" });
  assert.equal(addedTwo.saved, true);
  state = vm.runInContext("currentSessionData", context);
  let [legal, budget] = state.pending_items[0].conditions;
  assert.equal(legal.status, "pending");
  assert.equal(budget.status, "pending");
  assert.equal(state.pending_items[0].source_quote, untouchedSource.source_quote, "adding conditions leaves source attribution unchanged");

  const beforeBlankAdd = JSON.stringify(state.pending_items[0].conditions);
  context.addConditionalCondition("PEND-036");
  fillModal({ text: "", source: "", actor: "" });
  await context.submitConditionalConditionModal({ preventDefault() {} });
  assert.equal(JSON.stringify(state.pending_items[0].conditions), beforeBlankAdd, "blank add is rejected without mutation");
  let escapePrevented = false;
  document.activeElement = conditionModal.focusables[0];
  let tabPrevented = false;
  context.handleConditionalConditionModalKeydown({ key: "Tab", shiftKey: true, preventDefault() { tabPrevented = true; } });
  assert.equal(tabPrevented, true, "Shift+Tab is trapped at the first modal control");
  assert.equal(document.activeElement, conditionModal.focusables.at(-1), "focus wraps to the last modal control");
  context.handleConditionalConditionModalKeydown({ key: "Escape", preventDefault() { escapePrevented = true; } });
  assert.equal(escapePrevented, true, "Escape cancels the dialog");
  assert.equal(uiElement("dashboardRoot").inert, false, "cancel restores prior background inert state");

  const conditionsBeforeCancel = JSON.stringify(state.pending_items[0].conditions);
  context.addConditionalCondition("PEND-036");
  context.closeConditionalConditionModal();
  assert.equal(JSON.stringify(state.pending_items[0].conditions), conditionsBeforeCancel, "explicit cancel does not mutate conditions");
  const detachedTrigger = { isConnected: true, focus() { activeElement = this; } };
  document.activeElement = detachedTrigger;
  context.addConditionalCondition("PEND-036");
  detachedTrigger.isConnected = false;
  conditionFocusFallback = { dataset: { conditionalAction: "add", itemId: "PEND-036" }, focus() { activeElement = this; } };
  context.closeConditionalConditionModal();
  assert.equal(document.activeElement, conditionFocusFallback, "focus returns to the equivalent action if rendering detached the original trigger");
  conditionFocusFallback = null;

  const preStaleConditions = JSON.stringify(state.pending_items[0].conditions);
  context.addConditionalCondition("PEND-036");
  state.pending_items[0].title = "changed while dialog open";
  fillModal({ text: "must be rejected", source: "source-1", actor: "Synthetic PM" });
  assert.equal(await context.submitConditionalConditionModal({ preventDefault() {} }), false, "same-session stale item snapshot is rejected");
  assert.equal(state.pending_items[0].conditions.length, 2);
  state.pending_items[0].title = "條件式合成承諾";
  assert.equal(JSON.stringify(state.pending_items[0].conditions), preStaleConditions, "stale submit preserves all existing conditions");

  context.recordConditionalConditionOutcome("PEND-036", state.pending_items[0].conditions[0].id);
  state.pending_items[0].source_quote = "changed attribution while dialog open";
  fillModal({ status: "satisfied", evidenceReference: "stale-source", evidenceDetail: "reject", actor: "Synthetic PM" });
  assert.equal(await context.submitConditionalConditionModal({ preventDefault() {} }), false, "stale source attribution rejects condition outcome");
  state.pending_items[0].source_quote = untouchedSource.source_quote;
  assert.equal(JSON.stringify(state.pending_items[0].conditions), preStaleConditions, "stale source submission leaves all condition states untouched");

  context.addConditionalCondition("PEND-036");
  context.crossSessionFixture = { topic_slug: "synthetic-topic-other", session_id: "synthetic-session-other", pending_items: [{ ...state.pending_items[0], conditions: JSON.parse(preStaleConditions) }], confirmed_items: [], speakers: [] };
  vm.runInContext(`currentSessionId = "synthetic-session-other"; currentTopicSlug = "synthetic-topic-other"; currentSessionModelIdentity = { topicSlug: currentTopicSlug, sessionId: currentSessionId }; currentSessionData = crossSessionFixture;`, context);
  fillModal({ text: "cross session must be rejected", source: "source-2", actor: "Synthetic PM" });
  assert.equal(await context.submitConditionalConditionModal({ preventDefault() {} }), false, "cross-session same-ID submit is rejected");
  assert.equal(vm.runInContext("currentSessionData.pending_items[0].conditions.length", context), 2, "cross-session same-ID record remains unchanged");
  vm.runInContext(`currentSessionId = "synthetic-session-036"; currentTopicSlug = "synthetic-topic-036"; currentSessionModelIdentity = { topicSlug: currentTopicSlug, sessionId: currentSessionId }; currentSessionData = stateFixture;`, Object.assign(context, { stateFixture: state }));

  await saveCondition("outcome", "PEND-036", legal.id, { status: "satisfied", evidenceReference: "", evidenceDetail: "", actor: "Synthetic PM" });
  assert.equal(legal.status, "pending", "missing evidence reference leaves condition unchanged");
  assert.equal(legal.history.length, 1);
  const beforeInvalidStatus = JSON.stringify(legal);
  await saveCondition("outcome", "PEND-036", legal.id, { status: "invalid-status", evidenceReference: "legal-approval-36", evidenceDetail: "invalid status must fail", actor: "Synthetic PM" });
  assert.equal(JSON.stringify(legal), beforeInvalidStatus, "invalid outcome status leaves condition unchanged");

  await saveCondition("outcome", "PEND-036", legal.id, { status: "satisfied", evidenceReference: "legal-approval-36", evidenceDetail: "Approval recorded by legal", actor: "Synthetic PM" });
  assert.equal(legal.status, "satisfied");
  assert.ok(state.pending_items[0].issue_reasons.includes("CONDITIONAL_COMMITMENT"), "one satisfied condition cannot unlock the gate");

  await saveCondition("outcome", "PEND-036", budget.id, { status: "unmet", evidenceReference: "budget-register row 36", evidenceDetail: "Budget not approved yet", actor: "Synthetic PM" });
  assert.equal(budget.status, "unmet");
  assert.ok(state.pending_items[0].issue_reasons.includes("CONDITIONAL_COMMITMENT"), "an unmet condition keeps the gate locked");

  const storageKey = "pm_state_v2_synthetic-topic-036::synthetic-session-036";
  const readLocalSidecarState = () => {
    const record = JSON.parse(localStorage.getItem(storageKey));
    return record?.__pm_local_draft === 1 ? record.state : record;
  };
  const partialSidecar = readLocalSidecarState();
  assert.equal(partialSidecar.pending_items[0].conditions[1].status, "unmet");
  vm.runInContext(`currentSessionData = { topic_slug: currentTopicSlug, session_id: currentSessionId, pending_items: [], confirmed_items: [], speakers: [] };`, context);
  await context.loadPmStateFromWorkspace();
  state = vm.runInContext("currentSessionData", context);
  [legal, budget] = state.pending_items[0].conditions;
  assert.equal(state.pending_items[0].conditions[1].status, "unmet", "partial state and evidence history rehydrate from PM sidecar");
  assert.equal(state.pending_items[0].conditions[0].history.length, 2);

  const beforeBlankEdit = JSON.stringify(budget);
  context.editConditionalCondition("PEND-036", budget.id);
  fillModal({ text: "", source: "", reason: "", actor: "" });
  assert.equal(await context.submitConditionalConditionModal({ preventDefault() {} }), false, "blank edit is rejected");
  assert.equal(JSON.stringify(budget), beforeBlankEdit, "blank edit preserves condition and audit history");
  context.closeConditionalConditionModal();

  await saveCondition("edit", "PEND-036", budget.id, { text: "本季預算已由財務核准", source: "budget-register row 36", reason: "Condition statement refined", actor: "Synthetic PM" });
  assert.equal(budget.status, "pending", "editing condition text resets its outcome and relocks the gate");
  assert.equal(budget.history.at(-1).previous.status, "unmet");
  assert.ok(state.pending_items[0].issue_reasons.includes("CONDITIONAL_COMMITMENT"));

  await saveCondition("outcome", "PEND-036", budget.id, { status: "satisfied", evidenceReference: "budget-register row 36", evidenceDetail: "Finance approved budget", actor: "Synthetic PM" });
  assert.equal(state.pending_items[0].condition_gate_status, "satisfied");
  assert.ok(!state.pending_items[0].issue_reasons.includes("CONDITIONAL_COMMITMENT"));
  const ownerDueControl = { checked: true };
  await context.confirmPendingItem("PEND-036", ownerDueControl);
  state = vm.runInContext("currentSessionData", context);
  assert.equal(state.confirmed_items.length, 1);
  assert.equal(state.confirmed_items[0].owner, null, "PM can confirm after condition evidence while owner is missing");
  assert.equal(state.confirmed_items[0].due, null, "PM can confirm after condition evidence while due date is missing");
  assert.equal(state.confirmed_items[0].ai_original_fields.owner, "未定", "confirmation preserves the original AI owner candidate");
  assert.equal(ownerDueControl.checked, true);
  const confirmed = state.confirmed_items[0];
  const confirmedId = confirmed.id;
  assert.equal(confirmed.conditions.length, 2);
  assert.equal(confirmed.conditions[1].history.length, 4, "add, unmet, edit and satisfied history is retained");

  await saveCondition("outcome", confirmedId, confirmed.conditions[0].id, { status: "invalidated", evidenceReference: "legal-case-36", evidenceDetail: "Approval was later withdrawn", actor: "Synthetic PM" });
  state = vm.runInContext("currentSessionData", context);
  assert.equal(state.confirmed_items.length, 0, "later invalidation revokes prior confirmation");
  assert.equal(state.pending_items.length, 1);
  assert.equal(state.pending_items[0].id, "PEND-036");
  assert.ok(state.pending_items[0].issue_reasons.includes("CONDITIONAL_COMMITMENT"));
  assert.equal(state.pending_items[0].conditions[0].status, "invalidated");
  assert.equal(state.pending_items[0].prior_confirmation_history[0].confirmed_item_id, confirmedId);
  assert.ok(state.pending_items[0].condition_gate_history.some(event => event.action === "gate_locked"));
  const pendingList = { innerHTML: "", children: [], appendChild(element) { this.children.push(element); } };
  const pendingElements = {
    pendingListContainer: pendingList,
    pendingCountBadge: { textContent: "" },
    pendingFilter: { value: "all" },
    pendingSearch: { value: "" }
  };
  context.document.getElementById = id => id === "syncText" ? syncText : pendingElements[id] || uiElement(id);
  context.document.createElement = () => ({ className: "", innerHTML: "" });
  context.renderPendingWorkshop = realRenderPendingWorkshop;
  context.renderPendingWorkshop();
  assert.match(pendingList.children[0].innerHTML, /狀態：PM 確認滿足/);
  assert.match(pendingList.children[0].innerHTML, /當時證據：legal-approval-36；Approval recorded by legal/);
  assert.match(pendingList.children[0].innerHTML, /狀態：後續失效/);
  assert.match(pendingList.children[0].innerHTML, /當時證據：legal-case-36；Approval was later withdrawn/);

  const invalidatedSidecar = readLocalSidecarState();
  assert.equal(invalidatedSidecar.confirmed_items.length, 0);
  assert.equal(invalidatedSidecar.pending_items[0].conditions[0].status, "invalidated");
  vm.runInContext(`currentSessionData = { topic_slug: currentTopicSlug, session_id: currentSessionId, pending_items: [], confirmed_items: [], speakers: [] };`, context);
  await context.loadPmStateFromWorkspace();
  state = vm.runInContext("currentSessionData", context);
  assert.equal(state.pending_items[0].conditions[0].status, "invalidated", "invalidated state persists after reload");
  assert.ok(state.pending_items[0].conditions[0].history.some(event => event.status === "invalidated"));

  await saveCondition("outcome", "PEND-036", state.pending_items[0].conditions[0].id, { status: "satisfied", evidenceReference: "legal-case-36-reapproval", evidenceDetail: "Approval renewed by legal", actor: "Synthetic PM" });
  assert.equal(state.pending_items[0].condition_gate_status, "satisfied", "all conditions must be explicitly PM-confirmed satisfied to unlock");
  assert.equal(state.pending_items[0].conditions[0].history.at(-1).previous.status, "invalidated");
  await context.confirmPendingItem("PEND-036", { checked: true });
  const finalSidecar = readLocalSidecarState();
  assert.equal(finalSidecar.confirmed_items[0].conditions[0].status, "satisfied");
  assert.ok(finalSidecar.confirmed_items[0].conditions[0].history.some(event => event.status === "invalidated"));
  assert.ok(finalSidecar.confirmed_items[0].condition_gate_history.some(event => event.action === "gate_locked"));
  const exported = context.buildSummaryMarkdown({
    title: "Synthetic conditional summary",
    session_id: "synthetic-session-036",
    confirmed_items: finalSidecar.confirmed_items,
    pending_items: []
  }, "fixed");
  assert.match(exported, /條件 1：法務正式核准此採購；狀態：PM 確認滿足/);
  assert.match(exported, /證據定位：legal-case-36-reapproval/);
  assert.match(exported, /歷程：status\\_changed/);
  assert.match(exported, /歷程：status\\_changed；狀態：後續失效/);
  assert.match(exported, /當時證據定位：legal-case-36；證據內容：Approval was later withdrawn/);
  assert.match(exported, /歷程：status\\_changed；狀態：PM 確認滿足/);
  assert.match(exported, /當時證據定位：legal-case-36-reapproval；證據內容：Approval renewed by legal/);
  assert.match(exported, /前狀態：PM 確認滿足；前證據定位：legal-approval-36/);
  assert.match(exported, /閘門歷程：gate\\_locked/);

  console.log("PASS: missing evidence, partial satisfaction, unmet conditions, and edits keep the conditional gate locked.");
  console.log("PASS: all conditions require explicit PM satisfaction evidence; missing owner/deadline can be confirmed without fabricated values.");
  console.log("PASS: invalidating a satisfied condition relocks and returns a confirmed item to pending; history survives save/reload.");
  console.log("PASS: pending UI and Markdown expose status/evidence for each satisfied and invalidated history event.");
  console.log("PASS: legacy confirmed conditional records with only conditional_resolution are returned to pending and excluded from formal summary.");
  console.log("PASS: accessible condition dialog supports blank/cancel/stale guards, focus trapping/restoration, and fail-closed outcomes.");
}

run().catch(error => {
  console.error("FAIL: conditional evidence/gate verifier:", error);
  process.exitCode = 1;
});
