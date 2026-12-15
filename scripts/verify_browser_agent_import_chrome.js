#!/usr/bin/env node
"use strict";

// Development-only Chrome integration check. It serves only the built site and
// the synthetic fixture, then drives the real page handler through CDP.
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");

const REPO_ROOT = path.resolve(__dirname, "..");
const DIST_ROOT = path.join(REPO_ROOT, "dist");
const FIXTURE_ROOT = path.join(REPO_ROOT, "test_workspace", "agent_result_browser_acceptance");
const HOST = "127.0.0.1";
const SITE_PORT = 8765;
const CDP_PORT = 9222;
const HELPER_PATH = "/test_workspace/agent_result_browser_acceptance/opfs-seed.html";
const RESULT_PATH = "/test_workspace/agent_result_browser_acceptance/agent-result.json";
const TOPIC_SLUG = "browser-qa-agent";
const SESSION_ID = "browser_agent_qa_20261212";
const INITIALIZATION_SESSION_ID = "browser_state_init_qa_20261214";
const PROFILE_PREFIX = "meeting-dashboard-chrome-import-";
const WAIT_MS = 30000;

let server = null;
let chrome = null;
let profilePath = null;
let pageConnection = null;
let cleanupAttempted = false;
let cleanupPromise = null;
let failure = null;
let signalCode = null;
const servedRoutes = [];

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function fail(message) {
  throw new Error(message);
}

async function assertPortFree(port, label) {
  const probe = net.createServer();
  await new Promise((resolve, reject) => {
    const onError = error => {
      probe.removeListener("listening", onListening);
      if (error.code === "EADDRINUSE") reject(new Error(`${label} port ${port} is already in use; stop its listener before retrying. This test never selects another port.`));
      else reject(error);
    };
    const onListening = () => {
      probe.removeListener("error", onError);
      probe.close(error => error ? reject(error) : resolve());
    };
    probe.once("error", onError);
    probe.once("listening", onListening);
    probe.listen(port, HOST);
  });
}

function safeFile(root, relativePath) {
  const resolvedRoot = path.resolve(root);
  const resolvedFile = path.resolve(resolvedRoot, relativePath);
  if (resolvedFile !== resolvedRoot && !resolvedFile.startsWith(`${resolvedRoot}${path.sep}`)) return null;
  return resolvedFile;
}

function staticFileFor(urlPath) {
  let decoded;
  try { decoded = decodeURIComponent(urlPath); }
  catch (_) { return null; }
  if (decoded.includes("\0") || decoded.includes("\\")) return null;

  let root;
  let relative;
  const fixturePrefix = "/test_workspace/agent_result_browser_acceptance/";
  if (decoded.startsWith(fixturePrefix)) {
    root = FIXTURE_ROOT;
    relative = decoded.slice(fixturePrefix.length);
  } else if (decoded === "/dist" || decoded.startsWith("/dist/")) {
    root = DIST_ROOT;
    relative = decoded.slice("/dist".length).replace(/^\/+/, "");
  } else {
    root = DIST_ROOT;
    relative = decoded.replace(/^\/+/, "");
  }
  if (!relative) relative = "index.html";
  return safeFile(root, relative);
}

function contentType(filePath) {
  return ({
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".wasm": "application/wasm",
    ".woff": "font/woff",
    ".woff2": "font/woff2"
  })[path.extname(filePath).toLowerCase()] || "application/octet-stream";
}

function createStaticServer() {
  return http.createServer((request, response) => {
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { "Allow": "GET, HEAD" }).end();
      return;
    }
    let requestPath;
    try { requestPath = new URL(request.url, `http://${HOST}:${SITE_PORT}`).pathname; }
    catch (_) { response.writeHead(400).end("Bad request"); return; }
    const filePath = staticFileFor(requestPath);
    if (!filePath || !filePath.startsWith(`${DIST_ROOT}${path.sep}`) && !filePath.startsWith(`${FIXTURE_ROOT}${path.sep}`)) {
      servedRoutes.push(`${requestPath} -> 404 (outside allowed roots)`);
      response.writeHead(404).end("Not found");
      return;
    }
    fs.stat(filePath, (statError, stat) => {
      if (statError || !stat.isFile()) {
        servedRoutes.push(`${requestPath} -> 404`);
        response.writeHead(404).end("Not found");
        return;
      }
      if (servedRoutes.length < 80) servedRoutes.push(`${requestPath} -> 200`);
      response.writeHead(200, {
        "Cache-Control": "no-store",
        "Content-Length": stat.size,
        "Content-Type": contentType(filePath),
        "X-Content-Type-Options": "nosniff"
      });
      if (request.method === "HEAD") response.end();
      else fs.createReadStream(filePath).pipe(response);
    });
  });
}

async function startServer() {
  server = createStaticServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(SITE_PORT, HOST, resolve);
  }).catch(error => {
    if (error.code === "EADDRINUSE") throw new Error(`Static test port ${SITE_PORT} is already in use; it was not exposed and no alternate port was selected.`);
    throw error;
  });
}

function commandFromPath(command) {
  const result = spawnSync(process.platform === "win32" ? "where.exe" : "which", [command], {
    encoding: "utf8",
    windowsHide: true
  });
  if (result.status !== 0) return null;
  return result.stdout.split(/\r?\n/).map(line => line.trim()).find(Boolean) || null;
}

function findChrome() {
  const candidates = [];
  if (process.env.CHROME_BIN) candidates.push(process.env.CHROME_BIN);
  if (process.platform === "darwin") {
    candidates.push("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome");
    candidates.push(path.join(os.homedir(), "Applications/Google Chrome.app/Contents/MacOS/Google Chrome"));
    candidates.push("/Applications/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing");
  } else if (process.platform === "win32") {
    for (const base of [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA]) {
      if (base) candidates.push(path.join(base, "Google/Chrome/Application/chrome.exe"));
    }
  }
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  for (const command of ["google-chrome", "google-chrome-stable", "chrome", "chromium", "chromium-browser"]) {
    const candidate = commandFromPath(command);
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  throw new Error("Chrome was not found. Set CHROME_BIN to the installed Chrome executable path.");
}

function startChrome() {
  const executable = findChrome();
  profilePath = fs.mkdtempSync(path.join(os.tmpdir(), PROFILE_PREFIX));
  const args = [
    "--headless=new",
    "--disable-gpu",
    "--disable-extensions",
    "--no-first-run",
    "--no-default-browser-check",
    "--no-proxy-server",
    "--remote-debugging-address=127.0.0.1",
    `--remote-debugging-port=${CDP_PORT}`,
    `--user-data-dir=${profilePath}`,
    "--window-size=1440,1100",
    `http://${HOST}:${SITE_PORT}${HELPER_PATH}`
  ];
  if (process.platform === "linux" && typeof process.getuid === "function" && process.getuid() === 0) args.unshift("--no-sandbox");
  chrome = spawn(executable, args, {
    detached: process.platform !== "win32",
    stdio: "ignore",
    windowsHide: true
  });
  chrome.once("error", error => { failure ||= error; });
}

async function fetchTargets() {
  const response = await fetch(`http://${HOST}:${CDP_PORT}/json/list`);
  if (!response.ok) throw new Error(`Chrome DevTools endpoint returned HTTP ${response.status}.`);
  return response.json();
}

async function waitForTarget(predicate, timeoutMs = WAIT_MS) {
  const end = Date.now() + timeoutMs;
  let lastError = null;
  while (Date.now() < end) {
    try {
      const targets = await fetchTargets();
      const target = targets.find(item => item.type === "page" && predicate(item));
      if (target) return target;
    } catch (error) { lastError = error; }
    if (chrome?.exitCode !== null && chrome?.exitCode !== undefined) {
      throw new Error(`Chrome exited with code ${chrome.exitCode}${lastError ? ` (${lastError.message})` : ""}.`);
    }
    await delay(250);
  }
  throw new Error(`Timed out waiting for Chrome page${lastError ? `: ${lastError.message}` : ""}.`);
}

async function connectPage(predicate) {
  const target = await waitForTarget(predicate);
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Timed out connecting to Chrome DevTools.")), 10000);
    socket.addEventListener("open", () => { clearTimeout(timer); resolve(); }, { once: true });
    socket.addEventListener("error", () => { clearTimeout(timer); reject(new Error("Could not connect to the Chrome DevTools page.")); }, { once: true });
  });
  let nextId = 0;
  const pending = new Map();
  socket.addEventListener("message", event => {
    let message;
    try { message = JSON.parse(event.data); }
    catch (_) { return; }
    if (message.id === undefined) return;
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    clearTimeout(entry.timer);
    if (message.error) entry.reject(new Error(message.error.message || "Chrome DevTools command failed."));
    else entry.resolve(message.result || {});
  });
  socket.addEventListener("close", () => {
    for (const entry of pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(new Error("Chrome page navigated or closed."));
    }
    pending.clear();
  });

  function send(method, params = {}, timeoutMs = 10000) {
    const id = ++nextId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Chrome DevTools ${method} timed out.`));
      }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async function evaluate(expression, timeoutMs = 15000) {
    const result = await send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true
    }, timeoutMs);
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text || "Browser script failed.");
    }
    return result.result?.value;
  }

  const connection = {
    target,
    socket,
    send,
    evaluate,
    close: () => {
      socket.close();
      if (pageConnection === connection) pageConnection = null;
    }
  };
  pageConnection = connection;
  return connection;
}

async function readBrowserStatus(connection) {
  return connection.evaluate(`(async () => {
    const lockName = "meeting-session:${TOPIC_SLUG}/${SESSION_ID}";
    const lockEnd = Date.now() + ${WAIT_MS};
    while (Date.now() < lockEnd) {
      const locks = await navigator.locks.query();
      if (!locks.held.some(lock => lock.name === lockName)) {
        await new Promise(resolve => setTimeout(resolve, 200));
        const confirm = await navigator.locks.query();
        if (!confirm.held.some(lock => lock.name === lockName)) break;
      }
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    const pendingLocks = await navigator.locks.query();
    if (pendingLocks.held.some(lock => lock.name === lockName)) throw new Error("The initial session recovery lock did not release before import.");
    const input = document.getElementById("agentResultFileInput");
    const response = await fetch(${JSON.stringify(RESULT_PATH)}, { cache: "no-store" });
    if (!response.ok) throw new Error("Fixture fetch HTTP " + response.status);
    const file = new File([await response.text()], "agent-result.json", { type: "application/json" });
    const transfer = new DataTransfer();
    transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));

    const status = document.getElementById("agentResultImportStatus");
    const end = Date.now() + ${WAIT_MS};
    while ((status.hidden || status.dataset.state === "working") && Date.now() < end) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    await new Promise(resolve => setTimeout(resolve, 300));
    const body = document.body.innerText;
    const root = await navigator.storage.getDirectory();
    const temp = await root.getDirectoryHandle("meeting-dashboard-temporary");
    const base = await temp.getDirectoryHandle("Antigravity_Meetings");
    const topics = await base.getDirectoryHandle("topics");
    const topic = await topics.getDirectoryHandle(${JSON.stringify(TOPIC_SLUG)});
    const session = await (await topic.getDirectoryHandle("sessions")).getDirectoryHandle(${JSON.stringify(SESSION_ID)});
    const readJson = async (directory, name) => JSON.parse(await (await (await directory.getFileHandle(name)).getFile()).text());
    const names = async directory => {
      const values = [];
      for await (const [name] of directory.entries()) values.push(name);
      return values.sort();
    };
    const state = await readJson(session, "session_state.json");
    const projection = await readJson(session, "dashboard_data.json");
    const pm = await readJson(session, "pm_state.json");
    const audio = await session.getDirectoryHandle("audio");
    return {
      status: status.dataset.state,
      message: status.innerText,
      pendingVisible: body.includes("驗證瀏覽器端 Agent JSON 匯入"),
      transcriptVisible: body.includes("Synthetic browser import citation."),
      inbox: await names(await audio.getDirectoryHandle("inbox")),
      processed: await names(await audio.getDirectoryHandle("processed")),
      processedFiles: state.processed_files?.length || 0,
      analysisRevisions: state.analysis_revisions?.length || 0,
      dashboardPending: projection.pending_items?.length || 0,
      dashboardTranscripts: projection.live_transcripts?.length || 0,
      pmRevision: pm.revision,
      pmPending: pm.pending_items?.length || 0
    };
  })()`, WAIT_MS + 5000);
}

async function verifySessionStateInitializationInChrome(connection) {
  const result = await connection.evaluate(`(async () => {
    const originRoot = await navigator.storage.getDirectory();
    const temporaryDirectory = await originRoot.getDirectoryHandle("meeting-dashboard-temporary", { create: true });
    const rootHandle = {
      name: "Browser Temporary Workspace",
      kind: "directory",
      getDirectoryHandle: (name, options) => temporaryDirectory.getDirectoryHandle(name, options)
    };
    const base = await rootHandle.getDirectoryHandle("Antigravity_Meetings", { create: true });
    const topics = await base.getDirectoryHandle("topics", { create: true });
    const topic = await topics.getDirectoryHandle(${JSON.stringify(TOPIC_SLUG)}, { create: true });
    const sessions = await topic.getDirectoryHandle("sessions", { create: true });
    const sessionId = ${JSON.stringify(INITIALIZATION_SESSION_ID)};
    const session = await sessions.getDirectoryHandle(sessionId, { create: true });
    const options = {
      rootHandle,
      topicSlug: ${JSON.stringify(TOPIC_SLUG)},
      sessionId,
      title: "Synthetic Chrome state initialization",
      createdAt: "2026-12-14T00:00:00.000Z"
    };
    const first = await BrowserAgentResultPipeline.initializeSessionState(options);
    const stateHandle = await session.getFileHandle("session_state.json", { create: false });
    const firstText = await (await stateHandle.getFile()).text();
    const second = await BrowserAgentResultPipeline.initializeSessionState({ ...options, title: "Must not overwrite" });
    const secondText = await (await stateHandle.getFile()).text();
    const rollback = await BrowserAgentResultPipeline.rollbackSessionInitialization({
      rootHandle, topicSlug: options.topicSlug, sessionId, expectedState: first.state
    });
    let missingAfterRollback = false;
    try { await session.getFileHandle("session_state.json", { create: false }); }
    catch (error) { missingAfterRollback = error.name === "NotFoundError"; }
    return { firstCreated: first.created, title: first.state.title, secondCreated: second.created,
      unchangedOnRetry: firstText === secondText, rollbackRemoved: rollback.removed, missingAfterRollback };
  })()`);
  if (!result?.firstCreated || result.title !== "Synthetic Chrome state initialization" || result.secondCreated ||
      !result.unchangedOnRetry || !result.rollbackRemoved || !result.missingAfterRollback) {
    throw new Error(`Chrome OPFS session-state initialization/rollback failed: ${JSON.stringify(result)}.`);
  }
  console.log("Chrome OPFS session-state initialization, no-overwrite retry, and guarded rollback: passed.");
}

async function waitForDashboard() {
  const end = Date.now() + WAIT_MS;
  let currentUrls = [];
  let helperStatus = "unavailable";
  let lastError = null;
  let connection = null;
  while (Date.now() < end) {
    try {
      const targets = await fetchTargets();
      const pages = targets.filter(item => item.type === "page");
      currentUrls = pages.map(item => item.url);
      const dashboard = pages.find(item => {
        const pathname = new URL(item.url).pathname;
        return pathname === "/index.html" || pathname === "/dist/index.html";
      });
      if (dashboard) {
        connection = await connectPage(item => item.webSocketDebuggerUrl === dashboard.webSocketDebuggerUrl);
        break;
      }
      const helper = pages.find(item => item.url.includes("opfs-seed.html"));
      if (helper) {
        const inspector = await connectPage(item => item.webSocketDebuggerUrl === helper.webSocketDebuggerUrl);
        helperStatus = await inspector.evaluate("document.getElementById('status')?.innerText || 'status node missing'");
        inspector.close();
        if (helperStatus.includes("建立失敗")) {
          throw new Error(`OPFS helper reported a seed failure at ${helper.url}: ${helperStatus}`);
        }
      }
    } catch (error) {
      if (error.message.includes("OPFS helper reported")) throw error;
      lastError = error;
    }
    await delay(250);
  }
  if (!connection) {
    throw new Error(`Timed out waiting for the dashboard. Current Chrome page URLs: ${JSON.stringify(currentUrls)}; helper status: ${helperStatus}; last CDP error: ${lastError?.message || "none"}; served routes: ${servedRoutes.slice(-20).join(", ") || "none"}.`);
  }
  const ready = await connection.evaluate(`(async () => {
    const end = Date.now() + ${WAIT_MS};
    const topic = document.getElementById("topicSelector");
    const session = document.getElementById("sessionSelector");
    const dashboard = document.getElementById("dashboardMain");
    const ready = () => document.readyState === "complete" &&
      topic?.value === ${JSON.stringify(TOPIC_SLUG)} && session?.value === ${JSON.stringify(SESSION_ID)} &&
      dashboard && !dashboard.hasAttribute("aria-busy") && !dashboard.inert;
    while (!ready() && Date.now() < end) {
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    return {
      ready: document.readyState === "complete", modelReady: ready(),
      dashboardInert: dashboard?.inert ?? null, ariaBusy: dashboard?.getAttribute("aria-busy") ?? null,
      sessionModelReady: typeof sessionModelReady === "undefined" ? null : sessionModelReady,
      identityMatches: typeof hasMatchingSessionModelIdentity === "function" ? hasMatchingSessionModelIdentity() : null,
      currentIdentity: typeof currentSessionModelIdentity === "undefined" ? null : currentSessionModelIdentity,
      topic: topic?.value, session: session?.value, body: document.body.innerText.slice(0, 500)
    };
  })()`, WAIT_MS + 5000);
  if (!ready?.ready || !ready.modelReady || ready.topic !== TOPIC_SLUG || ready.session !== SESSION_ID) {
    throw new Error(`Synthetic dashboard did not load the expected topic/session: ${JSON.stringify(ready)}; served routes: ${servedRoutes.slice(-20).join(", ") || "none"}.`);
  }
  return connection;
}

async function tryCleanupFixture() {
  if (!chrome || chrome.exitCode !== null) return;
  cleanupAttempted = true;
  try {
    const hasQaTopic = pageConnection
      ? await pageConnection.evaluate(`(async () => {
          try {
            const root = await navigator.storage.getDirectory();
            const temp = await root.getDirectoryHandle("meeting-dashboard-temporary", { create: false });
            const base = await temp.getDirectoryHandle("Antigravity_Meetings", { create: false });
            const topics = await base.getDirectoryHandle("topics", { create: false });
            await topics.getDirectoryHandle(${JSON.stringify(TOPIC_SLUG)}, { create: false });
            return true;
          } catch (error) {
            if (error.name === "NotFoundError") return false;
            throw error;
          }
        })()`)
      : false;
    if (!hasQaTopic) {
      console.log("Synthetic OPFS topic cleanup: skipped (fixture topic was not created).");
      return;
    }
    pageConnection?.close();
    pageConnection = await connectPage(item => item.url.includes("/index.html") || item.url.includes("opfs-seed.html"));
    await pageConnection.send("Page.navigate", { url: `http://${HOST}:${SITE_PORT}${HELPER_PATH}` });
    pageConnection.close();
    pageConnection = await connectPage(item => item.url.includes("opfs-seed.html"));
    const result = await pageConnection.evaluate(`(async () => {
      document.getElementById("cleanup").click();
      const status = document.getElementById("status");
      const end = Date.now() + 10000;
      while (!status.innerText.includes("已移除") && Date.now() < end) await new Promise(resolve => setTimeout(resolve, 50));
      const root = await navigator.storage.getDirectory();
      const temp = await root.getDirectoryHandle("meeting-dashboard-temporary");
      const base = await temp.getDirectoryHandle("Antigravity_Meetings");
      const topics = await base.getDirectoryHandle("topics");
      const names = [];
      for await (const [name] of topics.entries()) names.push(name);
      return { message: status.innerText, remainingQaTopic: names.includes(${JSON.stringify(TOPIC_SLUG)}) };
    })()`);
    if (!result?.message.includes("已移除") || result.remainingQaTopic) {
      throw new Error(`Synthetic fixture cleanup could not be confirmed: ${JSON.stringify(result)}.`);
    }
    console.log("Synthetic OPFS topic cleanup: passed.");
  } catch (error) {
    console.error(`Synthetic fixture cleanup: best-effort failed (${error.message}).`);
    if (!failure) failure = error;
  }
}

async function stopChrome() {
  if (!chrome) return;
  const child = chrome;
  const wasRunning = child.exitCode === null;
  if (process.platform === "win32" && child.pid) {
    await new Promise(resolve => {
      const killer = spawn("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
      killer.once("error", () => resolve());
      killer.once("exit", () => resolve());
      setTimeout(resolve, 5000).unref();
    });
  } else if (child.pid) {
    try { process.kill(-child.pid, "SIGTERM"); } catch (_) { try { child.kill("SIGTERM"); } catch (_) {} }
  }
  if (wasRunning) {
    await Promise.race([
      new Promise(resolve => child.once("exit", resolve)),
      delay(5000)
    ]);
  }
  if (child.exitCode === null && child.pid) {
    if (process.platform === "win32") {
      try { spawnSync("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true }); }
      catch (_) { try { child.kill("SIGKILL"); } catch (_) {} }
    } else {
      try { process.kill(-child.pid, "SIGKILL"); } catch (_) { try { child.kill("SIGKILL"); } catch (_) {} }
    }
    await Promise.race([new Promise(resolve => child.once("exit", resolve)), delay(2000)]);
  }
}

async function closeServer() {
  if (!server?.listening) return;
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  server = null;
}

async function cleanup() {
  if (cleanupPromise) return cleanupPromise;
  cleanupPromise = (async () => {
    const errors = [];
    const attempt = async action => {
      try { await action(); }
      catch (error) { errors.push(error); }
    };
    if (chrome && chrome.exitCode === null && !cleanupAttempted) await attempt(tryCleanupFixture);
    try { pageConnection?.close(); }
    catch (error) { errors.push(error); }
    pageConnection = null;
    await attempt(stopChrome);
    await attempt(closeServer);
    if (profilePath) {
      await attempt(async () => fs.rmSync(profilePath, { recursive: true, force: true }));
      if (!fs.existsSync(profilePath)) profilePath = null;
    }
    await attempt(() => assertPortFree(SITE_PORT, "Static test"));
    await attempt(() => assertPortFree(CDP_PORT, "Chrome DevTools"));
    if (errors.length) throw new AggregateError(errors, "One or more Chrome test cleanup steps failed.");
  })();
  return cleanupPromise;
}

async function main() {
  if (typeof WebSocket !== "function") {
    fail("This verifier requires Node.js 22 or newer with the built-in WebSocket API.");
  }
  if (!fs.existsSync(path.join(DIST_ROOT, "index.html"))) {
    fail("Built site not found. Run node scripts/build-static-site.js first.");
  }
  if (!fs.existsSync(path.join(FIXTURE_ROOT, "opfs-seed.html")) || !fs.existsSync(path.join(FIXTURE_ROOT, "agent-result.json"))) {
    fail("Synthetic browser acceptance fixture is incomplete.");
  }

  await assertPortFree(SITE_PORT, "Static test");
  await assertPortFree(CDP_PORT, "Chrome DevTools");
  await startServer();
  startChrome();
  await waitForTarget(item => item.url.includes("opfs-seed.html"));

  let helper = null;
  let helperReady = null;
  let helperLastError = null;
  const helperReadyExpression = `(async () => {
    const end = Date.now() + 10000;
    while ((document.readyState !== "complete" || !location.pathname.includes("opfs-seed.html") || !document.getElementById("seed") || !document.getElementById("status")) && Date.now() < end) {
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    return {
      ready: document.readyState === "complete" && location.pathname.includes("opfs-seed.html"),
      href: location.href,
      title: document.title,
      hasSeedButton: !!document.getElementById("seed"),
      status: document.getElementById("status")?.innerText || "status node missing",
      body: document.body.innerText.slice(0, 600)
    };
  })()`;
  const helperReadyDeadline = Date.now() + WAIT_MS;
  while ((!helperReady?.ready || !helperReady.hasSeedButton) && Date.now() < helperReadyDeadline) {
    try {
      helper = await connectPage(item => item.url.includes("opfs-seed.html"));
      helperReady = await helper.evaluate(helperReadyExpression, 12000);
      if (!helperReady?.ready || !helperReady.hasSeedButton) {
        helperLastError = new Error(JSON.stringify(helperReady));
        helper.close();
        helper = null;
      }
    } catch (error) {
      helperLastError = error;
      helper?.close();
      helper = null;
    }
    if ((!helperReady?.ready || !helperReady.hasSeedButton) && Date.now() < helperReadyDeadline) await delay(150);
  }
  if (!helperReady?.ready || !helperReady.hasSeedButton) {
    throw new Error(`OPFS helper did not finish loading before the seed action: ${JSON.stringify(helperReady)}; last CDP error: ${helperLastError?.message || "none"}; served routes: ${servedRoutes.slice(-20).join(", ") || "none"}.`);
  }
  let seedResult = null;
  try {
    seedResult = await helper.evaluate(`(async () => {
      document.getElementById("seed").click();
      const status = document.getElementById("status");
      const end = Date.now() + ${WAIT_MS};
      while (location.pathname.includes("opfs-seed.html") && !status.innerText.includes("建立失敗") && Date.now() < end) {
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      return { url: location.href, status: status.innerText };
    })()`, WAIT_MS + 5000);
  } catch (error) {
    // Chrome closes this page session when the helper navigates after seeding.
    if (!/navigated or closed|execution context was destroyed/i.test(error.message)) throw error;
  }
  if (seedResult?.url.includes("opfs-seed.html")) {
    helper.close();
    throw new Error(`Could not seed the synthetic OPFS session: ${seedResult.status || "helper did not navigate"}.`);
  }
  if (seedResult?.status.includes("即將開啟 Dashboard")) {
    try {
      await helper.send("Page.navigate", { url: `http://${HOST}:${SITE_PORT}/dist/index.html` }, 5000);
    } catch (_) {
      // The helper may already have completed its own navigation.
    }
  }
  helper.close();
  pageConnection = await waitForDashboard();

  await verifySessionStateInitializationInChrome(pageConnection);

  const importResult = await readBrowserStatus(pageConnection);
  if (importResult.status !== "success" || !importResult.message.includes("seg_browser_qa r1")) {
    throw new Error(`Agent result did not publish successfully: ${JSON.stringify(importResult)}.`);
  }
  if (!importResult.pendingVisible || !importResult.transcriptVisible) {
    throw new Error("Published synthetic action or transcript was not rendered in the dashboard.");
  }
  if (importResult.inbox.length !== 0 || !importResult.processed.includes("seg_browser_qa.webm") ||
      importResult.processedFiles !== 1 || importResult.analysisRevisions !== 1 ||
      importResult.dashboardPending !== 1 || importResult.dashboardTranscripts !== 1 ||
      importResult.pmRevision !== 0 || importResult.pmPending !== 0) {
    throw new Error(`OPFS publication or PM-state invariants failed: ${JSON.stringify(importResult)}.`);
  }
  console.log("Chrome Agent import handler and OPFS publication: passed.");

  try { await pageConnection.send("Page.reload", { ignoreCache: true }, 3000); }
  catch (_) { /* Chrome may close the page session while reloading. */ }
  pageConnection.close();
  pageConnection = await waitForDashboard();
  const reloadResult = await pageConnection.evaluate(`(async () => {
    const end = Date.now() + ${WAIT_MS};
    while (document.readyState !== "complete" && Date.now() < end) await new Promise(resolve => setTimeout(resolve, 50));
    const body = document.body.innerText;
    return { ready: document.readyState === "complete", pendingVisible: body.includes("驗證瀏覽器端 Agent JSON 匯入"), transcriptVisible: body.includes("Synthetic browser import citation.") };
  })()`);
  if (!reloadResult?.ready || !reloadResult.pendingVisible || !reloadResult.transcriptVisible) {
    throw new Error(`Published result was not visible after page reload: ${JSON.stringify(reloadResult)}.`);
  }
  console.log("OPFS data and dashboard rendering after reload: passed.");

  await tryCleanupFixture();
  cleanupAttempted = true;
  if (failure) throw failure;
}

for (const [signal, code] of [["SIGINT", 130], ["SIGTERM", 143]]) {
  process.once(signal, () => {
    signalCode = code;
    process.exitCode = code;
    cleanup().catch(error => {
      console.error(`Cleanup after ${signal} failed: ${error.message || error}`);
      process.exit(code);
    }).finally(() => process.exit(code));
  });
}

(async () => {
  try {
    await main();
  } catch (error) {
    failure = error;
  } finally {
    try { await cleanup(); }
    catch (error) { failure ||= error; }
  }
  if (failure) {
    console.error(`Chrome browser import verification failed: ${failure.stack || failure.message || failure}`);
    process.exitCode = signalCode || 1;
    return;
  }
  if (signalCode) {
    process.exitCode = signalCode;
    return;
  }
  console.log(`Ports ${SITE_PORT} and ${CDP_PORT} are closed; temporary Chrome profile removed.`);
  console.log("Limit: DataTransfer file-input injection does not test the native file picker, microphone, real STT, HTTPS deployment, or other platforms.");
})().catch(error => {
  console.error(error.stack || error);
  process.exitCode = 1;
});
