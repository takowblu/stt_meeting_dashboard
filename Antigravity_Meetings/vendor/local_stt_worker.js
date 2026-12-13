/* Local-only inference bridge. Model files are fetched from the pinned Hub revisions. */
async function loadLocalRuntime() {
  if (self.__TRANSFORMERS_RUNTIME) return;
  self.__TRANSFORMERS_RUNTIME = await import("./transformers-3.8.1-ort-1.30.0.mjs");
  await import("./whisper_prompt_support.js");
}

const ASR_ADAPTERS = Object.freeze({
  "large-v3-turbo": Object.freeze({
    model: "onnx-community/whisper-large-v3-turbo_timestamped",
    revision: "b3f77bf9a8c4d5ea3415827033d1ffea7955fd9a",
    language: "chinese", webgpuDtype: "q4", wasmDtype: "q8", timestampFrameScale: 0.5
  }),
  "breeze-asr-25": Object.freeze({
    model: "markno5/Breeze-ASR-25-ONNX",
    revision: "0b36e70f4eeb88a5c0c14124cdf530511bb222e3",
    language: "zh", webgpuDtype: "q4", wasmDtype: "q8", timestampFrameScale: 1
  })
});
const DEFAULT_ASR_ADAPTER_ID = "large-v3-turbo";
const requestedAdapter = new URL(self.location.href).searchParams.get("adapter");
const selectedAdapter = Object.entries(ASR_ADAPTERS).find(([, item]) => `${item.model}@${item.revision}` === requestedAdapter);
if (requestedAdapter && !selectedAdapter) throw new Error("要求的本機 ASR adapter 未登錄或 revision 不符。");
const [ACTIVE_ASR_ADAPTER_ID, ACTIVE_ASR_ADAPTER] = selectedAdapter || [DEFAULT_ASR_ADAPTER_ID, ASR_ADAPTERS[DEFAULT_ASR_ADAPTER_ID]];
const DIARIZATION_MODEL = "onnx-community/pyannote-segmentation-3.0";
const DIARIZATION_REVISION = "733a93b6473d019a773298e08cefa686894b1854";
const ASR_LANGUAGE = ACTIVE_ASR_ADAPTER.language;
let recognizer = null;
let diarizationProcessor = null;
let diarizationModel = null;
let diarizationError = null;
let activeConfig = null;
let runtimeModules = null;
let diarizationLoadPromise = null;

function post(type, payload = {}) { self.postMessage({ type, ...payload }); }

function hasUnicodeReplacement(output) {
  if (typeof output?.text === "string" && output.text.includes("\uFFFD")) return true;
  return Array.isArray(output?.chunks) && output.chunks.some(chunk => String(chunk?.text || "").includes("\uFFFD"));
}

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
  if (self.navigator.gpu && self.isSecureContext) {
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
  const recognitionTimestampFrameScale = installWhisperTimestampFrameScale(recognizer);
  activeConfig = { adapter: ACTIVE_ASR_ADAPTER_ID, device, dtype, model, revision: ACTIVE_ASR_ADAPTER.revision, recognitionTimestampFrameScale };
  if (streaming) {
    diarizationProcessor = null;
    diarizationModel = null;
    diarizationError = "尚未載入講者分群模型；需要處理已保存音檔時再按需載入。";
  } else {
    await ensureDiarizationModel();
  }
  post("ready", {
    ...activeConfig, diarizationModel: DIARIZATION_MODEL,
    diarizationRevision: DIARIZATION_REVISION, diarizationStatus: streaming ? "skipped" : (diarizationError ? "unknown" : "ready"), diarizationError
  });
}

function installWhisperTimestampFrameScale(currentRecognizer) {
  const requestedScale = ACTIVE_ASR_ADAPTER.timestampFrameScale;
  if (requestedScale === 1) return 1;
  const model = currentRecognizer?.model;
  const featureConfig = currentRecognizer?.processor?.feature_extractor?.config;
  const maxEncoderFrames = Number(model?.config?.max_source_positions);
  const chunkLengthSeconds = Number(featureConfig?.chunk_length);
  const sampleRate = Number(featureConfig?.sampling_rate);
  const hopLength = Number(featureConfig?.hop_length);
  const featureFrameCount = chunkLengthSeconds * sampleRate / hopLength;
  const derivedScale = maxEncoderFrames / featureFrameCount;
  if (!model || typeof model.generate !== "function" || !Number.isSafeInteger(maxEncoderFrames) ||
      !Number.isFinite(featureFrameCount) || featureFrameCount <= 0 ||
      !Number.isFinite(derivedScale) || Math.abs(derivedScale - requestedScale) > 1e-9) {
    throw new Error("固定 Whisper 模型的 timestamp frame 設定與已驗證比例不符；已停止辨識以避免錯誤時間戳。");
  }
  const originalGenerate = model.generate;
  model.generate = function (...args) {
    const options = args[0];
    if (options && Number.isSafeInteger(options.num_frames) && options.num_frames >= 0) {
      args[0] = { ...options, num_frames: Math.min(maxEncoderFrames, Math.floor(options.num_frames * requestedScale)) };
    }
    return originalGenerate.apply(this, args);
  };
  return requestedScale;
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

async function fallbackToWasm(error) {
  const { pipeline } = self.__TRANSFORMERS_RUNTIME || {};
  if (!pipeline) throw new Error("本機推論 runtime 未載入，無法切換 WASM/CPU。");
  const fallback = { adapter: ACTIVE_ASR_ADAPTER_ID, device: "wasm", model: ACTIVE_ASR_ADAPTER.model, revision: ACTIVE_ASR_ADAPTER.revision, dtype: ACTIVE_ASR_ADAPTER.wasmDtype };
  post("status", {
    status: "fallback", ...fallback,
    reason: `WebGPU 結果不可用，改用 WASM/CPU 重試：${error?.message || String(error)}`
  });
  const fallbackRecognizer = await pipeline("automatic-speech-recognition", fallback.model, {
    revision: fallback.revision, device: "wasm", dtype: fallback.dtype,
    progress_callback: event => post("progress", { event })
  });
  recognizer = fallbackRecognizer;
  const recognitionTimestampFrameScale = installWhisperTimestampFrameScale(recognizer);
  activeConfig = { ...fallback, recognitionTimestampFrameScale };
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

let currentSegmentId = "segment";

self.onmessage = async event => {
  const message = event.data || {};
  try {
    if (message.type === "init") return await initialize({ streaming: message.streaming === true });
    if (message.type !== "transcribe" && message.type !== "transcribe_window") return;
    if (!recognizer) await initialize({ streaming: message.type === "transcribe_window" });
    const started = performance.now();
    const expectedSampleRate = Number(recognizer?.processor?.feature_extractor?.config?.sampling_rate);
    const inputSampleRate = Number(message.sampleRate);
    if (!Number.isSafeInteger(expectedSampleRate) || expectedSampleRate <= 0) {
      throw new Error("無法確認本機語音模型要求的音訊取樣率；已停止辨識以避免時間軸錯誤。");
    }
    if (!Number.isSafeInteger(inputSampleRate) || inputSampleRate !== expectedSampleRate) {
      throw new Error(`音訊取樣率 ${Number.isFinite(inputSampleRate) ? inputSampleRate : "未提供"} Hz 與模型要求的 ${expectedSampleRate} Hz 不符；請先重採樣後再辨識。`);
    }
    const audio = new Float32Array(message.audio);
    const reportedDurationMs = Number(message.audioDurationMs);
    const measuredDurationMs = audio.length * 1000 / expectedSampleRate;
    if (!Number.isFinite(reportedDurationMs) || reportedDurationMs <= 0 || Math.abs(measuredDurationMs - reportedDurationMs) > 5) {
      const error = new Error(`音訊樣本推算時長 ${measuredDurationMs.toFixed(2)} ms 與來源時長 ${Number.isFinite(reportedDurationMs) ? reportedDurationMs : "未提供"} ms 不符；請確認已用正確取樣率重採樣。已停止辨識以避免錯誤文字與時間戳。`);
      error.retryable = false;
      throw error;
    }
    const isStreamWindow = message.type === "transcribe_window";
    const segmentId = message.segmentId || `${message.recordingId || "recording"}-w${String(message.windowSeq || 0).padStart(6, "0")}`;
    currentSegmentId = segmentId;
    if (audio.length > 0 && audio.every(sample => sample === 0)) {
      post("complete", {
        segmentId,
        ...(isStreamWindow ? { streamWindow: true, recordingId: message.recordingId, windowSeq: message.windowSeq } : {}),
        segments: [], noSpeech: true, skipReason: "digital_silence", durationMs: Math.round(performance.now() - started),
        recognitionLanguage: ASR_LANGUAGE, ...activeConfig,
        diarizationModel: DIARIZATION_MODEL, diarizationRevision: DIARIZATION_REVISION,
        diarizationStatus: "skipped", diarizationError: null
      });
      return;
    }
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
      language: ASR_LANGUAGE,
      task: "transcribe"
    };
    let output;
    try {
      output = await recognizer(audio, recognitionOptions);
    } catch (error) {
      if (activeConfig?.device !== "webgpu") throw error;
      await fallbackToWasm(error);
      glossary = prepareGlossary(message);
      output = await recognizer(audio, recognitionOptions);
    }
    if (hasUnicodeReplacement(output)) {
      if (activeConfig?.device === "webgpu") {
        await fallbackToWasm(new Error("辨識輸出含 Unicode 替代字元 U+FFFD"));
        glossary = prepareGlossary(message);
        output = await recognizer(audio, recognitionOptions);
      }
      if (hasUnicodeReplacement(output)) {
        const error = new Error("本機語音辨識仍輸出 Unicode 替代字元 U+FFFD；已拒絕發布並保留來源音訊。 ");
        error.retryable = false;
        throw error;
      }
    }
    const diarizationResult = await diarizationPromise;
    const diarization = diarizationResult.segments;
    const currentDiarizationError = diarizationResult.error || diarizationError;
    const words = Array.isArray(output.chunks) ? output.chunks : [];
    const streamSegments = isStreamWindow
      ? words.map((word, index) => ({
          transcript_id: `${segmentId}-t${String(index + 1).padStart(4, "0")}`,
          start_ms: Math.max(0, Math.round(Number(word.timestamp?.[0] || 0) * 1000)),
          end_ms: Math.max(0, Math.round(Number(word.timestamp?.[1] ?? word.timestamp?.[0] ?? 0) * 1000)),
          speaker_id: "unknown", speaker_status: "unknown", text: String(word.text || "").trim()
        })).filter(item => item.text)
      : null;
    const segments = words.length
      ? (isStreamWindow ? streamSegments : assignSpeakers(words, diarization))
      : [{ transcript_id: `${segmentId}-t0001`, start_ms: 0, end_ms: Number(message.audioDurationMs) || 1, speaker_id: "unknown", speaker_status: "unknown", text: String(output.text || "").trim() }];
    post("complete", {
      segmentId, ...(isStreamWindow ? { streamWindow: true, recordingId: message.recordingId, windowSeq: message.windowSeq } : {}), segments,
      rawText: typeof output.text === "string" ? output.text : "",
      durationMs: Math.round(performance.now() - started), recognitionLanguage: ASR_LANGUAGE,
      glossaryPromptStatus: glossary.enabled ? "applied" : (glossary.reason ? "unavailable" : "no_active_terms"),
      glossaryTerms: glossary.terms || [], glossaryTermIds: glossary.termIds || [], glossaryPromptTokenCount: glossary.promptTokenCount || 0,
      glossaryPromptError: glossary.reason || null, ...activeConfig, diarizationModel: DIARIZATION_MODEL,
      diarizationRevision: DIARIZATION_REVISION, diarizationStatus: diarization.length ? "complete" : "unknown", diarizationError: currentDiarizationError || null
    });
  } catch (error) {
    post("error", { segmentId: message.segmentId || `${message.recordingId || "recording"}-w${String(message.windowSeq || 0).padStart(6, "0")}`, ...(message.type === "transcribe_window" ? { streamWindow: true, recordingId: message.recordingId, windowSeq: message.windowSeq } : {}), message: error?.message || String(error), ...(error?.retryable === false ? { retryable: false } : {}) });
  }
};
