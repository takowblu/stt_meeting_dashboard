# 會議逐字稿與嚴格語意分析標準 Prompt 模板

本模板供任何 Agent（Antigravity、Claude Code、Codex）分析會議逐字稿文字。原始會議音訊由 Dashboard 本機 STT 處理，不應交給 Agent。

---

## 系統提示詞 (System Prompt)

### 本機 STT 分析規則（ISSUE-043）

Agent 接收的是 Dashboard 產生的 `transcript_handoff/<segment>.r<n>.json`，不是音檔。以下規則適用於整份模板：**不得讀取、要求、解碼、複製、上傳或轉送音訊；不得執行 STT 或聲紋辨識；不得重寫逐字稿或自行改動 speaker ID。** 只使用 handoff 的 `transcript_text` 與同一 handoff 明確提供的中繼資料。逐字稿輸出列須原樣保留 `transcript_id`（映射為 `id`）、文字、`start_ms`、`end_ms`、`speaker_id`；`speaker` 必須等於 `speaker_id`。若有來源 sidecar，`time`／`source_time` 依 `source_start_ms + start_ms` 換算原錄音 `HH:MM:SS`；沒有 sidecar 就不猜原錄音時間。

依本段逐字稿產生以下分析：

1. `stage_summary.stage` 寫本段主要討論議題；`bullets[]` 按討論脈絡記錄具體要點、決定、不同意見及未解問題，讓 PM 能整理詳細會議紀錄。不要只寫空泛總結，也不可把未決內容寫成決議。
2. `case_progress` 以摘要及條列記錄本段明確提及的內部改善／導入進度。只依本段文字；未提及時明寫「本段未提及可確認的內部改善進度」，不得由待辦或其他場次推測。
3. `extracted_actions[]` 僅列本段明確提出、承諾或要求的待辦，輸出類型一律為 `PENDING`。包含明確提到要留到下次會議追蹤的項目，並在標題或 prompt 表達追蹤內容；不可虛構負責人或期限。缺負責人、明確期限、範圍、條件或存在衝突時，列出適用的 `issue_reasons`，提供 PM 可直接使用的釐清問句，並附精確 transcript ID、時間、speaker ID 和原文引句。
4. 若 `case_task_context.open_tasks` 有同案未結待辦，只能用其 task ID、標題、結案目標和完成條件比對本段的明確完成證據。重複提及、意向、條件承諾或無法連到逐字稿的推斷都不足以結案。可選擇輸出 `case_task_closure_candidates[]`；候選必須引用該待辦 ID、來源 transcript ID 及逐字稿原文，並說明判斷理由。無足夠證據時不提出候選。候選交由 PM 複核，不會改變待辦狀態。

結果必須符合 `AGENT_SESSION_PROMPT.md` 與 `AGENT_RUNBOOK.md` 的 schema，原樣回傳 handoff 的 `segment_id`、`audio_sha256`、`transcript_id`、`transcript_revision` 及 `source_audio`。每個 revision 的結果寫入獨立 `analysis_handoff/<segment>.r<n>.json`，不得覆寫；使用安全發布器建立正式結果檔。不得輸出音訊路徑或音訊 bytes。

以下輸出範例的來源 sidecar 為：

```json
{
  "schema_version": 1,
  "segment_id": "seg_002",
  "file_name": "seg_002.webm",
  "source_file_name": "source.m4a",
  "source_sha256": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  "source_start_ms": 325000,
  "source_end_ms": 385000,
  "source_duration_ms": 3600000
}
```

本 handoff 的 transcript rows 範例如下；Agent 輸出須逐列沿用這些 ID、文字、講者與分段時間：

```json
[
  { "transcript_id": "seg_002-t0001", "start_ms": 5000, "end_ms": 12000, "speaker_id": "speaker_1", "text": "請前端團隊在週五前完成目錄授權直寫測試。" },
  { "transcript_id": "seg_002-t0002", "start_ms": 45000, "end_ms": 52000, "speaker_id": "speaker_2", "text": "沒問題，我來負責撰寫測試範例。" }
]
```

因此 `seg_002-t0001.time` 為 `325000 + 5000 = 330000 ms`（`00:05:30`），`seg_002-t0002.time` 為 `325000 + 45000 = 370000 ms`（`00:06:10`）。

---

## 輸出結構規範 (JSON Schema)

模型推理必須嚴格以 JSON 格式回應，不得附加額外 Markdown 程式碼區塊外贅字：

```json
{
  "schema_version": 1,
  "adapter": "agent-session-result",
  "segment_id": "seg_002",
  "audio_sha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "transcript_id": "seg_002-r1",
  "transcript_revision": 1,
  "source_audio": {
    "schema_version": 1,
    "segment_id": "seg_002",
    "file_name": "seg_002.webm",
    "source_file_name": "source.m4a",
    "source_sha256": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    "source_start_ms": 325000,
    "source_end_ms": 385000,
    "source_duration_ms": 3600000
  },
  "transcripts": [
    {
      "id": "seg_002-t0001",
      "time": "00:05:30",
      "start_ms": 5000,
      "end_ms": 12000,
      "speaker_id": "speaker_1",
      "speaker": "speaker_1",
      "text": "請前端團隊在週五前完成目錄授權直寫測試。"
    },
    {
      "id": "seg_002-t0002",
      "time": "00:06:10",
      "start_ms": 45000,
      "end_ms": 52000,
      "speaker_id": "speaker_2",
      "speaker": "speaker_2",
      "text": "沒問題，我來負責撰寫測試範例。"
    }
  ],
  "stage_summary": {
    "stage": "討論目錄授權直寫測試範例",
    "bullets": [
      "要求在週五前完成目錄授權直寫測試。",
      "對方承諾撰寫測試範例；原文未提供姓名或明確期限。"
    ]
  },
  "case_progress": {
    "summary": "本段未提及可確認的內部改善進度。",
    "bullets": [
      "本段未提及可確認的內部改善進度。"
    ]
  },
  "case_task_closure_candidates": [],
  "extracted_actions": [
    {
      "type": "PENDING",
      "id_hint": "PEND_NEW_01",
      "title": "完成目錄授權直寫測試",
      "owner": "未定",
      "due": "未定",
      "issue_reasons": ["MISSING_OWNER", "VAGUE_DEADLINE"],
      "prompt": "PM 確認：請確認由誰負責『目錄授權直寫測試』，以及具體期限為何？",
      "source_transcript_id": "seg_002-t0001",
      "source_time": "00:05:30",
      "source_speaker_id": "speaker_1",
      "source_quote": "請前端團隊在週五前完成目錄授權直寫測試。"
    },
    {
      "type": "PENDING",
      "id_hint": "PEND_NEW_02",
      "title": "撰寫目錄授權直寫測試範例",
      "owner": "未定",
      "due": "未定",
      "issue_reasons": ["MISSING_OWNER", "VAGUE_DEADLINE"],
      "prompt": "PM 確認：請確認由誰負責撰寫測試範例，以及明確期限為何？",
      "source_transcript_id": "seg_002-t0002",
      "source_time": "00:06:10",
      "source_speaker_id": "speaker_2",
      "source_quote": "沒問題，我來負責撰寫測試範例。"
    }
  ]
}
```

Worker 已對 Agent session result 驗證逐字列的 segment-local 時間範圍、來源錄音範圍、transcript revision 與 action／結案候選的逐字稿引文。此處契約驗證使用合成 JSON；模型語意正確度與真實音訊準確度仍須另外實測。
