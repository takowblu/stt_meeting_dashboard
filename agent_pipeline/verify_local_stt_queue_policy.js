const assert = require("node:assert/strict");
const { beginAttempt, failAttempt, recoverInterruptedJobs, MAX_ATTEMPTS } = require("../Antigravity_Meetings/local_stt_queue_policy.js");

assert.equal(MAX_ATTEMPTS, 3);
const job = { status: "queued", attempts: 0 };
for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
  assert.equal(beginAttempt(job), true);
  assert.equal(job.status, "processing");
  assert.equal(job.attempts, attempt);
  const next = failAttempt(job, `Synthetic failure ${attempt}`);
  assert.equal(next, attempt === MAX_ATTEMPTS ? "failed_pm" : "queued");
}
assert.equal(beginAttempt(job), false, "failed_pm cannot be retried past the maximum");
assert.equal(job.attempts, MAX_ATTEMPTS);

const rejected = { status: "processing", attempts: 1 };
const rejectedError = Object.assign(new Error("Synthetic malformed q8 result"), { retryable: false });
assert.equal(failAttempt(rejected, rejectedError), "failed_pm", "a non-retryable recognition result must not re-enter the queue");
assert.equal(rejected.last_error, "Synthetic malformed q8 result");
assert.equal(rejected.attempts, 1, "a non-retryable result must not consume more retries");

const interrupted = { status: "processing", attempts: 2 };
recoverInterruptedJobs({ segments: { seg_001: interrupted } });
assert.equal(interrupted.status, "queued");
assert.equal(interrupted.attempts, 2, "recovery must preserve attempts already started");
assert.equal(beginAttempt(interrupted), true);
assert.equal(interrupted.attempts, 3);
failAttempt(interrupted, "PM stopped the third attempt");
assert.equal(interrupted.status, "failed_pm");

const interruptedAtLimit = { status: "processing", attempts: 3 };
recoverInterruptedJobs({ segments: { seg_002: interruptedAtLimit } });
assert.equal(interruptedAtLimit.status, "failed_pm");
assert.equal(interruptedAtLimit.attempts, 3);

const completed = { status: "done", attempts: 1 };
recoverInterruptedJobs({ segments: { seg_003: completed } });
assert.equal(completed.status, "done", "recovery must leave completed work untouched");

console.log("PASS: local STT attempts never exceed three; stopping, switching, and reload recovery retain attempt counts and flag PM after the limit.");
