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

### Additional visible q4 repeat

The fixed-input button was run again in the visible ChatGPT in-app Chromium page. It used the same WAV SHA-256 (`66301d7abd281e14b4dc68ef0676e7529c42d6a0c20840ce1aeed1086c1ca7a9`) and resampled PCM SHA-256 (`7450759365e8628ad9032685c18a42e5bf1f0b80a05452c773daf3b07dc4118a`). WebGPU/q4 returned in 20,469 ms with raw text `我现在要测试本机语音辨识,会议开始前,先确认录音,逐字稿和待办事项都已准备完成。`; the output contains no U+FFFD replacement character and matches the earlier q4 run. The page passed the Worker `rawText` string directly into its JSON result. This repeat did not expose the browser's GPU adapter or OS identity, so it does not establish a cross-platform result or explain the earlier q4f16 incident.

## 60-second scheduler benchmark

The **60-second sliding-window** button exercises the product `LocalSttStream.createStreamingRun`, persisted-PCM inference pump, fixed 5-second scheduler, actual Worker, and OPFS run store. It repeats the fixed resampled phrase into exactly 60 seconds of 16 kHz PCM, writes one-second blocks to OPFS on a one-second cadence, and lets the inference pump consume persisted audio independently. It records per-window wall time versus the 5-second arrival interval, average and maximum window latency, queued-audio duration when the feed ends, catch-up and EOF-finalization time, total real-time factor, and the finalized OPFS checkpoint. The page removes only its uniquely named synthetic run after it captures the result.

This is a diagnostic, not a product acceptance gate: repeated TTS does not establish recognition quality; in-app Chromium does not establish standalone Chrome support; and #28's product latency threshold is still pending. It does show whether the current scheduler accumulates backlog on the tested browser/device and whether final audio reaches a durable checkpoint.

### Observed run (2026-12-13)

Ran visibly in ChatGPT's in-app Chromium (not standalone desktop Chrome); hardware identity was not captured. The Worker selected WebGPU/q4 for the pinned large-v3-turbo timestamped revision. The generated 60-second PCM hash was `1f53b8828edaaa4bc6489c9d2e137cf17f4ed4ffffd22e1e1e21b05b9c505184`; the repeated 9,367.75 ms utterance PCM hash was `7450759365e8628ad9032685c18a42e5bf1f0b80a05452c773daf3b07dc4118a`.

| Measure | Result |
|---|---:|
| Input feed | 60,000.3 ms (timed from first one-second OPFS block to feed end) |
| Scheduled windows | 12; 5,000 ms hop, 2,000 ms left context, 200 ms lookahead |
| Window inference wall time | average 18,702 ms; range 17,979–19,289 ms |
| Average inference / hop | 3.74× |
| Backlog when input ended | 45,000 ms; only 15,000 ms read and 10,000 ms committed |
| Time from feed end to catch up and finalize | 169,892 ms, including an 18,004 ms final EOF window |
| Total wall time / real-time factor | 229,893 ms / 3.83× |
| OPFS final checkpoint | `finalized`, transcript durable, source cursor 60,000 ms, 12 windows, 152 transcript rows, no failed windows; diagnostic run removed |

All twelve window inference times (ms): `18313, 18565, 18511, 18919, 18586, 19040, 18483, 19289, 19181, 18901, 18665, 17979`. The actual 5-second scheduler therefore does not keep up on this browser/device. It does persist the entire synthetic source and finalize it after about 2 minutes 50 seconds of catch-up; this validates the scheduler-to-OPFS drain path under load, not live-latency acceptance or recognition quality. The uniquely named synthetic OPFS run was removed after capturing results, and test port 8766 was closed.

## Left-context A/B (30-second scheduled input)

The test-only page accepts `?durationMs=30000&leftContextMs=2000` or `?durationMs=30000&leftContextMs=500`. Four visible runs were interleaved as 2,000 ms, 500 ms, 2,000 ms, 500 ms; each fed the same 30-second 16 kHz PCM (SHA-256 `523a0914dd9d0f7719aa5ca64eb546074823e344eb787bd8e27631154d6f93e9`) through the product 5-second scheduler and Worker. The model revision, WebGPU/q4 backend, hop, and 200 ms lookahead were held constant; only left context changed. Each run produced six windows.

| Run | Left context | Mean window wall | Max window wall | Backlog at feed end | Total wall / RTF |
|---|---:|---:|---:|---:|---:|
| A1 | 2,000 ms | 18,651.5 ms | 19,027.3 ms | 20,000 ms | 117,125.4 ms / 3.904 |
| B1 | 500 ms | 18,221.9 ms | 18,623.9 ms | 20,000 ms | 114,547.4 ms / 3.818 |
| A2 | 2,000 ms | 18,643.7 ms | 18,958.1 ms | 20,000 ms | 117,085.7 ms / 3.903 |
| B2 | 500 ms | 18,294.2 ms | 19,029.3 ms | 20,000 ms | 114,996.2 ms / 3.833 |

The per-setting means were 18,647.6 ms/window and RTF 3.904 at 2,000 ms, versus 18,258.0 ms/window and RTF 3.826 at 500 ms: about 2.1% faster despite reducing typical window audio from 7.2 seconds to 5.7 seconds. Feed-end backlog remained 20 seconds in every run. This is below the experiment's 10% diagnostic discrimination level (not a product acceptance threshold), so the evidence does not justify changing the product's 2-second context. Both settings remain far slower than the 5-second hop.

All four OPFS checkpoints were finalized and durable at source cursor 30,000 ms with six windows and no failed windows; each synthetic run was removed. Per-window text contains recognition substitutions, and this repeated TTS fixture is not an accuracy evaluation. Runs were visible in ChatGPT in-app Chromium, not standalone Chrome. The host reported x86_64/macOS 13.7.6, but browser version, CPU model, RAM, GPU, and VRAM were not captured; this is not cross-platform acceptance. No performance gate was set or marked passed.

## Browser procedure

Serve the repository root from `localhost` and open `index.html` in the target Chrome. The page uses the product `local_stt_worker.js`, the pinned model revision, and the product `LocalSttStream.resampleMonoLinear` function. It logs the source hash, resampled hash, selected backend/dtype/model revision, raw text, timestamped segments, and inference duration. Run the same single-window button repeatedly to check deterministic input/output behavior; use q4 WebGPU and q8 WASM buttons to compare both dtypes against the same prepared Float32 buffer. Use the 60-second sliding-window button to inspect scheduled inference throughput, backlog, EOF drain, and the OPFS checkpoint.

The test-only `diagnostic-device=wasm` URL parameter forces the worker's existing WASM/q8 path. The Dashboard never sets this parameter. The single-window diagnostic does not verify live scheduling, physical microphone capture, or cross-platform acceptance. The 60-second synthetic scheduler benchmark exercises actual OPFS persistence but does not use a physical microphone and does not establish cross-platform acceptance.

To regenerate the source WAV on a Mac with the Meijia voice available:

```sh
say -v Meijia -o /private/tmp/issue36-meijia-synthetic.aiff '我現在要測試本機語音辨識。會議開始前，先確認錄音、逐字稿和待辦事項都已準備完成。'
afconvert -f WAVE -d LEI16@22050 -c 1 /private/tmp/issue36-meijia-synthetic.aiff meijia-known-utterance.wav
```

Keep and compare the checked-in WAV by hash; TTS output may change across macOS or voice revisions.

## Smaller multilingual q4 candidates (2026-12-13)

The retained diagnostic page can select `?asr=whisper-small` or `?asr=whisper-tiny`; normal Dashboard requests still omit the adapter and therefore keep `large-v3-turbo`. Both candidates use the same Transformers.js 3.8.1 Worker, WebGPU/q4 path, Mandarin prompt, 16 kHz input and scheduler. The 30-second runs use the same PCM SHA-256 `523a0914dd9d0f7719aa5ca64eb546074823e344eb787bd8e27631154d6f93e9`, 5,000 ms hop, 2,000 ms left context and 200 ms lookahead as the large-v3-turbo A/B above.

| Model | Revision | Mean window wall | Max window wall | Backlog at feed end | Total wall / RTF | Fixed 9.37 s input wall / raw-text observation |
|---|---|---:|---:|---:|---:|---|
| large-v3-turbo q4 | `b3f77bf9a8c4d5ea3415827033d1ffea7955fd9a` | 18,647.6 ms | 19,027.3 ms | 20,000 ms | 117,105.6 ms / 3.904 (two-run mean at 2,000 ms context) | 20,469 ms; matches expected phrase on this one input |
| whisper-small q4 | `65caa70f294b46e1c33ff820aae6b16d048ab818` | 6,701.8 ms | 7,436.7 ms | 10,000 ms | 45,411.2 ms / 1.514 | 7,746 ms; `逐字稿`→`逐字搞`, `待辦`→`帶辦` |
| whisper-tiny q4 | `517244293732ee2d58139af5814231b7e6830a0d` | 2,206.1 ms | 2,761.4 ms | 0 ms | 31,999.4 ms / 1.067 | 2,946 ms; `語音辨識`→`與應電視`, `逐字稿`→`逐自搞` |

For tiny, the Hub API resolved the tested short revision `5172442` to the full SHA above; the diagnostic and Worker now pin that full SHA. Each candidate finalized a durable OPFS checkpoint at source cursor 30,000 ms with six successful windows and then removed its synthetic run. The tiny scheduler kept up with the 5-second hop during this 30-second repeated-TTS test, while still taking about 2 seconds to flush/finalize after input stopped. Its single-utterance transcription contains substantial Mandarin substitutions, so speed alone is not a promotion criterion. Small was faster than large but still accumulated 10 seconds of backlog.

Runs were visible in ChatGPT in-app Chromium, not standalone desktop Chrome. Browser/OS/GPU identity was not captured for these candidate runs. The input is repeated synthetic TTS, not a recognition-quality corpus, real microphone session, Taiwanese Hokkien/code-switch test, or cross-platform acceptance. The figures establish that model size changes throughput materially on this browser path; they do not establish that tiny's recognition quality is adequate or that its speed generalizes to Intel Mac, Apple Silicon, or Windows Chrome. Product default remains large-v3-turbo; no performance threshold or acceptance gate was changed.
