import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';

env.allowLocalModels = false;
env.useBrowserCache = true;

let transcriber;
let traditionalizerPromise;

function inspectSpeechSignal(audio, sampleRate = 16000) {
  if (!(audio instanceof Float32Array) || audio.length < sampleRate / 4) return { speechLike: false, reason: '音訊太短或格式不正確。' };
  const frameSize = Math.max(160, Math.round(sampleRate * 0.02));
  const rmsValues = [], crossingRates = [];
  for (let start = 0; start + frameSize <= audio.length; start += frameSize) {
    let energy = 0, crossings = 0, previous = audio[start];
    for (let i = start; i < start + frameSize; i++) {
      const value = audio[i]; energy += value * value;
      if ((value >= 0) !== (previous >= 0)) crossings++;
      previous = value;
    }
    rmsValues.push(Math.sqrt(energy / frameSize));
    crossingRates.push(crossings / frameSize);
  }
  if (!rmsValues.length) return { speechLike: false, reason: '音訊太短。' };
  const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
  const rmsMean = mean(rmsValues), zcrMean = mean(crossingRates);
  if (rmsMean < 0.0015) return { speechLike: false, reason: '錄音音量過低或只有靜音。' };
  const rmsCv = Math.sqrt(mean(rmsValues.map(value => (value - rmsMean) ** 2))) / Math.max(rmsMean, 1e-8);
  const zcrStd = Math.sqrt(mean(crossingRates.map(value => (value - zcrMean) ** 2)));
  // A steady single tone has nearly constant frame energy and zero-crossing rate.
  // Require both properties before rejecting, to avoid rejecting ordinary voiced speech.
  if (rmsCv < 0.025 && zcrStd < 0.003 && zcrMean > 0.01 && zcrMean < 0.2) {
    return { speechLike: false, reason: '錄音只有穩定單音，沒有足夠語音特徵。' };
  }
  return { speechLike: true };
}

async function getTraditionalizer() {
  if (!traditionalizerPromise) {
    traditionalizerPromise = import('./vendor/opencc/opencc-js-1.4.2.js')
      .then(() => {
        const OpenCC = globalThis.OpenCC;
        return typeof OpenCC?.Converter === 'function' ? OpenCC.Converter({ from: 'cn', to: 'twp' }) : null;
      })
      .catch(() => null);
  }
  return traditionalizerPromise;
}

async function getTranscriber() {
  if (transcriber) return transcriber;
  self.postMessage({ type: 'progress', message: '首次使用：正在下載並載入本機語音模型…' });
  transcriber = await pipeline('automatic-speech-recognition', 'onnx-community/whisper-base', {
    dtype: 'q8',
    progress_callback: (progress) => {
      if (progress.status === 'progress' && Number.isFinite(progress.progress)) {
        self.postMessage({ type: 'progress', message: `正在下載語音模型 ${Math.round(progress.progress)}%…` });
      } else if (progress.status === 'done') {
        self.postMessage({ type: 'progress', message: '語音模型載入完成，準備本機辨識…' });
      }
    },
  });
  return transcriber;
}

self.onmessage = async ({ data }) => {
  if (data?.type !== 'transcribe') return;
  try {
    const signal = inspectSpeechSignal(data.audio, 16000);
    if (!signal.speechLike) {
      self.postMessage({ type: 'error', message: `${signal.reason} 為避免產生虛構逐字稿，本次已停止辨識。` });
      return;
    }
    const model = await getTranscriber();
    self.postMessage({ type: 'progress', message: `正在本機解析第 ${data.index + 1}/${data.total} 段錄音…` });
    const output = await model(data.audio, {
      sampling_rate: 16000,
      language: 'chinese',
      task: 'transcribe',
      return_timestamps: true,
      chunk_length_s: 30,
      stride_length_s: 5,
    });
    self.postMessage({ type: 'progress', message: '正在整理繁體中文逐字稿…' });
    const traditionalize = await getTraditionalizer();
    const traditionalizationApplied = typeof traditionalize === 'function';
    if (!traditionalizationApplied) {
      self.postMessage({ type: 'progress', message: '繁簡轉換模組未能載入；以下保留模型原始文字，請檢查繁體字。' });
    }
    const timedChunks = (output.chunks || []).flatMap((chunk) => {
      const rawText = String(chunk.text || '').trim();
      const text = traditionalize ? traditionalize(rawText) : rawText;
      const start = Array.isArray(chunk.timestamp) ? Number(chunk.timestamp[0]) : NaN;
      return text && Number.isFinite(start) && start >= Number(data.trimBeforeMs || 0) / 1000 ? [{ start, text }] : [];
    });
    // Some model/runtime combinations omit timestamps. Preserve the transcript
    // as a single segment instead of silently placing every chunk at time zero.
    const rawFallbackText = String(output.text || '').trim();
    const fallbackText = traditionalize ? traditionalize(rawFallbackText) : rawFallbackText;
    const chunks = timedChunks.length ? timedChunks : fallbackText ? [{ start: 0, text: fallbackText }] : [];
    self.postMessage({
      type: 'result', chunks, offsetMs: data.offsetMs, index: data.index, total: data.total,
      chunkIndex: data.chunkIndex || 0, chunkCount: data.chunkCount || 1, chunkOffsetMs: data.chunkOffsetMs || 0,
      traditionalizationApplied,
    });
  } catch (error) {
    self.postMessage({ type: 'error', message: error?.message || '模型載入或音訊辨識失敗。' });
  }
};
