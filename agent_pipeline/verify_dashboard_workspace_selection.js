const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const dashboardPath = path.resolve(__dirname, "../Antigravity_Meetings/dashboard.html");
const html = fs.readFileSync(dashboardPath, "utf8");
const start = html.indexOf("    function renderTopicAndSessionSelectors() {");
const end = html.indexOf("\n    function renderSessionSelector()", start);
assert.notEqual(start, -1, "topic/session selector renderer exists");
assert.notEqual(end, -1, "topic/session selector renderer has a boundary");

function runSelection(index, initialTopic, initialSession) {
  const topicOptions = [];
  const topicSelect = {
    innerHTML: "old content",
    appendChild(option) { topicOptions.push(option); }
  };
  const result = { sessionRenderCalled: false };
  const document = {
    getElementById(id) { return id === "topicSelector" ? topicSelect : null; },
    createElement(tag) {
      assert.equal(tag, "option");
      return { value: "", textContent: "", selected: false };
    }
  };
  const renderSessionSelector = () => { result.sessionRenderCalled = true; };
  const factory = new Function(
    "currentWorkspaceIndex", "currentTopicSlug", "currentSessionId", "document", "renderSessionSelector", "topicOptions", "result", "cancelPendingRecordingStart",
    `${html.slice(start, end)}\nrenderTopicAndSessionSelectors();\nreturn { currentTopicSlug, currentSessionId, topicOptions, sessionRenderCalled: result.sessionRenderCalled };`
  );
  return factory(index, initialTopic, initialSession, document, renderSessionSelector, topicOptions, result, () => {});
}

const workspace = {
  topics: [
    { topic_slug: "empty-topic", topic_name: "空主題", sessions: [] },
    { topic_slug: "usability-test", topic_name: "合成測試", sessions: [{ session_id: "synthetic-session" }] },
    { topic_slug: "other-topic", topic_name: "另一主題", sessions: [{ session_id: "other-session" }] }
  ]
};

const missingDefault = runSelection(workspace, "product-strategy", "2026-11-24_kickoff");
assert.equal(missingDefault.currentTopicSlug, "usability-test");
assert.equal(missingDefault.currentSessionId, "synthetic-session");
assert.deepEqual(missingDefault.topicOptions.map(option => ({ value: option.value, selected: option.selected })), [
  { value: "empty-topic", selected: false },
  { value: "usability-test", selected: true },
  { value: "other-topic", selected: false }
]);
assert.equal(missingDefault.sessionRenderCalled, true);

const validDefault = runSelection(workspace, "other-topic", "other-session");
assert.equal(validDefault.currentTopicSlug, "other-topic");
assert.equal(validDefault.currentSessionId, "other-session");

const staleSession = runSelection(workspace, "other-topic", "missing-session");
assert.equal(staleSession.currentTopicSlug, "other-topic");
assert.equal(staleSession.currentSessionId, "other-session");

const noSessions = runSelection({ topics: [{ topic_slug: "empty-topic", topic_name: "空主題", sessions: [] }] }, "product-strategy", "stale");
assert.equal(noSessions.currentTopicSlug, "empty-topic");
assert.equal(noSessions.currentSessionId, "");

const preservedEmptyTopic = runSelection(workspace, "empty-topic", "stale");
assert.equal(preservedEmptyTopic.currentTopicSlug, "empty-topic");
assert.equal(preservedEmptyTopic.currentSessionId, "");

console.log("PASS: unavailable default topic/session falls back to the first valid workspace topic/session.");
console.log("PASS: valid selections are preserved, stale sessions recover, and empty topics clear the session ID.");
