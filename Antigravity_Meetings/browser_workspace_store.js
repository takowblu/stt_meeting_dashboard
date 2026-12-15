(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.BrowserWorkspaceStore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const INDEX_NAME = "workspace_index";
  const SESSION_NAME = "dashboard_data";

  function stripComments(source) {
    let output = "";
    let quote = "";
    let escaped = false;
    for (let index = 0; index < source.length; index += 1) {
      const current = source[index];
      const next = source[index + 1];
      if (quote) {
        output += current;
        if (escaped) escaped = false;
        else if (current === "\\") escaped = true;
        else if (current === quote) quote = "";
        continue;
      }
      if (current === '"' || current === "'") {
        quote = current;
        output += current;
        continue;
      }
      if (current === "/" && next === "/") {
        output += "  ";
        index += 2;
        while (index < source.length && source[index] !== "\n" && source[index] !== "\r") {
          output += " ";
          index += 1;
        }
        if (index < source.length) output += source[index];
        continue;
      }
      if (current === "/" && next === "*") {
        output += "  ";
        index += 2;
        while (index < source.length && !(source[index] === "*" && source[index + 1] === "/")) {
          output += source[index] === "\n" || source[index] === "\r" ? source[index] : " ";
          index += 1;
        }
        if (index >= source.length) throw new Error("工作區資料含未結束的註解。");
        output += "  ";
        index += 1;
        continue;
      }
      output += current;
    }
    if (quote) throw new Error("工作區資料含未結束的字串。");
    return output;
  }

  function parseDataFile(rawText, globalName) {
    if (typeof rawText !== "string") throw new TypeError("工作區資料必須是文字。");
    const source = stripComments(rawText.replace(/^\uFEFF/, "")).trim();
    if (!source) throw new Error("工作區資料是空檔。");

    let jsonText = source;
    if (!source.startsWith("{") && !source.startsWith("[")) {
      const assignment = new RegExp(`^window\\.__${globalName}\\s*=\\s*`, "");
      if (!assignment.test(source)) throw new Error(`工作區資料格式無效：預期 JSON 或 window.__${globalName} 指派。`);
      jsonText = source.replace(assignment, "").trim();
      if (jsonText.endsWith(";")) jsonText = jsonText.slice(0, -1).trim();
      jsonText = normalizeLegacyObjectLiteral(jsonText);
    }
    const value = JSON.parse(jsonText);
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("工作區資料根節點必須是物件。");
    return value;
  }

  function normalizeLegacyObjectLiteral(source) {
    let output = "";
    let quote = "";
    let escaped = false;
    for (let index = 0; index < source.length; index += 1) {
      const current = source[index];
      if (quote) {
        output += current;
        if (escaped) escaped = false;
        else if (current === "\\") escaped = true;
        else if (current === quote) quote = "";
        continue;
      }
      if (current === '"') {
        quote = current;
        output += current;
        continue;
      }
      if (/[A-Za-z_$]/.test(current)) {
        let end = index + 1;
        while (end < source.length && /[A-Za-z0-9_$]/.test(source[end])) end += 1;
        const token = source.slice(index, end);
        let lookahead = end;
        while (lookahead < source.length && /\s/.test(source[lookahead])) lookahead += 1;
        output += source[lookahead] === ":" ? JSON.stringify(token) : token;
        index = end - 1;
        continue;
      }
      if (current === ",") {
        let lookahead = index + 1;
        while (lookahead < source.length && /\s/.test(source[lookahead])) lookahead += 1;
        if (source[lookahead] === "}" || source[lookahead] === "]") continue;
      }
      output += current;
    }
    return output;
  }

  function validateWorkspaceIndex(index) {
    if (!index || typeof index !== "object" || Array.isArray(index) || !Array.isArray(index.topics)) {
      throw new Error("workspace_index 缺少 topics 清單。");
    }
    for (const topic of index.topics) {
      if (!topic || typeof topic.topic_slug !== "string" || !topic.topic_slug || !Array.isArray(topic.sessions)) {
        throw new Error("workspace_index 含無效主題資料。");
      }
      for (const session of topic.sessions) {
        if (!session || typeof session.session_id !== "string" || !session.session_id) {
          throw new Error("workspace_index 含無效場次資料。");
        }
      }
    }
    return index;
  }

  function validateSessionData(data, topicSlug, sessionId) {
    if (!data || typeof data !== "object" || Array.isArray(data) ||
        data.topic_slug !== topicSlug || data.session_id !== sessionId) {
      throw new Error("場次資料格式或 topic/session 識別不符。");
    }
    return data;
  }

  async function getBaseDirectory(rootHandle, create = false) {
    if (!rootHandle || typeof rootHandle.getDirectoryHandle !== "function") throw new Error("尚未選取有效的工作區資料夾。");
    if (rootHandle.name === "Antigravity_Meetings") return rootHandle;
    return rootHandle.getDirectoryHandle("Antigravity_Meetings", create ? { create: true } : { create: false });
  }

  async function ensureTemporaryWorkspacePersistence(storage) {
    if (!storage || typeof storage.persisted !== "function") {
      return { status: "unsupported", persisted: null, requested: false };
    }
    let requested = false;
    try {
      const isPersisted = await storage.persisted();
      if (isPersisted) return { status: "granted", persisted: true, requested: false };
      if (typeof storage.persist !== "function") {
        return { status: "unsupported", persisted: false, requested: false };
      }
      requested = true;
      const granted = await storage.persist();
      return { status: granted === true ? "granted" : "denied", persisted: granted === true, requested };
    } catch (_) {
      return { status: "error", persisted: null, requested };
    }
  }

  async function createTemporaryRootHandle(storage = typeof navigator !== "undefined" ? navigator.storage : null) {
    if (!storage || typeof storage.getDirectory !== "function") {
      throw new Error("此 Chrome 不支援 OPFS 瀏覽器暫存空間；可選取本機工作區資料夾繼續使用。");
    }
    const originRoot = await storage.getDirectory();
    const temporaryDirectory = await originRoot.getDirectoryHandle("meeting-dashboard-temporary", { create: true });
    const persistence = await ensureTemporaryWorkspacePersistence(storage);
    return {
      name: "Browser Temporary Workspace",
      kind: "directory",
      isTemporaryWorkspace: true,
      persistenceStatus: persistence.status,
      getDirectoryHandle: (name, options) => temporaryDirectory.getDirectoryHandle(name, options),
      getFileHandle: (name, options) => temporaryDirectory.getFileHandle(name, options),
      queryPermission: async () => "granted",
      requestPermission: async () => "granted"
    };
  }

  async function readNamedFile(directoryHandle, baseName, globalName) {
    for (const extension of [".json", ".js"]) {
      try {
        const handle = await directoryHandle.getFileHandle(`${baseName}${extension}`, { create: false });
        const file = await handle.getFile();
        return { data: parseDataFile(await file.text(), globalName), handle, fileName: `${baseName}${extension}` };
      } catch (error) {
        if (error.name === "NotFoundError") continue;
        throw error;
      }
    }
    return null;
  }

  async function writeDataFile(directoryHandle, baseName, globalName, value, existing = null) {
    const fileName = existing?.fileName || `${baseName}.json`;
    const handle = existing?.handle || await directoryHandle.getFileHandle(fileName, { create: true });
    const writable = await handle.createWritable();
    try {
      const serialized = JSON.stringify(value, null, 2);
      const output = fileName.endsWith(".js")
        ? `window.__${globalName} = ${serialized};\n`
        : `${serialized}\n`;
      await writable.write(output);
      await writable.close();
    } catch (error) {
      try { await writable.abort?.(); } catch (_) {}
      throw error;
    }
    return { handle, fileName };
  }

  async function loadWorkspaceIndex(rootHandle) {
    let baseHandle;
    try {
      baseHandle = await getBaseDirectory(rootHandle, false);
    } catch (error) {
      if (error.name !== "NotFoundError") throw error;
      baseHandle = await getBaseDirectory(rootHandle, true);
    }
    const file = await readNamedFile(baseHandle, INDEX_NAME, "WORKSPACE_INDEX");
    const index = file
      ? validateWorkspaceIndex(file.data)
      : { version: "1.0.0", workspace_name: rootHandle.name, topics: [] };
    return { baseHandle, index, fileName: file?.fileName || null, exists: !!file };
  }

  async function saveWorkspaceIndex(rootHandle, index) {
    validateWorkspaceIndex(index);
    const baseHandle = await getBaseDirectory(rootHandle, true);
    const existing = await readNamedFile(baseHandle, INDEX_NAME, "WORKSPACE_INDEX");
    const saved = await writeDataFile(baseHandle, INDEX_NAME, "WORKSPACE_INDEX", index, existing);
    return { ...saved, baseHandle };
  }

  async function getSessionDirectory(rootHandle, topicSlug, sessionId, create = false) {
    const baseHandle = await getBaseDirectory(rootHandle, create);
    const options = create ? { create: true } : { create: false };
    const topics = await baseHandle.getDirectoryHandle("topics", options);
    const topic = await topics.getDirectoryHandle(topicSlug, options);
    const sessions = await topic.getDirectoryHandle("sessions", options);
    return sessions.getDirectoryHandle(sessionId, options);
  }

  async function loadSessionData(rootHandle, topicSlug, sessionId) {
    const directory = await getSessionDirectory(rootHandle, topicSlug, sessionId, false);
    const file = await readNamedFile(directory, SESSION_NAME, "SESSION_DATA");
    if (!file) throw new Error(`找不到場次資料：${topicSlug}/${sessionId}`);
    return { ...file, data: validateSessionData(file.data, topicSlug, sessionId), directory };
  }

  async function saveSessionData(rootHandle, topicSlug, sessionId, data) {
    validateSessionData(data, topicSlug, sessionId);
    const directory = await getSessionDirectory(rootHandle, topicSlug, sessionId, true);
    const existing = await readNamedFile(directory, SESSION_NAME, "SESSION_DATA");
    const saved = await writeDataFile(directory, SESSION_NAME, "SESSION_DATA", data, existing);
    return { ...saved, directory };
  }

  return {
    parseDataFile,
    normalizeLegacyObjectLiteral,
    validateWorkspaceIndex,
    validateSessionData,
    getBaseDirectory,
    getSessionDirectory,
    createTemporaryRootHandle,
    loadWorkspaceIndex,
    saveWorkspaceIndex,
    loadSessionData,
    saveSessionData
  };
});
