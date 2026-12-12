const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const dashboard = fs.readFileSync(path.join(__dirname, "..", "Antigravity_Meetings", "dashboard.html"), "utf8");
const script = [...dashboard.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
  .filter(match => !/\bsrc\s*=/.test(match[1]) && match[2].trim())[0]?.[2];
assert.ok(script);
new vm.Script(script, { filename: "dashboard-inline.js" });
const start = script.indexOf("    function toggleArchiveSession()");
const end = script.indexOf("\n    function summaryMarkdownText(", start);
assert.ok(start >= 0 && end > start, "archive form handler boundaries resolve");
const handlers = script.slice(start, end);
assert.doesNotMatch(handlers, /\bconfirm\s*\(/, "archive status changes must not rely on native confirms");

function makeHarness() {
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, {
      value: "", checked: false, disabled: false, textContent: "", style: {}, attrs: {}, focused: false,
      classList: { values: new Set(), add(value) { this.values.add(value); }, remove(value) { this.values.delete(value); }, contains(value) { return this.values.has(value); } },
      setAttribute(key, value) { this.attrs[key] = value; }, focus() { this.focused = true; }
    });
    return elements.get(id);
  };
  const session = { session_id: "synthetic-session", status: "active", speakers: [] };
  const index = { topics: [{ topic_slug: "synthetic-topic", sessions: [session] }] };
  const calls = { pm: 0, index: 0, render: 0, toasts: [] };
  const context = vm.createContext({
    currentSessionData: session, currentSessionId: "synthetic-session", currentTopicSlug: "synthetic-topic",
    currentWorkspaceIndex: index, rootDirHandle: { name: "workspace" }, isRecordingActive: false,
    document: { getElementById: element }, renderAllViews() { calls.render++; },
    async writeBackPmState() { calls.pm++; return true; }, async writeBackWorkspaceIndex() { calls.index++; return true; },
    showToast(message, kind) { calls.toasts.push([message, kind]); }, Date
  });
  context.isCurrentSessionModelReady = () => !!context.currentSessionData && context.currentSessionId === "synthetic-session";
  vm.runInContext(handlers, context);
  return { context, element, session, index, calls };
}

async function run() {
  const h = makeHarness();
  vm.runInContext("toggleArchiveSession()", h.context);
  assert.equal(h.element("archiveConfirmModal").classList.contains("active"), true);
  assert.match(h.element("archiveConfirmDescription").textContent, /停止錄音/);
  await vm.runInContext("submitArchiveChange({ preventDefault() {} })", h.context);
  assert.equal(h.session.status, "active", "unchecked archive confirmation must not mutate status");
  assert.equal(h.calls.pm, 0);
  h.element("archiveConfirmCheckbox").checked = true;
  const archived = await vm.runInContext("submitArchiveChange({ preventDefault() {} })", h.context);
  assert.equal(archived, true);
  assert.equal(h.session.status, "archived");
  assert.ok(h.session.archived_at);
  assert.equal(h.index.topics[0].sessions[0].status, "archived");
  assert.equal(h.calls.pm, 1);
  assert.equal(h.calls.index, 1);
  assert.equal(h.element("archiveConfirmModal").classList.contains("active"), false);

  vm.runInContext("toggleArchiveSession()", h.context);
  assert.match(h.element("archiveConfirmDescription").textContent, /重新開放編輯/);
  h.element("archiveConfirmCheckbox").checked = true;
  const reopened = await vm.runInContext("submitArchiveChange({ preventDefault() {} })", h.context);
  assert.equal(reopened, true);
  assert.equal(h.session.status, "active");
  assert.equal(h.session.archived_at, null);
  assert.equal(h.calls.pm, 2);
  assert.equal(h.calls.index, 2);
  console.log("PASS: archive and unarchive use explicit in-page confirmation and synchronize PM/index state.");
  console.log("PASS: unchecked archive confirmation leaves session status and persistence untouched.");
  console.log("LIMIT: synthetic storage only; Chrome/FSA persistence remains unverified.");
}

run().catch(error => { console.error(error); process.exitCode = 1; });
