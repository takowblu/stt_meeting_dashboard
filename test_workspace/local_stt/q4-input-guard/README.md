# Local STT fixed-input diagnostic

This directory contains a synthetic Mandarin input for repeatable local STT checks. It is not meeting audio and is not part of the deployed static bundle.

- Source: macOS `say -v Meijia` (zh_TW), synthesized on 2026-12-14.
- Text: `我現在要測試本機語音辨識。會議開始前，先確認錄音、逐字稿和待辦事項都已準備完成。`
- WAV: mono, PCM16, 22,050 Hz; 206,559 frames; 9,367.755 ms.
- WAV SHA-256: `66301d7abd281e14b4dc68ef0676e7529c42d6a0c20840ce1aeed1086c1ca7a9`.
- Product resampler output in the recorded macOS Chrome run: AudioContext decoded to 48,000 Hz / 449,652 frames, then resampled to Float32 mono, 16,000 Hz / 149,884 frames / 9,367.75 ms.
- The diagnostic page records the actual resampled Float32 bytes SHA-256 on each browser. It can vary if the browser's `decodeAudioData` output rate or decoder differs; compare q4 and q8 runs only when the logged source and resampled hashes match.

The original 2026-12-12 diagnostic used the same sentence, voice label, input rate, and recorded duration, but its source WAV hash was not saved. This regenerated fixture is a stable replacement input; without the old hash it cannot be claimed as a byte-for-byte replay.

## Recorded same-input run (2026-12-14)

The visible ChatGPT in-app Chromium page (not standalone desktop Chrome) ran the product Worker with the same resampled SHA-256 `7450759365e8628ad9032685c18a42e5bf1f0b80a05452c773daf3b07dc4118a` for all three inferences. The pinned model/revision were unchanged.

| Path | Inference time | Raw text | Segments | Latest end |
|---|---:|---|---:|---:|
| WebGPU / q4, run 1 | 23,182 ms | `我现在要测试本机语音辨识,会议开始前,先确认录音,逐字稿和待办事项都已准备完成。` | 33 | 8,880 ms |
| WASM / q8 | 130,628 ms | `我现在要测试本机语音辨识,会议开始前,先确认录音,竹子稿和代办事项都已准备完成。` | 33 | 8,920 ms |
| WebGPU / q4, repeat | 20,330 ms | Same raw text as run 1 | 33 | 8,880 ms |

All three used the same 9,367.75 ms input and had no invalid or out-of-range timestamps. q4 repeated the same text; on this one synthetic sentence it was closer to the expected words than q8. Both paths were slower than real time (about 2.2–2.5× for q4 and 13.9× for q8). This is a useful same-input backend comparison, not a Mandarin quality pilot, live scheduler test, physical microphone test, or acceptance evidence for standalone Chrome / Apple Silicon / Windows.

## Browser procedure

Serve the repository root from `localhost` and open `index.html` in the target Chrome. The page uses the product `local_stt_worker.js`, the pinned model revision, and the product `LocalSttStream.resampleMonoLinear` function. It logs the source hash, resampled hash, selected backend/dtype/model revision, raw text, timestamped segments, and inference duration. Run the same button repeatedly to check deterministic input/output behavior; use q4 WebGPU and q8 WASM buttons to compare both dtypes against the same prepared Float32 buffer.

The test-only `diagnostic-device=wasm` URL parameter forces the worker's existing WASM/q8 path. The Dashboard never sets this parameter. This one-window diagnostic does not verify live scheduling, physical microphone capture, OPFS persistence, throughput during a meeting, or cross-platform acceptance.

To regenerate the source WAV on a Mac with the Meijia voice available:

```sh
say -v Meijia -o /private/tmp/issue36-meijia-synthetic.aiff '我現在要測試本機語音辨識。會議開始前，先確認錄音、逐字稿和待辦事項都已準備完成。'
afconvert -f WAVE -d LEI16@22050 -c 1 /private/tmp/issue36-meijia-synthetic.aiff meijia-known-utterance.wav
```

Keep and compare the checked-in WAV by hash; TTS output may change across macOS or voice revisions.
