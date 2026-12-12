(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.CaseStateStore = api.CaseStateStore;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const CASE_STATUSES = new Set(["consult", "opened", "in_progress", "paused", "terminated", "closing", "closed"]);

  function createEmptyCaseState(topicSlug) {
    return {
      schema_version: 1,
      case_id: topicSlug,
      topic_slug: topicSlug,
      revision: 0,
      updated_at: null,
      case: {
        status: "consult",
        status_history: [],
        progress: { source_refs: [], agent_outputs: [], pm_supplements: [] }
      },
      case_tasks: [],
      case_terms: [],
      closure_review: {
        mode: "shadow_review",
        reviewed_decision_count: 0,
        alignment_prompted_at: null,
        auto_close_released_at: null,
        auto_close_released_by: null
      },
      audit_history: []
    };
  }

  function assertCaseState(state, topicSlug) {
    if (!state || Array.isArray(state) || typeof state !== "object" || state.schema_version !== 1 ||
        state.case_id !== topicSlug || state.topic_slug !== topicSlug || !Number.isInteger(state.revision) || state.revision < 0 ||
        !state.case || !CASE_STATUSES.has(state.case.status) || !Array.isArray(state.case.status_history) ||
        !state.case.progress || !Array.isArray(state.case.progress.source_refs) ||
        !Array.isArray(state.case.progress.agent_outputs) || !Array.isArray(state.case.progress.pm_supplements) ||
        !Array.isArray(state.case_tasks) || !state.closure_review || state.closure_review.mode !== "shadow_review" ||
        !Number.isInteger(state.closure_review.reviewed_decision_count) || state.closure_review.reviewed_decision_count < 0 ||
        !(state.closure_review.alignment_prompted_at === null || (typeof state.closure_review.alignment_prompted_at === "string" && !Number.isNaN(Date.parse(state.closure_review.alignment_prompted_at)))) ||
        !Array.isArray(state.audit_history)) {
      throw new Error("case_state.json 身分、schema 或必要欄位無效；為避免遺失資料，已停止讀寫。");
    }
    if (state.case.status_history.length === 0) {
      if (state.case.status !== "consult") throw new Error("case_state.json 案況缺少狀態異動歷程；已停止讀寫。");
    } else {
      let previousTo = null;
      for (const event of state.case.status_history) {
        if (!event || !CASE_STATUSES.has(event.from) || !CASE_STATUSES.has(event.to) || event.from === event.to ||
            (previousTo === null && event.from !== "consult") || (previousTo !== null && event.from !== previousTo) ||
            typeof event.actor !== "string" || !event.actor.trim() || event.actor.length > 120 ||
            typeof event.reason !== "string" || !event.reason.trim() || event.reason.length > 2000 ||
            typeof event.changed_at !== "string" || Number.isNaN(Date.parse(event.changed_at))) {
          throw new Error("case_state.json 案況狀態歷程欄位或連續性無效；已停止讀寫。");
        }
        if (event.to === "paused" && (!isIsoDate(event.resume_date) || typeof event.resume_condition !== "string" || !event.resume_condition.trim() || event.resume_condition.length > 1000)) {
          throw new Error("case_state.json 暫停狀態歷程缺少有效恢復日期或條件；已停止讀寫。");
        }
        if (["closing", "terminated"].includes(event.to)) {
          const dispositionIds = new Set();
          if (!Array.isArray(event.open_task_dispositions) || event.open_task_dispositions.some(item => {
            if (!item || typeof item.task_id !== "string" || !item.task_id || item.task_id.length > 120 || dispositionIds.has(item.task_id) ||
                !["close", "retain", "transfer"].includes(item.disposition) || typeof item.note !== "string" || !item.note.trim() || item.note.length > 1000) return true;
            dispositionIds.add(item.task_id);
            return false;
          })) {
            throw new Error("case_state.json 結案中／終止狀態歷程缺少有效的逐筆待辦處置；已停止讀寫。");
          }
        }
        previousTo = event.to;
      }
      if (previousTo !== state.case.status) throw new Error("case_state.json 最新狀態歷程與目前案況不符；已停止讀寫。");
    }
    if (state.case_terms !== undefined) {
      if (!Array.isArray(state.case_terms)) throw new Error("case_state.json 含有無效的案級專有詞彙；已停止讀寫。");
      const termIds = new Set();
      const terms = new Set();
      for (const entry of state.case_terms) {
        const normalizedTerm = entry && typeof entry.term === "string" ? entry.term.trim().toLocaleLowerCase() : "";
        if (!entry || typeof entry.term_id !== "string" || !entry.term_id || entry.term_id.length > 160 || termIds.has(entry.term_id) ||
            typeof entry.term !== "string" || !normalizedTerm || entry.term.length > 120 || terms.has(normalizedTerm) ||
            !["suggested", "active", "dismissed"].includes(entry.status) || !Array.isArray(entry.source_refs) ||
            !Array.isArray(entry.history) || entry.source_refs.some(ref => !ref || typeof ref.session_id !== "string" || !ref.session_id || ref.session_id.length > 120 ||
              typeof ref.transcript_id !== "string" || !ref.transcript_id || ref.transcript_id.length > 160 ||
              !(ref.segment_id === null || typeof ref.segment_id === "string") ||
              !(ref.transcript_revision === null || Number.isInteger(ref.transcript_revision)))) {
          throw new Error("case_state.json 含有無效或重複的案級專有詞彙；已停止讀寫。");
        }
        termIds.add(entry.term_id);
        terms.add(normalizedTerm);
      }
    }
    const ids = new Set();
    for (const task of state.case_tasks) {
      if (!task || typeof task.task_id !== "string" || !task.task_id || ids.has(task.task_id) ||
          !["open", "closed"].includes(task.status) || !Array.isArray(task.source_refs) ||
          task.task_id.length > 120 || !task.agent || typeof task.agent.title !== "string" || task.agent.title.length > 500 ||
          !task.pm || !Array.isArray(task.closure_reviews) || !Array.isArray(task.history) ||
          !(task.status_history === undefined || Array.isArray(task.status_history)) ||
          !(task.agent.closure_suggestions === undefined || (Array.isArray(task.agent.closure_suggestions) && task.agent.closure_suggestions.every(item => item && typeof item.suggestion_id === "string" && item.suggestion_id && typeof item.rationale === "string" && item.rationale.trim() && item.rationale.length <= 2000 && item.source_ref && typeof item.source_ref.session_id === "string" && typeof item.source_ref.transcript_id === "string" && typeof item.source_ref.quote === "string" && item.source_ref.quote.trim()))) ||
          !(task.pm.title_override === null || (typeof task.pm.title_override === "string" && task.pm.title_override.length <= 500)) ||
          !(task.pm.owner === null || (typeof task.pm.owner === "string" && task.pm.owner.length <= 120)) ||
          !(task.pm.due_date === null || isIsoDate(task.pm.due_date)) ||
          !(task.pm.closure_target === null || (typeof task.pm.closure_target === "string" && task.pm.closure_target.length <= 1000)) ||
          !Array.isArray(task.pm.completion_conditions) || task.pm.completion_conditions.some(condition => typeof condition !== "string" || condition.length > 1000) ||
          task.source_refs.some(ref => !ref || typeof ref.session_id !== "string" || !ref.session_id)) {
        throw new Error("case_state.json 含有無效或重複的 case_task；已停止讀寫。");
      }
      const taskStatusHistory = task.status_history || [];
      if (task.status === "closed" && taskStatusHistory.length === 0) throw new Error("已結案的案級待辦缺少 PM 狀態異動歷程；已停止讀寫。");
      let previousTaskStatus = null;
      for (const event of taskStatusHistory) {
        if (!event || !["open", "closed"].includes(event.from) || !["open", "closed"].includes(event.to) || event.from === event.to ||
            (previousTaskStatus === null && event.from !== "open") || (previousTaskStatus !== null && event.from !== previousTaskStatus) ||
            typeof event.actor !== "string" || !event.actor.trim() || event.actor.length > 120 ||
            typeof event.reason !== "string" || !event.reason.trim() || event.reason.length > 2000 ||
            typeof event.changed_at !== "string" || Number.isNaN(Date.parse(event.changed_at))) {
          throw new Error("case_state.json 案級待辦狀態歷程欄位或連續性無效；已停止讀寫。");
        }
        previousTaskStatus = event.to;
      }
      if (previousTaskStatus !== null && previousTaskStatus !== task.status) throw new Error("case_state.json 案級待辦最新狀態歷程與目前狀態不符；已停止讀寫。");
      ids.add(task.task_id);
    }
    if (state.case.status === "closed" && state.case_tasks.some(task => task.status === "open")) {
      throw new Error("已結案的輔導案不可包含未結案級待辦；請先完成所有待辦後再由 PM 結案。");
    }
    const closureReviews = state.case_tasks.flatMap(task => task.closure_reviews);
    const closureReviewIds = new Set();
    if (closureReviews.some(review => {
      if (!review || typeof review.review_id !== "string" || !review.review_id || closureReviewIds.has(review.review_id) || !["accepted", "corrected", "rejected"].includes(review.decision) || typeof review.suggestion_id !== "string" || !review.suggestion_id || typeof review.actor !== "string" || !review.actor.trim() || typeof review.reason !== "string" || !review.reason.trim() || typeof review.reviewed_at !== "string" || Number.isNaN(Date.parse(review.reviewed_at)) ||
          (review.decision === "corrected" && (typeof review.correction !== "string" || !review.correction.trim() || review.correction.length > 1000))) return true;
      closureReviewIds.add(review.review_id);
      return false;
    }) ||
        state.closure_review.reviewed_decision_count !== closureReviews.length) {
      throw new Error("case_state.json 結案複核事件或累計數無效；已停止讀寫。");
    }
    const supplementIds = new Set();
    const outputIds = new Set();
    for (const entry of state.case.progress.agent_outputs) {
      if (entry && entry.output_id === undefined) continue; // Preserve historical free-form Agent notes.
      if (!entry || typeof entry.output_id !== "string" || !entry.output_id || outputIds.has(entry.output_id) ||
          typeof entry.summary !== "string" || !entry.summary.trim() || entry.summary.length > 2000 ||
          !Array.isArray(entry.bullets) || entry.bullets.length > 20 || entry.bullets.some(bullet => typeof bullet !== "string" || !bullet.trim() || bullet.length > 1000) ||
          typeof entry.session_id !== "string" || !entry.session_id || typeof entry.segment_id !== "string" || !entry.segment_id ||
          typeof entry.transcript_id !== "string" || !entry.transcript_id || !Number.isInteger(entry.transcript_revision) || entry.transcript_revision < 1 ||
          typeof entry.generated_at !== "string" || Number.isNaN(Date.parse(entry.generated_at))) {
        throw new Error("case_state.json 含有無效或重複的 Agent 進度輸出；已停止讀寫。");
      }
      outputIds.add(entry.output_id);
    }
    for (const entry of state.case.progress.pm_supplements) {
      if (!entry || typeof entry.supplement_id !== "string" || !entry.supplement_id || entry.supplement_id.length > 120 ||
          supplementIds.has(entry.supplement_id) || typeof entry.text !== "string" || !entry.text.trim() || entry.text.length > 3000 ||
          typeof entry.actor !== "string" || !entry.actor.trim() || entry.actor.length > 120 ||
          typeof entry.created_at !== "string" || Number.isNaN(Date.parse(entry.created_at)) ||
          !(entry.session_id === null || (typeof entry.session_id === "string" && entry.session_id.length <= 120)) ||
          !(entry.source_reference === null || (typeof entry.source_reference === "string" && entry.source_reference.length <= 500))) {
        throw new Error("case_state.json 含有無效或重複的 PM 進度補充；已停止讀寫。");
      }
      supplementIds.add(entry.supplement_id);
    }
    return state;
  }

  function cloneJson(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function appendAgentOutput(state, output) {
    if (!state || !state.case || !state.case.progress || !Array.isArray(state.case.progress.agent_outputs) || !Array.isArray(state.audit_history)) {
      throw new Error("輔導案進度資料尚未載入，無法匯入 Agent 輸出。");
    }
    const outputs = state.case.progress.agent_outputs;
    if (outputs.some(entry => entry && entry.output_id === output.output_id)) return false;
    const prior = outputs
      .filter(entry => entry && entry.segment_id === output.segment_id && Number.isInteger(entry.transcript_revision))
      .sort((left, right) => right.transcript_revision - left.transcript_revision)[0];
    const entry = cloneJson({ ...output, supersedes_output_id: prior ? prior.output_id : null });
    outputs.push(entry);
    state.audit_history.push({
      action: "agent_case_progress_imported", output_id: entry.output_id,
      supersedes_output_id: entry.supersedes_output_id, session_id: entry.session_id,
      segment_id: entry.segment_id, transcript_revision: entry.transcript_revision,
      changed_at: entry.generated_at
    });
    assertCaseState(state, state.topic_slug);
    return true;
  }

  function appendCaseTermSources(state, terms, source) {
    if (!Array.isArray(state.case_terms)) state.case_terms = [];
    const normalized = value => String(value || "").trim().toLocaleLowerCase();
    let added = 0;
    for (const value of terms) {
      const term = String(value || "").trim().slice(0, 120);
      if (!term) continue;
      let entry = state.case_terms.find(item => normalized(item.term) === normalized(term));
      if (!entry) {
        entry = { term_id: `TERM-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, term, status: "suggested", source_refs: [], history: [] };
        state.case_terms.push(entry);
      }
      if (!entry.source_refs.some(ref => ref.session_id === source.session_id && ref.transcript_id === source.transcript_id)) {
        entry.source_refs.push(cloneJson(source));
        added++;
      }
      if (entry.status === "suggested" && new Set(entry.source_refs.map(ref => ref.session_id)).size >= 2) entry.status = "active";
    }
    return added;
  }

  function appendAgentClosureCandidates(state, update) {
    if (!state || !Array.isArray(state.case_tasks) || !update ||
        typeof update.session_id !== "string" || !update.session_id ||
        typeof update.segment_id !== "string" || !update.segment_id ||
        typeof update.transcript_id !== "string" || !update.transcript_id ||
        !Number.isInteger(update.transcript_revision) || update.transcript_revision < 1 ||
        !update.case_task_context || update.case_task_context.status !== "ready" ||
        update.case_task_context.topic_slug !== state.topic_slug || !Array.isArray(update.case_task_context.open_tasks) ||
        !Array.isArray(update.candidates)) {
      throw new Error("Agent 案級結案候選更新資料無效。");
    }
    const eligible = new Set(update.case_task_context.open_tasks.map(item => String(item.task_id)));
    let added = 0;
    for (const task of state.case_tasks) {
      task.agent.closure_suggestions = Array.isArray(task.agent.closure_suggestions) ? task.agent.closure_suggestions : [];
      for (const previous of task.agent.closure_suggestions) {
        if (previous.source_ref?.session_id === update.session_id && previous.source_ref?.segment_id === update.segment_id &&
            Number(previous.source_ref?.transcript_revision || 0) < update.transcript_revision &&
            !previous.superseded_by_transcript_revision &&
            !(task.closure_reviews || []).some(review => review.suggestion_id === previous.suggestion_id)) {
          previous.superseded_by_transcript_revision = update.transcript_revision;
          task.history.push({ action: "agent_closure_candidate_superseded", actor: "Agent", changed_at: update.generated_at, suggestion_id: previous.suggestion_id, superseded_by_transcript_revision: update.transcript_revision });
        }
      }
    }
    for (const candidate of update.candidates) {
      const task = state.case_tasks.find(item => item.task_id === String(candidate?.task_id));
      const ref = candidate?.source_ref;
      if (!task || !eligible.has(task.task_id) || typeof candidate.suggestion_id !== "string" || !candidate.suggestion_id ||
          typeof candidate.rationale !== "string" || !candidate.rationale.trim() || candidate.rationale.length > 2000 ||
          !ref || ref.session_id !== update.session_id || ref.segment_id !== update.segment_id ||
          ref.transcript_revision !== update.transcript_revision || typeof ref.transcript_id !== "string" || !ref.transcript_id ||
          !Number.isInteger(ref.case_state_revision) || ref.case_state_revision < 0 ||
          typeof ref.quote !== "string" || !ref.quote.trim()) {
        throw new Error("Agent 結案候選與未結案級待辦或來源 revision 不符。");
      }
      if (task.status !== "open") continue;
      task.agent.closure_suggestions = Array.isArray(task.agent.closure_suggestions) ? task.agent.closure_suggestions : [];
      if (task.agent.closure_suggestions.some(item => item.suggestion_id === candidate.suggestion_id)) continue;
      task.agent.closure_suggestions.push(cloneJson(candidate));
      task.history.push({ action: "agent_closure_candidate_added", actor: "Agent", changed_at: update.generated_at, suggestion_id: candidate.suggestion_id, source_ref: cloneJson(ref) });
      added++;
    }
    return added;
  }

  function appendCaseClosureReview(state, taskId, review) {
    if (!state || !Array.isArray(state.case_tasks) || !state.closure_review || !Array.isArray(state.audit_history)) {
      throw new Error("輔導案結案複核資料尚未載入。");
    }
    const task = state.case_tasks.find(item => item.task_id === taskId);
    if (!task || !task.agent || !Array.isArray(task.agent.closure_suggestions)) throw new Error("找不到對應的案級待辦或 Agent 結案候選。");
    if (task.status !== "open") throw new Error("只有未結案待辦可以複核 Agent 結案候選。");
    if (!review || typeof review.suggestion_id !== "string") throw new Error("結案複核缺少候選識別碼。");
    const candidate = task.agent.closure_suggestions.find(item => item && item.suggestion_id === review.suggestion_id);
    if (!candidate) throw new Error("Agent 結案候選已更新或不存在；請重新載入後複核。");
    if (candidate.superseded_by_transcript_revision) throw new Error("此結案候選已被較新的逐字稿分析取代；請複核最新版本。");
    if (!candidate.source_ref || !candidate.source_ref.session_id || !candidate.source_ref.transcript_id || !candidate.source_ref.quote) throw new Error("Agent 結案候選缺少可追溯逐字稿證據；不得結案。");
    if (!review || !["accepted", "corrected", "rejected"].includes(review.decision) ||
        typeof review.actor !== "string" || !review.actor.trim() || review.actor.length > 120 ||
        typeof review.reason !== "string" || !review.reason.trim() || review.reason.length > 2000 ||
        typeof review.reviewed_at !== "string" || Number.isNaN(Date.parse(review.reviewed_at)) ||
        (review.decision === "corrected" && (typeof review.correction !== "string" || !review.correction.trim() || review.correction.length > 1000))) {
      throw new Error("結案複核決策缺少有效的操作者、理由、時間或修訂內容。");
    }
    task.closure_reviews = Array.isArray(task.closure_reviews) ? task.closure_reviews : [];
    if (task.closure_reviews.some(item => item.suggestion_id === review.suggestion_id)) throw new Error("此 Agent 結案候選已複核，不可重複計數。");
    const entry = cloneJson({ ...review, review_id: review.review_id || `REVIEW-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, candidate_snapshot: candidate });
    task.closure_reviews.push(entry);
    if (review.decision !== "rejected") {
      if (task.status !== "open") throw new Error("只有未結案待辦可以由 Agent 結案候選進行 PM 複核。");
      const previous = task.status;
      task.status = "closed";
      task.status_history = Array.isArray(task.status_history) ? task.status_history : [];
      task.status_history.push({ from: previous, to: "closed", actor: entry.actor, changed_at: entry.reviewed_at, reason: review.decision === "corrected" ? review.correction : review.reason, closure_review_id: entry.review_id });
      task.history.push({ action: "pm_closed_from_agent_candidate", actor: entry.actor, changed_at: entry.reviewed_at, reason: entry.reason, closure_review_id: entry.review_id });
    }
    const decisions = state.case_tasks.flatMap(item => Array.isArray(item.closure_reviews) ? item.closure_reviews : []);
    state.closure_review.reviewed_decision_count = decisions.length;
    if (decisions.length >= 20 && !state.closure_review.alignment_prompted_at) state.closure_review.alignment_prompted_at = entry.reviewed_at;
    state.audit_history.push({ action: "case_closure_candidate_reviewed", task_id: task.task_id, suggestion_id: entry.suggestion_id, review_id: entry.review_id, decision: entry.decision, actor: entry.actor, changed_at: entry.reviewed_at });
    return entry;
  }

  function extractCaseTermCandidates(transcript) {
    const text = (transcript.segments || []).map(item => String(item.text || "")).join(" ");
    const counts = new Map();
    const add = value => { const term = value.trim(); if (term.length >= 2 && term.length <= 24) counts.set(term, (counts.get(term) || 0) + 1); };
    for (const match of text.matchAll(/[A-Z][A-Za-z0-9+#.-]{1,}|[A-Za-z]+(?:[-/][A-Za-z0-9]+)*\d[A-Za-z0-9-]*/g)) add(match[0]);
    const common = new Set(["這個", "那個", "我們", "你們", "他們", "可以", "需要", "目前", "如果", "所以", "因為", "就是", "然後", "還有", "但是", "已經", "進行", "確認", "問題", "部分", "內容", "資料", "時間", "會議", "輔導案"]);
    if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
      const wordSegmenter = new Intl.Segmenter("zh-TW", { granularity: "word" });
      for (const part of wordSegmenter.segment(text)) {
        if (part.isWordLike && /[\u3400-\u9fff]/.test(part.segment)) add(part.segment);
      }
    } else {
      for (const phrase of text.matchAll(/[\u3400-\u9fff]{2,10}/g)) {
        const run = phrase[0];
        for (let length = 2; length <= Math.min(6, run.length); length++) {
          for (let start = 0; start + length <= run.length; start++) add(run.slice(start, start + length));
        }
      }
    }
    return [...counts].filter(([term, count]) => count >= 2 && !common.has(term))
      .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0], "zh-TW"))
      .slice(0, 20).map(([term]) => term);
  }

  function isIsoDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
  }

  class CaseStateStore {
    constructor(options = {}) {
      this.storage = options.storage || (typeof localStorage !== "undefined" ? localStorage : null);
      this.queues = new Map();
      this.cache = new Map();
      this.diskRevision = new Map();
      this.onStatus = options.onStatus || (() => {});
    }

    appendAgentOutput(state, output) { return appendAgentOutput(state, output); }
    appendAgentClosureCandidates(state, update) { return appendAgentClosureCandidates(state, update); }
    appendCaseTermSources(state, terms, source) { return appendCaseTermSources(state, terms, source); }
    appendCaseClosureReview(state, taskId, review) { return appendCaseClosureReview(state, taskId, review); }
    extractCaseTermCandidates(transcript) { return extractCaseTermCandidates(transcript); }

    async ensureLoaded(topicSlug, rootHandle = null) {
      if (this.cache.has(topicSlug)) {
        const state = cloneJson(this.cache.get(topicSlug));
        const diskRevision = this.diskRevision.get(topicSlug) ?? 0;
        return { state, synced: !!rootHandle && state.revision === diskRevision, hasWorkspaceFile: diskRevision > 0 };
      }
      return this.load(topicSlug, rootHandle);
    }

    draftKey(topicSlug) { return `antigravity_case_state:${topicSlug}`; }

    async topicDirectory(rootHandle, topicSlug, create = false) {
      if (!rootHandle) return null;
      if (!/^[a-z0-9][a-z0-9_-]{0,79}$/.test(topicSlug)) throw new Error("輔導案識別碼格式無效。");
      const options = create ? { create: true } : {};
      const base = rootHandle.name === "Antigravity_Meetings"
        ? rootHandle
        : await rootHandle.getDirectoryHandle("Antigravity_Meetings", options);
      const topics = await base.getDirectoryHandle("topics", options);
      return topics.getDirectoryHandle(topicSlug, options);
    }

    async readDisk(rootHandle, topicSlug) {
      if (!rootHandle) return null;
      let topic;
      try { topic = await this.topicDirectory(rootHandle, topicSlug, false); }
      catch (error) { if (error && error.name === "NotFoundError") return null; throw error; }
      let handle;
      try { handle = await topic.getFileHandle("case_state.json", { create: false }); }
      catch (error) { if (error && error.name === "NotFoundError") return null; throw error; }
      const file = await handle.getFile();
      let parsed;
      try { parsed = JSON.parse(await file.text()); }
      catch { throw new Error("case_state.json JSON 損毀；原檔未修改。"); }
      return assertCaseState(parsed, topicSlug);
    }

    readDraft(topicSlug) {
      if (!this.storage) return null;
      const text = this.storage.getItem(this.draftKey(topicSlug));
      if (!text) return null;
      let draft;
      try { draft = JSON.parse(text); }
      catch { throw new Error("此瀏覽器的輔導案草稿 JSON 損毀；未清除草稿。"); }
      return assertCaseState(draft, topicSlug);
    }

    async load(topicSlug, rootHandle = null) {
      const disk = await this.readDisk(rootHandle, topicSlug);
      const draft = this.readDraft(topicSlug);
      const state = draft && (!disk || draft.revision > disk.revision)
        ? draft
        : (disk || draft || createEmptyCaseState(topicSlug));
      if (disk) this.diskRevision.set(topicSlug, disk.revision);
      else this.diskRevision.set(topicSlug, 0);
      this.cache.set(topicSlug, cloneJson(state));
      const synced = !!disk && (!draft || draft.revision <= disk.revision);
      this.onStatus(topicSlug, synced ? "synced" : (draft ? "draft" : "new"));
      return { state: cloneJson(state), synced, hasWorkspaceFile: !!disk };
    }

    transact(topicSlug, rootHandle, mutator) {
      if (!this.queues.has(topicSlug)) this.queues.set(topicSlug, Promise.resolve());
      const task = this.queues.get(topicSlug).catch(() => {}).then(async () => {
        const cached = this.cache.get(topicSlug) || createEmptyCaseState(topicSlug);
        const disk = await this.readDisk(rootHandle, topicSlug);
        const observedDiskRevision = disk ? disk.revision : 0;
        const expectedDiskRevision = this.diskRevision.has(topicSlug) ? this.diskRevision.get(topicSlug) : cached.revision;
        if (observedDiskRevision !== expectedDiskRevision) {
          throw new Error("工作區 case_state.json 已由其他編輯端更新；為避免覆寫，請重新載入輔導案後再操作。");
        }

        const next = cloneJson(cached);
        await mutator(next);
        next.revision = Math.max(observedDiskRevision, cached.revision) + 1;
        next.updated_at = new Date().toISOString();
        assertCaseState(next, topicSlug);

        let synced = false;
        if (rootHandle) {
          try {
            const topic = await this.topicDirectory(rootHandle, topicSlug, true);
            const handle = await topic.getFileHandle("case_state.json", { create: true });
            const writable = await handle.createWritable();
            await writable.write(JSON.stringify(next, null, 2));
            await writable.close();
            synced = true;
          } catch (error) {
            next.revision = Math.max(observedDiskRevision, cached.revision) + 1;
            next.updated_at = new Date().toISOString();
            this.saveDraft(next);
            this.cache.set(topicSlug, cloneJson(next));
            this.onStatus(topicSlug, "draft");
            return { state: cloneJson(next), synced: false, warning: error.message || String(error) };
          }
        } else {
          this.saveDraft(next);
        }

        this.cache.set(topicSlug, cloneJson(next));
        if (synced) {
          this.diskRevision.set(topicSlug, next.revision);
          if (this.storage) this.storage.removeItem(this.draftKey(topicSlug));
          this.onStatus(topicSlug, "synced");
        } else {
          this.diskRevision.set(topicSlug, observedDiskRevision);
          this.onStatus(topicSlug, "draft");
        }
        return { state: cloneJson(next), synced };
      });
      this.queues.set(topicSlug, task.then(() => undefined, () => undefined));
      return task;
    }

    saveDraft(state) {
      if (!this.storage) throw new Error("localStorage 不可用，無法保存未同步草稿。");
      this.storage.setItem(this.draftKey(state.topic_slug), JSON.stringify(state));
    }
  }

  return { CaseStateStore, createEmptyCaseState, assertCaseState, appendAgentOutput, appendAgentClosureCandidates, appendCaseTermSources, appendCaseClosureReview, extractCaseTermCandidates };
});
