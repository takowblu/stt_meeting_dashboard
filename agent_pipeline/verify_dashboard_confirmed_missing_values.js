const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const html = fs.readFileSync(path.resolve(__dirname, "../Antigravity_Meetings/dashboard.html"), "utf8");
const start = html.indexOf("    function renderConfirmedList(");
const end = html.indexOf("\n    function editPendingOwnerDue(", start);
assert.notEqual(start, -1, "confirmed list renderer exists");
assert.notEqual(end, -1, "confirmed list renderer has a boundary");

const container = { innerHTML: "", children: [], appendChild(element) { this.children.push(element); } };
const count = { textContent: "" };
const search = { value: "" };
const documentStub = {
  getElementById(id) {
    return ({ confirmedListContainer: container, confirmedCountBadge: count, confirmedSearch: search })[id] || null;
  },
  createElement() { return { className: "", innerHTML: "" }; }
};
const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[ch]);
const data = { confirmed_items: [
  { id: "C-VALID", title: "有明確欄位", owner: "陳小姐", due: "2026-12-03" },
  { id: "C-EMPTY", title: "空字串欄位", owner: "", due: "2026-12-04" },
  { id: "C-ABSENT", title: "缺少欄位" },
  { id: "C-NULL", title: "空值欄位", owner: null, due: null },
  { id: "C-WHITESPACE", title: "空白欄位", owner: "   ", due: "   " }
] };
const currentTopicSlug = "confirmed-topic";
const currentCaseState = { topic_slug: currentTopicSlug, case_tasks: [] };
const currentCaseStateIdentity = currentTopicSlug;
const isCurrentCaseStateReady = () => !!currentCaseState && currentCaseStateIdentity === currentTopicSlug &&
  currentCaseState.topic_slug === currentTopicSlug;
const original = JSON.parse(JSON.stringify(data));
const source = html.slice(start, end);
const renderConfirmedList = new Function(
  "document", "currentSessionData", "sourceAttributionHtml", "escapeHtml", "isArchivedSession", "escapeJsArgument",
  "isConfirmedItemLinkedToCase", "isCurrentCaseStateReady", "currentCaseState", "currentCaseStateIdentity", "currentTopicSlug",
  `${source}\nreturn renderConfirmedList;`
)(documentStub, data, () => "", escapeHtml, () => false, value => JSON.stringify(String(value)), () => false,
  isCurrentCaseStateReady, currentCaseState, currentCaseStateIdentity, currentTopicSlug);

renderConfirmedList();
assert.equal(container.children.length, data.confirmed_items.length);
const rendered = container.children.map(element => element.innerHTML);
assert.match(rendered[0], /負責人: <b[^>]*>陳小姐<\/b>/);
assert.match(rendered[0], /截止日: <b[^>]*>2026-12-03<\/b>/);
assert.match(rendered[1], /負責人: <b[^>]*>未提供<\/b>/);
assert.match(rendered[1], /截止日: <b[^>]*>2026-12-04<\/b>/);
for (const index of [2, 3, 4]) {
  assert.match(rendered[index], /負責人: <b[^>]*>未提供<\/b>/);
  assert.match(rendered[index], /截止日: <b[^>]*>未提供<\/b>/);
}
assert.doesNotMatch(rendered.join("\n"), /全體|本場次拍板/);
assert.deepEqual(data, original, "rendering missing-value labels must not mutate confirmed data");

console.log("PASS: confirmed cards preserve valid owner/deadline values and label absent, null, empty, and whitespace-only values as 未提供.");
console.log("PASS: confirmed-card rendering does not invent fallback values or mutate stored items.");
