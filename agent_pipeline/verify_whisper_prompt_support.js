const assert = require("node:assert/strict");
const support = require("../Antigravity_Meetings/vendor/whisper_prompt_support.js");

function tensor(values) {
  return {
    values,
    slice(_dimension, [start, end]) { return tensor(values.slice(start, end ?? values.length)); }
  };
}

const model = {
  _retrieve_init_tokens() { return [1, 2, 3]; },
  _extract_token_timestamps(outputs) { return outputs.sequences.values.slice(); },
  async generate() {
    const promptAndInit = this._retrieve_init_tokens({});
    const outputs = { sequences: tensor([...promptAndInit, 40, 41]) };
    outputs.token_timestamps = this._extract_token_timestamps(outputs, [], 100);
    return outputs;
  }
};
const tokenizer = {
  encode(text, options) {
    assert.equal(options.add_special_tokens, false);
    assert.match(text, /^<\|startofprev\|> /);
    return [91, 92];
  }
};

async function main() {
  const prepared = support.prepare(model, tokenizer, [
    { term_id: "term-1", term: "專有詞" },
    { term_id: "term-2", term: " 專有詞 " },
    { term_id: "term-3", term: "Device-X" }
  ]);
  assert.equal(prepared.enabled, true);
  assert.deepEqual(prepared.terms, ["專有詞", "Device-X"]);
  assert.deepEqual(prepared.termIds, ["term-1", "term-3"]);
  assert.equal(prepared.promptTokenCount, 2);

  const output = await model.generate({});
  assert.deepEqual(output.sequences.values, [1, 2, 3, 40, 41], "prompt tokens are stripped from transcript output");
  assert.deepEqual(output.token_timestamps, [1, 2, 3, 40, 41], "timestamp alignment excludes prompt tokens");

  const noTerms = support.prepare(model, tokenizer, []);
  assert.equal(noTerms.enabled, false);
  assert.deepEqual((await model.generate({})).sequences.values, [1, 2, 3, 40, 41], "empty glossary restores plain Whisper prefix behavior");
  const unavailable = support.prepare(model, null, [{ term_id: "term-1", term: "專有詞" }]);
  assert.equal(unavailable.enabled, false);
  assert.match(unavailable.reason, /tokenizer is unavailable/);
  const tokenizerFailure = support.prepare(model, {
    encode() { throw new Error("tokenizer initialization failed"); }
  }, [{ term_id: "term-1", term: "專有詞" }]);
  assert.equal(tokenizerFailure.enabled, false);
  assert.equal(tokenizerFailure.reason, "tokenizer initialization failed");
  assert.deepEqual(model.__caseTermPromptIds, [], "tokenizer errors clear prior prompt IDs to prevent stale terms");
  assert.deepEqual((await model.generate({})).sequences.values, [1, 2, 3, 40, 41], "tokenizer errors preserve unprompted recognition");
  console.log("PASS: active glossary terms are tokenized as a Whisper initial prompt, deduplicated, excluded from output text, and excluded from timestamp alignment.");
  console.log("PASS: empty, unavailable, or throwing glossary input falls back to unprompted Whisper generation and clears stale prompts.");
}

main().catch(error => { console.error(error); process.exitCode = 1; });
