(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.LocalSttSessionStateRegistry = api.LocalSttSessionStateRegistry;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function assertTarget(target) {
    if (!target || typeof target.topicSlug !== "string" || !target.topicSlug ||
        typeof target.sessionId !== "string" || !target.sessionId) {
      throw new Error("本機 STT 狀態必須指定主題與場次。");
    }
  }

  class LocalSttSessionStateRegistry {
    constructor() {
      this.sessions = new Map();
      this.rootIds = new WeakMap();
      this.nextRootId = 1;
    }

    key(target) {
      assertTarget(target);
      let rootId = "workspace-default";
      if (target.rootHandle && (typeof target.rootHandle === "object" || typeof target.rootHandle === "function")) {
        if (!this.rootIds.has(target.rootHandle)) this.rootIds.set(target.rootHandle, `workspace-${this.nextRootId++}`);
        rootId = this.rootIds.get(target.rootHandle);
      }
      return JSON.stringify([rootId, target.topicSlug, target.sessionId]);
    }

    get(target) {
      const key = this.key(target);
      if (!this.sessions.has(key)) {
        this.sessions.set(key, { queue: { schema_version: 1, segments: {} }, transcripts: [] });
      }
      return this.sessions.get(key);
    }

    setQueue(target, queue) { this.get(target).queue = queue; return queue; }
    setTranscripts(target, transcripts) { this.get(target).transcripts = transcripts; return transcripts; }
  }

  return { LocalSttSessionStateRegistry };
});
