const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const dashboardPath = path.resolve(__dirname, "../Antigravity_Meetings/dashboard.html");
const html = fs.readFileSync(dashboardPath, "utf8");
const scriptBlocks = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(match => match[1]).filter(script => script.trim());
assert.equal(scriptBlocks.length, 1, "dashboard has one inline application script");
for (const script of scriptBlocks) new Function(script);

const workspaceStorePosition = html.indexOf('src="./browser_workspace_store.js"');
const pipelinePosition = html.indexOf('src="./browser_agent_result_pipeline.js"');
assert.notEqual(workspaceStorePosition, -1, "dashboard loads the browser workspace store");
assert.ok(workspaceStorePosition < pipelinePosition, "workspace storage is loaded before the Agent pipeline");
assert.doesNotMatch(html, /loadScriptDynamically|document\.createElement\(["']script["']\)/,
  "workspace data is not fetched or executed as a website script");

assert.match(html, /async function initDashboard\(\)[\s\S]{0,1000}detectAndPromptDirectoryAuthorization\(\)/,
  "startup initializes browser storage and restores an optional workspace selection");
assert.match(html, /async function detectAndPromptDirectoryAuthorization\(\)[\s\S]{0,1800}createTemporaryRootHandle\(\)/,
  "a browser temporary workspace is created when no local directory is selected");
assert.match(html, /async function onDirectoryGranted\(\)[\s\S]{0,1000}workspaceStore\.loadWorkspaceIndex\(grantedRoot\)/,
  "directory authorization loads the index from the selected directory");
assert.match(html, /function loadCurrentSession\(isManualRefresh = false\)[\s\S]{0,2500}BrowserWorkspaceStore\.loadSessionData\(capturedRoot, topicSlug, sessionId\)/,
  "session reload reads selected-directory files");
assert.match(html, /function refreshSessionInBackground\(\)[\s\S]{0,1800}BrowserWorkspaceStore\.loadSessionData\(rootHandle, topicSlug, sessionId\)/,
  "background refresh reads selected-directory files");
assert.match(html, /async function writeBackWorkspaceIndex\([\s\S]{0,500}BrowserWorkspaceStore\.saveWorkspaceIndex\(rootHandle, workspaceIndex\)/,
  "workspace index writes stay in the selected directory");
assert.match(html, /BrowserWorkspaceStore\.saveSessionData\(rootHandle, data\.topic_slug, data\.session_id, data\)/,
  "Agent projections write through the selected-directory storage port");

console.log("Dashboard browser workspace flow: inline code compiles; OPFS temporary storage and selected FSA workspace share one safe index/session read and write path.");
