const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");

const dashboardPath = path.resolve(__dirname, "../Antigravity_Meetings/dashboard.html");
const dashboardHtml = fs.readFileSync(dashboardPath, "utf8");
const scriptBlocks = [...dashboardHtml.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(match => match[1]).filter(script => script.trim());
assert.equal(scriptBlocks.length, 1, "dashboard has one inline application script");
for (const script of scriptBlocks) new Function(script);

const localStorageData = new Map();
const localStorageStub = {
  getItem: key => localStorageData.get(key) ?? null,
  setItem: (key, value) => localStorageData.set(key, String(value)),
  removeItem: key => localStorageData.delete(key)
};
const syncText = { textContent: "" };
const fakeClassList = () => ({ values: new Set(), add(value) { this.values.add(value); }, remove(value) { this.values.delete(value); }, contains(value) { return this.values.has(value); } });
const ownerInput = { value: "", disabled: false, isConnected: true, focus() { documentStub.activeElement = this; } };
const dueInput = { value: "", disabled: false, isConnected: true, focus() { documentStub.activeElement = this; } };
const ownerGroup = { hidden: false };
const dueGroup = { hidden: false };
const ownerCancel = { disabled: false, isConnected: true, focus() { documentStub.activeElement = this; } };
const ownerSave = { disabled: false, isConnected: true, focus() { documentStub.activeElement = this; } };
const ownerModal = {
  id: "pendingOwnerDueModal", dataset: {}, attrs: { "aria-hidden": "true" }, classList: fakeClassList(), isConnected: true,
  setAttribute(name, value) { this.attrs[name] = value; },
  querySelectorAll() { return [ownerInput, dueInput, ownerCancel, ownerSave].filter(element => !element.disabled); }
};
const conditionalElements = new Map();
function conditionalElement(id) {
  if (conditionalElements.has(id)) return conditionalElements.get(id);
  const element = { id, value: "", textContent: "", hidden: false, disabled: false, isConnected: true, dataset: {}, attrs: {}, classList: fakeClassList(), setAttribute(name, value) { this.attrs[name] = value; }, focus() { documentStub.activeElement = this; }, querySelectorAll(selector) { return selector === "input, textarea, select" ? this.controls || [] : this.focusables || []; } };
  conditionalElements.set(id, element);
  return element;
}
const conditionalModal = conditionalElement("conditionalConditionModal");
conditionalModal.focusables = ["conditionalConditionClose", "conditionalConditionText", "conditionalConditionSource", "conditionalConditionReason", "conditionalConditionStatus", "conditionalConditionEvidenceReference", "conditionalConditionEvidenceDetail", "conditionalConditionActor", "conditionalConditionCancel", "conditionalConditionSubmit"].map(conditionalElement);
for (const groupId of ["conditionalConditionTextGroup", "conditionalConditionSourceGroup", "conditionalConditionReasonGroup", "conditionalConditionStatusGroup", "conditionalConditionEvidenceReferenceGroup", "conditionalConditionEvidenceDetailGroup"]) conditionalElement(groupId).controls = [conditionalElement(groupId.replace("Group", ""))];
const appRoot = { id: "appRoot", tagName: "MAIN", inert: false, isConnected: true };
const toastRegion = { id: "toastContainer", tagName: "DIV", inert: false, isConnected: true };
const scriptElement = { id: "appScript", tagName: "SCRIPT", inert: false, isConnected: true };
const ownerDueTrigger = {
  id: "PEND-01", isConnected: true, focus() { documentStub.activeElement = this; },
  getAttribute(name) { return name === "data-pending-owner-due-id" ? this.id : null; }
};
const titleFallbackTrigger = {
  id: "PEND-01", isConnected: true, focus() { documentStub.activeElement = this; },
  getAttribute(name) { return name === "data-pending-title-id" ? this.id : null; }
};
const pendingListContainer = {
  attrs: {}, isConnected: true,
  setAttribute(name, value) { this.attrs[name] = value; },
  focus() { documentStub.activeElement = this; }
};
let hidePendingCard = false;
const documentStub = {
  activeElement: ownerDueTrigger,
  body: { children: [appRoot, ownerModal, conditionalModal, toastRegion, scriptElement] },
  getElementById: id => ({ syncText, pendingOwnerDueModal: ownerModal, pendingOwnerInput: ownerInput, pendingDueInput: dueInput, pendingOwnerFieldGroup: ownerGroup, pendingDueFieldGroup: dueGroup, pendingListContainer })[id] || conditionalElement(id),
  querySelectorAll: selector => selector === "[data-pending-owner-due-id]"
    ? ownerDueTrigger.isConnected ? [ownerDueTrigger] : []
    : selector === "[data-pending-title-id]" ? titleFallbackTrigger.isConnected ? [titleFallbackTrigger] : [] : []
};
const context = vm.createContext({
  console,
  Date,
  localStorage: localStorageStub,
  document: documentStub,
  ownerDueTrigger,
  titleFallbackTrigger,
  pendingListContainer,
  hidePendingCard,
  window: { navigator: { locks: { request: async (_name, _options, callback) => callback() } }, addEventListener() {} },
  setTimeout() {}
});

vm.runInContext(scriptBlocks[0], context);
vm.runInContext(`
  currentSessionId = "synthetic-session";
  currentTopicSlug = "synthetic-topic";
  rootDirHandle = null;
  promptAnswers = [];
  prompt = () => promptAnswers.shift();
  renderPendingWorkshop = () => {
    const items = currentSessionData && (currentSessionData.pending_items || []);
    const item = items && items[0];
    const unresolvedItem = items && items.find(candidate => hasUnresolvedOwner(candidate) || hasUnresolvedDue(candidate));
    ownerDueTrigger.isConnected = !!unresolvedItem;
    titleFallbackTrigger.isConnected = !!item && !hidePendingCard;
    if (item) titleFallbackTrigger.id = item.id;
  };
  renderConfirmedList = () => {};
  renderAllViews = () => {};
  showToast = () => {};
  isArchivedSession = () => false;
  currentSessionData = {
    topic_slug: "synthetic-topic",
    session_id: "synthetic-session",
    version: 1,
    pending_items: [{
      id: "PEND-01",
      title: "確認排程",
      owner: "大家一起看",
      due: "下週",
      issue_reasons: ["MISSING_OWNER", "VAGUE_DEADLINE", "CONDITIONAL_COMMITMENT"],
      source_segment_id: "seg_001",
      source_transcript_id: "transcript-001",
      source_time: "00:01:10",
      source_speaker_id: "SPK_01",
      source_quote: "確認排程由林小姐跟進"
    }],
    confirmed_items: [],
    speakers: []
  };
  currentSessionModelIdentity = { topicSlug: "synthetic-topic", sessionId: "synthetic-session" };
  sessionModelReady = true;
`, context);

async function run() {
  const conditionFields = { text: "conditionalConditionText", source: "conditionalConditionSource", reason: "conditionalConditionReason", status: "conditionalConditionStatus", evidenceReference: "conditionalConditionEvidenceReference", evidenceDetail: "conditionalConditionEvidenceDetail", actor: "conditionalConditionActor" };
  async function conditionSubmit(mode, itemId, conditionId, values) {
    if (mode === "add") context.addConditionalCondition(itemId);
    else context.recordConditionalConditionOutcome(itemId, conditionId);
    for (const [key, value] of Object.entries(values)) conditionalElement(conditionFields[key]).value = value;
    await context.submitConditionalConditionModal({ preventDefault() {} });
  }
  const uncheckedControl = { checked: true };
  await context.confirmPendingItem("PEND-01", uncheckedControl);
  let state = vm.runInContext("currentSessionData", context);
  assert.equal(state.pending_items.length, 1);
  assert.equal(state.confirmed_items.length, 0);
  assert.equal(uncheckedControl.checked, false);

  const primaryItem = state.pending_items[0];
  const partialItem = { id: "PEND-OWNER-ONLY", title: "補負責人", owner: "未定", due: "2026-12-05", issue_reasons: ["MISSING_OWNER"] };
  state.pending_items = [partialItem];
  await context.editPendingOwnerDue(partialItem.id);
  assert.equal(ownerGroup.hidden, false, "unresolved owner field is shown");
  assert.equal(dueGroup.hidden, true, "resolved deadline field is hidden");
  assert.equal(dueInput.disabled, true, "resolved deadline field cannot be edited in this dialog");
  ownerInput.value = "林小姐";
  await context.submitPendingOwnerDueEdit({ preventDefault() {} });
  assert.equal(partialItem.owner, "林小姐");
  assert.equal(partialItem.due, "2026-12-05", "resolved deadline remains unchanged");
  assert.deepEqual(Array.from(partialItem.pm_changes, change => change.field), ["owner"]);
  assert.equal(partialItem.issue_reasons.length, 0);
  state.pending_items = [primaryItem];

  await context.editPendingOwnerDue("PEND-01");
  assert.equal(ownerModal.classList.contains("active"), true, "owner/due editor opens as an in-page dialog");
  assert.equal(ownerModal.attrs["aria-hidden"], "false");
  assert.equal(appRoot.inert, true, "background is inert while owner/due dialog is open");
  assert.equal(ownerInput.value, "大家一起看");
  assert.equal(dueInput.value, "下週");
  const ownerDueEditorStart = scriptBlocks[0].indexOf("    function editPendingOwnerDue(");
  const ownerDueEditorEnd = scriptBlocks[0].indexOf("\n    function getPendingTitleSessionIdentity(", ownerDueEditorStart);
  assert.ok(ownerDueEditorStart >= 0 && ownerDueEditorEnd > ownerDueEditorStart);
  assert.doesNotMatch(scriptBlocks[0].slice(ownerDueEditorStart, ownerDueEditorEnd), /\bprompt\s*\(/,
    "owner/deadline editor does not depend on native prompt support");
  let tabPrevented = false;
  context.handlePendingOwnerDueModalKeydown({ key: "Tab", shiftKey: true, preventDefault() { tabPrevented = true; } });
  assert.equal(tabPrevented, true, "reverse Tab from first field is trapped");
  assert.equal(documentStub.activeElement, ownerSave, "reverse Tab moves focus to final dialog control");
  ownerInput.focus();
  ownerInput.value = "  ";
  dueInput.value = "2026-12-02";
  await context.submitPendingOwnerDueEdit({ preventDefault() {} });
  assert.equal(ownerModal.classList.contains("active"), true, "blank owner validation keeps dialog open");
  assert.equal(state.pending_items[0].pm_changes, undefined, "blank owner creates no PM history");
  ownerInput.value = "大家一起看";
  dueInput.value = "2026-12-02";
  await context.submitPendingOwnerDueEdit({ preventDefault() {} });
  assert.equal(ownerModal.classList.contains("active"), true, "unchanged unresolved owner remains invalid");
  assert.equal(state.pending_items[0].pm_changes, undefined, "unchanged owner creates no PM history");
  ownerInput.value = "大家一起看";
  dueInput.value = "下週";
  await context.submitPendingOwnerDueEdit({ preventDefault() {} });
  state = vm.runInContext("currentSessionData", context);
  assert.deepEqual(Array.from(state.pending_items[0].issue_reasons), ["MISSING_OWNER", "VAGUE_DEADLINE", "CONDITIONAL_COMMITMENT"]);
  assert.equal(state.pending_items[0].pm_changes, undefined);

  await context.editPendingOwnerDue("PEND-01");
  context.handlePendingOwnerDueModalKeydown({ key: "Escape", preventDefault() {} });
  assert.equal(ownerModal.classList.contains("active"), false, "Escape cancels without saving");
  assert.equal(appRoot.inert, false, "cancel restores background interaction");
  assert.equal(state.pending_items[0].pm_changes, undefined);

  await context.editPendingOwnerDue("PEND-01");
  ownerInput.value = "林小姐";
  dueInput.value = "2026-12-02";
  state.pending_items[0].owner = "同場次背景更新";
  await context.submitPendingOwnerDueEdit({ preventDefault() {} });
  assert.equal(state.pending_items[0].owner, "同場次背景更新", "stale same-session values are not written");
  assert.equal(state.pending_items[0].pm_changes, undefined, "stale same-session edit does not create history");

  state.pending_items[0].owner = "大家一起看";
  await context.editPendingOwnerDue("PEND-01");
  ownerInput.value = "林小姐";
  dueInput.value = "2026-12-02";
  state.pending_items[0].title = "背景修正標題";
  await context.submitPendingOwnerDueEdit({ preventDefault() {} });
  assert.equal(state.pending_items[0].owner, "大家一起看", "a stale title/source snapshot rejects owner/due submission");
  assert.equal(state.pending_items[0].pm_changes, undefined, "stale title/source snapshot adds no history");
  state.pending_items[0].title = "確認排程";

  await context.editPendingOwnerDue("PEND-01");
  ownerInput.value = "林小姐";
  dueInput.value = "2026-12-02";
  vm.runInContext(`
    currentTopicSlug = "another-topic";
    currentSessionId = "another-session";
    currentSessionModelIdentity = { topicSlug: "another-topic", sessionId: "another-session" };
    currentSessionData.topic_slug = "another-topic";
    currentSessionData.session_id = "another-session";
  `, context);
  await context.submitPendingOwnerDueEdit({ preventDefault() {} });
  assert.equal(state.pending_items[0].owner, "大家一起看", "same-ID cross-session item is not mutated");
  assert.equal(state.pending_items[0].pm_changes, undefined, "cross-session stale edit adds no history");
  vm.runInContext(`
    currentTopicSlug = "synthetic-topic";
    currentSessionId = "synthetic-session";
    currentSessionModelIdentity = { topicSlug: "synthetic-topic", sessionId: "synthetic-session" };
    currentSessionData.topic_slug = "synthetic-topic";
    currentSessionData.session_id = "synthetic-session";
  `, context);

  await context.editPendingOwnerDue("PEND-01");
  ownerInput.value = "林小姐";
  dueInput.value = "2026-12-02";
  await context.submitPendingOwnerDueEdit({ preventDefault() {} });
  state = vm.runInContext("currentSessionData", context);
  assert.deepEqual(Array.from(state.pending_items[0].issue_reasons), ["CONDITIONAL_COMMITMENT"]);
  assert.equal(state.pending_items[0].ai_original_fields.owner, "大家一起看");
  assert.equal(state.pending_items[0].ai_original_fields.due, "下週");
  assert.equal(state.pending_items[0].pm_changes.length, 2);
  assert.equal(ownerDueTrigger.isConnected, false, "complete correction removes its owner/deadline button");
  assert.equal(documentStub.activeElement, titleFallbackTrigger, "focus moves to a stable card action when the edited button disappears");
  const noCardItem = { id: "PEND-FOCUS-FALLBACK", title: "卡片移除時回復焦點", owner: "未定", due: "未定", issue_reasons: ["MISSING_OWNER", "VAGUE_DEADLINE"] };
  state.pending_items = [noCardItem];
  vm.runInContext("hidePendingCard = true", context);
  await context.editPendingOwnerDue(noCardItem.id);
  ownerInput.value = "陳先生";
  dueInput.value = "2026-12-08";
  await context.submitPendingOwnerDueEdit({ preventDefault() {} });
  assert.equal(ownerDueTrigger.isConnected, false, "resolved item has no owner/deadline action");
  assert.equal(titleFallbackTrigger.isConnected, false, "removed card has no title action");
  assert.equal(documentStub.activeElement, pendingListContainer, "focus falls back to the pending list when the card disappears");
  assert.equal(pendingListContainer.attrs.tabindex, "-1", "pending list fallback can receive programmatic focus");
  assert.equal(ownerModal.attrs["aria-hidden"], "true", "fallback focus occurs after the dialog is hidden");
  assert.notEqual(documentStub.activeElement, ownerInput, "focus does not remain in the hidden dialog");
  vm.runInContext("hidePendingCard = false", context);
  state.pending_items = [primaryItem];
  const changedAt = state.pending_items[0].pm_changes[0].changed_at;
  assert.ok(changedAt);

  context.promptAnswers = ["  "];
  await context.resolveConditionalCommitment("PEND-01");
  state = vm.runInContext("currentSessionData", context);
  assert.deepEqual(Array.from(state.pending_items[0].issue_reasons), ["CONDITIONAL_COMMITMENT"]);
  assert.equal(state.pending_items[0].conditional_resolution, undefined);

  const conditionalControl = { checked: true };
  await context.confirmPendingItem("PEND-01", conditionalControl);
  state = vm.runInContext("currentSessionData", context);
  assert.equal(state.pending_items.length, 1);
  assert.equal(state.confirmed_items.length, 0);
  assert.equal(conditionalControl.checked, false);

  await conditionSubmit("add", "PEND-01", null, { text: "法務核准新條款", source: "source: legal-review-17", actor: "林 PM" });
  await conditionSubmit("add", "PEND-01", null, { text: "新期限已由部門負責人接受", source: "source: transcript-003 00:03:14", actor: "林 PM" });
  await conditionSubmit("outcome", "PEND-01", state.pending_items[0].conditions[0].id, { status: "satisfied", evidenceReference: "approval-17", evidenceDetail: "法務已核准新條款", actor: "林 PM" });
  await conditionSubmit("outcome", "PEND-01", state.pending_items[0].conditions[1].id, { status: "satisfied", evidenceReference: "transcript-003 00:03:14", evidenceDetail: "部門負責人確認新期限", actor: "林 PM" });
  state = vm.runInContext("currentSessionData", context);
  assert.deepEqual(Array.from(state.pending_items[0].issue_reasons), []);
  assert.equal(state.pending_items[0].conditions.length, 2);
  assert.ok(state.pending_items[0].conditions.every(condition => condition.status === "satisfied" && condition.pm_confirmed));
  assert.equal(state.pending_items[0].condition_gate_status, "satisfied");

  await context.confirmPendingItem("PEND-01", { checked: true });
  state = vm.runInContext("currentSessionData", context);
  assert.equal(state.confirmed_items.length, 1);
  assert.equal(state.confirmed_items[0].owner, "林小姐");
  assert.equal(state.confirmed_items[0].source_transcript_id, "transcript-001");
  assert.equal(state.confirmed_items[0].source_speaker_id, "SPK_01");
  assert.equal(state.confirmed_items[0].source_quote, "確認排程由林小姐跟進");
  assert.equal(state.confirmed_items[0].due, "2026-12-02");
  assert.equal(state.confirmed_items[0].pm_changes.length, 2);
  assert.equal(state.confirmed_items[0].conditions.length, 2);
  assert.match(syncText.textContent, /僅保存在此瀏覽器/);

  vm.runInContext(`
    currentSessionData = {
      topic_slug: "synthetic-topic",
      session_id: "synthetic-session",
      version: 1,
      pending_items: [{
        id: "PEND-01",
        title: "確認排程",
        owner: "大家一起看",
        due: "下週",
        issue_reasons: ["MISSING_OWNER", "VAGUE_DEADLINE", "CONDITIONAL_COMMITMENT"],
        source_segment_id: "seg_001",
        source_transcript_id: "transcript-001",
        source_time: "00:01:10"
      }],
      confirmed_items: [],
      speakers: []
    };
  `, context);
  await context.loadPmStateFromWorkspace();
  state = vm.runInContext("currentSessionData", context);
  assert.equal(state.pending_items.length, 0);
  assert.equal(state.confirmed_items[0].owner, "林小姐");
  assert.equal(state.confirmed_items[0].source_transcript_id, "transcript-001");
  assert.equal(state.confirmed_items[0].due, "2026-12-02");
  assert.equal(state.confirmed_items[0].ai_original_fields.owner, "大家一起看");
  assert.equal(state.confirmed_items[0].pm_changes[0].changed_at, changedAt);
  assert.equal(state.confirmed_items[0].conditions.length, 2);
  assert.equal(state.confirmed_items[0].condition_gate_status, "satisfied");

  context.sidecarText = null;
  context.pmFileHandle = {
    getFile: async () => ({ text: async () => context.sidecarText }),
    createWritable: async () => ({
      write: async text => { context.sidecarText = text; },
      close: async () => {}
    })
  };
  vm.runInContext(`
    rootDirHandle = {};
    getSessionDirectoryHandle = async () => ({
      getFileHandle: async (_name, options = {}) => {
        if (sidecarText === null && !options.create) {
          const error = new Error("synthetic sidecar missing");
          error.name = "NotFoundError";
          throw error;
        }
        return pmFileHandle;
      }
    });
  `, context);
  await context.writeBackPmState();
  assert.ok(JSON.parse(context.sidecarText).confirmed_items[0].pm_changes[0].changed_at === changedAt);
  assert.ok(JSON.parse(context.sidecarText).confirmed_items[0].conditions[0].history.length >= 2);

  vm.runInContext(`
    currentSessionData = {
      topic_slug: "synthetic-topic",
      session_id: "synthetic-session",
      version: 1,
      pending_items: [{ id: "PEND-01", title: "確認排程" }],
      confirmed_items: [],
      speakers: []
    };
  `, context);
  await context.loadPmStateFromWorkspace();
  state = vm.runInContext("currentSessionData", context);
  assert.equal(state.pending_items.length, 0);
  assert.equal(state.confirmed_items[0].owner, "林小姐");
  assert.equal(state.confirmed_items[0].pm_changes[0].changed_at, changedAt);
  assert.equal(state.confirmed_items[0].conditions.length, 2);

  vm.runInContext(`
    currentSessionData = {
      topic_slug: "synthetic-topic",
      session_id: "synthetic-session",
      pending_items: [{ id: "PEND-LEGACY", title: "舊資料缺值", owner: "", due: "", issue_reasons: [] }],
      confirmed_items: [],
      speakers: []
    };
  `, context);
  const legacyControl = { checked: true };
  await context.confirmPendingItem("PEND-LEGACY", legacyControl);
  state = vm.runInContext("currentSessionData", context);
  assert.equal(state.pending_items.length, 0);
  assert.equal(state.confirmed_items.length, 1);
  assert.equal(state.confirmed_items[0].owner, null);
  assert.equal(state.confirmed_items[0].due, null);
  assert.equal(legacyControl.checked, true);

  console.log("PASS: ambiguous values are not fabricated during PM confirmation.");
  console.log("PASS: PM can confirm legacy items with missing owner/deadline; null values remain explicit and filterable.");
  console.log("PASS: conditional commitments remain nonformal until every explicit condition has PM-confirmed evidence; condition history persists on confirmation and reload.");
  console.log("PASS: PM corrections retain AI originals and timestamps, then persist and reload from localStorage.");
  console.log("PASS: PM corrections persist and reload through the pm_state.json sidecar contract.");
}

run().catch(error => {
  console.error("FAIL: pending confirmation and PM correction persistence:", error);
  process.exitCode = 1;
});
