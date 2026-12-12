# 輔導案狀態與跨會待辦資料契約

- **狀態**：產品負責人已確認儲存位置、PM 單一寫入者與 revision 衝突時拒絕覆寫（2026-11-25）；本文件為實作契約。
- **Issue**：ISSUE-043。
- **目的**：讓 PM 以輔導案為單位持續追蹤未結代辦、全案狀態及分析歷程，同時保留每場會議自身的確認紀錄。

## 已確認邊界

- 每個輔導案目前以其穩定 `topic_slug` 作為 `case_id`；重新命名 topic 不在 MVP 支援範圍。
- 輔導案資料放在 `Antigravity_Meetings/topics/<topic_slug>/case_state.json`。
- PM 看板是 `case_state.json` 的唯一寫入者；Worker 不寫此檔。Agent 候選先留在來源會議的 Agent 結果／Worker 發布資料中，由 PM 看板驗證識別後寫入案級資料。
- `session_state.json` 仍只由 Worker 寫，`pm_state.json` 仍只由 PM 看板寫。場次 `confirmed_items` 保留原場次決策，與案級 `case_tasks` 以 ID／來源參照連結，不互相取代。
- 第一階段假設一個 PM 編輯端。不同瀏覽器分頁或多位 PM 同時編輯時不提供協作鎖；偵測 revision 不符時必須停止覆寫並提示重新載入。

若儲存位置、寫入者或識別方式改變，須先更新此契約與 ISSUE-043，再調整程式實作。

## 根層結構

```json
{
  "schema_version": 1,
  "case_id": "<topic_slug>",
  "topic_slug": "<topic_slug>",
  "revision": 0,
  "updated_at": null,
  "case": {
    "status": "consult",
    "status_history": [],
    "progress": {
      "source_refs": [],
      "agent_outputs": [],
      "pm_supplements": []
    }
  },
  "case_tasks": [],
  "case_terms": [],
  "closure_review": {
    "mode": "shadow_review",
    "reviewed_decision_count": 0,
    "alignment_prompted_at": null,
    "auto_close_released_at": null,
    "auto_close_released_by": null
  },
  "audit_history": []
}
```

資料中使用穩定的機器值；中文狀態名稱由 UI 顯示。`case_id` 與 `topic_slug` 必須一致，讀取或寫入時均核對目錄與 JSON 識別；錯配、損毀或不支援 schema 時 fail closed，不自動重建、覆寫或丟棄舊內容。

## 輔導案狀態

`case.status` 與個別代辦狀態分開。初始值：`consult`（諮詢）、`opened`（開案）、`in_progress`（進行中）、`paused`（暫停）、`terminated`（終止）、`closing`（結案中）、`closed`（已結案）。狀態歷程記錄 `from`、`to`、操作者、時間、原因及相關會議來源。

- Agent 狀態建議保存為來源明確的候選，不直接改 `case.status`；只有 PM 採納才新增狀態歷程並改變目前狀態。
- 進入 `paused` 必須有原因、預計恢復日期與恢復條件。
- 進入 `terminated` 必須有原因及每筆未結代辦的處置，並記錄 PM 與時間；此狀態是非標準結案。
- 進入 `closing` 前，PM 必須逐筆將未結代辦結案、保留追蹤或移交。
- `closed` 必須由 PM 明確確認；單筆待辦結案不得改變全案狀態。

### 全案結案規則（PM 決議，2026-11-25）

從 `closing` 轉為 `closed` 前，所有案級待辦都必須結案。已選「保留追蹤／移交」但仍為 `open` 的待辦仍會阻擋整案結案；PM 須先完成後續追蹤並逐筆結案。`closed` 仍須由 PM 明確確認，Dashboard 應拒絕尚有任何未結案級待辦的轉換。

`CaseStateStore.assertCaseState()` 將此規則作為讀取及每筆交易的資料不變量：`case.status === "closed"` 時若仍有任何 `case_tasks[].status === "open"`，讀取／寫入均 fail closed，避免只依賴 Dashboard handler 的前端檢查。

同一驗證器亦檢查狀態歷程完整性：新案可維持初始 `consult` 且歷程為空；任何非初始狀態都必須有 PM 狀態事件。事件的 `from`／`to` 必須是合法且相異的狀態、按順序連接並以目前狀態結尾，且必須有操作者、時間及原因。暫停事件必須保存有效預計恢復日期與恢復條件；進入 `closing`／`terminated` 的事件必須保存格式有效、逐筆唯一的待辦處置清單。

案級待辦狀態也受同等追溯檢查：初始 `open` 待辦可沒有狀態事件；任何 `closed` 待辦必須有 PM 異動紀錄。事件只允許 `open`／`closed` 間轉換，從 `open` 開始連續記錄，每筆含操作者、時間及原因，最後狀態須符合目前待辦狀態。

`case.progress` 的來源參照、Agent 產出與 PM 補充分開追加／保存，不可互相覆寫。Dashboard 將 Agent 輸出唯讀呈現；PM 補充以追加事件寫入，需記錄 `supplement_id`、文字、PM 身分、時間、可選場次 ID 與可選來源參照，不提供覆寫／刪除入口。摘要可由 UI 選用或組合呈現，但不能把組合結果回寫成來源資料。

Agent 只根據當前場次逐字稿撰寫 `case_progress`，並可讀取 transcript handoff 中同案未結待辦的 ID、有效標題、結案目標及完成條件作為比對脈絡；不得取得 owner、due date 或其他案件資料，也不得自行變更待辦狀態。場次發布的 `case_progress_updates[]` 只帶每段目前有效分析 revision；PM Dashboard 以 `output_id` 冪等追加到 `agent_outputs[]`，至少保存 `session_id`、`segment_id`、`transcript_id`、`transcript_revision`、摘要、條列與生成時間。新 revision 追加新輸出並以 `supersedes_output_id` 關聯前版，保留歷史。Worker 不寫 `case_state.json`；案級 sidecar 仍由 PM Dashboard 單一寫入並執行 revision 衝突檢查。

PM 進度補充範例：

```json
{
  "supplement_id": "SUP-1764072000000-ab12cd",
  "text": "本週已完成內部試行，待補訓練紀錄。",
  "actor": "PM-01",
  "created_at": "2026-11-25T08:00:00.000Z",
  "session_id": "2026-11-25_review",
  "source_reference": "試行紀錄第 2 頁"
}
```

這是結構示例，不是真實會議內容或實際進度。補充文字最多 3000 字元、PM 識別最多 120 字元、來源參照最多 500 字元；缺少場次或來源時使用 `null`。

## `case_tasks` 欄位與狀態

每筆案級待辦包含以下互不覆寫的區塊：

- `task_id`：案內穩定唯一識別碼。
- `source_refs[]`：來源 `session_id`、原場候選／`confirmed_item` ID、逐字稿 segment／transcript ID、毫秒時間範圍及原文引句。相同候選不得因重新匯入而建立重複待辦。
- `agent`：原始 Agent 標題／欄位建議、結案候選、判斷理由與證據參照。保留每次輸出，不由 PM 編輯器改寫。
- `pm`：PM 標題修訂、負責人、期限、結案目標／條件及確認決策。允許負責人與期限為 `null`，不以預設值補齊。
- `status`：`open` 或 `closed`。重開時回到 `open`，但保留舊結案事件並提示補充新的結案目標／條件。
- `closure_reviews[]`：每項 Agent 結案候選的 PM 接受、修正或否決結果、理由、操作者、時間及來源；候選快照由資料層依 `suggestion_id` 從目前有效候選建立，呼叫端不能替換快照；三種結果都計入 20 筆複核門檻。
- `history[]`：欄位變更與狀態轉換的追加式稽核事件，記錄欄位、前後值、操作者／來源及時間。

範例：

```json
{
  "task_id": "task_01JCASEITEM0001",
  "status": "open",
  "source_refs": [
    {
      "session_id": "2026-11-25_review",
      "pending_item_id": "ACT_004",
      "segment_id": "seg_001",
      "transcript_id": "tr_018",
      "start_ms": 18200,
      "end_ms": 24700,
      "quote": "下次會議前完成更新並回報。"
    }
  ],
  "agent": {
    "title": "完成更新並回報",
    "owner_candidate": null,
    "due_candidate": null,
    "closure_suggestions": []
  },
  "pm": {
    "title_override": null,
    "owner": null,
    "due_date": null,
    "closure_target": null,
    "completion_conditions": []
  },
  "closure_reviews": [],
  "history": []
}
```

這是結構示例，不是真實會議內容或一筆實際待辦。MVP 欄位限制：`task_id` 不超過 120 字元，標題不超過 500 字元，owner 不超過 120 字元，期限採 `YYYY-MM-DD` 或 `null`，結案目標及完成條件單項不超過 1000 字元。UI 與資料驗證須使用一致限制；舊場次不自動遷移，schema 不符時停止寫入並保留原檔。

工作區第一次載入舊場次時，不從歷史 `confirmed_items` 自動推定案級待辦，也不語意去重。由 PM 選擇確認後的會議候選建立或連結 `case_tasks`；來源場次紀錄保留不變。

## 案級專有詞彙

- `case_terms[]` 依 `topic_slug` 保存在同一 `case_state.json`，不跨案共用。為相容已建立的 schema 1 sidecar，欄位可缺省；首次新增詞彙時再建立。
- Dashboard 從每個本機 STT transcript revision 擷取重複出現的中英文詞語，作為詞彙候選。現代瀏覽器使用 `Intl.Segmenter("zh-TW", { granularity: "word" })` 避免字元 n-gram 造成的重疊詞條；不支援此 API 的瀏覽器退回字元片語候選。每筆保存 `term_id`、詞彙、`suggested`／`active`／`dismissed` 狀態、來源場次／segment／transcript revision 與異動歷程；詞條 ID 及正規化詞彙不可重複。相同詞彙、場次及 transcript ID 不重複計入；同詞出現在兩場以上後自動標為 `active`。PM 手動新增即代表採納並啟用，也可修訂、啟用或停用。
- 詞彙候選及 PM 修訂只更新案級詞庫與稽核事件，不改逐字稿原文、STT revision、Agent 輸出或 PM 補充。案級詞庫仍由 Dashboard/PM 單一寫入並受 revision 衝突保護。
- Dashboard 將每段開始時同案已啟用的詞條傳給本機 Worker；`whisper_prompt_support.js` 以本地 Whisper tokenizer 編碼 `<|startofprev|>` prompt，短期 patch 生成初始 tokens，並在 transcript 與 timestamp 對齊前移除 prompt tokens。此 shim 只接觸本機 Worker；tokenizer／runtime hook 缺失時回退為無提示推論，並把未套用狀態記在 transcript。上游 Transformers.js 的 [Whisper prompt_ids 支援 PR #1540](https://github.com/huggingface/transformers.js/pull/1540) 仍 open、未部署。程式接線與合成 shim 驗證不證明真實模型會提高辨識率；仍需 Chrome／真實音訊比較。

## 結案建議與 20 筆複核

- 初始 `closure_review.mode` 必須是 `shadow_review`。Agent 結案建議只能建立待 PM 複核事件，不可直接改待辦 `status`。
- `agent.closure_suggestions[]` 每筆包含穩定 `suggestion_id`、`rationale` 及 `source_ref`（場次、transcript ID、引文；時間碼可選）。缺少逐字稿證據的候選不可採納或結案。
- 本機 STT Agent result 可提供 `case_task_closure_candidates[]`，每筆只帶 `task_id`、`rationale`、`source_transcript_id`、`source_quote`。Worker 只接受該 revision handoff `case_task_context.open_tasks` 中的 ID，並驗證引文逐字出現在所指 transcript row；Worker 將結果保存在不可變分析 snapshot 並投影至 session data。Dashboard 僅對仍未結案且屬於目前 case 的待辦追加 Agent 候選，並透過 `case_state_store` 單一寫入。Agent 候選永遠不會直接結案；只有 PM 複核採納或修訂後才改狀態。
- 新 transcript revision 會 supersede 同場次／分段的舊未複核候選並保留舊證據；已複核候選不會被改寫。PM UI 不顯示已 supersede 的待複核候選。
- PM 接受或修訂候選時，明確確認即結案；否決則待辦維持未結。每項決策新增 `closure_reviews[]` 事件，保存候選快照、決策、修訂（若有）、理由、PM、時間及來源，不覆寫 Agent 原候選。每候選只能複核一次；只有未結待辦能被採納結案。
- `reviewed_decision_count` 必須等於所有已保存的接受、修正、否決事件總數，不接受 UI 自由輸入累計數。保存第 20 筆時立即提示 PM 對齊判斷，與全案狀態無關。
- 累計 20 筆後提示 PM 對齊判斷；達到 20 筆或完成對齊都不會自動切換模式。
- 只有 PM 明確放行後才可啟用自動結案，必須留存核准人、核准時間與當時模式。歧義、來源不足或低信心候選仍維持未結並標示 PM。
- 自動結案仍須保存來源會議、逐字稿引文／時間與理由；重開待辦要保留原結案事件。

## 寫入、發布與衝突處理

1. PM 看板每案建立獨立的序列化寫入佇列，鎖定呼叫時的 `topic_slug` 與案物件身分；不得沿用僅依場次 ID 隔離的 `pm_state.json` writer queue。
2. 每次修改先讀取並核對現有檔案的 `schema_version`、`case_id`、`topic_slug` 和 `revision`。以最新快照追加事件，遞增 revision，再以同目錄暫存檔／原子替換或 File System Access API 完整提交。
3. 若使用者切換輔導案、檔案識別不符、讀取 JSON 失敗或 revision 已變更，停止寫入並提示重新載入／解決衝突；不可退回覆寫舊快照。
4. `case_state.json` 寫入成功後才清除此案未同步的 localStorage 草稿。若只寫入 localStorage，介面明確顯示尚未同步工作區。
5. Worker 發布每場 `dashboard_data.js` 時不把案級狀態複製進 Worker-owned `session_state.json`。看板載入某案時分別讀取 case sidecar 與目前場次快照，依 `source_refs` 組合顯示；任何合併視圖都不是新的持久主檔。
6. 欄位來源與事件歷程不允許刪除／覆蓋；如需更正，以新 PM 事件記錄修訂。

## 後續版本議題（不阻擋 MVP 資料契約）

1. 多分頁或多 PM 協作若納入範圍，須定義跨端鎖定及衝突復原；MVP 只在 revision 不符時拒絕覆寫。
2. 案級專有名詞詞彙庫的來源、修訂與停用規則需另立契約；不得覆寫原始逐字稿、Agent 輸出或 PM 補充。

後續版本議題不阻擋依本契約實作 MVP 案級資料；自動結案仍維持 shadow review，只有 PM 明確放行後才可啟用。
