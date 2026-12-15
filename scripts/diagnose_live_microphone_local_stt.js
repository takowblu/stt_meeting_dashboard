#!/usr/bin/env node
"use strict";

// Development-only synthetic live microphone + local STT diagnostic.
// Injects checked-in TTS as a same-origin MediaStream, isolated OPFS/profile,
// and records only sanitized network metadata. Not quality/physical mic evidence.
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
const TOPIC = "browser-qa-live-stt";
const SESSION = "browser_live_stt_20261215";
const TOKEN = `browser-live-stt-${process.pid}-${Date.now()}`;
const PROFILE_PREFIX = path.join(TEST_ROOT, ".live-stt-profile-");
const REUSE_PROFILE_PATH = process.env.LIVE_STT_PROFILE_PATH
  ? path.resolve(process.env.LIVE_STT_PROFILE_PATH)
  : null;
const FAKE_MIC_WAV = path.join(TEST_ROOT, "local_stt/q4-input-guard/meijia-known-utterance.wav");
const WAIT_MS = 2700000;
const NETWORK = new Map();
const CURRENT_NETWORK_REQUESTS = new Map();
const TARGET_TYPES = new Map();
const ATTACHED_TARGET_TYPES = new Map();
let workerTargetsInstrumented = 0;
let workerRequestEvents = 0;
let targetCaptureError = null;
let targetSetupQueue = Promise.resolve();

let server = null;
let chrome = null;
let profilePath = null;
let connection = null;
let seedAttempted = false;
let recordingId = null;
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

function addNetworkEvent(method, params, sessionId = null) {
  const sessionKey = sessionId || "page";
  const targetType = TARGET_TYPES.get(sessionKey) || (sessionId ? "unknown-target" : "page");
  if (method === "Network.requestWillBeSent") {
    const request = params.request || {};
    let host = "unknown";
    try { host = new URL(request.url).hostname; } catch (_) {}
    const header = (name) => Object.entries(request.headers || {}).find(([key]) => key.toLowerCase() === name)?.[1] || null;
    const baseKey = `${sessionKey}:${params.requestId}`;
    const priorKey = CURRENT_NETWORK_REQUESTS.get(baseKey);
    const priorRedirectIndex = priorKey?.includes(":redirect:") ? Number(priorKey.split(":redirect:").at(-1)) || 0 : 0;
    const redirectIndex = params.redirectResponse && priorKey ? priorRedirectIndex + 1 : 0;
    const key = redirectIndex ? `${baseKey}:redirect:${redirectIndex}` : baseKey;
    const item = {
      host, targetType, method: request.method || "unknown", requestContentType: header("content-type"),
      requestBytes: Number(header("content-length")) || 0, requestHasBody: request.hasPostData === true,
      responseContentType: null, responseBytes: 0
    };
    NETWORK.set(key, item);
    CURRENT_NETWORK_REQUESTS.set(baseKey, key);
    if (["worker", "shared_worker", "service_worker"].includes(targetType)) workerRequestEvents += 1;
  } else if (method === "Network.responseReceived") {
    const item = NETWORK.get(CURRENT_NETWORK_REQUESTS.get(`${sessionKey}:${params.requestId}`));
    if (item) item.responseContentType = params.response?.mimeType || null;
  } else if (method === "Network.dataReceived") {
    const item = NETWORK.get(CURRENT_NETWORK_REQUESTS.get(`${sessionKey}:${params.requestId}`));
    if (item) item.responseBytes += Number(params.dataLength) || 0;
  }
}

function sanitizedNetworkSummary() {
  const totals = new Map();
  for (const item of NETWORK.values()) {
    const key = JSON.stringify([item.targetType, item.host, item.method, item.requestContentType, item.responseContentType, item.requestHasBody]);
    const total = totals.get(key) || { targetType: item.targetType, host: item.host, method: item.method, requestContentType: item.requestContentType, requestHasBody: item.requestHasBody, responseContentType: item.responseContentType, requestBytes: 0, responseBytes: 0, requests: 0 };
    total.requestBytes += item.requestBytes; total.responseBytes += item.responseBytes; total.requests += 1;
    totals.set(key, total);
  }
  return [...totals.values()].filter(item => !["127.0.0.1", "localhost"].includes(item.host));
}

function staticFile(urlPath) {
  let decoded;
  try { decoded = decodeURIComponent(urlPath); } catch (_) { return null; }
  if (decoded.includes("\0") || decoded.includes("\\")) return null;
  if (decoded === SEED_PATH) return path.join(TEST_ROOT, "mic-loopback-audio.html");
  if (decoded === "/test_workspace/local_stt/q4-input-guard/meijia-known-utterance.wav") return FAKE_MIC_WAV;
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
      const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".wasm": "application/wasm", ".wav": "audio/wav" };
      res.writeHead(200, { "Cache-Control": "no-store", "Content-Length": stat.size, "Content-Type": types[path.extname(file)] || "application/octet-stream", "X-Content-Type-Options": "nosniff" });
      if (req.method === "HEAD") res.end(); else fs.createReadStream(file).pipe(res);
    });
  });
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
  if (indexHandle) {
    const existingIndex = await read(base, "workspace_index.json");
    if (!Array.isArray(existingIndex.topics) || existingIndex.topics.length !== 0) throw new Error("Temporary workspace already has topics; refusing to seed or overwrite.");
  }
  const topics = await base.getDirectoryHandle("topics", { create: true });
  const existing = await topics.getDirectoryHandle(topic, { create: false }).then(() => true).catch(error => {
    if (error.name === "NotFoundError") return false; throw error;
  });
  if (existing) throw new Error("Synthetic microphone topic already exists; refusing to overwrite.");
  const now = new Date().toISOString();
  const index = { version: "1.0.0", workspace_name: "Browser Temporary Workspace", topics: [
    { topic_slug: topic, topic_name: "合成麥克風驗收", description: "Fake device tone only", sessions: [
      { session_id: session, title: "Synthetic live STT diagnostic", date: "2026-12-15", status: "active", unresolved_count: 0, confirmed_count: 0 }
    ] }
  ] };
  const topicDir = await topics.getDirectoryHandle(topic, { create: true });
  await write(topicDir, "mic-browser-qa-marker.json", { topic_slug: topic, session_id: session, token });
  const sessions = await topicDir.getDirectoryHandle("sessions", { create: true });
  const sessionDir = await sessions.getDirectoryHandle(session, { create: true });
  await sessionDir.getDirectoryHandle("audio", { create: true });
  const worker = { schema_version: 2, topic_slug: topic, session_id: session, title: "Synthetic live STT diagnostic", version: 1, status: "active", processed_files: [], analysis_revisions: [], pending_items: [], confirmed_items: [] };
  const pm = { schema_version: 1, revision: 0, topic_slug: topic, session_id: session, status: "active", archived_at: null, pending_items: [], confirmed_items: [], speakers: [], locked_speakers: {}, formal_risks: [], escalations: [], pm_audit_history: [] };
  const dashboard = { version: 1, pm_state_revision: 0, topic_slug: topic, session_id: session, topic_name: "合成麥克風驗收", title: "Synthetic live STT diagnostic", status: "active", updated_at: now, speakers: [], pending_items: [], confirmed_items: [], live_transcripts: [], key_summaries: [] };
  await write(sessionDir, "session_state.json", worker);
  await write(sessionDir, "pm_state.json", pm);
  await write(sessionDir, "dashboard_data.json", dashboard);
  await write(base, "workspace_index.json", index);
  return { topic, session, token, index: index.topics.length };
}.toString()})(${JSON.stringify(TOPIC)}, ${JSON.stringify(SESSION)}, ${JSON.stringify(TOKEN)})`;

const cleanupExpression = `(${async function cleanupMicWorkspace(topic, session, token) {
  const root = await navigator.storage.getDirectory();
  const temp = await root.getDirectoryHandle("meeting-dashboard-temporary", { create: false });
  const base = await temp.getDirectoryHandle("Antigravity_Meetings", { create: false });
  const topics = await base.getDirectoryHandle("topics", { create: false });
  const topicDir = await topics.getDirectoryHandle(topic, { create: false });
  const marker = JSON.parse(await (await (await topicDir.getFileHandle("mic-browser-qa-marker.json", { create: false })).getFile()).text());
  if (marker.topic_slug !== topic || marker.session_id !== session || marker.token !== token) throw new Error("Synthetic cleanup marker mismatch; refusing to remove data.");
  const indexHandle = await base.getFileHandle("workspace_index.json", { create: false }).catch(error => {
    if (error.name === "NotFoundError") return null; throw error;
  });
  let remainingTopics = null;
  if (indexHandle) {
    const index = JSON.parse(await (await indexHandle.getFile()).text());
    if (!Array.isArray(index.topics)) throw new Error("Workspace index is invalid; refusing partial cleanup.");
    const matches = index.topics.filter(item => item?.topic_slug === topic).length;
    if (matches > 1) throw new Error("Synthetic topic appears more than once in workspace index; refusing cleanup.");
    if (matches === 1) {
      index.topics = index.topics.filter(item => item?.topic_slug !== topic);
      remainingTopics = index.topics.length;
      if (index.topics.length) {
        const writable = await indexHandle.createWritable({ keepExistingData: false });
        await writable.write(JSON.stringify(index, null, 2)); await writable.close();
      } else {
        await base.removeEntry("workspace_index.json");
      }
    } else {
      remainingTopics = index.topics.length;
    }
  }
  await topics.removeEntry(topic, { recursive: true });
  return { removed: topic, remainingTopics };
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
    const status = await connection.evaluate('document.getElementById("localSttStatus")?.innerText || ""').catch(() => "");
    if (/初始化失敗|WebGPU 故障/u.test(status)) fail(`q4 WebGPU initialization did not succeed while waiting for ${label}: ${status}`);
    if (label === "active OPFS live microphone stream") {
      const captureStatus = await connection.evaluate(`(() => {
        const state=window.__syntheticMicState||null; const grouped={};
        for (const event of state?.events||[]) { const entry=grouped[event.kind]||{count:0,resolved:0,rejected:0,pending:0,maxElapsedMs:0}; entry.count++; if(event.outcome==="resolved")entry.resolved++;else if(event.outcome==="rejected")entry.rejected++;else entry.pending++; entry.maxElapsedMs=Math.max(entry.maxElapsedMs,event.elapsedMs||0); grouped[event.kind]=entry; }
        return {status:document.getElementById("recordingRouteStatus")?.innerText||"",syntheticMic:state?{installed:state.installed,getUserMediaCalls:state.getUserMediaCalls,streamCreated:state.streamCreated,getUserMediaReturned:state.getUserMediaReturned,events:grouped,failures:state.events.filter(event=>event.outcome==="rejected").map(({kind,error})=>({kind,error}))}:null,selectedDevice:document.getElementById("micSelector")?.value||null};
      })()`).catch(error => ({ error: error.message }));
      if (/麥克風啟動逾時|無法取得麥克風|錄音未開始/u.test(captureStatus.status || "")) fail(`Live microphone did not start while waiting for ${label}: ${JSON.stringify(captureStatus)}`);
    }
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
  if (seedAttempted && connection) {
    try {
      if (recordingId) await connection.evaluate(`(async () => {
        const root = await navigator.storage.getDirectory();
        const ns = await root.getDirectoryHandle("local-stt-stream-v1", { create: false });
        const run = await ns.getDirectoryHandle(${JSON.stringify(recordingId)}, { create: false });
        const manifest = JSON.parse(await (await (await run.getFileHandle("recording-manifest.json")).getFile()).text());
        if (manifest.recording_id !== ${JSON.stringify(recordingId)} || manifest.topic_slug !== ${JSON.stringify(TOPIC)} || manifest.session_id !== ${JSON.stringify(SESSION)} || manifest.source_kind !== "microphone_pcm") throw new Error("Synthetic run ownership check failed.");
        await ns.removeEntry(${JSON.stringify(recordingId)}, { recursive: true }); return true;
      })()`, 15000).catch(error => { if (!String(error.message).includes("NotFoundError")) throw error; });
      await connection.evaluate(cleanupExpression, 15000); seedAttempted = false; console.log("Synthetic OPFS run/topic/session cleanup: passed.");
    }
    catch (error) { errors.push(new Error(`Synthetic OPFS cleanup failed closed: ${error.message}`)); }
  }
  await closeChrome().catch(error => errors.push(error));
  if (server) await new Promise(resolve => server.close(() => resolve())).catch(error => errors.push(error));
  server = null;
  if (profilePath && process.env.LIVE_STT_KEEP_PROFILE !== "1") {
    try { fs.rmSync(profilePath, { recursive: true, force: true }); }
    catch (error) { errors.push(error); }
    if (!fs.existsSync(profilePath)) profilePath = null;
  } else if (profilePath) {
    console.log(`Isolated Chrome model cache retained in authorized test_workspace path: ${path.relative(TEST_ROOT, profilePath)}.`);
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
  if (!fs.existsSync(FAKE_MIC_WAV)) fail(`Checked-in synthetic TTS input is missing: ${FAKE_MIC_WAV}`);
  await assertPortFree(SITE_PORT, "Site"); await assertPortFree(CDP_PORT, "Chrome DevTools");
  if (REUSE_PROFILE_PATH) {
    if (!REUSE_PROFILE_PATH.startsWith(`${path.resolve(TEST_ROOT)}${path.sep}`)) fail("Reusable Chrome profile must be inside test_workspace.");
    if (!fs.existsSync(REUSE_PROFILE_PATH) || !fs.statSync(REUSE_PROFILE_PATH).isDirectory()) fail("Reusable Chrome profile path must already exist.");
    profilePath = REUSE_PROFILE_PATH;
  } else {
    profilePath = fs.mkdtempSync(PROFILE_PREFIX);
  }
  if (!path.resolve(profilePath).startsWith(`${path.resolve(TEST_ROOT)}${path.sep}`)) fail("Chrome profile escaped test_workspace; refusing to launch.");
  server = createServer();
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(SITE_PORT, HOST, resolve); });
  const chromePath = findChrome();
  const args = [
    "--headless=new", "--disable-extensions", "--no-first-run", "--no-default-browser-check", "--no-proxy-server",
    "--remote-debugging-address=127.0.0.1", `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profilePath}`,
    "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream",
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
    const message = JSON.parse(event.data);
    if (!message.id && message.method === "Target.attachedToTarget") {
      const attached = message.params || {};
      const sessionId = attached.sessionId;
      const targetInfo = attached.targetInfo || {};
      const targetType = targetInfo.type || "unknown-target";
      ATTACHED_TARGET_TYPES.set(targetType, (ATTACHED_TARGET_TYPES.get(targetType) || 0) + 1);
      if (sessionId) TARGET_TYPES.set(sessionId, targetType);
      targetSetupQueue = targetSetupQueue.then(async () => {
        try {
          if (["worker", "shared_worker", "service_worker"].includes(targetType)) {
            await send("Network.enable", {}, 15000, sessionId);
            workerTargetsInstrumented += 1;
          }
        } catch (error) {
          targetCaptureError ||= new Error(`Could not enable sanitized network capture for ${targetType}: ${error.message}`);
        } finally {
          if (attached.waitingForDebugger) {
            try { await send("Runtime.runIfWaitingForDebugger", {}, 15000, sessionId); }
            catch (error) { targetCaptureError ||= new Error(`Could not resume attached ${targetType} target: ${error.message}`); }
          }
        }
      }).catch(error => { targetCaptureError ||= error; });
    }
    if (!message.id) {
      if (message.method) {
        addNetworkEvent(message.method, message.params || {}, message.sessionId || null);
        if (message.method === "Network.requestWillBeSent") {
          let pathname = "";
          try { pathname = new URL(message.params?.request?.url || "").pathname; } catch (_) {}
        }
      }
      return;
    }
    const item = pending.get(message.id); if (!item) return;
    pending.delete(message.id); clearTimeout(item.timer);
    if (message.error) item.reject(new Error(message.error.message)); else item.resolve(message.result || {});
  });
  socket.addEventListener("close", () => { for (const item of pending.values()) item.reject(new Error("Chrome tab closed.")); pending.clear(); });
  const send = (method, params = {}, timeout = 20000, sessionId = null) => new Promise((resolve, reject) => {
    const commandId = ++id; const timer = setTimeout(() => { pending.delete(commandId); reject(new Error(`CDP ${method} timed out.`)); }, timeout);
    pending.set(commandId, { resolve, reject, timer }); socket.send(JSON.stringify({ id: commandId, method, params, ...(sessionId ? { sessionId } : {}) }));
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
  await send("Network.enable");
  await send("Network.setBlockedURLs", { urls: ["*encoder_model_quantized.onnx*", "*decoder_model_merged_quantized.onnx*", "*encoder_model_int8.onnx*", "*decoder_model_merged_int8.onnx*", "*encoder_model_uint8.onnx*", "*decoder_model_merged_uint8.onnx*"] });
  const syntheticMicSource = `(() => {
    const mediaDevices = navigator.mediaDevices;
    const nativeGetUserMedia = mediaDevices.getUserMedia.bind(mediaDevices);
    const state = window.__syntheticMicState = { installed: true, getUserMediaCalls: 0, streamCreated: false, getUserMediaReturned: false, events: [] };
    const trackPromise = (kind, promise, details = {}) => {
      const event = { kind, startedAtMs: Math.round(performance.now()), ...details };
      state.events.push(event);
      return Promise.resolve(promise).then(value => {
        event.elapsedMs = Math.round(performance.now() - event.startedAtMs); event.outcome = "resolved"; return value;
      }, error => {
        event.elapsedMs = Math.round(performance.now() - event.startedAtMs); event.outcome = "rejected"; event.error = error?.message || String(error); throw error;
      });
    };
    const wrapPromiseMethod = (prototype, method, kind) => {
      if (!prototype || typeof prototype[method] !== "function") return;
      const original = prototype[method];
      prototype[method] = function(...args) { return trackPromise(kind, original.apply(this, args)); };
    };
    wrapPromiseMethod(window.AudioContext?.prototype, "resume", "AudioContext.resume");
    wrapPromiseMethod(window.AudioWorklet?.prototype, "addModule", "AudioWorklet.addModule");
    wrapPromiseMethod(window.FileSystemDirectoryHandle?.prototype, "getDirectoryHandle", "OPFS.getDirectoryHandle");
    wrapPromiseMethod(window.FileSystemDirectoryHandle?.prototype, "getFileHandle", "OPFS.getFileHandle");
    wrapPromiseMethod(window.FileSystemFileHandle?.prototype, "createWritable", "OPFS.createWritable");
    wrapPromiseMethod(window.FileSystemWritableFileStream?.prototype, "close", "OPFS.close");
    mediaDevices.getUserMedia = async constraints => {
      if (!constraints || !constraints.audio) return nativeGetUserMedia(constraints);
      window.__syntheticMicState.getUserMediaCalls += 1;
      const response = await fetch("/test_workspace/local_stt/q4-input-guard/meijia-known-utterance.wav", { cache: "no-store" });
      if (!response.ok) throw new Error("Synthetic microphone WAV could not be loaded.");
      const context = new AudioContext();
      const buffer = await context.decodeAudioData(await response.arrayBuffer());
      const source = context.createBufferSource(); source.buffer = buffer; source.loop = true;
      const destination = context.createMediaStreamDestination(); source.connect(destination);
      await context.resume(); source.start();
      const stream = destination.stream;
      window.__syntheticMicState.streamCreated = stream.getAudioTracks().some(track => track.readyState === "live");
      for (const track of stream.getTracks()) {
        const stop = track.stop.bind(track);
        track.stop = () => { try { stop(); } finally { try { source.stop(); } catch (_) {} void context.close().catch(() => {}); } };
      }
      window.__syntheticMicState.getUserMediaReturned = true;
      return stream;
    };
  })();`;
  await send("Page.addScriptToEvaluateOnNewDocument", { source: syntheticMicSource });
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
  const gpu = await evaluate(`(async () => { if (!navigator.gpu) return { available:false, reason:"navigator.gpu absent" }; const adapter=await navigator.gpu.requestAdapter(); return { available:!!adapter, info:adapter?.info || null }; })()`);
  if (!gpu.available) fail(`Headless Chrome has no WebGPU adapter; refusing to trigger automatic q8 fallback: ${JSON.stringify(gpu)}.`);
  seedAttempted = true;
  const seededResult = await evaluate(seedExpression);
  if (seededResult.topic !== TOPIC || seededResult.session !== SESSION) fail("Unexpected synthetic seed result.");
  console.log("Seeded isolated browser temporary OPFS workspace with one exact synthetic topic/session.");
  await send("Page.navigate", { url: `http://${HOST}:${SITE_PORT}/dist/index.html` });
  connection.lastUrl = `http://${HOST}:${SITE_PORT}/dist/index.html`;
  const loaded = await waitForDashboard();
  const selected = await waitUi(`currentTopicSlug === ${JSON.stringify(TOPIC)} && currentSessionId === ${JSON.stringify(SESSION)}`, "the seeded topic/session selection");
  void loaded; void selected;
  console.log("Dashboard loaded the seeded Browser Temporary Workspace topic/session.");
  await waitUi(`currentTopicSlug === ${JSON.stringify(TOPIC)} && currentSessionId === ${JSON.stringify(SESSION)}`, "the seeded topic/session selection");
  const syntheticMicInstall = await evaluate("window.__syntheticMicState || null");
  if (!syntheticMicInstall?.installed) fail("Synthetic getUserMedia adapter was not installed in the Dashboard document.");
  await send("Target.setAutoAttach", {
    autoAttach: true, waitForDebuggerOnStart: true, flatten: true,
    filter: [{ type: "worker", exclude: false }, { type: "shared_worker", exclude: false }, { type: "service_worker", exclude: false }]
  });
  const startStt = await evaluate(`document.getElementById("btnEnableLocalStt").click(); true`);
  if (!startStt) fail("Dashboard did not accept local STT start.");
  await waitUi("localSttWorkerReady", "pinned q4 worker readiness");
  await targetSetupQueue;
  if (targetCaptureError) fail(`Worker network observation incomplete: ${targetCaptureError.message}`);
  if (!workerTargetsInstrumented) fail("Worker network observation incomplete: no local STT worker target was instrumented.");
  await send("Target.setAutoAttach", { autoAttach: false, waitForDebuggerOnStart: false, flatten: true });
  console.log("Pinned q4-configured worker is ready and a WebGPU adapter is available; actual worker backend selection is not captured by this diagnostic.");
  await waitUi("!localSttPumpActive && localSttPending.size === 0 && !recordingTarget", "startup queue idle before microphone capture");
  const start = await evaluate(`document.getElementById("btnRecToggle").click(); true`);
  if (!start) fail("Dashboard did not accept microphone start.");
  recordingId = await waitUi(`activeStreamingMicrophone && activeStreamingMicrophone.recordingId && !activeStreamingMicrophone.stopRequested ? activeStreamingMicrophone.recordingId : null`, "active OPFS live microphone stream");
  console.log("Dashboard live microphone stream is active with the diagnostic's checked-in synthetic TTS MediaStream.");
  await delay(25000);
  await evaluate(`document.getElementById("btnRecToggle").click(); true`);
  const result = await waitUi(`(async () => {
    const store=LocalSttStream.createOpfsRunStore(); const runs=await store.listRuns();
    const run=runs.find(item=>item.recording_id===${JSON.stringify(recordingId)}); if(!run?.checkpoint || !run.manifest) return null;
    if(!["finalized","finalized_pm","paused"].includes(run.checkpoint.status)) return null;
    const transcript=await store.loadCheckpointTranscript(run.recording_id,run.checkpoint);
    const source=await store.readSource(run.recording_id);
    const samples = new Float32Array(await source.arrayBuffer());
    let sumSquares=0, peak=0, nonzeroFrames=0;
    for (const sample of samples) { const magnitude=Math.abs(sample); if(magnitude>peak) peak=magnitude; if(magnitude>0.005) nonzeroFrames++; sumSquares+=sample*sample; }
    return { recordingId:run.recording_id, workerReady:localSttWorkerReady, captureStatus:run.capture_endpoint?.status, endpointFrames:run.capture_endpoint?.endpoint_frames, durableCursorFrames:run.capture_endpoint?.durable_cursor_frames, pcmBytes:source.size, sampleRate:run.manifest.sample_rate, pcmPeak:Number(peak.toFixed(4)), pcmRms:Number(Math.sqrt(sumSquares/Math.max(1,samples.length)).toFixed(4)), pcmNonzeroFrames:nonzeroFrames, checkpointStatus:run.checkpoint.status, pauseReason:run.checkpoint.pause_reason || null, transcriptDurable:run.checkpoint.transcript_durable, transcriptRevision:run.checkpoint.transcript_revision, transcriptRows:transcript.rows.length, windowSeq:run.checkpoint.window_seq, failedWindows:run.checkpoint.failed_windows || [] };
  })()`, "finalized OPFS PCM endpoint and durable transcript checkpoint");
  if (!result || result.pcmBytes <= 0 || result.pcmNonzeroFrames <= 0 || result.endpointFrames !== result.durableCursorFrames || result.captureStatus !== "capture_saved" || result.checkpointStatus !== "finalized" || !result.transcriptDurable || result.transcriptRows <= 0 || result.failedWindows.length) fail(`Live PCM/checkpoint evidence incomplete: ${JSON.stringify(result)}.`);
  await targetSetupQueue;
  if (targetCaptureError) fail(`Worker network observation incomplete: ${targetCaptureError.message}`);
  if (!workerTargetsInstrumented || !workerRequestEvents) fail(`Worker network observation incomplete: instrumented=${workerTargetsInstrumented}, workerRequests=${workerRequestEvents}.`);
  console.log(`PASS: live synthetic capture stopped; OPFS PCM and transcript checkpoint verified: ${JSON.stringify(result)}.`);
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
  await targetSetupQueue;
  console.log(`Sanitized page and worker network metadata (hostnames and request metadata only; request/response bodies are never read): ${JSON.stringify({ attachedTargetTypes: Object.fromEntries(ATTACHED_TARGET_TYPES), instrumentedWorkerTargets: workerTargetsInstrumented, workerRequestEvents, requests: sanitizedNetworkSummary(), interpretationLimit: "requestBytes may be zero when Content-Length is absent; this does not prove no upload" })}`);
  if (failure) {
    console.error(`Synthetic live MediaStream diagnostic failed: ${failure.stack || failure.message || failure}`);
    process.exitCode = 1;
  } else {
    console.log(`PASS: ports ${SITE_PORT}/${CDP_PORT} closed; ${profilePath ? "isolated Chrome model cache retained under test_workspace" : "isolated Chrome profile removed"}.`);
    console.log("LIMIT: injected synthetic TTS MediaStream does not verify a physical microphone, recognition quality, FSA, HTTPS, or cross-platform behavior.");
  }
})();
