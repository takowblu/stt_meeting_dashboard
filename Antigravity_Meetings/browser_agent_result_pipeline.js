(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.BrowserAgentResultPipeline = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const AUDIO_EXTENSIONS = ["webm", "wav", "mp3", "m4a", "ogg"];
  const HASH_RE = /^[0-9a-f]{64}$/;
  const OWNER = "browser_agent_result_pipeline";
  const JOURNAL_NAME = ".browser_agent_result_commit.json";

  function fail(message) { throw new Error(message); }
  function isObject(value) { return value !== null && typeof value === "object" && !Array.isArray(value); }
  function assertObject(value, label) { if (!isObject(value)) fail(`${label} 必須是 JSON 物件。`); return value; }
  function assertPathPart(value, label) {
    if (typeof value !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,119}$/.test(value)) {
      fail(`${label} 必須是安全的單一路徑名稱。`);
    }
    return value;
  }
  function jsonClone(value) { return JSON.parse(JSON.stringify(value)); }
  function encodeJson(value) { return JSON.stringify(value, null, 2) + "\n"; }
  function hasNotFound(error) { return error && error.name === "NotFoundError"; }

  async function readJson(directory, name, optional = false) {
    let handle;
    try { handle = await directory.getFileHandle(name, { create: false }); }
    catch (error) {
      if (optional && hasNotFound(error)) return null;
      throw error;
    }
    const file = await handle.getFile();
    try {
      const value = JSON.parse(await file.text());
      if (value === null) throw new Error("JSON 根值不可為 null");
      return value;
    }
    catch (error) { throw new Error(`${name} JSON 無法解析：${error.message || error}`); }
  }

  async function writeJson(directory, name, value, overwrite) {
    const content = encodeJson(value);
    if (!overwrite) {
      try {
        await directory.getFileHandle(name, { create: false });
        fail(`拒絕覆寫既有檔案：${name}`);
      } catch (error) {
        if (!hasNotFound(error)) throw error;
      }
    }
    const handle = await directory.getFileHandle(name, { create: !overwrite });
    const writable = await handle.createWritable({ keepExistingData: false });
    try {
      await writable.write(content);
      await writable.close();
    } catch (error) {
      try { await writable.abort(); } catch (_) { /* Preserve the write failure. */ }
      throw error;
    }
    return content;
  }

  async function getOptionalDirectory(parent, name) {
    try { return await parent.getDirectoryHandle(name, { create: false }); }
    catch (error) { if (hasNotFound(error)) return null; throw error; }
  }

  async function getOptionalFileHandle(parent, name) {
    try { return await parent.getFileHandle(name, { create: false }); }
    catch (error) { if (hasNotFound(error)) return null; throw error; }
  }

  async function getSessionDirectory(rootHandle, topicSlug, sessionId) {
    if (!rootHandle || rootHandle.kind !== "directory" || typeof rootHandle.getDirectoryHandle !== "function") {
      fail("尚未授權可讀寫的工作區目錄。請先選取工作區並確認 Chrome 目錄權限。");
    }
    const base = rootHandle.name === "Antigravity_Meetings"
      ? rootHandle
      : await rootHandle.getDirectoryHandle("Antigravity_Meetings", { create: false });
    const topics = await base.getDirectoryHandle("topics", { create: false });
    const topic = await topics.getDirectoryHandle(topicSlug, { create: false });
    const sessions = await topic.getDirectoryHandle("sessions", { create: false });
    return sessions.getDirectoryHandle(sessionId, { create: false });
  }

  async function listFiles(directory) {
    if (!directory) return [];
    const entries = [];
    if (typeof directory.entries !== "function") fail("Chrome 目錄存取不支援 entries()，無法安全列出音檔。");
    for await (const [name, handle] of directory.entries()) {
      if (handle && handle.kind === "file") entries.push({ name, handle });
    }
    return entries;
  }

  async function sha256(file) {
    if (!globalThis.crypto || !globalThis.crypto.subtle || !file || typeof file.arrayBuffer !== "function") {
      fail("目前瀏覽器無法使用 Web Crypto 計算音檔 SHA-256。");
    }
    const digest = await globalThis.crypto.subtle.digest("SHA-256", await file.arrayBuffer());
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  }

  async function findAudio(session, state, segmentId) {
    const audio = await session.getDirectoryHandle("audio", { create: false });
    const inbox = await getOptionalDirectory(audio, "inbox");
    const processed = await getOptionalDirectory(audio, "processed");
    const knownRecords = (state.processed_files || []).filter(record => record.segment_id === segmentId);
    const knownName = knownRecords.length ? knownRecords[knownRecords.length - 1].file_name : null;
    const matches = [];
    for (const [location, directory] of [["inbox", inbox], ["processed", processed]]) {
      if (!directory) continue;
      for (const entry of await listFiles(directory)) {
        const dot = entry.name.lastIndexOf(".");
        if (dot <= 0 || entry.name.slice(0, dot) !== segmentId || !AUDIO_EXTENSIONS.includes(entry.name.slice(dot + 1).toLowerCase())) continue;
        if (knownName && entry.name !== knownName) continue;
        matches.push({ ...entry, location, directory });
      }
    }
    if (matches.length !== 1) {
      fail(matches.length === 0
        ? `找不到分段 ${segmentId} 對應的 inbox/processed 音檔。`
        : `分段 ${segmentId} 有多份可能的音檔；請先人工檢查，避免錯配。`);
    }
    return matches[0];
  }

  async function readSourceAudio(session, audioFileName, segmentId, processedRecord) {
    const sidecarName = `${audioFileName}.source.json`;
    const audioRoot = await session.getDirectoryHandle("audio", { create: false });
    const sidecarFiles = [];
    for (const directoryName of ["inbox", "processed"]) {
      const directory = await getOptionalDirectory(audioRoot, directoryName);
      const handle = directory ? await getOptionalFileHandle(directory, sidecarName) : null;
      if (handle) sidecarFiles.push({ handle, directoryName });
    }
    let sidecarSha256 = null;
    if (sidecarFiles.length > 1) {
      const hashes = await Promise.all(sidecarFiles.map(async item => sha256(await item.handle.getFile())));
      if (hashes[0] !== hashes[1]) fail(`inbox/processed 的來源 sidecar 不同：${sidecarName}`);
      sidecarSha256 = hashes[0];
    } else if (sidecarFiles.length === 1) {
      sidecarSha256 = await sha256(await sidecarFiles[0].handle.getFile());
    }
    let raw = null;
    if (sidecarFiles.length) {
      const file = await sidecarFiles[0].handle.getFile();
      try { raw = JSON.parse(await file.text()); }
      catch (error) { throw new Error(`${sidecarName} JSON 無法解析：${error.message || error}`); }
      if (raw === null) fail(`${sidecarName} JSON 根值不可為 null。`);
    }
    const recordHasSource = !!processedRecord && typeof processedRecord.source_sha256 === "string";
    if (raw === null) {
      if (recordHasSource) fail(`狀態記錄含來源錄音，但缺少 sidecar：${sidecarName}`);
      return { sourceAudio: null, sourceSidecarSha256: null };
    }
    assertObject(raw, sidecarName);
    const start = raw.source_start_ms;
    const end = raw.source_end_ms;
    const duration = raw.source_duration_ms;
    if (raw.schema_version !== 1 || raw.segment_id !== segmentId || raw.file_name !== audioFileName ||
        typeof raw.source_file_name !== "string" || !raw.source_file_name.trim() ||
        typeof raw.source_sha256 !== "string" || !HASH_RE.test(raw.source_sha256) ||
        !Number.isSafeInteger(start) || start < 0 || !Number.isSafeInteger(end) || end <= start ||
        !Number.isSafeInteger(duration) || duration < end) {
      fail(`來源 sidecar 欄位、時間或識別無效：${sidecarName}`);
    }
    if (recordHasSource && (
      processedRecord.source_sha256 !== raw.source_sha256 ||
      processedRecord.source_file_name !== raw.source_file_name ||
      processedRecord.source_start_ms !== start || processedRecord.source_end_ms !== end ||
      (processedRecord.source_duration_ms !== undefined && processedRecord.source_duration_ms !== duration)
    )) fail(`來源 sidecar 與 session_state.json 處理記錄不符：${sidecarName}`);
    const sourceAudio = {
      schema_version: 1, segment_id: segmentId, file_name: audioFileName,
      source_file_name: raw.source_file_name, source_sha256: raw.source_sha256,
      source_start_ms: start, source_end_ms: end, source_duration_ms: duration
    };
    return { sourceAudio, sourceSidecarSha256: sidecarSha256 };
  }

  async function latestHandoff(session, segmentId) {
    const directory = await session.getDirectoryHandle("transcript_handoff", { create: false });
    const matches = [];
    for (const entry of await listFiles(directory)) {
      const match = entry.name.match(new RegExp(`^${segmentId}\\.r([1-9][0-9]*)\\.json$`));
      if (match) {
        const revision = Number(match[1]);
        if (!Number.isSafeInteger(revision)) fail(`transcript handoff revision 超出安全範圍：${entry.name}`);
        matches.push({ name: entry.name, revision });
      }
    }
    matches.sort((a, b) => b.revision - a.revision);
    if (!matches.length) fail(`找不到分段 ${segmentId} 的 transcript_handoff revision。`);
    if (matches.length > 1 && matches[0].revision === matches[1].revision) fail(`分段 ${segmentId} 有重複 transcript handoff revision。`);
    const handoff = await readJson(directory, matches[0].name);
    if (handoff.transcript_revision !== matches[0].revision) fail(`transcript handoff 檔名與 revision 欄位不符：${matches[0].name}`);
    return { directory, handoff, revision: matches[0].revision };
  }

  function validateWorkerState(value, topicSlug, sessionId) {
    assertObject(value, "session_state.json");
    if (value.topic_slug !== topicSlug || value.session_id !== sessionId ||
        typeof value.topic_slug !== "string" || typeof value.session_id !== "string") {
      fail("session_state.json 的 topic_slug/session_id 與目前場次不符；拒絕寫入。");
    }
    if (value.schema_version !== 1 && value.schema_version !== 2) fail("session_state.json schema_version 不支援。");
    if (!Number.isSafeInteger(value.version) || value.version < 1) fail("session_state.json version 無效。");
    if (!Array.isArray(value.processed_files)) fail("session_state.json processed_files 必須是陣列。");
    for (const record of value.processed_files) {
      assertObject(record, "processed_files 記錄");
      if ((record.file_name !== undefined && typeof record.file_name !== "string") ||
          (record.segment_id !== undefined && typeof record.segment_id !== "string") ||
          (!record.file_name && !record.segment_id)) {
        fail("processed_files 記錄的檔名或分段識別無效。");
      }
    }
    for (const field of ["analysis_revisions", "superseded_agent_candidate_ids", "pending_items"]) {
      if (value[field] !== undefined && !Array.isArray(value[field])) fail(`session_state.json ${field} 必須是陣列。`);
    }
    return value;
  }

  async function initializeSessionState(options) {
    assertObject(options, "session initialization options");
    const topicSlug = assertPathPart(options.topicSlug, "topicSlug");
    const sessionId = assertPathPart(options.sessionId, "sessionId");
    if (typeof options.title !== "string" || !options.title.trim()) fail("新場次需要有效的 title。");
    const createdAt = options.createdAt === undefined ? new Date().toISOString() : options.createdAt;
    if (typeof createdAt !== "string" || !Number.isFinite(Date.parse(createdAt))) fail("新場次 createdAt 無效。");

    return withSessionLock(topicSlug, sessionId, async () => {
      const session = await getSessionDirectory(options.rootHandle, topicSlug, sessionId);
      const existing = await readJson(session, "session_state.json", true);
      if (existing !== null) {
        return { created: false, state: validateWorkerState(existing, topicSlug, sessionId) };
      }

      const state = {
        schema_version: 2,
        session_id: sessionId,
        topic_slug: topicSlug,
        title: options.title,
        created_at: createdAt,
        version: 1,
        processed_files: []
      };
      try {
        await writeJson(session, "session_state.json", state, false);
        const persisted = validateWorkerState(await readJson(session, "session_state.json"), topicSlug, sessionId);
        if (JSON.stringify(persisted) !== JSON.stringify(state)) fail("新場次 session_state.json 寫入後驗證不符。");
        return { created: true, state: persisted };
      } catch (error) {
        try {
          const handle = await getOptionalFileHandle(session, "session_state.json");
          if (handle) {
            const file = await handle.getFile();
            const text = await file.text();
            if (text === encodeJson(state) || file.size === 0) await session.removeEntry("session_state.json");
          }
        } catch (_) { /* Keep any state that cannot be proven to be this failed initial write. */ }
        throw error;
      }
    });
  }

  async function rollbackSessionInitialization(options) {
    assertObject(options, "session rollback options");
    const topicSlug = assertPathPart(options.topicSlug, "topicSlug");
    const sessionId = assertPathPart(options.sessionId, "sessionId");
    const expectedState = validateWorkerState(options.expectedState, topicSlug, sessionId);
    if (expectedState.schema_version !== 2 || expectedState.version !== 1 || expectedState.processed_files.length !== 0 ||
        typeof expectedState.title !== "string" || !expectedState.title.trim() ||
        typeof expectedState.created_at !== "string" || !Number.isFinite(Date.parse(expectedState.created_at))) {
      fail("只允許回復尚未處理任何音檔的新場次初始狀態。");
    }

    return withSessionLock(topicSlug, sessionId, async () => {
      const session = await getSessionDirectory(options.rootHandle, topicSlug, sessionId);
      const current = await readJson(session, "session_state.json", true);
      if (current === null) return { removed: false, reason: "missing" };
      if (JSON.stringify(current) !== JSON.stringify(expectedState)) {
        return { removed: false, reason: "changed" };
      }
      await session.removeEntry("session_state.json");
      return { removed: true };
    });
  }

  function validatePmState(value, topicSlug, sessionId) {
    assertObject(value, "pm_state.json");
    if (value.topic_slug !== topicSlug || value.session_id !== sessionId ||
        typeof value.topic_slug !== "string" || typeof value.session_id !== "string" ||
        value.schema_version !== 1 || !Number.isSafeInteger(value.revision) || value.revision < 0) {
      fail("pm_state.json 的 schema、識別或 revision 無效；拒絕提交 Agent 結果。");
    }
    if (value.status !== undefined && !["active", "archived"].includes(value.status)) fail("pm_state.json status 無效。");
    for (const field of ["pending_items", "confirmed_items", "speakers"]) {
      if (!Array.isArray(value[field])) fail(`pm_state.json ${field} 必須是陣列。`);
    }
    for (const field of ["formal_risks", "escalations", "pm_audit_history"]) {
      if (value[field] !== undefined && !Array.isArray(value[field])) fail(`pm_state.json ${field} 必須是陣列。`);
    }
    if (value.locked_speakers !== undefined &&
        (!value.locked_speakers || typeof value.locked_speakers !== "object" || Array.isArray(value.locked_speakers))) {
      fail("pm_state.json locked_speakers 必須是物件。");
    }
    return value;
  }

  async function readEffectivePmState(session, workerState, topicSlug, sessionId) {
    const pmState = await readJson(session, "pm_state.json", true);
    if (pmState) return validatePmState(pmState, topicSlug, sessionId);
    if (workerState.schema_version >= 2) fail("session_state.json schema v2 需要配對 pm_state.json；拒絕匯入。");
    return {
      schema_version: 1, revision: 0, topic_slug: topicSlug, session_id: sessionId,
      status: workerState.status || "active", archived_at: workerState.archived_at || null,
      pending_items: Array.isArray(workerState.pending_items) ? workerState.pending_items : [],
      confirmed_items: Array.isArray(workerState.confirmed_items) ? workerState.confirmed_items : [],
      speakers: [], locked_speakers: workerState.pm_locked_speakers || {},
      formal_risks: [], escalations: [], pm_audit_history: []
    };
  }

  function buildStateCommit(state, snapshot, snapshotName, snapshotSha256, audio, sourceAudio, timestamp) {
    const next = jsonClone(state);
    next.analysis_revisions = Array.isArray(next.analysis_revisions) ? next.analysis_revisions : [];
    next.superseded_agent_candidate_ids = Array.isArray(next.superseded_agent_candidate_ids) ? next.superseded_agent_candidate_ids : [];
    next.pending_items = Array.isArray(next.pending_items) ? next.pending_items : [];
    const revision = snapshot.transcript_revision;
    if (next.analysis_revisions.some(item => item.segment_id === snapshot.segment_id && item.transcript_revision === revision)) {
      fail(`Agent 結果已匯入：${snapshot.segment_id} transcript r${revision}。`);
    }
    const priorRevisions = next.analysis_revisions.filter(item => item.segment_id === snapshot.segment_id);
    if (priorRevisions.some(item => !Number.isSafeInteger(item.transcript_revision))) fail("既有 analysis_revisions 含無效 revision，拒絕繼續。");
    const priorMax = priorRevisions.reduce((max, item) => Math.max(max, item.transcript_revision), 0);
    if (priorMax >= revision) fail(`Agent 結果 revision r${revision} 已過期；已發布分析最高為 r${priorMax}。`);

    const oldPending = next.pending_items.filter(item =>
      item && item.source_segment_id === snapshot.segment_id && item.analysis_source === "agent_session_result" &&
      !next.superseded_agent_candidate_ids.includes(item.id));
    const oldIds = oldPending.map(item => item.id).filter(id => typeof id === "string" && id.length > 0);
    next.superseded_agent_candidate_ids = [...new Set([...next.superseded_agent_candidate_ids, ...oldIds])];

    for (const action of snapshot.extracted_actions) {
      const id = `AI-${snapshot.segment_id}-r${revision}-${action.id_hint}`;
      if (next.pending_items.some(item => item && item.id === id)) fail(`Agent 候選 ID 已存在：${id}`);
      next.pending_items.push({
        id, title: action.title, owner: action.owner || "未定", due: action.due || "未定",
        status: "pending", issue_reasons: Array.isArray(action.issue_reasons) ? action.issue_reasons : [],
        prompt: action.prompt, source_segment_id: snapshot.segment_id,
        source_transcript_id: action.source_transcript_id, source_time: action.source_time,
        source_speaker_id: action.source_speaker_id, source_quote: action.source_quote,
        analysis_source: "agent_session_result", analysis_revision: revision
      });
    }

    if (!next.processed_files.some(record => record.file_name === audio.name && record.file_sha256 === snapshot.audio_sha256)) {
      const record = {
        file_name: audio.name, file_sha256: snapshot.audio_sha256, snapshot_sha256: snapshotSha256,
        processed_at: timestamp, segment_id: snapshot.segment_id, analysis_source: "agent_session_result"
      };
      if (sourceAudio) {
        record.source_file_name = sourceAudio.source_file_name;
        record.source_sha256 = sourceAudio.source_sha256;
        record.source_start_ms = sourceAudio.source_start_ms;
        record.source_end_ms = sourceAudio.source_end_ms;
        record.source_duration_ms = sourceAudio.source_duration_ms;
      }
      next.processed_files.push(record);
    }
    next.analysis_revisions.push({
      segment_id: snapshot.segment_id, transcript_id: snapshot.transcript_id,
      transcript_revision: revision, snapshot_file: `segments/${snapshotName}`,
      snapshot_sha256: snapshotSha256, superseded_candidate_ids: oldIds, processed_at: timestamp
    });
    next.version += 1;
    return next;
  }

  async function writeImmutableJson(directory, name, value, expectedHash) {
    const existingHandle = await getOptionalFileHandle(directory, name);
    if (existingHandle) {
      const existingFile = await existingHandle.getFile();
      const existingHash = await sha256(existingFile);
      if (existingHash !== expectedHash) fail(`不可變 snapshot 已存在但內容不同：${name}`);
      return;
    }
    const content = encodeJson(value);
    const actualHash = await sha256(new Blob([content], { type: "application/json" }));
    if (actualHash !== expectedHash) fail(`snapshot ${name} 雜湊與 journal 不符。`);
    await writeJson(directory, name, value, false);
  }

  async function getJournal(session) { return readJson(session, JOURNAL_NAME, true); }

  function assertJournal(journal, topicSlug, sessionId) {
    assertObject(journal, JOURNAL_NAME);
    if (journal.schema_version !== 1 || journal.owner !== OWNER || journal.topic_slug !== topicSlug ||
        journal.session_id !== sessionId || !HASH_RE.test(journal.snapshot_sha256) ||
        !HASH_RE.test(journal.base_state_sha256) ||
        !Number.isSafeInteger(journal.base_version) || !Number.isSafeInteger(journal.next_version) ||
        journal.next_version !== journal.base_version + 1 ||
        !["prepared", "snapshot_written", "state_committed", "dashboard_published", "archive_in_progress", "archived"].includes(journal.stage)) {
      fail(`${JOURNAL_NAME} 身分或內容無效；保留 journal 供人工檢查。`);
    }
    assertObject(journal.snapshot, "commit journal snapshot");
    assertObject(journal.worker_state_next, "commit journal worker state");
    assertPathPart(journal.snapshot.segment_id, "journal snapshot segment_id");
    if (!Number.isSafeInteger(journal.snapshot.transcript_revision) || journal.snapshot.transcript_revision < 1 ||
        journal.journal_id !== `${journal.snapshot.segment_id}:r${journal.snapshot.transcript_revision}` ||
        typeof journal.audio_file_name !== "string" ||
        !new RegExp(`^${journal.snapshot.segment_id}\\.(?:${AUDIO_EXTENSIONS.join("|")})$`, "i").test(journal.audio_file_name) ||
        !HASH_RE.test(journal.audio_sha256) ||
        !["inbox", "processed"].includes(journal.audio_location) ||
        (journal.source_sidecar_sha256 !== null && !HASH_RE.test(journal.source_sidecar_sha256)) ||
        journal.snapshot.audio_sha256 !== journal.audio_sha256 ||
        journal.worker_state_next.session_id !== sessionId || journal.worker_state_next.topic_slug !== topicSlug ||
        journal.worker_state_next.version !== journal.next_version) {
      fail(`${JOURNAL_NAME} 音檔或預計狀態欄位無效；保留 journal 供人工檢查。`);
    }
  }

  async function verifyJournalSources(session, journal) {
    const segmentId = assertPathPart(journal.snapshot.segment_id, "journal snapshot segment_id");
    if (journal.snapshot.audio_file !== `audio/processed/${journal.audio_file_name}` ||
        journal.snapshot.audio_sha256 !== journal.audio_sha256) {
      fail("journal snapshot 與來源音檔識別不符；拒絕恢復。");
    }
    const audioRoot = await session.getDirectoryHandle("audio", { create: false });
    const inbox = await getOptionalDirectory(audioRoot, "inbox");
    const processed = await getOptionalDirectory(audioRoot, "processed");
    const audioCopies = [];
    for (const directory of [inbox, processed]) {
      const handle = directory ? await getOptionalFileHandle(directory, journal.audio_file_name) : null;
      if (handle) audioCopies.push(handle);
    }
    if (!audioCopies.length) fail(`恢復前找不到 ${journal.audio_file_name}；保留 journal。`);
    for (const handle of audioCopies) {
      if (await sha256(await handle.getFile()) !== journal.audio_sha256) {
        fail("恢復前音檔 SHA-256 已變更；拒絕發布舊 Agent 結果。");
      }
    }

    const sourceManifest = await readSourceAudio(session, journal.audio_file_name, segmentId, null);
    if (sourceManifest.sourceSidecarSha256 !== journal.source_sidecar_sha256) {
      fail("恢復前來源 sidecar SHA-256 已變更或遺失；拒絕發布舊 Agent 結果。");
    }
    const { handoff, revision } = await latestHandoff(session, segmentId);
    if (revision !== journal.snapshot.transcript_revision ||
        handoff.transcript_id !== journal.snapshot.transcript_id || handoff.audio_sha256 !== journal.audio_sha256) {
      fail("恢復前最新 transcript handoff 已更新或與音檔不符；journal 保留，須重新分析最新 revision。");
    }
    const validator = globalThis.AgentResultValidation;
    if (!validator || typeof validator.validateAgentResult !== "function") fail("Agent result validation 模組未載入；無法安全恢復 journal。");
    validator.validateAgentResult({
      result: {
        schema_version: 1, adapter: "agent-session-result", segment_id: segmentId,
        audio_sha256: journal.audio_sha256, source_audio: sourceManifest.sourceAudio,
        transcript_id: journal.snapshot.transcript_id, transcript_revision: journal.snapshot.transcript_revision,
        transcripts: journal.snapshot.transcripts, stage_summary: journal.snapshot.stage_summary,
        case_progress: journal.snapshot.case_progress, extracted_actions: journal.snapshot.extracted_actions,
        case_task_closure_candidates: journal.snapshot.case_task_closure_candidates || []
      },
      segmentId, sessionId: journal.session_id, topicSlug: journal.topic_slug,
      audioSha256: journal.audio_sha256, sourceAudio: sourceManifest.sourceAudio, handoff
    });
  }

  async function recoverJournal(session, segments, topicSlug, sessionId) {
    const journal = await getJournal(session);
    if (!journal) return null;
    assertJournal(journal, topicSlug, sessionId);
    const snapshotName = journal.snapshot_name;
    if (typeof snapshotName !== "string" || snapshotName !== `${journal.snapshot.segment_id}.r${journal.snapshot.transcript_revision}.json`) {
      fail("commit journal snapshot 檔名不符；保留 journal 供人工檢查。");
    }
    await verifyJournalSources(session, journal);
    await writeImmutableJson(segments, snapshotName, journal.snapshot, journal.snapshot_sha256);
    if (journal.stage === "prepared") {
      journal.stage = "snapshot_written";
      await writeJson(session, JOURNAL_NAME, journal, true);
    }

    const current = validateWorkerState(await readJson(session, "session_state.json"), topicSlug, sessionId);
    if (current.version === journal.base_version) {
      const currentHash = await sha256(new Blob([encodeJson(current)], { type: "application/json" }));
      if (currentHash !== journal.base_state_sha256) fail("session_state.json 內容在提交期間變更；journal 保留，停止覆寫。");
      if (journal.worker_state_next.version !== journal.next_version) fail("commit journal 預計 state version 不符。");
      await writeJson(session, "session_state.json", journal.worker_state_next, true);
    } else if (current.version === journal.next_version) {
      const committed = (current.analysis_revisions || []).some(item =>
        item.segment_id === journal.snapshot.segment_id && item.transcript_id === journal.snapshot.transcript_id &&
        item.transcript_revision === journal.snapshot.transcript_revision && item.snapshot_sha256 === journal.snapshot_sha256);
      if (!committed) fail("session_state.json version 已變更但找不到相符提交；保留 journal 並停止。");
    } else {
      fail(`session_state.json version 已由 ${journal.base_version} 變為 ${current.version}；無法安全套用 journal。`);
    }
    if (["prepared", "snapshot_written"].includes(journal.stage)) {
      journal.stage = "state_committed";
      await writeJson(session, JOURNAL_NAME, journal, true);
    }
    return journal;
  }

  async function archiveVerifiedFile(session, fileName, expectedHash) {
    const audio = await session.getDirectoryHandle("audio", { create: false });
    const inbox = await getOptionalDirectory(audio, "inbox");
    const processed = await audio.getDirectoryHandle("processed", { create: true });
    const sourceHandle = inbox ? await getOptionalFileHandle(inbox, fileName) : null;
    const destinationHandle = await getOptionalFileHandle(processed, fileName);
    if (sourceHandle) {
      const sourceHash = await sha256(await sourceHandle.getFile());
      if (sourceHash !== expectedHash) fail(`inbox ${fileName} 雜湊與已提交 journal 不符；保留來源檔。`);
    }
    if (destinationHandle) {
      const destinationHash = await sha256(await destinationHandle.getFile());
      if (destinationHash !== expectedHash) fail(`processed/${fileName} 已存在但雜湊不同；拒絕覆寫。`);
    } else {
      if (!sourceHandle) fail(`inbox/processed 均找不到 ${fileName}；journal 保留待人工檢查。`);
      const file = await sourceHandle.getFile();
      const target = await processed.getFileHandle(fileName, { create: true });
      const writable = await target.createWritable({ keepExistingData: false });
      try {
        await writable.write(file);
        await writable.close();
      } catch (error) {
        try { await writable.abort(); } catch (_) { /* Preserve the original write failure. */ }
        throw error;
      }
      const copied = await target.getFile();
      if (await sha256(copied) !== expectedHash) fail(`processed/${fileName} 寫入後驗證失敗；來源仍保留於 inbox。`);
    }
    if (sourceHandle) await inbox.removeEntry(fileName);
  }

  async function archiveCommittedAudio(session, journal) {
    if (journal.audio_location === "processed") {
      if (journal.source_sidecar_sha256) {
        await archiveVerifiedFile(session, `${journal.audio_file_name}.source.json`, journal.source_sidecar_sha256);
      }
      await archiveVerifiedFile(session, journal.audio_file_name, journal.audio_sha256);
      return;
    }
    if (journal.audio_location !== "inbox") fail("journal audio_location 無效；拒絕歸檔。");
    if (journal.source_sidecar_sha256) {
      await archiveVerifiedFile(session, `${journal.audio_file_name}.source.json`, journal.source_sidecar_sha256);
    } else {
      const audio = await session.getDirectoryHandle("audio", { create: false });
      const inbox = await getOptionalDirectory(audio, "inbox");
      const processed = await audio.getDirectoryHandle("processed", { create: true });
      if ((inbox && await getOptionalFileHandle(inbox, `${journal.audio_file_name}.source.json`)) ||
          await getOptionalFileHandle(processed, `${journal.audio_file_name}.source.json`)) {
        fail("journal 記錄來源 sidecar 不存在，但目前發現 sidecar；拒絕無驗證歸檔。");
      }
    }
    await archiveVerifiedFile(session, journal.audio_file_name, journal.audio_sha256);
  }

  async function withSessionLock(topicSlug, sessionId, operation) {
    const locks = globalThis.navigator && globalThis.navigator.locks;
    if (!locks || typeof locks.request !== "function") fail("此 Chrome 環境沒有 Web Locks API；為避免多分頁同時改寫場次，已停止匯入。");
    const lockName = `meeting-session:${topicSlug}/${sessionId}`;
    return locks.request(lockName, { mode: "exclusive", ifAvailable: true }, lock => {
      if (!lock) fail(`場次 ${topicSlug}/${sessionId} 正由另一個分頁處理，請稍後重試。`);
      return operation();
    });
  }

  async function importAgentResult(options) {
    assertObject(options, "import options");
    const { rootHandle, resultFile, sessionData } = options;
    const topicSlug = assertPathPart(options.topicSlug, "topicSlug");
    const sessionId = assertPathPart(options.sessionId, "sessionId");
    if (!resultFile || typeof resultFile.text !== "function" || typeof resultFile.name !== "string") fail("請選取 Agent 結果 JSON 檔案。");
    if (!isObject(sessionData) || sessionData.topic_slug !== topicSlug || sessionData.session_id !== sessionId) {
      fail("看板目前載入的場次資料與匯入目標不符；請重新載入場次後再試。 ");
    }
    return withSessionLock(topicSlug, sessionId, async () => {
    const session = await getSessionDirectory(rootHandle, topicSlug, sessionId);
      const workerState = validateWorkerState(await readJson(session, "session_state.json"), topicSlug, sessionId);
      const pmState = await readEffectivePmState(session, workerState, topicSlug, sessionId);
      if (workerState.status === "archived" || pmState.status === "archived" || sessionData.status === "archived") fail("封存場次不能匯入 Agent 結果。");
      // Journal boundary: this module resumes the immutable snapshot and worker-owned session_state.json.
      // The dashboard caller must rebuild dashboard_data.js from fresh PM state, then acknowledge it;
      // acknowledgement hash-copies sidecar then audio to processed, verifies each copy before deleting
      // its inbox source, and clears the journal only after archive completion. This module never writes
      // pm_state.json or dashboard_data.js, and the files are not a cross-file atomic transaction.
      const pending = await getJournal(session);
      if (pending) {
        if (typeof options.onPendingCommit === "function") {
          await options.onPendingCommit({ journalId: pending.journal_id, topicSlug, sessionId });
        }
        const segments = await session.getDirectoryHandle("segments", { create: true });
        const recovered = await recoverJournal(session, segments, topicSlug, sessionId);
        return {
          snapshot: recovered.snapshot,
          workerState: recovered.worker_state_next,
          segmentId: recovered.snapshot.segment_id,
          transcriptRevision: recovered.snapshot.transcript_revision,
          recoveryNeeded: true,
          recovered: true,
          journalId: recovered.journal_id || `${recovered.snapshot.segment_id}:r${recovered.snapshot.transcript_revision}`
        };
      }

      let result;
      try { result = JSON.parse(await resultFile.text()); }
      catch (error) { throw new Error(`Agent 結果 JSON 無法解析：${error.message || error}`); }
      assertObject(result, "Agent result");
      const segmentId = assertPathPart(result.segment_id, "segment_id");
      const audio = await findAudio(session, workerState, segmentId);
      const audioFile = await audio.handle.getFile();
      const audioHash = await sha256(audioFile);
      const processedRecord = [...workerState.processed_files].reverse().find(record => record && record.segment_id === segmentId && record.file_name === audio.name);
      if (processedRecord && processedRecord.file_sha256 !== audioHash) fail(`音檔 SHA-256 與 session_state.json 記錄不符：${audio.name}`);
      const sourceManifest = await readSourceAudio(session, audio.name, segmentId, processedRecord);
      const { sourceAudio, sourceSidecarSha256 } = sourceManifest;
      const { handoff, revision: latestRevision } = await latestHandoff(session, segmentId);
      if (handoff.transcript_revision !== latestRevision) fail("handoff 最新 revision 不一致。");
      const validator = globalThis.AgentResultValidation;
      if (!validator || typeof validator.validateAgentResult !== "function") fail("Agent result validation 模組尚未載入。");
      const snapshotPayload = validator.validateAgentResult({
        result, segmentId, sessionId, topicSlug, audioSha256: audioHash,
        sourceAudio, handoff, resultFileName: resultFile.name
      });
      if (snapshotPayload.transcript_revision !== latestRevision) fail("Agent result revision 已不是最新 handoff revision。");

      const timestamp = new Date().toISOString();
      const snapshot = {
        schema_version: 1,
        segment_id: segmentId,
        audio_file: `audio/processed/${audio.name}`,
        audio_sha256: audioHash,
        created_at: timestamp,
        source_audio: sourceAudio,
        ...snapshotPayload
      };
      const snapshotName = `${segmentId}.r${latestRevision}.json`;
      const snapshotContent = encodeJson(snapshot);
      const snapshotSha256 = await sha256(new Blob([snapshotContent], { type: "application/json" }));
      const nextState = buildStateCommit(workerState, snapshot, snapshotName, snapshotSha256, audio, sourceAudio, timestamp);
      const journal = {
        schema_version: 1, owner: OWNER, topic_slug: topicSlug, session_id: sessionId,
        journal_id: `${segmentId}:r${latestRevision}`, stage: "prepared",
        base_version: workerState.version, next_version: nextState.version,
        base_state_sha256: await sha256(new Blob([encodeJson(workerState)], { type: "application/json" })),
        audio_file_name: audio.name,
        audio_location: audio.location,
        audio_sha256: audioHash,
        source_sidecar_sha256: sourceSidecarSha256,
        snapshot_name: snapshotName, snapshot_sha256: snapshotSha256,
        snapshot, worker_state_next: nextState, prepared_at: timestamp
      };

      // FSA has no exclusive-create or cross-file transaction API. Web Locks serialize cooperating tabs;
      // immutable snapshots and the journal make a partial write detectable and resumable.
      const latestBeforeCommit = await latestHandoff(session, segmentId);
      if (latestBeforeCommit.revision !== latestRevision || latestBeforeCommit.handoff.transcript_id !== handoff.transcript_id) {
        fail("transcript handoff 在匯入期間已更新；請重新匯出最新 Agent 結果後再試。");
      }
      const currentAudio = await audio.handle.getFile();
      if (await sha256(currentAudio) !== audioHash) fail("音檔在匯入期間已變更；結果未提交。");
      const currentManifest = await readSourceAudio(session, audio.name, segmentId, processedRecord);
      if (currentManifest.sourceSidecarSha256 !== sourceSidecarSha256) {
        fail("來源 sidecar 在匯入期間已變更；結果未提交。");
      }
      const latestPmState = await readEffectivePmState(session, workerState, topicSlug, sessionId);
      if (latestPmState.status === "archived" || JSON.stringify(latestPmState) !== JSON.stringify(pmState)) {
        fail("PM 狀態在 Agent 結果提交前已改變；拒絕寫入舊狀態，請重新操作。");
      }
      const segments = await session.getDirectoryHandle("segments", { create: true });
      if (typeof options.onPendingCommit === "function") {
        await options.onPendingCommit({ journalId: journal.journal_id, topicSlug, sessionId });
      }
      await writeJson(session, JOURNAL_NAME, journal, false);
      await writeImmutableJson(segments, snapshotName, snapshot, snapshotSha256);
      journal.stage = "snapshot_written";
      await writeJson(session, JOURNAL_NAME, journal, true);
      const stateBeforeWrite = validateWorkerState(await readJson(session, "session_state.json"), topicSlug, sessionId);
      const currentStateHash = await sha256(new Blob([encodeJson(stateBeforeWrite)], { type: "application/json" }));
      if (stateBeforeWrite.version !== journal.base_version || currentStateHash !== journal.base_state_sha256) {
        fail("session_state.json 在匯入期間已變更；snapshot 與 journal 已保留，請先處理提交衝突。");
      }
      await writeJson(session, "session_state.json", nextState, true);
      journal.stage = "state_committed";
      await writeJson(session, JOURNAL_NAME, journal, true);
      return {
        snapshot,
        workerState: nextState,
        segmentId,
        transcriptRevision: latestRevision,
        recoveryNeeded: true,
        recovered: false,
        journalId: journal.journal_id
      };
    });
  }

  async function archivePublishedJournal(session, journal) {
    if (journal.stage === "state_committed") {
      journal.stage = "dashboard_published";
      await writeJson(session, JOURNAL_NAME, journal, true);
    }
    if (journal.stage === "dashboard_published") {
      journal.stage = "archive_in_progress";
      await writeJson(session, JOURNAL_NAME, journal, true);
    }
    await archiveCommittedAudio(session, journal);
    if (journal.stage !== "archived") {
      journal.stage = "archived";
      await writeJson(session, JOURNAL_NAME, journal, true);
    }
    await session.removeEntry(JOURNAL_NAME);
  }

  async function publishPendingCommit(options) {
    assertObject(options, "publish options");
    const topicSlug = assertPathPart(options.topicSlug, "topicSlug");
    const sessionId = assertPathPart(options.sessionId, "sessionId");
    if (typeof options.journalId !== "string" || !options.journalId || typeof options.publish !== "function") {
      fail("發布 pending commit 需要 journalId 與 publish callback。");
    }
    return withSessionLock(topicSlug, sessionId, async () => {
      const session = await getSessionDirectory(options.rootHandle, topicSlug, sessionId);
      const pending = await getJournal(session);
      if (!pending) return false;
      assertJournal(pending, topicSlug, sessionId);
      const expectedJournalId = `${pending.snapshot.segment_id}:r${pending.snapshot.transcript_revision}`;
      if (pending.journal_id !== options.journalId || pending.journal_id !== expectedJournalId) {
        fail("pending commit 已改變；拒絕發布過期 projection。");
      }
      const segments = await session.getDirectoryHandle("segments", { create: true });
      const journal = await recoverJournal(session, segments, topicSlug, sessionId);
      if (!journal || journal.journal_id !== options.journalId) fail("pending commit 在恢復期間已改變；拒絕發布過期 projection。");
      const result = {
        snapshot: journal.snapshot, workerState: journal.worker_state_next,
        segmentId: journal.snapshot.segment_id, transcriptRevision: journal.snapshot.transcript_revision,
        recoveryNeeded: true, recovered: true, journalId: journal.journal_id
      };
      const published = await options.publish(result);
      if (published === false) fail("dashboard projection callback 未確認寫入；journal 保留待恢復。");
      await archivePublishedJournal(session, journal);
      return result;
    });
  }

  async function acknowledgeDashboardPublished(options) {
    assertObject(options, "acknowledgement options");
    const topicSlug = assertPathPart(options.topicSlug, "topicSlug");
    const sessionId = assertPathPart(options.sessionId, "sessionId");
    if (typeof options.journalId !== "string" || !options.journalId) fail("缺少 journalId，無法確認 dashboard 發布。");
    const session = await getSessionDirectory(options.rootHandle, topicSlug, sessionId);
    return withSessionLock(topicSlug, sessionId, async () => {
      const journal = await getJournal(session);
      if (!journal) return false;
      assertJournal(journal, topicSlug, sessionId);
      const expectedId = `${journal.snapshot.segment_id}:r${journal.snapshot.transcript_revision}`;
      if (journal.journal_id !== options.journalId || expectedId !== options.journalId ||
          !["state_committed", "dashboard_published", "archive_in_progress", "archived"].includes(journal.stage)) {
        fail("目前 pending commit journal 與 dashboard 發布確認不符；journal 保留。");
      }
      await archivePublishedJournal(session, journal);
      return true;
    });
  }

  async function recoverPendingCommit(options) {
    assertObject(options, "recovery options");
    const topicSlug = assertPathPart(options.topicSlug, "topicSlug");
    const sessionId = assertPathPart(options.sessionId, "sessionId");
    return withSessionLock(topicSlug, sessionId, async () => {
      const session = await getSessionDirectory(options.rootHandle, topicSlug, sessionId);
      const pending = await getJournal(session);
      if (!pending) return null;
      const segments = await session.getDirectoryHandle("segments", { create: true });
      const journal = await recoverJournal(session, segments, topicSlug, sessionId);
      if (!journal) return null;
      return {
        snapshot: journal.snapshot,
        workerState: journal.worker_state_next,
        segmentId: journal.snapshot.segment_id,
        transcriptRevision: journal.snapshot.transcript_revision,
        recoveryNeeded: true,
        recovered: true,
        journalId: journal.journal_id
      };
    });
  }

  return { initializeSessionState, rollbackSessionInitialization, importAgentResult, recoverPendingCommit, publishPendingCommit, acknowledgeDashboardPublished };
});
