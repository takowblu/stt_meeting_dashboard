#!/usr/bin/env node
"use strict";

// Development-only fake-device check. It drives the production Dashboard in
// headless Chrome with a generated tone as the fake input; it is not evidence
// of a physical microphone, real speech, or STT behavior.
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");

const REPO_ROOT = path.resolve(__dirname, "..");
const DIST_ROOT = path.join(REPO_ROOT, "dist");
const TEST_ROOT = path.join(REPO_ROOT, "test_workspace");
const HOST = "127.0.0.1";
const SITE_PORT = 8765;
const CDP_PORT = 9222;
const SEED_PATH = "/test_workspace/mic-loopback-audio.html";
const TOPIC = "browser-qa-mic-qa";
const SESSION = "browser_mic_qa_20261215";
const TOKEN = `browser-mic-qa-${process.pid}-${Date.now()}`;
const PROFILE_PREFIX = path.join(TEST_ROOT, ".mic-qa-profile-");
const TONE_PATH = path.join(TEST_ROOT, ".mic-qa-tone.wav");
const WAIT_MS = 30000;

let server = null;
let chrome = null;
let profilePath = null;
let toneCreated = false;
let connection = null;
let seeded = false;
let failure = null;
let cleanupPromise = null;

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

function fail(message) { throw new Error(message); }

async function assertPortFree(port, label) {
  const probe = net.createServer();
  await new Promise((resolve, reject) => {
    const onError = error => reject(error.code === "EADDRINUSE"
      ? new Error(`${label} port ${port} is occupied; this verifier will not select another port.`)
      : error);
    probe.once("error", onError);
    probe.listen(port, HOST, () => {
      probe.removeListener("error", onError);
      probe.close(error => error ? reject(error) : resolve());
    });
  });
}

function commandPath(name) {
  const result = spawnSync(process.platform === "win32" ? "where.exe" : "which", [name], { encoding: "utf8", windowsHide: true });
  return result.status === 0 ? result.stdout.split(/\r?\n/).map(value => value.trim()).find(Boolean) || null : null;
}

function findChrome() {
  const candidates = [];
  if (process.env.CHROME_BIN) candidates.push(process.env.CHROME_BIN);
  if (process.platform === "darwin") candidates.push(
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    path.join(os.homedir(), "Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
    "/Applications/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"
  );
  if (process.platform === "win32") {
    for (const base of [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA]) {
      if (base) candidates.push(path.join(base, "Google/Chrome/Application/chrome.exe"));
    }
  }
  for (const name of ["google-chrome", "google-chrome-stable", "chrome", "chromium", "chromium-browser"]) {
    const found = commandPath(name);
    if (found) candidates.push(found);
  }
  const chromePath = candidates.find(candidate => candidate && fs.existsSync(candidate) && fs.statSync(candidate).isFile());
  if (!chromePath) fail("Chrome executable not found; set CHROME_BIN to the installed Chrome path.");
  return chromePath;
}

function createToneWav(filePath) {
  const sampleRate = 48000;
  const seconds = 6;
  const frames = sampleRate * seconds;
  const dataBytes = frames * 2;
  const wav = Buffer.alloc(44 + dataBytes);
  wav.write("RIFF", 0); wav.writeUInt32LE(36 + dataBytes, 4); wav.write("WAVE", 8);
  wav.write("fmt ", 12); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22); wav.writeUInt32LE(sampleRate, 24); wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(dataBytes, 40);
  for (let frame = 0; frame < frames; frame += 1) {
    const envelope = Math.min(1, frame / 2400, (frames - frame) / 2400);
    wav.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 440 * frame / sampleRate) * 9000 * envelope), 44 + frame * 2);
  }
  const fd = fs.openSync(filePath, "wx", 0o600);
  toneCreated = true;
  try { fs.writeFileSync(fd, wav); } finally { fs.closeSync(fd); }
}

function staticFile(urlPath) {
  let decoded;
  try { decoded = decodeURIComponent(urlPath); } catch (_) { return null; }
  if (decoded.includes("\0") || decoded.includes("\\")) return null;
  if (decoded === SEED_PATH) return path.join(TEST_ROOT, "mic-loopback-audio.html");
  const relative = decoded === "/" ? "index.html"
    : decoded === "/dist" ? "index.html"
    : decoded.startsWith("/dist/") ? decoded.slice("/dist/".length)
    : decoded.replace(/^\/+/, "");
  const file = path.resolve(DIST_ROOT, relative);
  return file.startsWith(`${DIST_ROOT}${path.sep}`) ? file : null;
}

function createServer() {
  return http.createServer((req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405).end(); return; }
    const pathname = new URL(req.url, `http://${HOST}:${SITE_PORT}`).pathname;
    const file = staticFile(pathname);
    if (!file) { res.writeHead(404).end("Not found"); return; }
    fs.stat(file, (error, stat) => {
      if (error || !stat.isFile()) { res.writeHead(404).end("Not found"); return; }
      const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".wasm": "application/wasm" };
      res.writeHead(200, { "Cache-Control": "no-store", "Content-Length": stat.size, "Content-Type": types[path.extname(file)] || "application/octet-stream", "X-Content-Type-Options": "nosniff" });
      if (req.method === "HEAD") res.end(); else fs.createReadStream(file).pipe(res);
    });
  });
}

async function connectPage() {
  const end = Date.now() + WAIT_MS;
  let target;
  while (Date.now() < end) {
    try {
      const response = await fetch(`http://${HOST}:${CDP_PORT}/json/list`);
      const targets = await response.json();
      target = targets.find(item => item.type === "page" && item.url.startsWith(`http://${HOST}:${SITE_PORT}`));
      if (target) break;
    } catch (_) {}
    await delay(100);
  }
  if (!target) fail("Timed out waiting for the Chrome CDP page.");
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Timed out connecting to Chrome CDP.")), 10000);
    socket.addEventListener("open", () => { clearTimeout(timer); resolve(); }, { once: true });
    socket.addEventListener("error", () => { clearTimeout(timer); reject(new Error("Could not connect to Chrome CDP.")); }, { once: true });
  });
  let id = 0;
  const pending = new Map();
  socket.addEventListener("message", event => {
    const message = JSON.parse(event.data);
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id); clearTimeout(entry.timer);
    if (message.error) entry.reject(new Error(message.error.message)); else entry.resolve(message.result || {});
  });
  socket.addEventListener("close", () => {
    for (const entry of pending.values()) { clearTimeout(entry.timer); entry.reject(new Error("Chrome page closed.")); }
    pending.clear();
  });
  const send = (method, params = {}, timeout = 15000) => new Promise((resolve, reject) => {
    const commandId = ++id;
    const timer = setTimeout(() => { pending.delete(commandId); reject(new Error(`CDP ${method} timed out.`)); }, timeout);
    pending.set(commandId, { resolve, reject, timer });
    socket.send(JSON.stringify({ id: commandId, method, params }));
  });
  const evaluate = async (expression, timeout = 20000) => {
    const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true }, timeout);
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text || "Browser evaluation failed.");
    return result.result?.value;
  };
  connection = { send, evaluate, close: () => socket.close() };
  return connection;
}

const seedExpression = `(${async function seedMicWorkspace(topic, session, token) {
  const root = await navigator.storage.getDirectory();
  const temp = await root.getDirectoryHandle("meeting-dashboard-temporary", { create: true });
  const base = await temp.getDirectoryHandle("Antigravity_Meetings", { create: true });
  const read = async (dir, name) => JSON.parse(await (await (await dir.getFileHandle(name)).getFile()).text());
  const write = async (dir, name, value) => {
    const handle = await dir.getFileHandle(name, { create: true });
    const writable = await handle.createWritable({ keepExistingData: false });
    await writable.write(JSON.stringify(value, null, 2)); await writable.close();
  };
  const indexHandle = await base.getFileHandle("workspace_index.json", { create: false }).catch(error => {
    if (error.name === "NotFoundError") return null; throw error;
  });
  if (indexHandle) throw new Error("Temporary workspace already has an index; refusing to seed or overwrite.");
  const topics = await base.getDirectoryHandle("topics", { create: true });
  const existing = await topics.getDirectoryHandle(topic, { create: false }).then(() => true).catch(error => {
    if (error.name === "NotFoundError") return false; throw error;
  });
  if (existing) throw new Error("Synthetic microphone topic already exists; refusing to overwrite.");
  const now = new Date().toISOString();
  const index = { version: "1.0.0", workspace_name: "Browser Temporary Workspace", topics: [
    { topic_slug: topic, topic_name: "合成麥克風驗收", description: "Fake device tone only", sessions: [
      { session_id: session, title: "Fake audio capture QA", date: "2026-12-15", status: "active", unresolved_count: 0, confirmed_count: 0 }
    ] }
  ] };
  const topicDir = await topics.getDirectoryHandle(topic, { create: true });
  const sessions = await topicDir.getDirectoryHandle("sessions", { create: true });
  const sessionDir = await sessions.getDirectoryHandle(session, { create: true });
  await sessionDir.getDirectoryHandle("audio", { create: true });
  const worker = { schema_version: 2, topic_slug: topic, session_id: session, title: "Fake audio capture QA", version: 1, status: "active", processed_files: [], analysis_revisions: [], pending_items: [], confirmed_items: [] };
  const pm = { schema_version: 1, revision: 0, topic_slug: topic, session_id: session, status: "active", archived_at: null, pending_items: [], confirmed_items: [], speakers: [], locked_speakers: {}, formal_risks: [], escalations: [], pm_audit_history: [] };
  const dashboard = { version: 1, pm_state_revision: 0, topic_slug: topic, session_id: session, topic_name: "合成麥克風驗收", title: "Fake audio capture QA", status: "active", updated_at: now, speakers: [], pending_items: [], confirmed_items: [], live_transcripts: [], key_summaries: [] };
  await write(sessionDir, "session_state.json", worker);
  await write(sessionDir, "pm_state.json", pm);
  await write(sessionDir, "dashboard_data.json", dashboard);
  await write(sessionDir, "mic-browser-qa-marker.json", { topic_slug: topic, session_id: session, token });
  await write(base, "workspace_index.json", index);
  return { topic, session, token, index: index.topics.length };
}.toString()})(${JSON.stringify(TOPIC)}, ${JSON.stringify(SESSION)}, ${JSON.stringify(TOKEN)})`;

const cleanupExpression = `(${async function cleanupMicWorkspace(topic, session, token) {
  const root = await navigator.storage.getDirectory();
  const temp = await root.getDirectoryHandle("meeting-dashboard-temporary", { create: false });
  const base = await temp.getDirectoryHandle("Antigravity_Meetings", { create: false });
  const topicDir = await (await base.getDirectoryHandle("topics", { create: false })).getDirectoryHandle(topic, { create: false });
  const sessionDir = await (await topicDir.getDirectoryHandle("sessions", { create: false })).getDirectoryHandle(session, { create: false });
  const marker = JSON.parse(await (await (await sessionDir.getFileHandle("mic-browser-qa-marker.json", { create: false })).getFile()).text());
  if (marker.topic_slug !== topic || marker.session_id !== session || marker.token !== token) throw new Error("Synthetic cleanup marker mismatch; refusing to remove data.");
  const indexHandle = await base.getFileHandle("workspace_index.json", { create: false });
  const index = JSON.parse(await (await indexHandle.getFile()).text());
  if (!Array.isArray(index.topics) || !index.topics.some(item => item.topic_slug === topic)) throw new Error("Seed topic missing from index; refusing broad cleanup.");
  index.topics = index.topics.filter(item => item.topic_slug !== topic);
  const writable = await indexHandle.createWritable({ keepExistingData: false });
  await writable.write(JSON.stringify(index, null, 2)); await writable.close();
  await (await base.getDirectoryHandle("topics", { create: false })).removeEntry(topic, { recursive: true });
  return { removed: topic, remainingTopics: index.topics.length };
}.toString()})(${JSON.stringify(TOPIC)}, ${JSON.stringify(SESSION)}, ${JSON.stringify(TOKEN)})`;

async function waitForDashboard() {
  const end = Date.now() + WAIT_MS;
  while (Date.now() < end) {
    const result = await connection.evaluate(`({ ready: document.readyState === "complete", href: location.href, title: document.title, text: document.body.innerText.slice(0, 2000) })`).catch(() => null);
    if (result?.ready && result.href.includes("/dist/index.html")) return result;
    await delay(200);
  }
  fail("Dashboard did not finish loading.");
}

async function waitUi(expression, label) {
  const end = Date.now() + WAIT_MS;
  while (Date.now() < end) {
    const value = await connection.evaluate(expression).catch(() => null);
    if (value) return value;
    await delay(200);
  }
  const snapshot = await connection.evaluate(`({ href: location.href, topic: typeof currentTopicSlug === "undefined" ? null : currentTopicSlug, session: typeof currentSessionId === "undefined" ? null : currentSessionId, topics: [...(document.getElementById("topicSelector")?.options || [])].map(option => option.value), sync: document.getElementById("syncText")?.innerText, state: document.getElementById("sessionLoadState")?.innerText, text: document.body.innerText.slice(0, 800) })`).catch(error => ({ error: error.message }));
  fail(`Timed out waiting for ${label}: ${JSON.stringify(snapshot)}`);
}

async function closeChrome() {
  try { connection?.close(); } catch (_) {}
  connection = null;
  if (chrome && chrome.exitCode === null) {
    const child = chrome;
    const killTree = signal => {
      try {
        if (process.platform !== "win32" && child.pid) process.kill(-child.pid, signal);
        else child.kill(signal);
      } catch (error) { if (error.code !== "ESRCH") throw error; }
    };
    killTree("SIGTERM");
    await Promise.race([new Promise(resolve => child.once("exit", resolve)), delay(5000)]);
    if (child.exitCode === null) {
      killTree("SIGKILL");
      await Promise.race([new Promise(resolve => child.once("exit", resolve)), delay(2000)]);
    }
  }
  chrome = null;
}

async function cleanup() {
  if (cleanupPromise) return cleanupPromise;
  cleanupPromise = (async () => {
  const errors = [];
  if (seeded && connection) {
    try { await connection.evaluate(cleanupExpression, 15000); seeded = false; console.log("Synthetic OPFS topic/session cleanup: passed."); }
    catch (error) { errors.push(new Error(`Synthetic OPFS cleanup failed closed: ${error.message}`)); }
  }
  await closeChrome().catch(error => errors.push(error));
  if (server) await new Promise(resolve => server.close(() => resolve())).catch(error => errors.push(error));
  server = null;
  if (profilePath) {
    try { fs.rmSync(profilePath, { recursive: true, force: true }); }
    catch (error) { errors.push(error); }
    if (!fs.existsSync(profilePath)) profilePath = null;
  }
  if (toneCreated) {
    try { fs.rmSync(TONE_PATH, { force: false }); toneCreated = false; }
    catch (error) { errors.push(error); }
  }
  for (const port of [SITE_PORT, CDP_PORT]) {
    try { await assertPortFree(port, "Cleanup"); } catch (error) { errors.push(error); }
  }
  if (errors.length) throw new AggregateError(errors, "Browser microphone verifier cleanup failed.");
  })();
  return cleanupPromise;
}

async function main() {
  if (typeof WebSocket !== "function") fail("Requires Node.js 22+ built-in WebSocket.");
  if (!fs.existsSync(path.join(DIST_ROOT, "index.html"))) fail("Built site missing; run node scripts/build-static-site.js first.");
  if (!fs.existsSync(path.join(TEST_ROOT, "mic-loopback-audio.html"))) fail("Existing synthetic same-origin seed page is missing.");
  if (fs.existsSync(TONE_PATH)) fail(`${TONE_PATH} already exists; refusing to overwrite it.`);
  await assertPortFree(SITE_PORT, "Site"); await assertPortFree(CDP_PORT, "Chrome DevTools");
  createToneWav(TONE_PATH);
  profilePath = fs.mkdtempSync(PROFILE_PREFIX);
  if (!path.resolve(profilePath).startsWith(`${path.resolve(TEST_ROOT)}${path.sep}`)) fail("Chrome profile escaped test_workspace; refusing to launch.");
  server = createServer();
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(SITE_PORT, HOST, resolve); });
  const chromePath = findChrome();
  const args = [
    "--headless=new", "--disable-gpu", "--disable-extensions", "--no-first-run", "--no-default-browser-check", "--no-proxy-server",
    "--remote-debugging-address=127.0.0.1", `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profilePath}`,
    "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-audio-capture=${TONE_PATH}`,
    "--autoplay-policy=no-user-gesture-required", `http://${HOST}:${SITE_PORT}${SEED_PATH}`
  ];
  if (process.platform === "linux" && typeof process.getuid === "function" && process.getuid() === 0) args.unshift("--no-sandbox");
  chrome = spawn(chromePath, args, { detached: process.platform !== "win32", stdio: "ignore", windowsHide: true });
  const targetEnd = Date.now() + WAIT_MS;
  let target = null;
  while (Date.now() < targetEnd && !target) {
    try {
      const response = await fetch(`http://${HOST}:${CDP_PORT}/json/list`);
      target = (await response.json()).find(item => item.type === "page" && item.url.includes("mic-loopback-audio.html"));
    } catch (_) {}
    await delay(150);
  }
  if (!target) fail("Chrome seed page did not open; no browser test was run.");
  // Connect against the already-open tab.
  const originalUrl = target.url;
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", () => reject(new Error("CDP connection failed.")), { once: true });
  });
  let id = 0; const pending = new Map();
  socket.addEventListener("message", event => {
    const message = JSON.parse(event.data); const item = pending.get(message.id); if (!item) return;
    pending.delete(message.id); clearTimeout(item.timer);
    if (message.error) item.reject(new Error(message.error.message)); else item.resolve(message.result || {});
  });
  socket.addEventListener("close", () => { for (const item of pending.values()) item.reject(new Error("Chrome tab closed.")); pending.clear(); });
  const send = (method, params = {}, timeout = 20000) => new Promise((resolve, reject) => {
    const commandId = ++id; const timer = setTimeout(() => { pending.delete(commandId); reject(new Error(`CDP ${method} timed out.`)); }, timeout);
    pending.set(commandId, { resolve, reject, timer }); socket.send(JSON.stringify({ id: commandId, method, params }));
  });
  const evaluate = async (expression, timeout = 20000) => {
    const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true }, timeout);
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text || "Evaluation failed.");
    return result.result?.value;
  };
  connection = { send, evaluate, lastUrl: originalUrl, close: () => socket.close() };
  // Chrome may expose its initial target before the command-line URL commits.
  // Reassert the isolated seed URL on this exact target and wait for load.
  await send("Page.enable");
  await send("Page.navigate", { url: `http://${HOST}:${SITE_PORT}${SEED_PATH}` });
  const readyEnd = Date.now() + WAIT_MS;
  let capabilities = null;
  while (Date.now() < readyEnd) {
    try {
      capabilities = await evaluate("({ href: location.href, ready: document.readyState, secure: isSecureContext, storage: !!navigator.storage, mediaDevices: !!navigator.mediaDevices })", 5000);
      if (capabilities.href === `http://${HOST}:${SITE_PORT}${SEED_PATH}` && capabilities.ready === "complete") break;
    } catch (_) {}
    await delay(100);
  }
  if (!capabilities || capabilities.href !== `http://${HOST}:${SITE_PORT}${SEED_PATH}` || capabilities.ready !== "complete") {
    fail(`Chrome seed page did not finish navigating: ${JSON.stringify(capabilities)}.`);
  }
  if (!capabilities.storage || !capabilities.secure) fail(`Seed page lacks secure OPFS access: ${JSON.stringify(capabilities)}.`);
  const seededResult = await evaluate(seedExpression);
  if (seededResult.topic !== TOPIC || seededResult.session !== SESSION) fail("Unexpected synthetic seed result.");
  seeded = true;
  console.log("Seeded isolated browser temporary OPFS workspace with one exact synthetic topic/session.");
  await send("Page.navigate", { url: `http://${HOST}:${SITE_PORT}/dist/index.html` });
  connection.lastUrl = `http://${HOST}:${SITE_PORT}/dist/index.html`;
  const loaded = await waitForDashboard();
  const selected = await waitUi(`currentTopicSlug === ${JSON.stringify(TOPIC)} && currentSessionId === ${JSON.stringify(SESSION)}`, "the seeded topic/session selection");
  void loaded; void selected;
  console.log("Dashboard loaded the seeded Browser Temporary Workspace topic/session.");
  const start = await evaluate(`(async () => {
    document.getElementById("btnRecToggle").click();
    const end = Date.now() + 10000;
    while (document.getElementById("recordingSttPromptContinue")?.hidden && Date.now() < end) await new Promise(resolve => setTimeout(resolve, 100));
    if (document.getElementById("recordingSttPromptContinue")?.hidden) throw new Error("Direct-record prompt did not become available.");
    document.getElementById("recordingSttPromptContinue").click();
    return true;
  })()`);
  if (!start) fail("Dashboard did not accept direct-record start.");
  await waitUi(`document.getElementById("recDot")?.classList.contains("active") && document.getElementById("btnRecToggle")?.innerText.includes("停止錄音")`, "direct recording UI state");
  console.log("Direct-record UI entered active recording state using Chrome's synthetic fake audio input.");
  await delay(2200);
  await evaluate(`document.getElementById("btnRecToggle").click(); true`);
  const saved = await waitUi(`(async () => {
    const root = await navigator.storage.getDirectory();
    const temp = await root.getDirectoryHandle("meeting-dashboard-temporary", { create: false });
    const base = await temp.getDirectoryHandle("Antigravity_Meetings", { create: false });
    const topic = await (await base.getDirectoryHandle("topics", { create: false })).getDirectoryHandle(${JSON.stringify(TOPIC)}, { create: false });
    const session = await (await topic.getDirectoryHandle("sessions", { create: false })).getDirectoryHandle(${JSON.stringify(SESSION)}, { create: false });
    const inbox = await (await (await session.getDirectoryHandle("audio", { create: false })).getDirectoryHandle("inbox", { create: false }));
    const files = [];
    for await (const [name, handle] of inbox.entries()) if (handle.kind === "file" && name.endsWith(".webm")) files.push({ name, size: (await handle.getFile()).size });
    return files.length > 0 && files.some(file => file.size > 0) ? files : null;
  })()`, "a nonzero WebM segment in temporary OPFS");
  if (!saved?.length || !saved.some(file => file.size > 0)) fail(`No nonzero WebM segment saved: ${JSON.stringify(saved)}.`);
  await waitUi(`!document.getElementById("recDot")?.classList.contains("active") && document.getElementById("btnRecToggle")?.innerText.includes("開始錄音")`, "stopped recording UI state");
  console.log(`PASS: stopped recording UI state; saved nonzero MediaRecorder segment(s): ${JSON.stringify(saved)}.`);
}

for (const [signal, code] of [["SIGINT", 130], ["SIGTERM", 143]]) {
  process.once(signal, () => {
    process.exitCode = code;
    cleanup().catch(error => {
      console.error(`Cleanup after ${signal} failed: ${error.message || error}`);
      process.exit(code);
    }).finally(() => process.exit(code));
  });
}

(async () => {
  try { await main(); }
  catch (error) { failure = error; }
  finally {
    try { await cleanup(); } catch (error) { failure ||= error; }
  }
  if (failure) {
    console.error(`Browser microphone fake-device verification failed: ${failure.stack || failure.message || failure}`);
    process.exitCode = 1;
  } else {
    console.log(`PASS: ports ${SITE_PORT}/${CDP_PORT} closed; only the created Chrome profile and generated tone were removed.`);
    console.log("LIMIT: fake loopback audio proves Dashboard/MediaRecorder/OPFS integration only; it does not verify a physical microphone, speech, STT, FSA, HTTPS, or cross-platform behavior.");
  }
})();
