const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const repositoryRoot = path.resolve(__dirname, "..");
const outputRoot = path.join(repositoryRoot, "dist");
const result = spawnSync(process.execPath, [path.join(repositoryRoot, "scripts/build-static-site.js")], {
  cwd: repositoryRoot,
  encoding: "utf8"
});
assert.equal(result.status, 0, result.stderr || result.stdout);
assert.ok(fs.existsSync(path.join(outputRoot, "index.html")), "build exposes dashboard at the static-site root");
assert.ok(fs.existsSync(path.join(outputRoot, "browser_workspace_store.js")), "workspace storage module is included");
assert.ok(fs.existsSync(path.join(outputRoot, "vendor/local_stt_worker.js")), "local STT worker is included");
assert.ok(fs.existsSync(path.join(outputRoot, "vendor/ort-wasm-simd-threaded.jsep.wasm")), "WASM runtime is served by the website");
assert.ok(!fs.existsSync(path.join(outputRoot, "topics")), "meeting workspace topics are excluded from deployment");
assert.ok(!fs.existsSync(path.join(outputRoot, "workspace_index.js")), "workspace index is excluded from deployment");
assert.ok(!fs.existsSync(path.join(outputRoot, "agent_worker.ps1")), "PowerShell workers are excluded from deployment");

function walk(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const absolute = path.join(directory, entry.name);
    return entry.isDirectory() ? walk(absolute) : [absolute];
  });
}
const files = walk(outputRoot);
assert.ok(files.length > 15, "site bundle contains its application and runtime assets");
assert.ok(files.every(file => !/\.(?:ps1|psm1)$/i.test(file)), "deployment contains no PowerShell files");
console.log("Static site packaging: app/runtime assets included; workspaces and PowerShell tools excluded.");
