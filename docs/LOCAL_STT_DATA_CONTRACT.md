# 本機 STT 與文字交接契約

- **Issue**：ISSUE-043。
- **版本**：schema version 1，2026-11-25。
- **實際狀態**：Dashboard ASR 與 pyannote segmentation 推論程式已接入；Chrome `file://`、ONNX/WASM 載入、模型快取與真實轉錄尚未在目標瀏覽器驗收。模型輸出 confidence 低於 0.55 標記 `unknown`，word 對應到多位 speaker 區段則標記 `overlap`；此閾值與分角色效果未實測。

## 範圍與寫入者

- PM 透過 Dashboard 啟用或停止本機 STT；不安裝 Python、FFmpeg 或本機服務。停用只停止 Worker，保留 Chrome 模型快取與工作區資料。
- Transformers.js 3.8.1 與 ONNX Runtime Web 1.22.0-dev.20250409-89f8206ba4 runtime 隨專案提供；套件授權檔與來源見 `Antigravity_Meetings/vendor/README.md`。模型只在啟用時從固定 Hub revision 下載至瀏覽器快取。下載／推論錯誤須留在 Dashboard 顯示。
- 音訊只能從 Dashboard 以 File System Access API 在本機讀取。STT Worker 不得向 Agent handoff 音訊位元組；Agent handoff 只含逐字文字與必要來源中繼資料。
- Dashboard 是 `stt/queue/stt_state.json`、`stt/transcripts/*.json`、`transcript_handoff/*.json` 唯一寫入者。不得把這些欄位寫入 Worker 的 `session_state.json` 或 PM 的 `pm_state.json`。
- Agent 文字分析仍由獨立 Agent session 消費 handoff；本契約不啟動／呼叫模型 Agent。`agent_pipeline/workspace_agent_worker.ps1` 提供 30 秒工作區掃描，匯入 Agent session 寫入各場 `analysis_handoff/` 的結果；輸入、結果與 Worker revision 狀態都在檔案中，程序重啟後可續跑。Agent session 本身仍須保持 active 並依 `analysis_prompt_template.md` 產生結果。

## 固定模型

| 路徑 | 模型 | revision | 用途／授權檢查 |
|---|---|---|---|
| 初始稿優選（WebGPU） | `onnx-community/whisper-large-v3-turbo_timestamped` | `b3f77bf9a8c4d5ea3415827033d1ffea7955fd9a` | WebGPU 使用 `q4`；多語時間戳辨識；來源模型 OpenAI Whisper 採 MIT。 |
| 同一 ASR adapter（WASM／CPU fallback） | `onnx-community/whisper-large-v3-turbo_timestamped` | `b3f77bf9a8c4d5ea3415827033d1ffea7955fd9a` | WASM 使用 `q8`；不載入第二個 ASR 模型。 |
| 已保存音檔的講者分群 | `onnx-community/pyannote-segmentation-3.0` | `733a93b6473d019a773298e08cefa686894b1854` | Hub metadata 標示 MIT；ASR 啟動時不載入，只有佇列處理已保存的音檔分段時才按需載入；即時麥克風短視窗不跨窗分群，講者標為未知。 |

Runtime 套件授權檔位於 `Antigravity_Meetings/vendor/`。模型首次下載總量尚未實測，Dashboard 須在模型 metadata／實際下載進度驗證前避免顯示猜測容量。模型 revision 固定；MVP 不提供更新。

**WebGPU dtype 決策（2026-12-13，Issue #36）**：#39 產品預設改用 `q4`，保留同一模型 revision 的 WASM `q8` 路徑。依據是同一份產品重採樣後的 16 kHz 合成輸入曾在 `q4f16`/WebGPU 輸出不可讀文字，而 `q8`/WASM 接近已知句；另一固定 fixture 的 `q4`/WebGPU 可讀，且 ORT 1.22.0-dev 與 1.30.0 的 q4 結果相同。原始 q4f16 失敗音訊已刪除，沒有同音訊 q4 對照；因此此設定是風險降低選擇，不宣稱已定位或修復根因。q4 的重複穩定性、時間戳、即時吞吐及其他硬體仍待產品路徑驗證。

Worker 在下載或初始化模型前，拒絕非 16 kHz 輸入，以及樣本數推算時長與呼叫端標示時長相差超過 5 ms 的音訊。此契約可攔截常見的「48 kHz 樣本被標為 16 kHz」及不一致緩衝區，避免產生錯誤文字與時間戳；確定性輸入錯誤會標記為不可重試並送 PM 處理。這只能驗證輸入契約，不能判斷一般辨識品質或 Unicode 解碼問題。

初始稿優選為固定 revision 的 large-v3-turbo。WebGPU 載入或推論不可用時，只可用同一模型及 revision 的 WASM／CPU adapter；逐字稿 metadata 記錄實際 device、model 與 revision。優選路徑不可用時不自動載入 Breeze；備案須另有產品決定。啟用本機 STT 先載入 ASR；Live streaming worker 處理閒置的已保存音檔佇列時才按需載入 pyannote，若載入或分群失敗仍保留 ASR 逐字稿並將講者標記未知。佇列與即時串流共用單一 worker，麥克風或 OPFS file-stream 使用中時暫停佇列，避免併發推論。fallback 仍受佇列最多三次政策約束，實際瀏覽器相容性與品質依 #11／#23／#28 各自驗收。

## 持久佇列

`stt/queue/stt_state.json` 的頂層欄位：

```json
{
  "schema_version": 1,
  "owner": "dashboard_local_stt",
  "topic_slug": "example-topic",
  "session_id": "example-session",
  "updated_at": "ISO-8601",
  "segments": {
    "seg_001": {
      "segment_id": "seg_001",
      "file_name": "seg_001.webm",
      "audio_sha256": "64 lowercase hex characters",
      "source_audio": "validated .source.json object or null",
      "status": "queued|processing|done|failed_pm",
      "attempts": 0,
      "transcript_revision": 0
    }
  }
}
```

SHA-256 mismatch fails closed. On dashboard reload, `processing` reverts to `queued` only when fewer than three attempts have started; interrupted work at the limit becomes `failed_pm`. Stopping STT or switching meetings does not subtract an attempt that already started. A segment receives at most three attempts, then `failed_pm`; the Dashboard displays a per-session queue summary and the failed segment ID, attempt count, and last error so PM can investigate. Queue state is per session and only the Dashboard writes it. The in-memory `LocalSttSessionStateRegistry` keeps queue and transcript records keyed by workspace handle, `topic_slug`, and `session_id`; asynchronous callbacks retain the captured session state so switching the visible meeting cannot redirect an older job's write into the newly selected session. Closing the tab stops inference; reopening requires PM to activate STT again.

## Canonical transcript

Live streaming snapshots stored by `local-stt-stream-v1` also include `raw_model_outputs[]`, one record per successfully transcribed window with its sequence, analysis/core time bounds, and exact recognizer text before timestamp stitching or display conversion. Overlapping context windows are retained separately because they are model hypotheses, not the deduplicated final transcript. Older snapshots may omit this optional field; text-only Agent handoff continues to use the stitched transcript rows.

Each immutable `stt/transcripts/<segment>.r<n>.json` has `schema_version`, `transcript_id`, `segment_id`, `audio_sha256`, exact `source_audio` sidecar or null, runtime/model IDs and revisions for both ASR and diarization, selected ASR device, `transcript_revision`, timestamps, `recognition_duration_ms`, `recognition_language`, `language_hint`, `glossary_prompt_status`, `glossary_prompt_token_count`, `glossary_prompt_error`, `case_term_ids_used`, `case_terms_used`, `diarization_status`, optional `diarization_error`, `segments[]`, `raw_stt_text`, and append-only `corrections[]`. New records preserve the recognizer's exact `output.text` before timestamp chunking or Simplified-to-Traditional display conversion; `segments[]` is the timestamped, post-processed representation. This distinction keeps the model's text independently inspectable when chunk alignment or display conversion needs debugging. Legacy records keep their existing `raw_stt_text` value, which may be reconstructed from timestamped rows. Diarization model load or per-segment inference failure does not discard a successful ASR transcript; affected speakers are marked `unknown`, and `diarization_error` records the failure. `recognition_language` records the Whisper decoder language passed to Transformers.js (`chinese` in the current build); it is not a detected-language result and does not establish Taiwanese Hokkien or mixed-language accuracy. `language_hint` records the intended content mix (`zh-TW+Taiwanese+en`) for QA and product context. Glossary fields list only terms actually encoded/applied; unsupported prompt hooks leave the used-term lists empty and record the unavailable state/error.

Each segment has a stable transcript ID, segment-local `start_ms`/`end_ms`, generic `speaker_id`, `speaker_status`, and text. No personal name is inferred. SRT is a derived export, never the canonical record. The Dashboard PM correction form writes a new transcript revision and text handoff; it preserves `raw_stt_text`, original segment files, prior corrections, PM identifier and correction time. Before committing, it reloads the current transcript revision and rejects a stale form without writing if a newer revision already exists.

### Immutable transcript commit and recovery

Before writing a transcript revision, Dashboard loads and validates the current case state and builds the text-only handoff in memory. It creates the transcript revision as an immutable file, indexes that record in the session registry, then creates the matching immutable handoff. Existing revision filenames are never overwritten. On the next queue pump or Dashboard activation, each queued/interrupted job is matched against saved transcript records by segment ID, audio SHA-256 and exact source sidecar. If a transcript exists but its handoff is missing, Dashboard rebuilds the handoff from that saved transcript and the current valid case state, then marks the job done without rerunning STT. If a matching handoff exists, its transcript rows and identifiers are checked before recovery. A mismatched/corrupt transcript or handoff is marked `failed_pm` and shown for PM investigation; recovery does not overwrite it or repeatedly retry it. If queue persistence fails after the handoff was committed, the next pump validates the existing pair and repairs the queue status. This recovery behavior has synthetic module/static coverage; File System Access interruptions and reload recovery still require target-Chrome validation.

## Text-only Agent handoff

Dashboard writes `transcript_handoff/<segment>.r<n>.json` with `adapter: "local-stt-transcript"`, segment/audio hashes, original sidecar, transcript ID/revision, speaker/time/text segments, `recognition_language`, and an explicit text-only instruction. It contains no base64, Blob, audio path, or audio bytes. `case_task_context` snapshots the same topic's current `case_state.json` revision and open tasks, exposing only `task_id`, effective title, `closure_target`, and `completion_conditions`; owner, due date, PM history, and other cases are excluded. No open tasks is represented by an empty array. Agent must use this context only to compare explicit completion evidence from this transcript; it must not change task state. Agent analysis results must cite the transcript revision used and preserve its transcript rows. Worker checks the latest handoff revision, validated source sidecar, and each imported transcript row's ID, text, speaker and time before publication. Reanalysis results use `<segment>.r<n>.json`; legacy `<segment>.json` remains valid only if its declared transcript revision matches the latest handoff. Analysis snapshots are immutable `segments/<segment>.r<n>.json` files referenced by Worker-owned `session_state.json.analysis_revisions[]`; the original `segments/<segment>.json` is never replaced. Dashboard projection selects the newest verified snapshot for each segment.

## 案級內部改善進度

Agent 結果需含 `case_progress.summary` 與 `case_progress.bullets[]`，只根據該次 handoff 的逐字稿整理內部改善／導入狀況；不得因缺乏跨場脈絡而推測其他場次或既有案級待辦。Worker 將欄位保存在不可變分析 revision snapshot。`dashboard_data.js.case_progress_updates[]` 只投影每段目前已驗證的最新 revision，並帶有場次、segment、transcript ID/revision 和生成時間。

Agent 可選擇輸出 `case_task_closure_candidates[]`，每筆有 `task_id`、`rationale`、`source_transcript_id`、`source_quote`。Worker 以 handoff 的 `case_task_context.open_tasks` 驗證 task ID，並確認逐字稿引文是指定 row 的原文子字串；缺 context、已結案 ID、錯誤來源或超長候選時整段 Agent 結果 fail closed。候選以 Worker 產生的穩定 suggestion ID 及來源 session／segment／transcript revision 保存於不可變分析 snapshot。Dashboard 將最新 snapshot 投影成 `case_task_closure_updates[]`，在 case store 中去重追加；新 revision 會 supersede 同場同 segment 的舊未複核候選。Worker 不會直接結案，狀態只由 PM 複核更新。

PM Dashboard 載入相同主題的場次與 `case_state.json` 時，將尚未匯入的 Agent 輸出追加至 `case.progress.agent_outputs[]`。唯一鍵為 `output_id`，重複載入不重複新增；較新的同段逐字稿 revision 以 `supersedes_output_id` 指向先前案級輸出，歷史內容仍保留。只有 Dashboard/PM 寫入 `case_state.json`，Worker 不寫案檔；案檔 revision 衝突時拒絕覆寫並要求重新載入。PM 補充另存於 `pm_supplements[]`，不覆蓋 Agent 輸出。

## Reanalysis and publication lifecycle

The Worker supports revision-aware reanalysis of archived segments under the following rules:

1. Accept a new Agent result only when its `transcript_id` and `transcript_revision` match the latest Dashboard handoff and its source audio hash/sidecar still match the processed segment.
2. Save each accepted analysis as an immutable revisioned snapshot before updating the latest dashboard projection. Never overwrite the prior analysis snapshot.
3. Supersede prior unconfirmed Agent candidates tied to the older transcript revision while retaining them in analysis history. Preserve any PM-edited pending item or PM-confirmed decision for PM review; Worker must not rewrite `pm_state.json`.
4. Publish the new transcript and action candidates atomically through Worker-owned `session_state.json` and the generated dashboard projection. On validation or publication failure, keep the prior published version and leave the new result available for retry.

**Implementation status (2026-11-25):** implemented in the Worker and `state_contract.psm1`. The Worker scans archived segments for a newer handoff, verifies the current audio hash and source sidecar, imports only an exact transcript revision, records immutable snapshot metadata, and republishes the newest analysis. Old Agent candidate IDs are retained in `superseded_agent_candidate_ids`; unedited old candidates no longer appear in the active pending projection. PM-edited old candidates remain visible with `needs_revision_review`, and PM-confirmed decisions remain confirmed with the same review marker. No PM sidecar is changed. `verify_agent_result_incremental_publish.ps1` covers revision 1 → 2, immutable prior snapshot preservation, source/audio/revision validation, PM-edited and PM-confirmed states, projection selection, and idempotent repeated polling using synthetic data. Chrome FSA/model operation and real audio analysis remain unverified.

## Coarse timestamp recovery and PM gate (2026-12-16)

- The Worker first requests word timestamps. Only a complete saved audio segment handled by `transcribe` may be inferred a second time with `return_timestamps: true` if word timestamps are invalid or missing. Overlapping `transcribe_window` live-stream windows fail closed; they are not converted into phrase-sized rows because the word stitcher cannot safely merge those intervals.
- A successful coarse fallback returns `timestampGranularity: "segment"`, `timestampReviewRequired: true`, and rows marked `timestamp_precision: "segment"` / `timestamp_review_required: true`. The Dashboard preserves the audio and saves this as a `failed_pm` draft; it does not create a transcript handoff or extract case-term candidates.
- The PM correction form plays the saved `.webm` and requires reviewed start/end milliseconds for every coarse row. Before each row can be cleared, the exact entered interval must appear in the media element's played ranges and the PM must check an explicit confirmation; the form rejects non-positive or out-of-audio intervals. Each correction creates an immutable transcript revision with the original STT and timing retained in correction history. Only after every row is reviewed can it set `timestamp_precision: "pm-reviewed"`, clear the review flags, and create the text-only Agent handoff. This is a workflow safeguard; it cannot prove that a person listened carefully or that the corrected text is accurate.
- Recovery recognizes a saved review-required transcript and keeps its queue item in `failed_pm`; it never rebuilds a handoff automatically. `buildHandoff` also rejects a transcript or row with an outstanding timestamp review flag.
- Desktop Chrome evidence is limited to one fixed 9.36775-second synthetic TTS padded to 24.597 seconds: the product Worker/q4 WebGPU word path failed, then the coarse retry returned a complete transcript and a valid 0–8960 ms segment interval. This does not establish interval accuracy, live-stream behavior, or natural-speech quality. Synthetic Worker, recovery, and PM-timing gate verifiers pass; File System Access persistence and the actual PM audio-review flow still require target Chrome operation.

### OPFS live microphone gap recovery (2026-12-16)

- If the live stitcher ends as `finalized_pm` with failed windows, the Dashboard may recover only when `capture-endpoint.json` says `capture_saved`, its durable cursor equals the confirmed source endpoint, the sample rate and recording ID match, and the OPFS checkpoint is transcript-durable. Partial or unknown endpoints cannot create this draft.
- Recovery reads at most one 20-second PCM range at a time, resamples it in memory for the pinned Worker, and stores a separate `pm-review-draft-r<n>.json` immutable revision plus a current pointer under the same `local-stt-stream-v1/<recording_id>` OPFS run. This never edits `checkpoint.json`, the failed live windows, or the live stitcher rows. A processing draft can resume after reload; completed drafts are immutable.
- Every recovered section remains `timestamp_precision: "segment"` and `timestamp_review_required: true` until PM review. PM reads only that bounded original PCM section as a WAV clip. A text correction requires the full chosen range to appear in played ranges and explicit confirmation. A no-speech outcome requires full-section playback, explicit confirmation and empty corrected text; it is omitted from SRT. The draft becomes `complete` only when each section is PM-reviewed or explicitly confirmed no-speech.
- SRT is derived output only. This OPFS live-microphone recovery path does **not** currently write the canonical `stt/transcripts/` record, standard `transcript_handoff/` artifact, or Agent result queue. Those are separate product integration work; do not treat the completed PM draft or SRT as Agent handoff/publication evidence.
- Verifiers cover storage contracts, bounded reads, failed-checkpoint preservation, no-speech and text correction, playback gating, retry concurrency and SRT filtering using synthetic adapters. Target Chrome OPFS crash/reload, actual model recovery, real microphone and user playback remain unverified.

## Verification limits

Static/synthetic checks can verify the JSON shape, queue retry rules, revisions and that handoff serialization excludes audio data. Only actual target Chrome operation can verify `file://` Worker/WASM/WebGPU, FSA access, Cache API persistence, offline use, model download/reuse and reload. Acceptance also requires network inspection confirming requests contain model downloads and text-only Agent handoff but no audio bytes; WebGPU latency on 60-second clips and CPU fallback duration must be measured and recorded. The i7-11800H/32GB/Intel UHD and available M3/8GB devices require Taiwan Mandarin, Taiwanese Hokkien, English, and mixed-language checks. These browser, network, latency, and hardware checks have not been completed. Real meeting audio is not copied into `test_workspace/`; any audio test is local-only and its transcript remains in the original session workspace.
