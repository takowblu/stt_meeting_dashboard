#!/usr/bin/env node

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const repositoryRoot = path.resolve(__dirname, "..");
const verifierDirectory = path.join(repositoryRoot, "agent_pipeline");
const verifiers = fs.readdirSync(verifierDirectory)
  .filter(file => /^verify_.*\.js$/i.test(file))
  .sort((left, right) => left.localeCompare(right));

if (verifiers.length === 0) {
  console.error(`No JavaScript verifiers found in ${verifierDirectory}`);
  process.exit(1);
}

let failures = 0;
for (const verifier of verifiers) {
  const verifierPath = path.join(verifierDirectory, verifier);
  console.log(`\n▶ ${path.relative(repositoryRoot, verifierPath)}`);
  const result = spawnSync(process.execPath, [verifierPath], {
    cwd: repositoryRoot,
    stdio: "inherit"
  });

  if (result.error) {
    console.error(`Could not start ${verifier}: ${result.error.message}`);
    failures += 1;
  } else if (result.status !== 0) {
    console.error(`Failed: ${verifier} (exit ${result.status ?? "unknown"})`);
    failures += 1;
  }
}

console.log(`\nJavaScript verifiers: ${verifiers.length - failures} passed, ${failures} failed.`);
process.exitCode = failures === 0 ? 0 : 1;
