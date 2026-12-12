(function (root) {
  "use strict";

  const MAX_PROMPT_TOKENS = 220;
  const MAX_TERMS = 32;
  const MAX_TERM_LENGTH = 96;

  function normalizeTerms(items) {
    const seen = new Set();
    return (Array.isArray(items) ? items : []).map(item => ({
      term_id: String(item?.term_id || ""),
      term: String(item?.term || "").trim().slice(0, MAX_TERM_LENGTH)
    })).filter(item => {
      const key = item.term.toLocaleLowerCase();
      if (!item.term_id || !key || seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, MAX_TERMS);
  }

  function encodePrompt(tokenizer, terms) {
    const normalized = normalizeTerms(terms);
    if (!normalized.length) return { terms: [], promptIds: [] };
    if (!tokenizer || typeof tokenizer.encode !== "function") {
      return { terms: normalized, promptIds: [], reason: "Whisper tokenizer is unavailable." };
    }
    const encoded = tokenizer.encode(`<|startofprev|> ${normalized.map(item => item.term).join(", ")}`, { add_special_tokens: false });
    const values = Array.isArray(encoded) ? encoded : (encoded?.data ? Array.from(encoded.data) : Array.from(encoded || []));
    const promptIds = values.map(Number).filter(value => Number.isInteger(value) && value >= 0).slice(0, MAX_PROMPT_TOKENS);
    if (!promptIds.length) return { terms: normalized, promptIds: [], reason: "Whisper tokenizer returned no prompt token IDs." };
    return { terms: normalized, promptIds };
  }

  function sliceSequences(outputs, promptLength) {
    if (!promptLength) return outputs;
    if (outputs?.sequences && typeof outputs.sequences.slice === "function") {
      return { ...outputs, sequences: outputs.sequences.slice(null, [promptLength, null]) };
    }
    if (outputs && typeof outputs.slice === "function") return outputs.slice(null, [promptLength, null]);
    return outputs;
  }

  function install(model) {
    if (!model || typeof model.generate !== "function" || typeof model._retrieve_init_tokens !== "function" || typeof model._extract_token_timestamps !== "function") {
      return { enabled: false, reason: "Whisper generation hooks are unavailable in this runtime." };
    }
    if (model.__caseTermPromptInstalled) return { enabled: true };
    const originalGenerate = model.generate;
    const originalRetrieve = model._retrieve_init_tokens;
    const originalExtractTimestamps = model._extract_token_timestamps;
    Object.defineProperty(model, "__caseTermPromptInstalled", { value: true, configurable: false });
    Object.defineProperty(model, "__caseTermPromptIds", { value: [], writable: true, configurable: false });

    model.generate = async function (options = {}) {
      const promptIds = this.__caseTermPromptIds;
      if (!Array.isArray(promptIds) || !promptIds.length) return originalGenerate.call(this, options);
      const modelInstance = this;
      const promptLength = promptIds.length;
      this._retrieve_init_tokens = function (config) {
        return [...promptIds, ...originalRetrieve.call(modelInstance, config)];
      };
      this._extract_token_timestamps = function (outputs, ...args) {
        return originalExtractTimestamps.call(modelInstance, sliceSequences(outputs, promptLength), ...args);
      };
      try {
        const generated = await originalGenerate.call(this, options);
        return sliceSequences(generated, promptLength);
      } finally {
        this._retrieve_init_tokens = originalRetrieve;
        this._extract_token_timestamps = originalExtractTimestamps;
      }
    };
    return { enabled: true };
  }

  function prepare(model, tokenizer, terms) {
    const normalized = normalizeTerms(terms);
    if (!normalized.length) {
      if (model && model.__caseTermPromptInstalled) model.__caseTermPromptIds = [];
      return { enabled: false, reason: null, terms: [], termIds: [], promptTokenCount: 0 };
    }
    const installed = install(model);
    if (!installed.enabled) return { ...installed, terms: [], termIds: [], promptTokenCount: 0 };
    let encoded;
    try {
      encoded = encodePrompt(tokenizer, normalized);
    } catch (error) {
      model.__caseTermPromptIds = [];
      return {
        enabled: false,
        reason: error?.message || String(error),
        terms: [],
        termIds: [],
        promptTokenCount: 0
      };
    }
    model.__caseTermPromptIds = encoded.promptIds;
    return {
      enabled: encoded.promptIds.length > 0,
      reason: encoded.reason || null,
      terms: encoded.promptIds.length ? encoded.terms.map(item => item.term) : [],
      termIds: encoded.promptIds.length ? encoded.terms.map(item => item.term_id) : [],
      promptTokenCount: encoded.promptIds.length
    };
  }

  const api = { MAX_PROMPT_TOKENS, normalizeTerms, encodePrompt, install, prepare };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.WhisperPromptSupport = api;
})(typeof self !== "undefined" ? self : globalThis);
