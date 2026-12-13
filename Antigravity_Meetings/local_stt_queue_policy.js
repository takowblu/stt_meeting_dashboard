(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.LocalSttQueuePolicy = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const MAX_ATTEMPTS = 3;

  function failAttempt(job, error) {
    if (!job || typeof job !== "object") throw new Error("本機 STT 佇列項目無效。");
    const message = error && typeof error === "object" ? error.message : error;
    const retryable = error?.retryable !== false;
    job.last_error = String(message || "本機辨識未完成。");
    job.status = !retryable || Number(job.attempts || 0) >= MAX_ATTEMPTS ? "failed_pm" : "queued";
    return job.status;
  }

  function beginAttempt(job) {
    if (!job || job.status !== "queued") return false;
    const attempts = Number(job.attempts || 0);
    if (!Number.isInteger(attempts) || attempts < 0 || attempts >= MAX_ATTEMPTS) {
      job.attempts = Math.min(MAX_ATTEMPTS, Math.max(0, Number.isFinite(attempts) ? attempts : 0));
      job.status = "failed_pm";
      if (!job.last_error) job.last_error = "已達本機辨識最多三次嘗試，請 PM 檢查。";
      return false;
    }
    job.attempts = attempts + 1;
    job.status = "processing";
    job.started_at = new Date().toISOString();
    return true;
  }

  function recoverInterruptedJobs(queueState) {
    for (const job of Object.values(queueState?.segments || {})) {
      if (job.status === "processing") failAttempt(job, "瀏覽器或本機 STT 已停止，這次辨識未完成。");
      else if (job.status === "queued" && Number(job.attempts || 0) >= MAX_ATTEMPTS) {
        job.status = "failed_pm";
        if (!job.last_error) job.last_error = "已達本機辨識最多三次嘗試，請 PM 檢查。";
      }
    }
    return queueState;
  }

  return { MAX_ATTEMPTS, beginAttempt, failAttempt, recoverInterruptedJobs };
});
