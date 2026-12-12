const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = relative => fs.readFileSync(path.join(root, relative), "utf8");
const prompt = read("agent_pipeline/AGENT_SESSION_PROMPT.md");
const dashboard = read("Antigravity_Meetings/dashboard.html");
const runbook = read("agent_pipeline/AGENT_RUNBOOK.md");
const contract = read("docs/LOCAL_STT_DATA_CONTRACT.md");
const analysisPrompt = read("agent_pipeline/analysis_prompt_template.md");
const recovery = read("Antigravity_Meetings/local_stt_transcript_recovery.js");

assert.match(recovery, /instruction:\s*"Analyze transcript text only\. Do not request, locate, or transmit audio bytes\."/);
assert.match(prompt, /`instruction` 要求不傳音訊/);
assert.doesNotMatch(prompt, /text_only_instruction/);
for (const field of ["schema_version", "adapter", "segment_id", "audio_sha256", "transcript_id", "transcript_revision", "source_audio", "transcript_text", "case_task_context"]) {
  assert.ok(prompt.includes(field), `agent prompt names handoff field ${field}`);
}
assert.match(prompt, /analysis_handoff\/<segment>\.r<n>\.json/);
assert.match(prompt, /publish_agent_result\.ps1/);
assert.match(prompt, /不覆寫/);
assert.match(prompt, /15 秒再掃描/);
assert.match(prompt, /task ID、標題、結案目標與完成條件/);
assert.match(prompt, /不讀取、要求、解碼、複製或上傳任何音訊/);
assert.match(analysisPrompt, /不得執行 STT 或聲紋辨識/);
assert.match(analysisPrompt, /stage_summary\.stage.*主要討論議題/s);
assert.match(analysisPrompt, /下次會議追蹤/);
assert.match(analysisPrompt, /case_task_closure_candidates/);
assert.doesNotMatch(analysisPrompt, /精準逐字稿轉錄（STT）|跨時段發言者聲紋對齊|【PM 已鎖定講者名單】/,
  "local STT agent prompt must not assign STT, diarization, or unprovided speaker-roster work to the Agent");

const schemaStart = analysisPrompt.indexOf("## 輸出結構規範");
const sampleMatch = analysisPrompt.slice(schemaStart).match(/```json\s*([\s\S]*?)```/);
assert.ok(sampleMatch, "analysis prompt must include a parseable result example");
const sample = JSON.parse(sampleMatch[1]);
assert.equal(sample.schema_version, 1);
assert.equal(sample.adapter, "agent-session-result");
assert.equal(sample.transcript_id, "seg_002-r1");
assert.equal(sample.transcript_revision, 1);
assert.equal(sample.source_audio.segment_id, sample.segment_id);
const sampleTranscriptIds = new Set(sample.transcripts.map(item => item.id));
assert.deepEqual([...sampleTranscriptIds], ["seg_002-t0001", "seg_002-t0002"]);
for (const action of sample.extracted_actions) {
  assert.equal(action.type, "PENDING");
  assert.ok(sampleTranscriptIds.has(action.source_transcript_id), "action source must refer to an unchanged transcript row");
  const sourceRow = sample.transcripts.find(item => item.id === action.source_transcript_id);
  assert.ok(sourceRow.text.includes(action.source_quote), "action quote must be copied from its transcript row");
}
assert.match(runbook, /AGENT_SESSION_PROMPT\.md/);
assert.match(contract, /case_task_context/);

console.log("PASS: cross-agent session prompt matches Dashboard text-only handoff fields and Worker result paths.");
console.log("LIMIT: static prompt checks do not prove an Agent session stays active or produces valid results.");
