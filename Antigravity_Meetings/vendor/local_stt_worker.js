/* Local-only inference bridge. Model files are fetched from the pinned Hub revisions. */
async function loadLocalRuntime() {
  if (self.__TRANSFORMERS_RUNTIME) return;
  await import("./transformers-3.8.1.js");
  await import("./whisper_prompt_support.js");
}

const ASR_ADAPTERS = Object.freeze({
  "large-v3-turbo": Object.freeze({
    model: "onnx-community/whisper-large-v3-turbo_timestamped",
    revision: "b3f77bf9a8c4d5ea3415827033d1ffea7955fd9a",
    language: "chinese", webgpuDtype: "q4", wasmDtype: "q8"
  })
});
const DEFAULT_ASR_ADAPTER_ID = "large-v3-turbo";
const DEFAULT_ASR_ADAPTER = ASR_ADAPTERS[DEFAULT_ASR_ADAPTER_ID];
const requestedAdapter = new URL(self.location.href).searchParams.get("adapter");
if (requestedAdapter && requestedAdapter !== `${DEFAULT_ASR_ADAPTER.model}@${DEFAULT_ASR_ADAPTER.revision}`) {
  throw new Error("本產品固定使用 Whisper large-v3-turbo；拒絕切換 ASR 模型。");
}
const ACTIVE_ASR_ADAPTER_ID = DEFAULT_ASR_ADAPTER_ID;
const ACTIVE_ASR_ADAPTER = DEFAULT_ASR_ADAPTER;
const DIARIZATION_MODEL = "onnx-community/pyannote-segmentation-3.0";
const DIARIZATION_REVISION = "733a93b6473d019a773298e08cefa686894b1854";
const ASR_LANGUAGE = ACTIVE_ASR_ADAPTER.language;
const DIAGNOSTIC_LANGUAGE = new URL(self.location.href).searchParams.get("diagnostic-language");
if (DIAGNOSTIC_LANGUAGE && !["chinese", "english"].includes(DIAGNOSTIC_LANGUAGE)) {
  throw new Error("診斷語言只接受 chinese 或 english。");
}
const ACTIVE_ASR_LANGUAGE = DIAGNOSTIC_LANGUAGE || ASR_LANGUAGE;
const ASR_SAMPLE_RATE = 16000;
// The retained test_workspace harness can request WASM/q8 for same-input comparison; Dashboard never sets this.
const DIAGNOSTIC_DEVICE = new URL(self.location.href).searchParams.get("diagnostic-device");
const DIAGNOSTIC_TOKEN_TRACE = new URL(self.location.href).searchParams.get("diagnostic-token-trace") === "1";
let recognizer = null;
let diarizationProcessor = null;
let diarizationModel = null;
let diarizationError = null;
let activeConfig = null;
let runtimeModules = null;
let diarizationLoadPromise = null;

function post(type, payload = {}) { self.postMessage({ type, ...payload }); }

async function initialize({ streaming = false } = {}) {
  await loadLocalRuntime();
  runtimeModules = self.__TRANSFORMERS_RUNTIME || {};
  const { pipeline, env } = runtimeModules;
  if (!pipeline || !env) throw new Error("本機推論 runtime 未載入。");
  env.allowRemoteModels = true;
  env.allowLocalModels = false;
  env.useBrowserCache = true;
  env.backends.onnx.wasm.wasmPaths = new URL("./", self.location.href).href;
  let device = "wasm";
  let model = ACTIVE_ASR_ADAPTER.model;
  let dtype = ACTIVE_ASR_ADAPTER.wasmDtype;
  if (DIAGNOSTIC_DEVICE !== "wasm" && self.navigator.gpu && self.isSecureContext) {
    try {
      const adapter = await self.navigator.gpu.requestAdapter();
      if (adapter) { device = "webgpu"; dtype = ACTIVE_ASR_ADAPTER.webgpuDtype; }
    } catch (_) { /* Explicit CPU fallback below. */ }
  }
  const loadOptions = selected => ({
    revision: ACTIVE_ASR_ADAPTER.revision, device: selected.device, dtype: selected.dtype,
    progress_callback: event => post("progress", { event })
  });
  post("status", { status: "downloading", adapter: ACTIVE_ASR_ADAPTER_ID, device, dtype, model, revision: ACTIVE_ASR_ADAPTER.revision });
  try {
    recognizer = await pipeline("automatic-speech-recognition", model, loadOptions({ device, model, dtype }));
  } catch (error) {
    if (device !== "webgpu") throw error;
    post("status", { status: "fallback", adapter: ACTIVE_ASR_ADAPTER_ID, device: "wasm", model, revision: ACTIVE_ASR_ADAPTER.revision, reason: error.message || String(error) });
    device = "wasm"; dtype = ACTIVE_ASR_ADAPTER.wasmDtype;
    recognizer = await pipeline("automatic-speech-recognition", model, loadOptions({ device, model, dtype }));
  }
  activeConfig = { adapter: ACTIVE_ASR_ADAPTER_ID, device, dtype, model, revision: ACTIVE_ASR_ADAPTER.revision, language: ACTIVE_ASR_LANGUAGE };
  if (streaming) {
    diarizationProcessor = null;
    diarizationModel = null;
    diarizationError = "尚未載入講者分群模型；需要處理已保存音檔時再按需載入。";
  } else {
    await ensureDiarizationModel();
  }
  post("ready", {
    adapter: ACTIVE_ASR_ADAPTER_ID, device, dtype, model, revision: ACTIVE_ASR_ADAPTER.revision, language: ACTIVE_ASR_LANGUAGE, diarizationModel: DIARIZATION_MODEL,
    diarizationRevision: DIARIZATION_REVISION, diarizationStatus: streaming ? "skipped" : (diarizationError ? "unknown" : "ready"), diarizationError
  });
}

async function ensureDiarizationModel() {
  if (diarizationProcessor && diarizationModel) return true;
  if (diarizationLoadPromise) return diarizationLoadPromise;
  const { AutoProcessor, AutoModelForAudioFrameClassification } = runtimeModules || {};
  if (!AutoProcessor || !AutoModelForAudioFrameClassification) {
    diarizationError = "本機推論 runtime 不支援講者分群模型。";
    return false;
  }
  diarizationLoadPromise = (async () => {
    post("status", { status: "downloading_diarization", model: DIARIZATION_MODEL, revision: DIARIZATION_REVISION });
    const progress_callback = event => post("progress", { event });
    try {
      [diarizationProcessor, diarizationModel] = await Promise.all([
        AutoProcessor.from_pretrained(DIARIZATION_MODEL, { revision: DIARIZATION_REVISION, progress_callback }),
        AutoModelForAudioFrameClassification.from_pretrained(DIARIZATION_MODEL, {
          revision: DIARIZATION_REVISION, device: "wasm", dtype: "fp32", progress_callback
        })
      ]);
      diarizationError = null;
      return true;
    } catch (error) {
      diarizationProcessor = null;
      diarizationModel = null;
      diarizationError = error?.message || String(error);
      return false;
    } finally {
      diarizationLoadPromise = null;
    }
  })();
  return diarizationLoadPromise;
}

async function diarize(audio) {
  if (!diarizationProcessor || !diarizationModel) return [];
  const inputs = await diarizationProcessor(audio);
  const { logits } = await diarizationModel(inputs);
  return diarizationProcessor.post_process_speaker_diarization(logits, audio.length)?.[0] || [];
}

function prepareGlossary(message) {
  if (message.caseTermsLoadError) {
    if (recognizer?.model?.__caseTermPromptInstalled) recognizer.model.__caseTermPromptIds = [];
    return { enabled: false, terms: [], termIds: [], promptTokenCount: 0, reason: String(message.caseTermsLoadError) };
  }
  try {
    return WhisperPromptSupport.prepare(recognizer?.model, recognizer?.tokenizer || recognizer?.processor?.tokenizer, message.caseTerms);
  } catch (error) {
    if (recognizer?.model) recognizer.model.__caseTermPromptIds = [];
    return { enabled: false, terms: [], termIds: [], promptTokenCount: 0, reason: error?.message || String(error) };
  }
}

async function recognizeWithTokenTrace(audio, options) {
  if (!DIAGNOSTIC_TOKEN_TRACE) return { output: await recognizer(audio, options), tokenTrace: undefined };
  const tokenizer = recognizer?.tokenizer;
  const original = tokenizer?._decode_asr;
  if (typeof original !== "function") {
    return {
      output: await recognizer(audio, options),
      tokenTrace: { status: "unavailable", reason: "tokenizer._decode_asr hook is unavailable" }
    };
  }

  const ownDescriptor = Object.getOwnPropertyDescriptor(tokenizer, "_decode_asr");
  const trace = { status: "captured", calls: [] };
  const tracedDecode = function (...args) {
    const inputChunks = Array.isArray(args[0]) ? args[0] : [];
    const tokenChunks = inputChunks.map(chunk => ({
      tokens: chunk?.tokens && typeof chunk.tokens[Symbol.iterator] === "function"
        ? Array.from(chunk.tokens, token => typeof token === "bigint" ? token.toString() : token)
        : [],
      stride: chunk?.stride && typeof chunk.stride[Symbol.iterator] === "function"
        ? Array.from(chunk.stride, value => typeof value === "bigint" ? value.toString() : value)
        : null
    }));
    const result = Reflect.apply(original, this, args);
    trace.calls.push({
      tokenChunks,
      decodedText: Array.isArray(result) && typeof result[0] === "string" ? result[0] : null
    });
    return result;
  };

  try {
    tokenizer._decode_asr = tracedDecode;
    if (tokenizer._decode_asr !== tracedDecode) throw new Error("tokenizer._decode_asr hook could not be installed");
  } catch (error) {
    return {
      output: await recognizer(audio, options),
      tokenTrace: { status: "unavailable", reason: error?.message || String(error) }
    };
  }

  try {
    const output = await recognizer(audio, options);
    return { output, tokenTrace: trace };
  } finally {
    if (ownDescriptor) Object.defineProperty(tokenizer, "_decode_asr", ownDescriptor);
    else delete tokenizer._decode_asr;
  }
}

async function fallbackToWasm(error) {
  const { pipeline } = self.__TRANSFORMERS_RUNTIME || {};
  if (!pipeline) throw new Error("本機推論 runtime 未載入，無法切換 WASM/CPU。");
  const fallback = { adapter: ACTIVE_ASR_ADAPTER_ID, device: "wasm", model: ACTIVE_ASR_ADAPTER.model, revision: ACTIVE_ASR_ADAPTER.revision, dtype: ACTIVE_ASR_ADAPTER.wasmDtype, language: ACTIVE_ASR_LANGUAGE };
  post("status", {
    status: "fallback", ...fallback,
    reason: `WebGPU 推論失敗，改用 WASM/CPU 重試：${error?.message || String(error)}`
  });
  const fallbackRecognizer = await pipeline("automatic-speech-recognition", fallback.model, {
    revision: fallback.revision, device: "wasm", dtype: fallback.dtype,
    progress_callback: event => post("progress", { event })
  });
  recognizer = fallbackRecognizer;
  activeConfig = fallback;
}

function assignSpeakers(words, diarization) {
  const speakerIds = new Map();
  let nextSpeaker = 1;
  return words.map((word, index) => {
    const start = Number(word.timestamp?.[0] || 0);
    const end = Number(word.timestamp?.[1] ?? start);
    const overlaps = diarization.filter(item => item.start < end && item.end > start);
    if (!overlaps.length) return { transcript_id: `${currentSegmentId}-t${String(index + 1).padStart(4, "0")}`, start_ms: Math.max(0, Math.round(start * 1000)), end_ms: Math.max(0, Math.round(end * 1000)), speaker_id: "unknown", speaker_status: "unknown", speaker_confidence: 0, text: String(word.text || "").trim() };
    if (overlaps.length > 1) return { transcript_id: `${currentSegmentId}-t${String(index + 1).padStart(4, "0")}`, start_ms: Math.max(0, Math.round(start * 1000)), end_ms: Math.max(0, Math.round(end * 1000)), speaker_id: "overlap", speaker_status: "overlap", speaker_confidence: Math.min(...overlaps.map(item => Number(item.confidence || 0))), text: String(word.text || "").trim() };
    const match = overlaps[0];
    const confidence = Number(match.confidence || 0);
    if (confidence < 0.55) return { transcript_id: `${currentSegmentId}-t${String(index + 1).padStart(4, "0")}`, start_ms: Math.max(0, Math.round(start * 1000)), end_ms: Math.max(0, Math.round(end * 1000)), speaker_id: "unknown", speaker_status: "unknown", speaker_confidence: confidence, text: String(word.text || "").trim() };
    if (!speakerIds.has(match.id)) speakerIds.set(match.id, `speaker_${nextSpeaker++}`);
    return { transcript_id: `${currentSegmentId}-t${String(index + 1).padStart(4, "0")}`, start_ms: Math.max(0, Math.round(start * 1000)), end_ms: Math.max(0, Math.round(end * 1000)), speaker_id: speakerIds.get(match.id), speaker_status: "inferred", speaker_confidence: confidence, text: String(word.text || "").trim() };
  }).filter(item => item.text);
}

function validateWordTimestamps(words, audioDurationMs, itemLabel = "辨識詞") {
  if (!Array.isArray(words)) return;
  for (let index = 0; index < words.length; index++) {
    const word = words[index];
    if (!String(word?.text || "").trim()) continue;
    const timestamp = word.timestamp;
    const validTuple = Array.isArray(timestamp) && timestamp.length === 2 &&
      typeof timestamp[0] === "number" && typeof timestamp[1] === "number";
    const startSeconds = validTuple ? timestamp[0] : Number.NaN;
    const endSeconds = validTuple ? timestamp[1] : Number.NaN;
    const startMs = startSeconds * 1000;
    const endMs = endSeconds * 1000;
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs < 0 || endMs <= startMs || endMs > audioDurationMs) {
      const observed = validTuple ? `[${String(timestamp[0])}, ${String(timestamp[1])}] 秒` : "缺失或格式錯誤";
      const error = new Error(`本機 STT 第 ${index + 1} 個${itemLabel}時間戳 ${observed} 無效或超出 ${audioDurationMs} ms 音訊範圍；音訊已保留，未保存此逐字稿。`);
      error.retryable = false;
      throw error;
    }
  }
}

let currentSegmentId = "segment";

self.onmessage = async event => {
  const message = event.data || {};
  try {
    if (message.type === "init") return await initialize({ streaming: message.streaming === true });
    if (message.type !== "transcribe" && message.type !== "transcribe_window") return;
    const inputSampleRate = Number(message.sampleRate);
    if (inputSampleRate !== ASR_SAMPLE_RATE) {
      const error = new Error(`音訊取樣率 ${Number.isFinite(inputSampleRate) ? inputSampleRate : "未提供"} Hz 與模型要求的 ${ASR_SAMPLE_RATE} Hz 不符；請先重採樣後再辨識。`);
      error.retryable = false;
      throw error;
    }
    const audio = new Float32Array(message.audio);
    const reportedDurationMs = Number(message.audioDurationMs);
    const measuredDurationMs = audio.length * 1000 / ASR_SAMPLE_RATE;
    if (!Number.isFinite(reportedDurationMs) || reportedDurationMs <= 0 || Math.abs(measuredDurationMs - reportedDurationMs) > 5) {
      const error = new Error(`音訊樣本推算時長 ${measuredDurationMs.toFixed(2)} ms 與來源時長 ${Number.isFinite(reportedDurationMs) ? reportedDurationMs : "未提供"} ms 不符；請確認已用正確取樣率重採樣。已停止辨識以避免錯誤文字與時間戳。`);
      error.retryable = false;
      throw error;
    }
    if (!recognizer) await initialize({ streaming: message.type === "transcribe_window" });
    const started = performance.now();
    const isStreamWindow = message.type === "transcribe_window";
    const segmentId = message.segmentId || `${message.recordingId || "recording"}-w${String(message.windowSeq || 0).padStart(6, "0")}`;
    currentSegmentId = segmentId;
    if (!isStreamWindow && !(diarizationProcessor && diarizationModel)) await ensureDiarizationModel();
    let glossary = prepareGlossary(message);
    const diarizationPromise = isStreamWindow
      ? Promise.resolve({ segments: [], error: "串流短視窗的講者標籤不跨窗推斷。" })
      : diarize(audio)
        .then(segments => ({ segments, error: null }))
        .catch(error => ({ segments: [], error: error?.message || String(error) }));
    const recognitionOptions = {
      sampling_rate: message.sampleRate,
      return_timestamps: "word",
      chunk_length_s: 30,
      stride_length_s: 5,
      language: ACTIVE_ASR_LANGUAGE,
      task: "transcribe"
    };
    let output;
    let tokenTrace;
    try {
      ({ output, tokenTrace } = await recognizeWithTokenTrace(audio, recognitionOptions));
    } catch (error) {
      if (activeConfig?.device !== "webgpu") throw error;
      await fallbackToWasm(error);
      glossary = prepareGlossary(message);
      ({ output, tokenTrace } = await recognizeWithTokenTrace(audio, recognitionOptions));
    }
    let words = Array.isArray(output.chunks) ? output.chunks : [];
    let timestampGranularity = "word";
    try {
      if (String(output.text || "").trim() && !words.some(word => String(word?.text || "").trim())) {
        const error = new Error("本機 STT 有辨識文字，但沒有詞級時間戳片段；音訊已保留，未保存此逐字稿。");
        error.retryable = false;
        throw error;
      }
      validateWordTimestamps(words, reportedDurationMs);
    } catch (wordTimestampError) {
      if (isStreamWindow) throw wordTimestampError;
      // Whisper may return readable text while its word aligner collapses timestamps
      // to the padded 30-second boundary. A whole saved segment can be retried with
      // coarse timestamps; overlapping live windows must fail closed because the
      // word-level stitcher cannot safely merge phrase-sized intervals.
      try {
        ({ output, tokenTrace } = await recognizeWithTokenTrace(audio, {
          ...recognitionOptions,
          return_timestamps: true
        }));
        words = Array.isArray(output.chunks) ? output.chunks : [];
        if (!String(output.text || "").trim() || !words.some(word => String(word?.text || "").trim())) {
          throw new Error("片段級辨識沒有返回含文字與時間戳的片段。");
        }
        validateWordTimestamps(words, reportedDurationMs, "辨識片段");
        timestampGranularity = "segment";
      } catch (segmentTimestampError) {
        const error = new Error(`詞級時間戳無效；片段級時間戳補救也失敗：${segmentTimestampError?.message || segmentTimestampError}`);
        error.retryable = false;
        throw error;
      }
    }
    const diarizationResult = await diarizationPromise;
    const diarization = diarizationResult.segments;
    const currentDiarizationError = diarizationResult.error || diarizationError;
    const streamSegments = isStreamWindow
      ? words.map((word, index) => ({
          transcript_id: `${segmentId}-t${String(index + 1).padStart(4, "0")}`,
          start_ms: Math.max(0, Math.round(Number(word.timestamp?.[0] || 0) * 1000)),
          end_ms: Math.max(0, Math.round(Number(word.timestamp?.[1] ?? word.timestamp?.[0] ?? 0) * 1000)),
          speaker_id: "unknown", speaker_status: "unknown", text: String(word.text || "").trim()
        })).filter(item => item.text)
      : null;
    const coarseSegments = !isStreamWindow && timestampGranularity === "segment"
      ? words.map((word, index) => ({
          transcript_id: `${segmentId}-t${String(index + 1).padStart(4, "0")}`,
          start_ms: Math.max(0, Math.round(Number(word.timestamp[0]) * 1000)),
          end_ms: Math.max(0, Math.round(Number(word.timestamp[1]) * 1000)),
          speaker_id: "unknown", speaker_status: "unknown", text: String(word.text || "").trim(),
          timestamp_precision: "segment", timestamp_review_required: true
        })).filter(item => item.text)
      : null;
    const segments = words.length
      ? (isStreamWindow ? streamSegments : (coarseSegments || assignSpeakers(words, diarization)))
      : [{ transcript_id: `${segmentId}-t0001`, start_ms: 0, end_ms: Number(message.audioDurationMs) || 1, speaker_id: "unknown", speaker_status: "unknown", text: String(output.text || "").trim() }];
    post("complete", {
      segmentId, ...(isStreamWindow ? { streamWindow: true, recordingId: message.recordingId, windowSeq: message.windowSeq } : {}), segments,
      rawText: typeof output.text === "string" ? output.text : "",
      audioDurationMs: reportedDurationMs,
      timestampGranularity,
      timestampReviewRequired: timestampGranularity === "segment",
      ...(DIAGNOSTIC_TOKEN_TRACE ? { diagnosticTokenTrace: tokenTrace || { status: "captured", calls: [] } } : {}),
      durationMs: Math.round(performance.now() - started), recognitionLanguage: ACTIVE_ASR_LANGUAGE,
      glossaryPromptStatus: glossary.enabled ? "applied" : (glossary.reason ? "unavailable" : "no_active_terms"),
      glossaryTerms: glossary.terms || [], glossaryTermIds: glossary.termIds || [], glossaryPromptTokenCount: glossary.promptTokenCount || 0,
      glossaryPromptError: glossary.reason || null, ...activeConfig, diarizationModel: DIARIZATION_MODEL,
      diarizationRevision: DIARIZATION_REVISION, diarizationStatus: diarization.length ? "complete" : "unknown", diarizationError: currentDiarizationError || null
    });
  } catch (error) {
    post("error", { segmentId: message.segmentId || `${message.recordingId || "recording"}-w${String(message.windowSeq || 0).padStart(6, "0")}`, ...(message.type === "transcribe_window" ? { streamWindow: true, recordingId: message.recordingId, windowSeq: message.windowSeq } : {}), ...(error?.retryable === false ? { retryable: false } : {}), message: error?.message || String(error) });
  }
};
