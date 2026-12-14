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

The **60-second sliding-window** button exercises the product `LocalSttStream.createStreamingRun`, persisted-PCM inference pump, fixed 5-second scheduler, actual Worker, and OPFS run store. The current scheduler default is 2,000 ms left context + 5,000 ms core hop + 500 ms lookahead, so each noninitial model window carries up to 7.5 seconds of source audio. The pinned q4 encoder graph has a fixed 3,000-frame input; the current feature extractor pads short windows to that model input. Adjusting the scheduler window is supported, but does not by itself shorten the encoder tensor. The page accepts `durationMs` (30,000 or 60,000), `leftContextMs` (0–2,000), and `lookaheadMs` (0–2,000) query parameters for controlled diagnostics. It repeats the fixed resampled phrase into exactly 60 seconds of 16 kHz PCM, writes one-second blocks to OPFS on a one-second cadence, and lets the inference pump consume persisted audio independently. It records per-window wall time versus the 5-second arrival interval, average and maximum window latency, queued-audio duration when the feed ends, catch-up and EOF-finalization time, total real-time factor, and the finalized OPFS checkpoint. The page removes only its uniquely named synthetic run after it captures the result.

This is a diagnostic, not a product acceptance gate: repeated TTS does not establish recognition quality; in-app Chromium does not establish standalone Chrome support; and #28's product latency threshold is still pending. It does show whether the current scheduler accumulates backlog on the tested browser/device and whether final audio reaches a durable checkpoint.

### Observed run (2026-12-13)

Ran visibly in ChatGPT's in-app Chromium (not standalone desktop Chrome); hardware identity was not captured. This historical run used the previous 200 ms lookahead default; it did not exercise the current 500 ms configuration. The Worker selected WebGPU/q4 for the pinned large-v3-turbo timestamped revision. The generated 60-second PCM hash was `1f53b8828edaaa4bc6489c9d2e137cf17f4ed4ffffd22e1e1e21b05b9c505184`; the repeated 9,367.75 ms utterance PCM hash was `7450759365e8628ad9032685c18a42e5bf1f0b80a05452c773daf3b07dc4118a`.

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

## 30-second run with the 2+5+0.5-second window (2026-12-13)

Ran one visible diagnostic in ChatGPT's in-app Chromium, using the pinned large-v3-turbo revision with WebGPU/q4 and the synthetic baseline fixture. This was not standalone desktop Chrome; browser version and hardware/GPU identity were not captured. The run used 2,000 ms left context, a 5,000 ms core hop, and 500 ms lookahead. The 30-second synthetic PCM hash was `523a0914dd9d0f7719aa5ca64eb546074823e344eb787bd8e27631154d6f93e9`.

| Measure | Result |
|---|---:|
| Scheduled windows | 6 |
| Mean / maximum window wall time | 21,392.7 / 24,702.8 ms |
| Backlog when 30-second feed ended | 20,000 ms |
| Time to drain after feed ended | 103,777 ms |
| Total wall time / real-time factor | 133,778 ms / 4.46× |
| OPFS checkpoint | finalized; 30,000 ms source cursor; 6 windows; 83 rows; 0 failed windows; synthetic run removed |

This run shows delayed transcript availability under this browser's observed throughput. It did not lose the buffered source: all windows drained and the transcript checkpoint became durable. Backlog is therefore recorded as a latency/throughput observation, not a data-loss failure or a universal device gate. A stronger target device may behave differently. The run used repeated synthetic TTS and does not establish natural-speech quality, microphone capture, or standalone Chrome acceptance.

## Left-context A/B (30-second scheduled input)

Historical 2026-12-13 left-context A/B runs used `?durationMs=30000&lookaheadMs=200&leftContextMs=2000` or `?durationMs=30000&lookaheadMs=200&leftContextMs=500`. Four visible runs were interleaved as 2,000 ms, 500 ms, 2,000 ms, 500 ms; each fed the same 30-second 16 kHz PCM (SHA-256 `523a0914dd9d0f7719aa5ca64eb546074823e344eb787bd8e27631154d6f93e9`) through the product 5-second scheduler and Worker. The model revision, WebGPU/q4 backend, hop, and 200 ms lookahead were held constant; only left context changed. Each run produced six windows.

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

### Token-to-text trace

The fixed-fixture single-window buttons set `diagnostic-token-trace=1` on the Worker URL. This temporarily wraps the pinned Transformers.js tokenizer's `_decode_asr` method and records its token IDs, chunk strides, decoded text, and the final Worker `rawText` Unicode code points. The original method is restored after inference. The trace is displayed only in the local diagnostic page and is not written to OPFS or transcript state. Token IDs can reveal transcript content: use only the checked-in synthetic fixtures, and do not share traces from real recordings or paste them into GitHub Issues. A missing or unavailable trace means the hook did not capture evidence; it does not mean the token sequence was corrupt.

To regenerate the source WAV on a Mac with the Meijia voice available:

```sh
say -v Meijia -o /private/tmp/issue36-meijia-synthetic.aiff '我現在要測試本機語音辨識。會議開始前，先確認錄音、逐字稿和待辦事項都已準備完成。'
afconvert -f WAVE -d LEI16@22050 -c 1 /private/tmp/issue36-meijia-synthetic.aiff meijia-known-utterance.wav
```

Keep and compare the checked-in WAV by hash; TTS output may change across macOS or voice revisions.

## Fixed large-v3-turbo quality fixtures (2026-12-13)

Four single-utterance fixtures were run through the fixed product model (`onnx-community/whisper-large-v3-turbo_timestamped`, revision `b3f77bf9a8c4d5ea3415827033d1ffea7955fd9a`) on the visible ChatGPT in-app Chromium page. WebGPU/q4, 16 kHz mono input, and the fixture's language hint were used. These are synthetic TTS utterances; CER/WER normalization converts Chinese to Traditional Chinese (Taiwan), normalizes Chinese number words to Arabic digits, and ignores punctuation/whitespace. Each fixture is one utterance, so the scores are regression signals only.

| Fixture | WAV SHA-256 | Inference | CER / WER | Errors / reference length | Observation |
|---|---|---:|---:|---:|---|
| zh-numbers | `498c0d3d9816f35c96991ee950a7c376e2178d7a5713cd6d5bf26f9227740f14` | 19,829 ms | CER 5.4% | 2 / 37 chars | Numeric formatting normalized; two character errors |
| zh-numbers repeat | same | 20,929 ms | CER 5.4% | 2 / 37 chars | Same raw transcript as the first run; same source and resampled PCM hashes |
| zh-transcript | `7b458b185da26d23b2cae349adfaaa4b74d8075f87845699aab614bdd6180626` | 19,776 ms | CER 0.0% | 0 / 35 chars | Exact after documented normalization |
| zh-browser | `62b1085c55b54c99680bee3b6e68d46f1c44e700fa03983b1e4afa7f702ab19a` | 20,337 ms | CER 2.7% | 1 / 37 chars | One character error |
| en-browser | `e006a1b1c8a46905063344857104bcb9b9bdad5eb79bf3b0dfed37e2f5cc09f5` | 18,816 ms | WER 8.7% | 2 / 23 words | Wording differs around `agent's` / `structured` |

All runs used WebGPU/q4. The browser-resampled PCM hashes were `zh-numbers` `9f779ae41af0222c50d1543a970e496ca25d8a6b101ef639f52cc2900dc4e942`, `zh-transcript` `06952cc1794a2fed9b90b16e24164cd4d17b053cdab8c57d000c3f70339f70b8`, `zh-browser` `c153c6684c8a562c47eb311a17ea2cc425f10cd29c832d94fffbbe10c9e6b460`, and `en-browser` `d3c08c8ed44fbd4b63eaba6bfa6f4f9df7c5c9fc7f28c8dcc5fc0f4ec3394bef`. The repeat confirmed stable text for this one synthetic zh-numbers fixture; inference time varied by about 1.1 seconds. These runs used visible ChatGPT in-app Chromium on the x86_64 macOS 13.7.6 host, not desktop Chrome. The browser build and GPU were not captured. No standalone Chrome, physical-microphone, natural-speech, or cross-platform acceptance is established.

Raw Worker strings remained readable; these observed differences are recognition substitutions, not evidence of Unicode replacement/decoding corruption. The upstream ONNX Runtime WebGPU `q4f16` LayerNorm issue (#31626, fixed by #32294) is historical context only: the local product uses `q4`, and the upstream fix was verified on a newer non-JSEP runtime. No model candidate comparison or model-selection decision is part of this diagnostic; the target remains Whisper large-v3-turbo.

### Token-to-text trace run (2026-12-13)

The visible fixed-fixture page ran `zh-numbers` with WebGPU/q4 and the same pinned large-v3-turbo revision. WAV SHA-256 was `498c0d3d9816f35c96991ee950a7c376e2178d7a5713cd6d5bf26f9227740f14`; resampled Float32 PCM SHA-256 was `9f779ae41af0222c50d1543a970e496ca25d8a6b101ef639f52cc2900dc4e942`. Inference took 22,418 ms. The local trace captured one `_decode_asr` call with 47 token IDs; its decoded string exactly matched Worker `rawText`. The raw string had 41 Unicode code points and no U+FFFD replacement character. This confirms that token-to-text decoding and Worker message delivery agreed for this synthetic input; it does not explain or reproduce the reported garbled output. The first trace attempt exposed that the model returns BigInt token IDs, which JSON cannot serialize; the diagnostic now formats BigInts as decimal strings. The test ran in ChatGPT's in-app Chromium, not standalone Chrome, and no OS-specific acceptance is claimed. Raw token IDs are intentionally omitted from this record because they can reveal transcript content.
