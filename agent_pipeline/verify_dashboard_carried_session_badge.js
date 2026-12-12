const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");

const dashboardPath = path.resolve(__dirname, "../Antigravity_Meetings/dashboard.html");
const dashboardHtml = fs.readFileSync(dashboardPath, "utf8");
const scriptBlocks = [...dashboardHtml.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(match => match[1]).filter(script => script.trim());
assert.equal(scriptBlocks.length, 1, "dashboard has one inline application script");
for (const script of scriptBlocks) new Function(script);
assert.match(scriptBlocks[0], /tagsHtml \+= carriedOverSessionBadgeHtml\(item\.source_session\)/);

const nodes = {};
const context = vm.createContext({
  console,
  Date,
  localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
  document: {
    getElementById(id) { return nodes[id] || null; },
    createElement() { return { className: "", innerHTML: "" }; }
  },
  window: { addEventListener() {} },
  setTimeout() {}
});
vm.runInContext(scriptBlocks[0], context);

const normalBadge = context.carriedOverSessionBadgeHtml("2026-11-24_synthetic_kickoff");
assert.equal(
  normalBadge,
  '<span class="badge-tag" style="background:#EDEAE5;color:var(--text-secondary);">前次承接 (2026-11-24_synthetic_kickoff)</span> '
);
assert.equal(context.carriedOverSessionBadgeHtml("").includes("(上場)"), true, "missing source keeps the existing fallback");

const hostileSession = 'x</span><img src=x onerror="alert(1)"><span title="';
const hostileBadge = context.carriedOverSessionBadgeHtml(hostileSession);
assert.equal(
  hostileBadge,
  '<span class="badge-tag" style="background:#EDEAE5;color:var(--text-secondary);">前次承接 (x&lt;/span&gt;&lt;img src=x onerror=&quot;alert(1)&quot;&gt;&lt;span title=&quot;)</span> '
);
assert.doesNotMatch(hostileBadge, /<img[\s>]/i, "hostile source must not introduce a raw image element");

nodes.pendingListContainer = { innerHTML: "", children: [], appendChild(child) { this.children.push(child); } };
nodes.pendingFilter = { value: "all" };
nodes.pendingSearch = { value: "" };
nodes.pendingCountBadge = { textContent: "" };
context.syntheticSession = {
  status: "active",
  pending_items: [{ id: "synthetic-item", title: "合成承接事項", owner: "PM", due: "2026-11-30", prompt: "合成問句", is_carried_over: true, source_session: hostileSession }],
  confirmed_items: [],
  live_transcripts: [],
  speakers: []
};
vm.runInContext("currentSessionData = syntheticSession", context);
context.renderPendingWorkshop();
const renderedItem = nodes.pendingListContainer.children[0].innerHTML;
assert.match(renderedItem, /前次承接 \(x&lt;\/span&gt;&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/);
assert.doesNotMatch(renderedItem, /<img[\s>]/i, "rendered item must not contain an injected image element");

console.log("PASS: carried-over session names remain readable and missing names retain the 上場 fallback.");
console.log("PASS: rendered pending items escape markup-like carried-over session names before innerHTML insertion.");
