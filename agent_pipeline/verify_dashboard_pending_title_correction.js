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
function listContainer() {
  return {
    _innerHTML: "",
    children: [],
    get innerHTML() { return this._innerHTML; },
    set innerHTML(value) { this._innerHTML = value; if (value === "") this.children = []; },
    appendChild(element) { this.children.push(element); }
  };
}
const elements = {
  syncText: { textContent: "" },
  pendingListContainer: listContainer(),
  pendingCountBadge: { textContent: "" },
  pendingFilter: { value: "all" },
  pendingSearch: { value: "" },
  confirmedListContainer: listContainer(),
  confirmedCountBadge: { textContent: "" },
  confirmedSearch: { value: "" }
};
const fakeClasses = () => ({ values: new Set(), add(value) { this.values.add(value); }, remove(value) { this.values.delete(value); }, contains(value) { return this.values.has(value); } });
let documentStub;
const appRoot = { id: "appRoot", tagName: "MAIN", isConnected: true, inert: false };
const categoryModal = { id: "pendingCategoryModal", tagName: "DIV", isConnected: true, inert: false };
const toastRegion = { id: "toastContainer", tagName: "DIV", isConnected: true, inert: false };
const appScript = { id: "appScript", tagName: "SCRIPT", isConnected: true, inert: false };
const titleModal = {
  id: "pendingTitleModal", tagName: "DIV", isConnected: true, dataset: {}, attrs: {}, inert: false,
  classList: fakeClasses(), setAttribute(name, value) { this.attrs[name] = value; }
};
const titleInput = { value: "", isConnected: true, focus() { documentStub.activeElement = this; } };
const focusables = Array.from({ length: 4 }, () => ({ isConnected: true, focus() { documentStub.activeElement = this; } }));
titleInput.focus = function () { this.focused = true; documentStub.activeElement = this; };
titleModal.querySelectorAll = () => [titleInput, ...focusables];
const titleTrigger = { isConnected: true, focused: false, getAttribute: name => name === "data-pending-title-id" ? "PEND-TITLE-01" : null, focus() { this.focused = true; documentStub.activeElement = this; } };
const ownerInput = { value: "", disabled: false, isConnected: true, focus() { documentStub.activeElement = this; } };
const dueInput = { value: "", disabled: false, isConnected: true, focus() { documentStub.activeElement = this; } };
const ownerGroup = { hidden: false };
const dueGroup = { hidden: false };
const ownerDueModal = {
  id: "pendingOwnerDueModal", tagName: "DIV", isConnected: true, dataset: {}, attrs: {}, inert: false,
  classList: fakeClasses(), setAttribute(name, value) { this.attrs[name] = value; },
  querySelectorAll: () => [ownerInput, dueInput, ...focusables].filter(element => !element.disabled)
};
const ownerDueTrigger = { isConnected: true, focused: false, getAttribute: name => name === "data-pending-owner-due-id" ? "PEND-TITLE-01" : null, focus() { this.focused = true; documentStub.activeElement = this; } };
documentStub = {
  body: { children: [appRoot, categoryModal, titleModal, ownerDueModal, toastRegion, appScript] },
  activeElement: titleTrigger,
  getElementById: id => ({ pendingTitleModal: titleModal, pendingTitleInput: titleInput, pendingOwnerDueModal: ownerDueModal, pendingOwnerInput: ownerInput, pendingDueInput: dueInput, pendingOwnerFieldGroup: ownerGroup, pendingDueFieldGroup: dueGroup })[id] || elements[id] || null,
  querySelectorAll: selector => selector === "[data-pending-title-id]" ? [titleTrigger] : selector === "[data-pending-owner-due-id]" ? [ownerDueTrigger] : [],
  createElement: () => ({ className: "", innerHTML: "", isConnected: true })
};
const context = vm.createContext({
  console,
  Date,
  localStorage: localStorageStub,
  document: documentStub,
  window: { navigator: { locks: { request: async (_name, _options, callback) => callback() } }, addEventListener() {} },
  setTimeout() {}
});
vm.runInContext(scriptBlocks[0], context);
vm.runInContext(`
  currentSessionId = "synthetic-session";
  currentTopicSlug = "synthetic-topic";
  currentSessionModelIdentity = { topicSlug: currentTopicSlug, sessionId: currentSessionId };
  sessionModelReady = true;
  rootDirHandle = null;
  promptQueue = [];
  prompt = () => promptQueue.shift();
  toastMessages = [];
  showToast = message => toastMessages.push(message);
  renderAllViews = () => {};
  isArchivedSession = () => currentSessionData.status === "archived";
  currentSessionData = {
    topic_slug: currentTopicSlug,
    session_id: currentSessionId,
    status: "active",
    pending_items: [{
      id: "PEND-TITLE-01",
      title: "AI 原始標題",
      prompt: "AI 原始釐清問句提到 AI 原始標題",
      owner: "",
      due: "未定",
      issue_reasons: ["MISSING_OWNER", "VAGUE_DEADLINE"],
      source_time: "00:01:00",
      source_transcript_id: "TR-TITLE-01",
      source_speaker_id: "SPK-01",
      source_segment_id: "seg_001",
      source_quote: "合成來源原文",
      pm_category: "action",
      conditions: [{
        id: "COND-TITLE-01", text: "合成條件原文", status: "satisfied", pm_confirmed: true,
        source_reference: "TR-TITLE-01", last_updated_by: "Synthetic PM", last_updated_at: "2026-11-25T10:00:00.000Z",
        evidence: { reference: "EV-TITLE-01", detail: "合成條件已由 PM 核實" },
        history: [{ action: "status_changed", status: "satisfied", pm_confirmed: true, actor: "Synthetic PM", changed_at: "2026-11-25T10:00:00.000Z", evidence: { reference: "EV-TITLE-01", detail: "合成條件已由 PM 核實" } }]
      }]
    }],
    confirmed_items: [],
    speakers: []
  };
`, context);

async function run() {
  const item = () => vm.runInContext("currentSessionData.pending_items[0]", context);
  const originalSnapshot = JSON.stringify(item());
  assert.match(dashboardHtml, /role="dialog" aria-modal="true" aria-labelledby="pendingTitleModalHeading"/,
    "title correction uses an accessible in-page dialog");
  const titleEditorStart = scriptBlocks[0].indexOf("    function editPendingTitle(");
  const titleEditorEnd = scriptBlocks[0].indexOf("\n    function getPendingCategorySessionIdentity(", titleEditorStart);
  assert.ok(titleEditorStart >= 0 && titleEditorEnd > titleEditorStart, "title editor function block is present");
  assert.doesNotMatch(scriptBlocks[0].slice(titleEditorStart, titleEditorEnd), /\bprompt\s*\(/,
    "title correction does not depend on native prompt support");
  vm.runInContext("renderPendingWorkshop()", context);
  assert.match(elements.pendingListContainer.children[0].innerHTML, /修正事項標題/);

  assert.equal(context.editPendingTitle("PEND-TITLE-01"), true, "title editor opens for a pending item");
  assert.equal(titleModal.classList.contains("active"), true);
  assert.equal(titleModal.attrs["aria-hidden"], "false");
  assert.equal(titleInput.value, "AI 原始標題");
  assert.equal(appRoot.inert, true, "background becomes inert while dialog is open");
  documentStub.activeElement = titleInput;
  let prevented = false;
  context.handlePendingTitleModalKeydown({ key: "Tab", shiftKey: true, preventDefault() { prevented = true; } });
  assert.equal(prevented, true, "reverse tab from first control is trapped");
  assert.equal(documentStub.activeElement, focusables.at(-1));
  documentStub.activeElement = focusables.at(-1);
  prevented = false;
  context.handlePendingTitleModalKeydown({ key: "Tab", shiftKey: false, preventDefault() { prevented = true; } });
  assert.equal(prevented, true, "forward tab from last control is trapped");
  assert.equal(documentStub.activeElement, titleInput);
  context.closePendingTitleModal();
  assert.equal(titleModal.classList.contains("active"), false, "cancel closes the dialog");
  assert.equal(appRoot.inert, false, "cancel restores background interaction");
  assert.equal(titleTrigger.focused, true, "cancel restores focus to the trigger");
  assert.equal(JSON.stringify(item()), originalSnapshot);
  assert.equal(localStorageData.size, 0);

  assert.equal(context.editPendingTitle("PEND-TITLE-01"), true);
  titleInput.value = "   ";
  assert.equal(await context.submitPendingTitleEdit({ preventDefault() {} }), false, "blank title is rejected");
  assert.equal(titleModal.classList.contains("active"), true, "blank feedback keeps dialog open");
  assert.equal(JSON.stringify(item()), originalSnapshot);
  assert.equal(localStorageData.size, 0);
  context.handlePendingTitleModalKeydown({ key: "Escape", preventDefault() {} });
  assert.equal(titleModal.classList.contains("active"), false, "Escape cancels without saving");
  assert.equal(appRoot.inert, false);

  assert.equal(context.editPendingTitle("PEND-TITLE-01"), true);
  titleInput.value = "不應改到新場次";
  const collidingItem = { id: "PEND-TITLE-01", title: "另一場次的同 ID 標題", issue_reasons: [] };
  context.titleTestCollidingItem = collidingItem;
  vm.runInContext(`
    titleTestOriginalSession = currentSessionData;
    currentTopicSlug = "another-topic";
    currentSessionId = "another-session";
    currentSessionModelIdentity = { topicSlug: "another-topic", sessionId: "another-session" };
    currentSessionData = { topic_slug: "another-topic", session_id: "another-session", status: "active", pending_items: [titleTestCollidingItem], confirmed_items: [], speakers: [] };
  `, context);
  const staleWriteCount = localStorageData.size;
  assert.equal(await context.submitPendingTitleEdit({ preventDefault() {} }), false, "stale dialog cannot submit after switching sessions");
  assert.equal(collidingItem.title, "另一場次的同 ID 標題", "same-ID row in the new session remains unchanged");
  assert.equal(localStorageData.size, staleWriteCount, "stale dialog produces no persisted write");
  assert.equal(titleModal.classList.contains("active"), false, "stale dialog closes after session switch");
  assert.equal(appRoot.inert, false, "stale dialog restores background interaction");
  vm.runInContext(`
    currentTopicSlug = "synthetic-topic";
    currentSessionId = "synthetic-session";
    currentSessionModelIdentity = { topicSlug: "synthetic-topic", sessionId: "synthetic-session" };
    currentSessionData = titleTestOriginalSession;
  `, context);

  assert.equal(context.editPendingTitle("PEND-TITLE-01"), true);
  titleInput.value = "不應覆蓋更新後標題";
  item().title = "同場次背景更新標題";
  const staleSameSessionWriteCount = localStorageData.size;
  assert.equal(await context.submitPendingTitleEdit({ preventDefault() {} }), false, "stale dialog cannot submit after the same item changes");
  assert.equal(item().title, "同場次背景更新標題", "same-session update remains unchanged by stale form");
  assert.equal(item().pm_changes, undefined, "stale form creates no PM title history");
  assert.equal(item().ai_original_fields, undefined, "stale form creates no AI-original snapshot");
  assert.equal(localStorageData.size, staleSameSessionWriteCount, "stale same-session dialog produces no persisted write");
  assert.equal(titleModal.classList.contains("active"), false, "stale same-session dialog closes");
  item().title = "AI 原始標題";

  const hostileTitle = "修正標題 <img src=x onerror=alert(1)>";
  assert.equal(context.editPendingTitle("PEND-TITLE-01"), true);
  titleInput.value = hostileTitle;
  assert.equal(await context.submitPendingTitleEdit({ preventDefault() {} }), true);
  assert.equal(item().title, hostileTitle);
  assert.equal(item().ai_original_fields.title, "AI 原始標題");
  assert.equal(item().pm_changes.length, 1);
  assert.equal(item().pm_changes[0].field, "title");
  assert.equal(item().pm_changes[0].ai_original, "AI 原始標題");
  assert.equal(item().pm_changes[0].pm_value, hostileTitle);
  assert.ok(item().pm_changes[0].changed_at);
  assert.equal(item().prompt, "AI 原始釐清問句提到 AI 原始標題", "the AI question remains unchanged");
  assert.deepEqual(Array.from(item().issue_reasons), ["MISSING_OWNER", "VAGUE_DEADLINE"]);
  assert.equal(item().source_time, "00:01:00");
  assert.equal(item().source_transcript_id, "TR-TITLE-01");
  assert.equal(item().source_speaker_id, "SPK-01");
  assert.equal(item().source_segment_id, "seg_001");
  assert.equal(item().source_quote, "合成來源原文");
  assert.equal(item().pm_category, "action");
  assert.deepEqual(JSON.parse(JSON.stringify(item().conditions)), [{
    id: "COND-TITLE-01", text: "合成條件原文", status: "satisfied", pm_confirmed: true,
    source_reference: "TR-TITLE-01", last_updated_by: "Synthetic PM", last_updated_at: "2026-11-25T10:00:00.000Z",
    evidence: { reference: "EV-TITLE-01", detail: "合成條件已由 PM 核實" },
    history: [{ action: "status_changed", status: "satisfied", pm_confirmed: true, actor: "Synthetic PM", changed_at: "2026-11-25T10:00:00.000Z", evidence: { reference: "EV-TITLE-01", detail: "合成條件已由 PM 核實" } }]
  }]);
  assert.match(elements.pendingListContainer.children[0].innerHTML, /修正標題 &lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(elements.pendingListContainer.children[0].innerHTML, /<img src=x/);
  assert.match(elements.pendingListContainer.children[0].innerHTML, /事項標題：AI 原值「AI 原始標題」→ PM 補充「修正標題/);
  assert.ok(localStorageData.size > 0, "the PM update is written to localStorage fallback");
  const hostileSummary = context.buildSummaryMarkdown(vm.runInContext("currentSessionData", context), "fixed");
  assert.doesNotMatch(hostileSummary, /(?<!\\)<img src=x/);
  assert.match(hostileSummary, /\\<img src=x/);

  assert.equal(context.editPendingTitle("PEND-TITLE-01"), true);
  titleInput.value = "第二次 PM 標題";
  assert.equal(await context.submitPendingTitleEdit({ preventDefault() {} }), true);
  assert.equal(item().ai_original_fields.title, "AI 原始標題", "later edits retain the first AI title");
  assert.equal(item().pm_changes.length, 2);
  assert.deepEqual(Array.from(item().pm_changes, change => change.pm_value), [hostileTitle, "第二次 PM 標題"]);
  assert.ok(item().pm_changes.every(change => change.ai_original === "AI 原始標題" && change.changed_at));

  assert.equal(context.editPendingOwnerDue("PEND-TITLE-01"), true, "owner/deadline editor opens for unresolved values");
  ownerInput.value = "林小姐";
  dueInput.value = "2026-12-10";
  assert.equal(await context.submitPendingOwnerDueEdit({ preventDefault() {} }), true);
  assert.equal(item().ai_original_fields.owner, "");
  assert.equal(item().ai_original_fields.due, "未定");
  assert.deepEqual(Array.from(item().issue_reasons), []);
  assert.equal(item().pm_changes.length, 4);

  await context.confirmPendingItem("PEND-TITLE-01", { checked: true });
  let state = vm.runInContext("currentSessionData", context);
  assert.equal(state.pending_items.length, 0);
  assert.equal(state.confirmed_items[0].title, "第二次 PM 標題");
  assert.equal(state.confirmed_items[0].owner, "林小姐");
  assert.equal(state.confirmed_items[0].due, "2026-12-10");
  assert.equal(state.confirmed_items[0].ai_original_fields.title, "AI 原始標題");
  assert.equal(state.confirmed_items[0].pm_changes.length, 4);

  vm.runInContext(`
    currentSessionData = { topic_slug: currentTopicSlug, session_id: currentSessionId, status: "active", pending_items: [{ id: "PEND-TITLE-01", title: "AI 原始標題", prompt: "AI 原始釐清問句提到 AI 原始標題", owner: "", due: "未定", issue_reasons: ["MISSING_OWNER", "VAGUE_DEADLINE"] }], confirmed_items: [], speakers: [] };
  `, context);
  await context.loadPmStateFromWorkspace();
  state = vm.runInContext("currentSessionData", context);
  assert.equal(state.pending_items.length, 0);
  assert.equal(state.confirmed_items[0].title, "第二次 PM 標題");
  assert.equal(state.confirmed_items[0].owner, "林小姐");
  assert.equal(state.confirmed_items[0].due, "2026-12-10");
  assert.equal(state.confirmed_items[0].ai_original_fields.title, "AI 原始標題");
  assert.equal(state.confirmed_items[0].ai_original_fields.owner, "");
  assert.equal(state.confirmed_items[0].ai_original_fields.due, "未定");
  assert.equal(state.confirmed_items[0].pm_changes.length, 4);
  assert.match(context.buildSummaryMarkdown(state, "fixed"), /PM 補充：事項標題「第二次 PM 標題」\（AI 原值：AI 原始標題；/);

  let sidecarText = null;
  context.pmFileHandle = {
    getFile: async () => ({ text: async () => sidecarText }),
    createWritable: async () => ({
      write: async text => { sidecarText = text; },
      close: async () => {}
    })
  };
  context.getPmFileHandle = async (_name, options = {}) => {
    if (sidecarText === null && !options.create) {
      const error = new Error("synthetic PM sidecar does not exist yet");
      error.name = "NotFoundError";
      throw error;
    }
    return context.pmFileHandle;
  };
  vm.runInContext(`
    rootDirHandle = {};
    getSessionDirectoryHandle = async () => ({ getFileHandle: getPmFileHandle });
  `, context);
  await context.writeBackPmState();
  const savedSidecar = JSON.parse(sidecarText);
  assert.equal(savedSidecar.confirmed_items[0].title, "第二次 PM 標題");
  assert.equal(savedSidecar.confirmed_items[0].ai_original_fields.title, "AI 原始標題");
  assert.equal(savedSidecar.confirmed_items[0].pm_changes.length, 4);

  vm.runInContext(`
    currentSessionData = { topic_slug: currentTopicSlug, session_id: currentSessionId, status: "active", pending_items: [{ id: "PEND-TITLE-01", title: "AI 原始標題", prompt: "AI 原始釐清問句提到 AI 原始標題", owner: "", due: "未定", issue_reasons: ["MISSING_OWNER", "VAGUE_DEADLINE"] }], confirmed_items: [], speakers: [] };
    getCurrentSessionDirectoryHandle = async () => ({ getFileHandle: async () => pmFileHandle });
  `, context);
  await context.loadPmStateFromWorkspace();
  state = vm.runInContext("currentSessionData", context);
  assert.equal(state.pending_items.length, 0);
  assert.equal(state.confirmed_items[0].title, "第二次 PM 標題");
  assert.equal(state.confirmed_items[0].ai_original_fields.title, "AI 原始標題");
  assert.equal(state.confirmed_items[0].pm_changes.length, 4);

  assert.equal(context.editPendingTitle(state.confirmed_items[0].id), false, "confirmed items are outside the editable pending list");
  vm.runInContext("rootDirHandle = null", context);

  vm.runInContext(`
    currentSessionData = { status: "archived", pending_items: [{ id: "PEND-TITLE-02", title: "封存標題", issue_reasons: [] }], confirmed_items: [], speakers: [] };
  `, context);
  assert.equal(context.editPendingTitle("PEND-TITLE-02"), false, "archived items cannot be edited");
  assert.equal(vm.runInContext("currentSessionData.pending_items[0].title", context), "封存標題");

  console.log("PASS: pending titles can be corrected; cancel and blank input do not save.");
  console.log("PASS: first AI title, owner and deadline originals, and every PM value/timestamp persist through confirmation and localStorage reload.");
  console.log("PASS: title audit persists through mock pm_state.json write and reload; confirmed and archived rows are not editable.");
  console.log("PASS: stale same-session and cross-session dialogs fail closed; source, category, and conditional fields remain unchanged.");
  console.log("PASS: AI prompt and issue reasons remain unchanged.");
  console.log("PASS: hostile title text is escaped in the card and PM audit is labelled in the summary.");
}

run().catch(error => {
  console.error("FAIL: pending title correction and audit:", error);
  process.exitCode = 1;
});
