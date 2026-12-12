const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const html = fs.readFileSync(path.resolve(__dirname, "../Antigravity_Meetings/dashboard.html"), "utf8");
const start = html.indexOf("    function hasUnresolvedOwner(");
const end = html.indexOf("\n    function renderConfirmedList(", start);
assert.notEqual(start, -1, "shared unresolved-field helpers exist");
assert.notEqual(end, -1, "pending list renderer has a boundary");

const list = { innerHTML: "", children: [], appendChild(element) { this.children.push(element); } };
const count = { textContent: "" };
const filter = { value: "all" };
const search = { value: "" };
const documentStub = {
  getElementById(id) {
    return ({ pendingListContainer: list, pendingCountBadge: count, pendingFilter: filter, pendingSearch: search })[id] || null;
  },
  createElement() { return { className: "", innerHTML: "" }; }
};
const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[ch]);
const source = html.slice(start, end);
const createRenderer = new Function(
  "document", "currentSessionData", "isArchivedSession", "summarySourceDetails", "sourceAttributionHtml", "escapeHtml", "escapeJsArgument",
  `${source}\nreturn { renderPendingWorkshop, hasUnresolvedOwner, hasUnresolvedDue };`
);

const data = { pending_items: [
  { id: "P-EMPTY-BOTH", title: "empty both", owner: "", due: "", issue_reasons: [] },
  { id: "P-UNDEFINED-OWNER", title: "missing owner field", due: "2026-12-01" },
  { id: "P-WHITESPACE-OWNER", title: "whitespace owner", owner: "   ", due: "2026-12-02", issue_reasons: [] },
  { id: "P-UNSET-DUE", title: "unset due", owner: "林小姐", due: "未定", issue_reasons: [] },
  { id: "P-WHITESPACE-DUE", title: "whitespace due", owner: "王先生", due: "  ", issue_reasons: [] },
  { id: "P-OWNER-REASON", title: "owner reason retained", owner: "陳小姐", due: "2026-12-03", issue_reasons: ["MISSING_OWNER"] },
  { id: "P-DUE-REASON", title: "due reason retained", owner: "周先生", due: "2026-12-04", issue_reasons: ["VAGUE_DEADLINE"] },
  { id: "P-COMPLETE", title: "complete values", owner: "李先生", due: "2026-12-05", issue_reasons: [] }
] };
const originalPendingItems = JSON.parse(JSON.stringify(data.pending_items));
const api = createRenderer(
  documentStub, data, () => false, () => ({ transcript: null }), () => "",
  escapeHtml, value => escapeHtml(JSON.stringify(String(value ?? "")))
);

function renderFor(value) {
  filter.value = value;
  list.children = [];
  api.renderPendingWorkshop();
  return list.children.map(element => element.innerHTML);
}

const missingOwner = renderFor("missing_owner");
assert.deepEqual(missingOwner.map(markup => markup.match(/class="item-title">([^<]*)</)[1]), [
  "empty both", "missing owner field", "whitespace owner", "owner reason retained"
]);
assert.match(missingOwner[1], /補齊負責人／期限/, "a missing owner still has its correction entry point");

const vagueDeadline = renderFor("vague_deadline");
assert.deepEqual(vagueDeadline.map(markup => markup.match(/class="item-title">([^<]*)</)[1]), [
  "empty both", "unset due", "whitespace due", "due reason retained"
]);

const all = renderFor("all");
assert.equal(all.length, data.pending_items.length, "unresolved items remain visible in the unfiltered list");
assert.ok(api.hasUnresolvedOwner(data.pending_items[1]));
assert.ok(api.hasUnresolvedDue(data.pending_items[4]));
assert.equal(api.hasUnresolvedOwner(data.pending_items[7]), false);
assert.equal(api.hasUnresolvedDue(data.pending_items[7]), false);
assert.deepEqual(data.pending_items, originalPendingItems, "filtering must not mutate pending values or reason codes");

console.log("PASS: missing_owner and vague_deadline filters include absent, blank, whitespace and 未定 values.");
console.log("PASS: existing reason codes remain discoverable, complete values stay out of missing-value filters, and the correction entry remains available.");
