const assert = require("node:assert/strict");
const { createFsaWorkspaceStorage, validatePathSegments } = require("../Antigravity_Meetings/workspace_storage_port.js");

class MemoryFileHandle {
  constructor(root, content = "") {
    this.kind = "file";
    this.root = root;
    this.content = content;
    this.failNextWrite = false;
    this.lastWritableOptions = null;
    this.abortCount = 0;
  }

  async getFile() {
    this.root.assertGranted();
    const content = this.content;
    return { async text() { return content; } };
  }

  async createWritable(options) {
    this.root.assertGranted();
    this.lastWritableOptions = options;
    let staged = "";
    let aborted = false;
    const handle = this;
    return {
      async write(value) {
        if (handle.failNextWrite) {
          handle.failNextWrite = false;
          throw new Error("synthetic write failure");
        }
        staged = value;
      },
      async close() {
        if (aborted) throw new Error("stream already aborted");
        handle.content = staged;
      },
      async abort() {
        aborted = true;
        handle.abortCount += 1;
      }
    };
  }
}

class MemoryDirectoryHandle {
  constructor(root, name = "synthetic-root") {
    this.kind = "directory";
    this.name = name;
    this.root = root || this;
    this.items = new Map();
  }

  assertGranted() {
    if (this.root.permission !== "granted") {
      const error = new Error("synthetic permission denied");
      error.name = "NotAllowedError";
      throw error;
    }
  }

  async getDirectoryHandle(name, options = {}) {
    this.assertGranted();
    const existing = this.items.get(name);
    if (existing) {
      if (existing.kind !== "directory") {
        const error = new Error("entry is a file"); error.name = "TypeMismatchError"; throw error;
      }
      return existing;
    }
    if (!options.create) {
      const error = new Error("missing directory"); error.name = "NotFoundError"; throw error;
    }
    const directory = new MemoryDirectoryHandle(this.root, name);
    this.items.set(name, directory);
    return directory;
  }

  async getFileHandle(name, options = {}) {
    this.assertGranted();
    const existing = this.items.get(name);
    if (existing) {
      if (existing.kind !== "file") {
        const error = new Error("entry is a directory"); error.name = "TypeMismatchError"; throw error;
      }
      return existing;
    }
    if (!options.create) {
      const error = new Error("missing file"); error.name = "NotFoundError"; throw error;
    }
    const file = new MemoryFileHandle(this.root);
    this.items.set(name, file);
    return file;
  }

  async *entries() {
    this.assertGranted();
    for (const entry of this.items.entries()) yield entry;
  }

  async queryPermission(options) {
    this.permissionCalls.push({ action: "query", mode: options.mode });
    return this.permission;
  }

  async requestPermission(options) {
    this.permissionCalls.push({ action: "request", mode: options.mode });
    this.permission = this.requestedPermission;
    return this.permission;
  }
}

async function expectRejects(promise, pattern) {
  await assert.rejects(promise, pattern);
}

async function main() {
  assert.throws(() => validatePathSegments([]), /at least one name/);
  for (const invalid of [
    ["."], ["..", "escape.txt"], ["nested/path"], ["nested\\path"], ["C:drive"], ["bad\0name"], [""],
    ["trailing."], ["trailing "], ["CON"], ["CON.txt"], ["NUL.log"], ["COM1"], ["LPT9.data"], ["CON .txt"], ["COM¹"], ["LPT³.txt"]
  ]) {
    assert.throws(() => validatePathSegments(invalid), /invalid name/);
  }
  assert.deepEqual(validatePathSegments(["topics", "synthetic" ]), ["topics", "synthetic"]);

  const root = new MemoryDirectoryHandle();
  root.permission = "granted";
  root.requestedPermission = "granted";
  root.permissionCalls = [];
  const pickerCalls = [];
  const storage = createFsaWorkspaceStorage({
    windowObject: {
      async showDirectoryPicker(options) {
        pickerCalls.push(options);
        return root;
      }
    }
  });

  assert.equal(await storage.chooseRoot({ id: "synthetic-workspace", mode: "readwrite" }), root);
  assert.deepEqual(pickerCalls, [{ mode: "readwrite", id: "synthetic-workspace" }]);
  assert.equal(await storage.queryPermission(root, { mode: "read" }), "granted");
  root.permission = "prompt";
  assert.equal(await storage.queryPermission(root, { mode: "readwrite" }), "prompt");
  assert.equal(await storage.requestPermission(root, { mode: "readwrite" }), "granted");
  assert.deepEqual(root.permissionCalls, [
    { action: "query", mode: "read" },
    { action: "query", mode: "readwrite" },
    { action: "request", mode: "readwrite" }
  ]);
  await expectRejects(storage.queryPermission(root, { mode: "write" }), /Permission mode/);

  await root.getDirectoryHandle("workspace", { create: true });
  await storage.writeText(root, ["workspace", "meeting.txt"], "synthetic meeting notes", { createParents: false });
  assert.equal(await storage.readText(root, ["workspace", "meeting.txt"]), "synthetic meeting notes");
  const created = await root.getDirectoryHandle("workspace").then(directory => directory.getFileHandle("meeting.txt"));
  assert.deepEqual(created.lastWritableOptions, { keepExistingData: false });
  await expectRejects(storage.writeText(root, ["workspace", "meeting.txt"], "must not replace"), /already exists/);
  assert.equal(await storage.readText(root, ["workspace", "meeting.txt"]), "synthetic meeting notes");
  const overwritten = await storage.writeText(root, ["workspace", "meeting.txt"], "revised notes", { overwrite: true });
  assert.deepEqual(overwritten, { path: "workspace/meeting.txt", bytes: new TextEncoder().encode("revised notes").length });
  assert.equal(await storage.readText(root, ["workspace", "meeting.txt"]), "revised notes");

  await storage.writeText(root, ["workspace", "nested", "unicode.txt"], "會議記錄", { createParents: true });
  const listing = await storage.list(root, ["workspace"]);
  assert.deepEqual(listing, [
    { name: "meeting.txt", kind: "file" },
    { name: "nested", kind: "directory" }
  ]);
  await expectRejects(storage.list(root, []), /at least one name/);
  await expectRejects(storage.readText(root, ["workspace", "missing.txt"]), { name: "NotFoundError" });
  await expectRejects(storage.writeText(root, ["missing-parent", "file.txt"], "x"), { name: "NotFoundError" });

  const nested = await root.getDirectoryHandle("workspace").then(directory => directory.getDirectoryHandle("nested"));
  const unicodeFile = await nested.getFileHandle("unicode.txt");
  unicodeFile.failNextWrite = true;
  await expectRejects(storage.writeText(root, ["workspace", "nested", "unicode.txt"], "failed replacement", { overwrite: true }), /synthetic write failure/);
  assert.equal(unicodeFile.abortCount, 1, "failed writes should abort the writable stream when supported");
  assert.equal(await storage.readText(root, ["workspace", "nested", "unicode.txt"]), "會議記錄", "failed writes must preserve the prior committed content in this synthetic atomic-write model");

  root.permission = "denied";
  await expectRejects(storage.readText(root, ["workspace", "meeting.txt"]), { name: "NotAllowedError" });
  assert.equal(root.items.get("workspace").items.get("meeting.txt").content, "revised notes");

  const unsupported = createFsaWorkspaceStorage({ windowObject: {} });
  await expectRejects(unsupported.chooseRoot(), /picker is unavailable/);
  console.log("PASS: FSA storage port delegates picker/permissions, validates relative paths, reads/lists, defaults to no overwrite, and aborts failed writes.");
  console.log("LIMIT: in-memory handles do not prove Chrome/FSA persistence, atomicity under concurrent writers, or Dashboard-wide migration to the port.");
}

main().catch(error => { console.error(error); process.exitCode = 1; });
