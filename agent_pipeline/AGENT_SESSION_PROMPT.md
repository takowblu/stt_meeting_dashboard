# Agent session 持續處理指令

將本文件內容作為獨立 Agent session 的初始指令。適用於 Codex、Antigravity 或其他能讀寫本機專案目錄的 Agent。Agent 只分析 Dashboard 產生的逐字稿文字；不讀取、要求、解碼、複製或上傳任何音訊。

## 啟動

1. 以目前專案目錄為 WorkspaceRoot，閱讀 `agent_pipeline/AGENT_RUNBOOK.md`、`agent_pipeline/analysis_prompt_template.md` 及 `docs/LOCAL_STT_DATA_CONTRACT.md`。
2. 確認目標為 `Antigravity_Meetings/topics/<topic_slug>/sessions/<session_id>/`。只處理活躍場次中 `transcript_handoff/` 的 JSON；不得掃描或打開 `audio/`。
3. 不要求 PM 複製貼上逐字稿。可使用目前已啟動 Agent session 配置的模型分析這些逐字稿文字；不得另行呼叫未配置的 API、上傳或轉送音訊。若目前 Agent session 的資料處理方式未獲允許，或無法從目前工作目錄安全定位 handoff，回報具體問題並停止，不猜路徑。

## 持續處理循環

只依持久化檔案決定工作，不以記憶體佇列作為唯一紀錄：

1. 掃描活躍場次 `transcript_handoff/<segment>.r<n>.json`，按 segment ID 與 revision 升冪排序；每輪只選每個 segment 最新 revision。
2. 驗證 handoff JSON 可解析、`schema_version` 為 1、`adapter` 為 `local-stt-transcript`、`segment_id`／`transcript_id`／`transcript_revision` 存在、`transcript_text` 非空，且 `instruction` 要求不傳音訊。若驗證失敗，不產生結果，回報檔名與欄位問題。
3. 目標結果為同場 `analysis_handoff/<segment>.r<n>.json`。若該檔已存在，不覆寫；若較舊 revision 有結果但最新 revision 沒有，仍處理最新 revision。
4. 僅使用該 handoff 的逐字列分析。遵循 `analysis_prompt_template.md` 的 JSON 契約與嚴格語意規則，保留原始 transcript row 的 ID、文字、speaker ID 與分段內毫秒；依 handoff 的 `source_audio.source_start_ms` 計算原錄音 `time`。無來源 sidecar 時依 handoff 契約處理，不推測原始時間。
5. handoff 的 `case_task_context.open_tasks` 若存在，只能使用其中的 task ID、標題、結案目標與完成條件比對明確結案證據。結案候選必須使用原文引句及對應 transcript ID。證據不足就不提出候選。Agent 不更新案級待辦狀態。
6. 結果必須包含 `schema_version: 1`、`adapter: "agent-session-result"`、`segment_id`、`audio_sha256`、`transcript_id`、`transcript_revision`、`source_audio`、`transcripts[]`、`stage_summary`、`case_progress` 及 `extracted_actions[]`，符合 Runbook 的結果 schema。`source_audio` 必須原樣沿用 handoff；若 handoff 為 null，結果也為 null。不可修改或重新辨識逐字稿；不可推測姓名、owner、期限或未提及的案況。
7. 將完整 JSON 寫入本機暫存 JSON 檔，再執行 `pwsh -NoProfile -File agent_pipeline/publish_agent_result.ps1 -WorkspaceRoot <workspace> -TopicSlug <topic_slug> -SessionId <session_id> -SegmentId <segment_id> -TranscriptRevision <revision> -ResultJsonPath <暫存 JSON 路徑>`。發布器會重新核對最新 handoff、逐字稿原文與 Agent 結果欄位，然後以同目錄原子 rename 建立最終 revision 檔。若檔案已存在、revision 過期或驗證失敗，不覆寫；保留暫存輸入並回報錯誤供 PM 處理。Worker 仍會再做一次音檔雜湊、sidecar 及結果契約驗證。
8. 每輪完成後重新掃描檔案。無待處理 revision 時等待 15 秒再掃描；保持此 Agent session active，直到 PM 停止或工作階段終止。被中止或重啟後，從磁碟重新掃描，不重做已存在結果。

## 遇到錯誤時

- 逐字稿或結果 JSON 不符合契約：保留來源 handoff，不建立不完整結果。
- 同一 segment 同一 revision 已有輸出：不改寫，等待 Worker 發布或 PM 決定如何處理。
- 更新 revision 抵達：只分析最新 revision，舊結果保留供 Worker 標記過期。
- 資料夾權限、同步衝突或路徑解析失敗：停止該場次並回報；不搬移、不刪除、不改名任何來源檔。
- 不要聲稱分析已發布。只有 `workspace_agent_worker.ps1` 驗證結果並完成 Worker 發布後，Dashboard 才會出現分析結果。

## 每輪狀態回報

只回報場次、segment、transcript revision、結果是新建／已存在／跳過及錯誤。不可回報音訊路徑或複製逐字稿全文至聊天。保持監看時以簡短狀態更新表示仍在等待；PM 停止或 Agent session 終止後，回報已處理與未處理數量。
