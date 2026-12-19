import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';

env.allowLocalModels = false;
env.useBrowserCache = true;

let transcriber;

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
    const timedChunks = (output.chunks || []).flatMap((chunk) => {
      const text = String(chunk.text || '').trim();
      const start = Array.isArray(chunk.timestamp) ? Number(chunk.timestamp[0]) : NaN;
      return text && Number.isFinite(start) && start >= 0 ? [{ start, text }] : [];
    });
    // Some model/runtime combinations omit timestamps. Preserve the transcript
    // as a single segment instead of silently placing every chunk at time zero.
    const fallbackText = String(output.text || '').trim();
    const chunks = timedChunks.length ? timedChunks : fallbackText ? [{ start: 0, text: fallbackText }] : [];
    self.postMessage({ type: 'result', chunks, offsetMs: data.offsetMs, index: data.index, total: data.total });
  } catch (error) {
    self.postMessage({ type: 'error', message: error?.message || '模型載入或音訊辨識失敗。' });
  }
};
