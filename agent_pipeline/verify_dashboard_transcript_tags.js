const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");

const dashboardPath = path.resolve(__dirname, "../Antigravity_Meetings/dashboard.html");
const dashboardHtml = fs.readFileSync(dashboardPath, "utf8");
const scriptBlocks = [...dashboardHtml.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(match => match[1]).filter(script => script.trim());
assert.equal(scriptBlocks.length, 1, "dashboard has one inline application script");
for (const script of scriptBlocks) new Function(script);
assert.match(scriptBlocks[0], /const tagHtml = transcriptTagsHtml\(t\.tags\)/);
assert.doesNotMatch(scriptBlocks[0], /t\.tags\.join\(/);
assert.doesNotMatch(scriptBlocks[0], /escapeJs\(/);
assert.match(scriptBlocks[0], /copyPrompt\(\$\{escapeJsArgument\(item\.prompt\)\}\)/);
assert.match(scriptBlocks[0], /confirmPendingItem\(\$\{escapeJsArgument\(item\.id\)\}, this\)/);
assert.match(scriptBlocks[0], /selectSessionFromModal\(\$\{escapeJsArgument\(s\.session_id\)\}\)/);
assert.match(scriptBlocks[0], /\$\{escapeHtml\(s\.unresolved_count \|\| 0\)\}/);
assert.match(scriptBlocks[0], /\$\{escapeHtml\(s\.confirmed_count \|\| 0\)\}/);

const context = vm.createContext({
  console,
  Date,
  localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
  document: { getElementById() { return null; } },
  window: { addEventListener() {} },
  setTimeout() {}
});
vm.runInContext(scriptBlocks[0], context);

assert.equal(context.transcriptTagsHtml(["決議", "待確認"]), '<span class="transcript-tag">(決議, 待確認)</span>');
const hostileTagHtml = context.transcriptTagsHtml(['<img src=x onerror="alert(1)">', "A&B"]);
assert.equal(hostileTagHtml, '<span class="transcript-tag">(&lt;img src=x onerror=&quot;alert(1)&quot;&gt;, A&amp;B)</span>');
assert.doesNotMatch(hostileTagHtml, /<img/);
assert.equal(context.transcriptTagsHtml([]), "");

const hostileValue = `x" onmouseover=alert(1) x='\\</button><img src=x onerror=alert(2)> & &quot;&#x22;\r\n下一行`;
const encodedArgument = context.escapeJsArgument(hostileValue);
assert.ok(!encodedArgument.includes('"'), "escaped JavaScript argument must not terminate a double-quoted HTML attribute");
assert.ok(!encodedArgument.includes("<") && !encodedArgument.includes(">"), "argument must not introduce markup into the HTML attribute");
const decodedArgument = encodedArgument
  .replace(/&quot;/g, '"')
  .replace(/&lt;/g, "<")
  .replace(/&gt;/g, ">")
  .replace(/&amp;/g, "&");
assert.equal(JSON.parse(decodedArgument), hostileValue, "the browser-decoded argument must preserve the original value");

console.log("PASS: transcript tags keep their visible text while HTML metacharacters are escaped before innerHTML insertion.");
console.log("PASS: synthetic markup-like tags cannot create an element or event-handler attribute in the generated HTML string.");
console.log("PASS: JavaScript arguments remain attribute-safe and preserve their exact value after HTML entity decoding.");
