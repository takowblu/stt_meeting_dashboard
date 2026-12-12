const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");

const dashboardPath = path.resolve(__dirname, "../Antigravity_Meetings/dashboard.html");
const dashboardHtml = fs.readFileSync(dashboardPath, "utf8");
const scriptBlocks = [...dashboardHtml.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(match => match[1]).filter(script => script.trim());
assert.equal(scriptBlocks.length, 1, "dashboard has one inline application script");
for (const script of scriptBlocks) new Function(script);

const context = vm.createContext({
  console,
  Date,
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  document: { getElementById: () => null },
  window: { addEventListener() {} },
  setTimeout() {}
});
vm.runInContext(scriptBlocks[0], context);
vm.runInContext(`
  promptQueue = [];
  promptCalls = 0;
  prompt = () => { promptCalls++; return promptQueue.shift(); };
  renderCalls = 0;
  renderSpeakerChips = () => { renderCalls++; };
  directoryWrites = [];
  writeBackSpeakerDirectory = async speaker => { directoryWrites.push({ ...speaker }); };
  pmWrites = 0;
  writeBackPmState = async () => { pmWrites++; };
  toastMessages = [];
  showToast = message => { toastMessages.push(message); };
  currentSessionData = { speakers: [{ id: "EXISTING", name: "既有講者", role: "成員" }] };
`, context);

function resetEffects() {
  context.promptCalls = 0;
  context.renderCalls = 0;
  context.directoryWrites = [];
  context.pmWrites = 0;
  context.toastMessages = [];
}

async function run() {
  const initialSpeakers = JSON.stringify(vm.runInContext("currentSessionData.speakers", context));
  context.promptQueue = [null];
  await context.promptAddSpeaker();
  assert.equal(context.promptCalls, 1, "canceling the name prompt does not ask for a role");
  assert.equal(JSON.stringify(vm.runInContext("currentSessionData.speakers", context)), initialSpeakers);
  assert.equal(context.renderCalls, 0);
  assert.equal(context.directoryWrites.length, 0);
  assert.equal(context.pmWrites, 0);
  assert.equal(context.toastMessages.length, 0);

  resetEffects();
  context.promptQueue = ["待取消講者", null];
  await context.promptAddSpeaker();
  assert.equal(context.promptCalls, 2);
  assert.equal(JSON.stringify(vm.runInContext("currentSessionData.speakers", context)), initialSpeakers);
  assert.equal(context.renderCalls, 0);
  assert.equal(context.directoryWrites.length, 0);
  assert.equal(context.pmWrites, 0);
  assert.equal(context.toastMessages.length, 0);

  vm.runInContext("currentSessionData.speakers = []", context);
  resetEffects();
  context.promptQueue = ["空白角色成員", ""];
  await context.promptAddSpeaker();
  let speakers = vm.runInContext("currentSessionData.speakers", context);
  assert.equal(speakers.length, 1);
  assert.equal(speakers[0].name, "空白角色成員");
  assert.equal(speakers[0].role, "成員");
  assert.equal(context.renderCalls, 1);
  assert.equal(context.directoryWrites.length, 1);
  assert.equal(context.directoryWrites[0].role, "成員");
  assert.equal(context.pmWrites, 1);
  assert.equal(context.toastMessages.length, 1);

  vm.runInContext("currentSessionData.speakers = []", context);
  resetEffects();
  context.promptQueue = ["明確成員角色", "成員"];
  await context.promptAddSpeaker();
  speakers = vm.runInContext("currentSessionData.speakers", context);
  assert.equal(speakers.length, 1);
  assert.equal(speakers[0].name, "明確成員角色");
  assert.equal(speakers[0].role, "成員");
  assert.equal(context.renderCalls, 1);
  assert.equal(context.directoryWrites.length, 1);
  assert.equal(context.directoryWrites[0].role, "成員");
  assert.equal(context.pmWrites, 1);

  vm.runInContext("currentSessionData.speakers = []", context);
  resetEffects();
  context.promptQueue = ["明確角色講者", "專案經理"];
  await context.promptAddSpeaker();
  speakers = vm.runInContext("currentSessionData.speakers", context);
  assert.equal(speakers.length, 1);
  assert.equal(speakers[0].name, "明確角色講者");
  assert.equal(speakers[0].role, "專案經理");
  assert.equal(context.renderCalls, 1);
  assert.equal(context.directoryWrites[0].role, "專案經理");
  assert.equal(context.pmWrites, 1);

  console.log("PASS: canceling the name or role prompt does not add, render, toast, or write either data store.");
  console.log("PASS: blank and explicit 成員 roles plus another explicit role retain existing save behavior.");
}

run().catch(error => {
  console.error("FAIL: speaker creation cancellation:", error);
  process.exitCode = 1;
});
