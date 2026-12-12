const assert = require("node:assert/strict");
const { LocalSttSessionStateRegistry } = require("../Antigravity_Meetings/local_stt_session_state.js");

const registry = new LocalSttSessionStateRegistry();
const sessionA = { topicSlug: "case-alpha", sessionId: "meeting-1" };
const sessionB = { topicSlug: "case-alpha", sessionId: "meeting-2" };
const otherTopic = { topicSlug: "case-beta", sessionId: "meeting-1" };
const otherWorkspace = { rootHandle: {}, topicSlug: "case-alpha", sessionId: "meeting-1" };

const stateA = registry.get(sessionA);
stateA.queue.segments.seg_001 = { status: "processing", attempts: 1 };
stateA.transcripts.push({ transcript_id: "seg_001-r1" });
const stateB = registry.get(sessionB);
const stateOtherTopic = registry.get(otherTopic);
const stateOtherWorkspace = registry.get(otherWorkspace);

assert.notEqual(stateA, stateB);
assert.notEqual(stateA, stateOtherTopic);
assert.notEqual(stateA, stateOtherWorkspace, "another authorized workspace cannot reuse cached state with the same topic/session IDs");
assert.equal(stateB.queue.segments.seg_001, undefined, "another session cannot observe the active session queue");
assert.deepEqual(stateB.transcripts, [], "another session cannot observe the active session transcript records");
assert.equal(registry.get(sessionA), stateA, "the original session state remains addressable after switching away");
assert.throws(() => registry.get({ topicSlug: "case-alpha" }), /必須指定主題與場次/);

console.log("PASS: local STT queue and transcript state remain isolated by topic/session across switches.");
