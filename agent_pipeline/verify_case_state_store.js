const assert = require("node:assert/strict");
const { CaseStateStore, createEmptyCaseState, assertCaseState, appendAgentOutput, appendAgentClosureCandidates, appendCaseTermSources, appendCaseClosureReview, extractCaseTermCandidates } = require("../Antigravity_Meetings/case_state_store.js");

class MemoryStorage {
  constructor() { this.values = new Map(); }
  getItem(key) { return this.values.has(key) ? this.values.get(key) : null; }
  setItem(key, value) { this.values.set(key, String(value)); }
  removeItem(key) { this.values.delete(key); }
}

function notFound() {
  const error = new Error("Not found");
  error.name = "NotFoundError";
  return error;
}

class MemoryFileHandle {
  constructor(directory, name) { this.directory = directory; this.name = name; }
  async getFile() {
    if (!this.directory.files.has(this.name)) throw notFound();
    const text = this.directory.files.get(this.name);
    return { text: async () => text };
  }
  async createWritable() {
    let next = "";
    return {
      write: async text => { next = String(text); },
      close: async () => { this.directory.files.set(this.name, next); }
    };
  }
}

class MemoryDirectoryHandle {
  constructor(name) { this.name = name; this.directories = new Map(); this.files = new Map(); }
  async getDirectoryHandle(name, options = {}) {
    if (!this.directories.has(name)) {
      if (!options.create) throw notFound();
      this.directories.set(name, new MemoryDirectoryHandle(name));
    }
    return this.directories.get(name);
  }
  async getFileHandle(name, options = {}) {
    if (!this.files.has(name) && !options.create) throw notFound();
    return new MemoryFileHandle(this, name);
  }
}

function makeTask(id, title) {
  return {
    task_id: id, status: "open", source_refs: [], agent: { title },
    pm: { title_override: null, owner: null, due_date: null, closure_target: null, completion_conditions: [] },
    closure_reviews: [], history: []
  };
}

async function main() {
  const storage = new MemoryStorage();
  const root = new MemoryDirectoryHandle("workspace");
  const statuses = [];
  const store = new CaseStateStore({ storage, onStatus: (...args) => statuses.push(args) });
  const loaded = await store.load("case-alpha", root);
  assert.equal(loaded.state.revision, 0);
  assert.equal(loaded.synced, false);
  assert.equal(loaded.hasWorkspaceFile, false);
  assertCaseState(createEmptyCaseState("case-alpha"), "case-alpha");

  const invalidClosedCase = createEmptyCaseState("case-closed-with-open-task");
  invalidClosedCase.case.status = "closed";
  invalidClosedCase.case.status_history.push({ from: "consult", to: "closed", actor: "PM-test", changed_at: "2026-11-25T08:00:00.000Z", reason: "Synthetic closure" });
  invalidClosedCase.case_tasks.push(makeTask("task-still-open", "Synthetic unfinished task"));
  assert.throws(() => assertCaseState(invalidClosedCase, "case-closed-with-open-task"), /不可包含未結案級待辦/);
  invalidClosedCase.case_tasks[0].status = "closed";
  invalidClosedCase.case_tasks[0].status_history = [{ from: "open", to: "closed", actor: "PM-test", changed_at: "2026-11-25T08:01:00.000Z", reason: "Synthetic task closure" }];
  assertCaseState(invalidClosedCase, "case-closed-with-open-task");

  const closedTaskWithoutHistory = createEmptyCaseState("case-task-closed-without-history");
  const unauditedClosedTask = makeTask("task-unaudited-close", "Synthetic closed task");
  unauditedClosedTask.status = "closed";
  closedTaskWithoutHistory.case_tasks.push(unauditedClosedTask);
  assert.throws(() => assertCaseState(closedTaskWithoutHistory, "case-task-closed-without-history"), /缺少 PM 狀態異動歷程/);

  const missingCaseHistory = createEmptyCaseState("case-status-without-history");
  missingCaseHistory.case.status = "in_progress";
  assert.throws(() => assertCaseState(missingCaseHistory, "case-status-without-history"), /缺少狀態異動歷程/);
  const brokenCaseHistory = createEmptyCaseState("case-status-history-mismatch");
  brokenCaseHistory.case.status = "in_progress";
  brokenCaseHistory.case.status_history.push({ from: "consult", to: "opened", actor: "PM-test", changed_at: "2026-11-25T08:00:00.000Z", reason: "Synthetic status change" });
  assert.throws(() => assertCaseState(brokenCaseHistory, "case-status-history-mismatch"), /最新狀態歷程與目前案況不符/);
  const brokenCaseHistoryStart = createEmptyCaseState("case-status-history-start");
  brokenCaseHistoryStart.case.status = "in_progress";
  brokenCaseHistoryStart.case.status_history.push({ from: "opened", to: "in_progress", actor: "PM-test", changed_at: "2026-11-25T08:00:00.000Z", reason: "Synthetic status change" });
  assert.throws(() => assertCaseState(brokenCaseHistoryStart, "case-status-history-start"), /狀態歷程欄位或連續性無效/);
  const invalidPausedHistory = createEmptyCaseState("case-paused-without-resume-details");
  invalidPausedHistory.case.status = "paused";
  invalidPausedHistory.case.status_history.push({ from: "consult", to: "paused", actor: "PM-test", changed_at: "2026-11-25T08:00:00.000Z", reason: "Synthetic pause" });
  assert.throws(() => assertCaseState(invalidPausedHistory, "case-paused-without-resume-details"), /暫停狀態歷程缺少/);

  const transactionTopic = "case-close-invariant-transaction";
  await store.load(transactionTopic, root);
  await assert.rejects(store.transact(transactionTopic, root, state => {
    state.case.status = "closed";
    state.case.status_history.push({ from: "consult", to: "closed", actor: "PM-test", changed_at: "2026-11-25T08:00:00.000Z", reason: "Synthetic closure" });
    state.case_tasks.push(makeTask("task-open-at-close", "Synthetic unfinished task"));
  }), /不可包含未結案級待辦/);
  assert.equal(root.directories.has("Antigravity_Meetings"), false, "invalid case closure must be rejected before creating workspace folders");

  const legacyCase = createEmptyCaseState("case-legacy");
  delete legacyCase.case_terms;
  assertCaseState(legacyCase, "case-legacy");
  const terminology = createEmptyCaseState("case-terminology");
  const candidates = extractCaseTermCandidates({ segments: [{ text: "專案治理平台 Kubernetes Kubernetes 專案治理平台" }] });
  assert(candidates.includes("Kubernetes"));
  assert(candidates.includes("治理"), "Chinese word segmentation should emit concise repeated terminology candidates");
  assert(!candidates.some(term => /[\u3400-\u9fff]/.test(term) && term.length > 8), "word segmentation avoids the overlapping CJK character n-grams in modern browsers");
  const termSourceA = { session_id: "meeting-a", segment_id: "seg-a", transcript_id: "seg-a-r1", transcript_revision: 1 };
  const termSourceB = { session_id: "meeting-b", segment_id: "seg-b", transcript_id: "seg-b-r1", transcript_revision: 1 };
  assert.equal(appendCaseTermSources(terminology, ["專有名詞"], termSourceA), 1);
  assert.equal(terminology.case_terms[0].status, "suggested");
  assert.equal(appendCaseTermSources(terminology, ["專有名詞"], termSourceA), 0, "same source transcript must not be counted twice");
  assert.equal(appendCaseTermSources(terminology, ["專有名詞"], termSourceB), 1);
  assert.equal(terminology.case_terms[0].status, "active", "term repeated in distinct sessions becomes active");
  assert.equal(terminology.case_terms[0].source_refs.length, 2);
  const anotherCase = createEmptyCaseState("case-other");
  assert.equal(anotherCase.case_terms.length, 0, "case vocabularies remain isolated by case sidecar");
  assertCaseState(terminology, "case-terminology");
  const invalidTerm = createEmptyCaseState("case-invalid-term");
  invalidTerm.case_terms.push({ term_id: "bad", term: "x".repeat(121), status: "active", source_refs: [], history: [] });
  assert.throws(() => assertCaseState(invalidTerm, "case-invalid-term"), /無效或重複的案級專有詞彙/);
  const duplicateTerm = createEmptyCaseState("case-duplicate-term");
  duplicateTerm.case_terms.push(
    { term_id: "term-1", term: "同一詞彙", status: "active", source_refs: [], history: [] },
    { term_id: "term-2", term: " 同一詞彙 ", status: "suggested", source_refs: [], history: [] }
  );
  assert.throws(() => assertCaseState(duplicateTerm, "case-duplicate-term"), /重複的案級專有詞彙/);

  const reviews = createEmptyCaseState("case-reviews");
  for (let index = 0; index < 20; index++) {
    const task = makeTask(`task-review-${index}`, `複核待辦 ${index}`);
    task.agent.closure_suggestions = [{ suggestion_id: `candidate-${index}`, rationale: "Synthetic closure rationale.", source_ref: { session_id: "meeting-review", transcript_id: `transcript-${index}`, quote: "Synthetic completion evidence." } }];
    reviews.case_tasks.push(task);
    appendCaseClosureReview(reviews, task.task_id, {
      suggestion_id: `candidate-${index}`, decision: "rejected", actor: "PM-test",
      reason: "Synthetic rejection decision.", reviewed_at: `2026-11-25T08:00:${String(index).padStart(2, "0")}.000Z`
    });
    if (index === 18) {
      assert.equal(reviews.closure_review.reviewed_decision_count, 19);
      assert.equal(reviews.closure_review.alignment_prompted_at, null, "alignment prompt must wait for 20 saved decisions");
    }
  }
  assert.equal(reviews.closure_review.reviewed_decision_count, 20);
  assert.equal(reviews.closure_review.alignment_prompted_at, "2026-11-25T08:00:19.000Z");
  assert.throws(() => appendCaseClosureReview(reviews, "task-review-19", {
    suggestion_id: "candidate-19", decision: "rejected", actor: "PM-test", reason: "Duplicate.", reviewed_at: "2026-11-25T09:00:00.000Z"
  }), /不可重複計數/);
  assertCaseState(reviews, "case-reviews");

  const acceptedReviewState = createEmptyCaseState("case-accepted-review");
  const acceptedTask = makeTask("task-accepted", "PM 採納候選");
  acceptedTask.agent.closure_suggestions = [{ suggestion_id: "candidate-accepted", rationale: "Completion evidence in synthetic session.", source_ref: { session_id: "meeting-accepted", transcript_id: "transcript-accepted", quote: "Synthetic completion evidence." } }];
  acceptedReviewState.case_tasks.push(acceptedTask);
  const acceptedCandidate = acceptedTask.agent.closure_suggestions[0];
  appendCaseClosureReview(acceptedReviewState, acceptedTask.task_id, {
    suggestion_id: "candidate-accepted", decision: "accepted", actor: "PM-test", reason: "PM verified synthetic evidence.", reviewed_at: "2026-11-25T09:00:00.000Z",
    candidate_snapshot: { suggestion_id: "spoofed-candidate", rationale: "caller-supplied snapshot must not replace the candidate" }
  });
  assert.deepEqual(acceptedTask.closure_reviews[0].candidate_snapshot, acceptedCandidate, "review must preserve the exact Agent candidate found by the store");
  assert.equal(acceptedTask.status, "closed", "only explicit PM acceptance changes the task status");
  assert.equal(acceptedReviewState.closure_review.reviewed_decision_count, 1);
  assertCaseState(acceptedReviewState, "case-accepted-review");

  const candidateState = createEmptyCaseState("case-agent-candidates");
  const candidateTask = makeTask("task-agent-candidate", "Synthetic cross-session task");
  candidateTask.pm.closure_target = "Complete synthetic setup";
  candidateTask.pm.completion_conditions = ["Verify the synthetic result"];
  candidateState.case_tasks.push(candidateTask);
  const candidateContext = revision => ({
    output_id: `seg_001:transcript-r${revision}:r${revision}`, session_id: "meeting-candidates", segment_id: "seg_001",
    transcript_id: `transcript-r${revision}`, transcript_revision: revision, generated_at: `2026-11-25T08:00:0${revision}.000Z`,
    case_task_context: { status: "ready", topic_slug: "case-agent-candidates", open_tasks: [{ task_id: candidateTask.task_id }] },
    candidates: revision === 1 ? [{
      task_id: candidateTask.task_id, suggestion_id: "seg_001:tr-001:r1", rationale: "Synthetic first-revision evidence.",
      source_ref: { session_id: "meeting-candidates", segment_id: "seg_001", transcript_id: "tr-001", transcript_revision: 1, case_state_revision: 4, quote: "Synthetic evidence one." }
    }] : []
  });
  const candidateR1 = candidateContext(1);
  assert.equal(appendAgentClosureCandidates(candidateState, candidateR1), 1);
  assert.equal(appendAgentClosureCandidates(candidateState, candidateR1), 0, "reimporting the same closure candidate must be idempotent");
  assert.equal(appendAgentClosureCandidates(candidateState, candidateContext(2)), 0);
  assert.equal(candidateTask.agent.closure_suggestions[0].superseded_by_transcript_revision, 2, "new analysis revisions expire unreviewed older candidates while retaining evidence");
  assert.throws(() => appendCaseClosureReview(candidateState, candidateTask.task_id, {
    suggestion_id: "seg_001:tr-001:r1", decision: "accepted", actor: "PM-test", reason: "Stale candidate.", reviewed_at: "2026-11-25T09:00:00.000Z"
  }), /已被較新的逐字稿分析取代/);
  assert.equal(candidateTask.closure_reviews.length, 0, "a superseded candidate cannot be accepted after the review form was opened");
  assert.throws(() => appendAgentClosureCandidates(candidateState, {
    ...candidateContext(3), candidates: [{ task_id: "task-from-other-case", suggestion_id: "bad", rationale: "Bad candidate.", source_ref: { session_id: "meeting-candidates", segment_id: "seg_001", transcript_id: "tr-003", transcript_revision: 3, case_state_revision: 4, quote: "Bad" } }]
  }), /未結案級待辦/);
  assert.equal(candidateTask.history.filter(event => event.action === "agent_closure_candidate_added").length, 1, "candidate import is attributable in task history");
  assert.equal(candidateTask.history.filter(event => event.action === "agent_closure_candidate_superseded").length, 1, "candidate supersession is attributable in task history");
  assertCaseState(candidateState, "case-agent-candidates");

  const progressState = createEmptyCaseState("case-progress");
  const progressR1 = {
    output_id: "seg_001:transcript-r1:r1", session_id: "meeting-1", segment_id: "seg_001",
    transcript_id: "transcript-r1", transcript_revision: 1, summary: "Revision one progress.",
    bullets: ["Synthetic progress evidence."], generated_at: "2026-11-25T08:00:00.000Z"
  };
  assert.equal(appendAgentOutput(progressState, progressR1), true);
  assert.equal(appendAgentOutput(progressState, progressR1), false, "reimporting an output must be idempotent");
  const progressR2 = {
    ...progressR1, output_id: "seg_001:transcript-r2:r2", transcript_id: "transcript-r2",
    transcript_revision: 2, summary: "Revision two progress."
  };
  assert.equal(appendAgentOutput(progressState, progressR2), true);
  assert.equal(progressState.case.progress.agent_outputs.length, 2);
  assert.equal(progressState.case.progress.agent_outputs[0].summary, "Revision one progress.");
  assert.equal(progressState.case.progress.agent_outputs[1].supersedes_output_id, progressR1.output_id);
  assert.equal(progressState.audit_history.length, 2);
  assertCaseState(progressState, "case-progress");

  const invalidDate = createEmptyCaseState("case-invalid-date");
  const invalidDateTask = makeTask("task-date", "日期驗證");
  invalidDateTask.pm.due_date = "2026-02-30";
  invalidDate.case_tasks.push(invalidDateTask);
  assert.throws(() => assertCaseState(invalidDate, "case-invalid-date"), /無效或重複的 case_task/);

  const invalidSupplement = createEmptyCaseState("case-invalid-supplement");
  invalidSupplement.case.progress.pm_supplements.push({ supplement_id: "SUP-1", text: "   ", actor: "PM", created_at: "2026-11-25T08:00:00.000Z", session_id: null, source_reference: null });
  assert.throws(() => assertCaseState(invalidSupplement, "case-invalid-supplement"), /無效或重複的 PM 進度補充/);

  const duplicateIds = createEmptyCaseState("case-duplicate-id");
  duplicateIds.case_tasks.push(makeTask("task-same", "第一筆"), makeTask("task-same", "第二筆"));
  assert.throws(() => assertCaseState(duplicateIds, "case-duplicate-id"), /無效或重複的 case_task/);

  const first = await store.transact("case-alpha", root, state => {
    state.case_tasks.push(makeTask("task-1", "初始待辦"));
    state.case.progress.agent_outputs.push({ text: "Agent 原始進度摘要" });
    state.case.progress.pm_supplements.push({ supplement_id: "SUP-1", text: "PM 補充進度", actor: "PM-01", created_at: "2026-11-25T08:00:00.000Z", session_id: "meeting-1", source_reference: "文件 A" });
  });
  assert.equal(first.state.revision, 1);
  assert.equal(first.synced, true);
  const topic = await store.topicDirectory(root, "case-alpha");
  const persisted = JSON.parse(topic.files.get("case_state.json"));
  assert.equal(persisted.case_tasks[0].agent.title, "初始待辦");
  assert.equal(persisted.case.progress.agent_outputs[0].text, "Agent 原始進度摘要");
  assert.equal(persisted.case.progress.pm_supplements[0].text, "PM 補充進度");
  assert.equal(persisted.case.progress.pm_supplements[0].actor, "PM-01");

  const one = store.transact("case-alpha", root, async state => {
    await new Promise(resolve => setTimeout(resolve, 8));
    state.case_tasks.push(makeTask("task-2", "並行更新 A"));
  });
  const two = store.transact("case-alpha", root, state => state.audit_history.push({ action: "parallel", changed_at: "t" }));
  const [oneResult, twoResult] = await Promise.all([one, two]);
  assert.equal(oneResult.state.revision, 2);
  assert.equal(twoResult.state.revision, 3);
  assert.equal(twoResult.state.case_tasks.length, 2);
  assert.equal(twoResult.state.audit_history.length, 1);

  const beforeConflict = topic.files.get("case_state.json");
  const external = JSON.parse(beforeConflict);
  external.revision += 1;
  topic.files.set("case_state.json", JSON.stringify(external));
  await assert.rejects(
    store.transact("case-alpha", root, state => state.case_tasks.push(makeTask("task-3", "不可覆寫"))),
    /revision|其他編輯端更新/
  );
  assert.equal(JSON.parse(topic.files.get("case_state.json")).case_tasks.length, 2);

  const corruptTopic = await store.topicDirectory(root, "case-corrupt", true);
  corruptTopic.files.set("case_state.json", "{ broken");
  await assert.rejects(store.load("case-corrupt", root), /JSON 損毀/);
  assert.equal(corruptTopic.files.get("case_state.json"), "{ broken");

  const offline = new CaseStateStore({ storage, onStatus: (...args) => statuses.push(args) });
  await offline.load("case-offline");
  const draftResult = await offline.transact("case-offline", null, state => state.case_tasks.push(makeTask("task-offline", "離線草稿")));
  assert.equal(draftResult.synced, false);
  const resumed = await offline.load("case-offline");
  assert.equal(resumed.synced, false);
  assert.equal(resumed.state.case_tasks[0].agent.title, "離線草稿");
  const migrated = await offline.transact("case-offline", root, state => state.audit_history.push({ action: "workspace_sync" }));
  assert.equal(migrated.synced, true);
  assert.equal(migrated.state.case_tasks[0].agent.title, "離線草稿");
  assert.equal(storage.getItem("antigravity_case_state:case-offline"), null);
  assert(statuses.some(([, status]) => status === "draft"));

  console.log("PASS: case sidecar identity/schema, per-case serialized writes, and monotonically increasing revisions.");
  console.log("PASS: external revision conflicts fail closed without overwriting the sidecar.");
  console.log("PASS: Agent case progress imports are idempotent, revision-linked, and preserve prior outputs.");
  console.log("PASS: case terms retain transcript sources, deduplicate repeated imports, activate across meetings, and remain isolated per case; legacy sidecars remain readable.");
  console.log("PASS: PM closure review decisions are append-only, count from saved events, prompt at 20, and only explicit acceptance closes a task.");
  console.log("PASS: Agent closure candidates import idempotently from same-case open-task context; newer transcript revisions supersede unreviewed candidates and retain prior evidence.");
  console.log("PASS: corrupt files remain untouched; browser-only drafts resume and sync without losing case tasks.");
}

main().catch(error => { console.error(error); process.exitCode = 1; });
