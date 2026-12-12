(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.WorkspaceStoragePort = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const INVALID_NAME = /[<>:"\\/\\|?*\u0000-\u001f\u007f]/;
  const WINDOWS_RESERVED_NAME = /^(?:CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|COM[1-9¹²³]|LPT[1-9¹²³])(?:\..*)?$/i;

  function isInvalidPathPart(part) {
    if (typeof part !== "string" || part.length === 0 || part === "." || part === ".." || INVALID_NAME.test(part) || /[ .]$/.test(part)) {
      return true;
    }
    const windowsStem = part.split(".", 1)[0].replace(/[ .]+$/g, "");
    return WINDOWS_RESERVED_NAME.test(windowsStem) || WINDOWS_RESERVED_NAME.test(part);
  }

  function validatePathSegments(pathSegments) {
    if (!Array.isArray(pathSegments) || pathSegments.length === 0) {
      throw new TypeError("Storage path must contain at least one name.");
    }
    const parts = pathSegments.slice();
    if (parts.some(isInvalidPathPart)) {
      throw new TypeError("Storage path contains an invalid name.");
    }
    return parts;
  }

  function validateMode(options) {
    const mode = options && options.mode !== undefined ? options.mode : "readwrite";
    if (mode !== "read" && mode !== "readwrite") throw new TypeError("Permission mode must be read or readwrite.");
    return mode;
  }

  function validateDirectoryHandle(handle) {
    if (!handle || handle.kind !== "directory" || typeof handle.getDirectoryHandle !== "function" ||
        typeof handle.getFileHandle !== "function") {
      throw new TypeError("Workspace root must be a File System Access directory handle.");
    }
    return handle;
  }

  function notFound(error) {
    return error && error.name === "NotFoundError";
  }

  async function resolveDirectory(rootHandle, directoryNames, create) {
    let directory = validateDirectoryHandle(rootHandle);
    for (const name of directoryNames) {
      directory = await directory.getDirectoryHandle(name, create ? { create: true } : { create: false });
      validateDirectoryHandle(directory);
    }
    return directory;
  }

  function createFsaWorkspaceStorage({ windowObject } = {}) {
    if (!windowObject || typeof windowObject !== "object") throw new TypeError("windowObject is required.");

    async function chooseRoot(options = {}) {
      if (typeof windowObject.showDirectoryPicker !== "function") {
        throw new Error("File System Access directory picker is unavailable.");
      }
      if (!options || typeof options !== "object" || Array.isArray(options)) throw new TypeError("Root picker options must be an object.");
      const pickerOptions = { mode: validateMode(options) };
      if (options.id !== undefined) {
        if (typeof options.id !== "string" || options.id.length === 0 || INVALID_NAME.test(options.id)) {
          throw new TypeError("Root picker id is invalid.");
        }
        pickerOptions.id = options.id;
      }
      return validateDirectoryHandle(await windowObject.showDirectoryPicker(pickerOptions));
    }

    async function queryPermission(rootHandle, options = {}) {
      const rootHandleValue = validateDirectoryHandle(rootHandle);
      if (typeof rootHandleValue.queryPermission !== "function") throw new TypeError("Workspace root does not support queryPermission.");
      return rootHandleValue.queryPermission({ mode: validateMode(options) });
    }

    async function requestPermission(rootHandle, options = {}) {
      const rootHandleValue = validateDirectoryHandle(rootHandle);
      if (typeof rootHandleValue.requestPermission !== "function") throw new TypeError("Workspace root does not support requestPermission.");
      return rootHandleValue.requestPermission({ mode: validateMode(options) });
    }

    async function readText(rootHandle, pathSegments) {
      const parts = validatePathSegments(pathSegments);
      const parent = await resolveDirectory(rootHandle, parts.slice(0, -1), false);
      const fileHandle = await parent.getFileHandle(parts[parts.length - 1], { create: false });
      if (!fileHandle || fileHandle.kind !== "file" || typeof fileHandle.getFile !== "function") {
        throw new TypeError("Storage read target is not a file handle.");
      }
      const file = await fileHandle.getFile();
      if (!file || typeof file.text !== "function") throw new TypeError("Storage read target does not expose text().");
      return file.text();
    }

    async function writeText(rootHandle, pathSegments, text, options = {}) {
      const parts = validatePathSegments(pathSegments);
      if (typeof text !== "string") throw new TypeError("Storage content must be text.");
      if (!options || typeof options !== "object" || Array.isArray(options)) throw new TypeError("Write options must be an object.");
      const createParents = options.createParents === true;
      const overwrite = options.overwrite === true;
      const parent = await resolveDirectory(rootHandle, parts.slice(0, -1), createParents);
      const name = parts[parts.length - 1];

      if (!overwrite) {
        // FSA has no exclusive-create primitive; this preflight prevents ordinary accidental replacement,
        // but another writer can still race between the existence check and createWritable().
        try {
          await parent.getFileHandle(name, { create: false });
          throw new Error("Storage target already exists; overwrite must be explicitly enabled.");
        } catch (error) {
          if (!notFound(error)) throw error;
        }
      }

      const fileHandle = await parent.getFileHandle(name, { create: true });
      if (!fileHandle || fileHandle.kind !== "file" || typeof fileHandle.createWritable !== "function") {
        throw new TypeError("Storage write target does not support createWritable().");
      }
      const writable = await fileHandle.createWritable({ keepExistingData: false });
      try {
        await writable.write(text);
        await writable.close();
      } catch (error) {
        if (writable && typeof writable.abort === "function") {
          try { await writable.abort(); } catch (_) { /* Preserve the original write/close error. */ }
        }
        throw error;
      }
      return { path: parts.join("/"), bytes: new TextEncoder().encode(text).length };
    }

    async function list(rootHandle, pathSegments) {
      const parts = validatePathSegments(pathSegments);
      const directory = await resolveDirectory(rootHandle, parts, false);
      if (typeof directory.entries !== "function") throw new TypeError("Storage directory does not support entries().");
      const entries = [];
      for await (const [name, handle] of directory.entries()) {
        if (!handle || (handle.kind !== "file" && handle.kind !== "directory")) {
          throw new TypeError("Storage listing returned an unsupported entry.");
        }
        entries.push({ name, kind: handle.kind });
      }
      return entries.sort((left, right) => left.name.localeCompare(right.name));
    }

    return Object.freeze({ chooseRoot, queryPermission, requestPermission, readText, writeText, list });
  }

  return { createFsaWorkspaceStorage, validatePathSegments };
});
