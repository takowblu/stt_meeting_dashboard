"use strict";

const assert = require("node:assert/strict");
const { assertSidecarSnapshotUnchanged } = require("../Antigravity_Meetings/browser_session_projection.js");

const original = {
  schema_version: 1,
  revision: 4,
  topic_slug: "synthetic-topic",
  session_id: "session_synthetic",
  confirmed_items: [{ id: "decision-1", title: "Synthetic PM decision" }]
};

assert.doesNotThrow(() => assertSidecarSnapshotUnchanged(original, structuredClone(original), "PM 狀態"));
assert.throws(
  () => assertSidecarSnapshotUnchanged(original, null, "PM 狀態"),
  /PM 狀態 在發布期間已變更/
);
assert.throws(
  () => assertSidecarSnapshotUnchanged(original, { ...original, revision: 5 }, "PM 狀態"),
  /PM 狀態 在發布期間已變更/
);
assert.doesNotThrow(() => assertSidecarSnapshotUnchanged(null, null, "PM 狀態"));

console.log("Dashboard PM publish snapshot: unchanged values are accepted; sidecar deletion and edits are rejected.");
