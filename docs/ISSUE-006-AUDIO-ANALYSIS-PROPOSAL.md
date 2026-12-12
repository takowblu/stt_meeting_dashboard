# ISSUE-006：真實音訊分析介面與憑證方案提案

- **狀態**：設計 issue 已完成並通過獨立複核；部署與服務實測另由後續實作 issue 管理（本文件不授權建立雲端資源、憑證或傳送音訊）
- **日期**：2026-11-24
- **提出角色**：管線／資料工程
- **決策角色**：專案負責人；資料處理與資安政策必要時交安全／法務角色檢視

## 已確認決策

- **2026-11-24，專案負責人**：採用兩段式、可替換分析介面；後續服務發布時預期由 agent 執行處理。
- **2026-11-24，專案負責人**：優先評估未來部署 agent 本身可用的音訊處理能力；獨立 STT 工具／供應商評估暫緩。
- **2026-11-24，專案負責人**：第一階段僅使用合成資料；真實會議音訊若要離開本機工作區，須另行取得明確核准。
- **2026-11-24，專案負責人**：憑證取得與保存方式不預先指定通用原則；部署平台及服務方案明確後逐案決定。
- **影響**：前端維持資料呈現與 PM 操作；保留「音訊轉成有來源的逐字稿」及「分析逐字稿」兩個可替換的邏輯階段，讓部署後的 agent 能力可先行評估並接入。此方向不是 agent 已支援音訊的證據。第一階段不傳真實會議音訊；部署平台、agent 實際音訊能力和具體憑證設計留待後續實作 issue。

## 目的與現況證據

目前 `agent_pipeline/agent_worker.ps1` 會以固定文字建立逐字稿快照，沒有語音辨識服務或語意分析服務的呼叫。`agent_pipeline/analysis_prompt_template.md` 與 `AGENT_RUNBOOK.md` 已要求逐字稿時間、講者、行動分類及來源，但範例仍容許分析器直接輸出 `CONFIRMED`，並將辨識到的 speaker 標籤對應到姓名。這兩點需要由可查證的逐字稿證據與本機規則再次把關。現有 repo 沒有指定或部署目標 agent 執行環境，因此 agent 是否能接收音訊、輸出有時間點的分段逐字稿及 speaker ID 尚未驗證。

## 建議能力邊界與資料流

以目前 Windows 本機 PowerShell Worker 為介面原型與合成資料驗證起點，保留可替換的 Provider Adapter；未來部署後優先評估 agent 執行環境可用的音訊能力，UI 不直接呼叫模型服務。外部 STT 工具評估暫緩，只有在 agent 能力不符合逐字稿契約或部署約束時，再另行提出替代方案。此決策尚未指定 agent 的部署平台，也未驗證其音訊能力。

```text
audio/inbox/<segment>
  → 本機格式／大小／雜湊檢查
  → 優先由部署 agent 可用的音訊能力產生逐字稿候選
  → 正規化逐字稿快照 segments/<id>.json（不可變）
  → MeetingAnalyzer.extract(transcript, limited meeting context)
  → 本機 schema 驗證與高信心規則閘門
  → 依 ISSUE-005 分檔契約更新 Worker 狀態並合成看板
```

1. **音訊轉逐字稿介面**：輸入音訊、指定或允許辨識的語言、分段識別設定；回傳有開始／結束時間、原始文字與通用 speaker ID 的逐字稿。第一評估對象是未來部署 agent 可用的能力；若 agent 將多個步驟包在同一執行流程，內部仍須保留可獨立驗證的逐字稿結果。保留實際 provider/model/version（若可得）、請求 ID、處理時間、音檔雜湊及錯誤資訊作為來源中繼資料。
2. **語意分析介面**：輸入正規化逐字稿與最少必要的已確認事項脈絡；不再傳音訊。輸出決議、待辦、風險提示和升級提示候選，並附逐字稿片段 ID、時間、speaker ID、直接引文及判斷理由。
3. **正式狀態閘門**：模型回傳只視為候選。由本機驗證 JSON/schema、引用是否存在，以及使用者已核准的明確承諾／負責人／適用期限／條件與衝突規則；僅通過規則的候選才可自動成為正式確認。缺欄、衝突、條件語句、引用失效或分析器失敗均留在待 PM 處理／AI 風險提示，不猜測人名或日期。
4. **講者身分**：Provider 的 speaker ID 只代表音檔中的說話者分群，不當作真實姓名或聲紋身分。第一版由 PM 對照會議情境手動確認／鎖定；本提案不傳送 speaker reference clips，也不建立聲紋資料庫。

## 正規化介面草案

Provider adapter 應只負責供應商請求與轉換，不直接寫場次狀態：

```text
transcribe(AudioInput, SpeechOptions) -> TranscriptResult
TranscriptResult = {
  provider, model, request_id?, audio_sha256,
  detected_locale?, segments: [{id, start_ms, end_ms, speaker_id?, text}],
  warnings: []
}

analyze(TranscriptResult, MeetingContext) -> AnalysisResult
AnalysisResult = {
  items: [{kind, title, owner?, due?, status_candidate,
           evidence: [{segment_id, start_ms, end_ms, speaker_id?, quote}],
           conditions: [], conflicts: [], rationale}],
  provider, model, request_id?, warnings: []
}
```

時間一律用音檔相對毫秒保存；UI 顯示時才格式化成會議時間。`status_candidate` 不能越過本機閘門直接改成正式狀態。現有 `time`／`speaker` 欄位可由發佈器轉換，以維持 dashboard 相容；是否需要調整既有 schema 由實作 issue 決定。

## 失敗、重試與資料完整性

- 對相同音檔以 SHA-256 與 provider、model、選項建立冪等識別；已成功且快照驗證通過的檔案不可重複追加。
- 認證失敗、速率限制、逾時、暫時性網路錯誤、服務端錯誤及不可重試的格式／大小錯誤須分類記錄。僅暫時性錯誤採有限次退避重試；超出上限保留在 inbox／failed 狀態，禁止先移入 `processed`。
- 音訊快照先完整寫入暫存檔、驗證後原子命名；狀態與 `dashboard_data.js` 依 ISSUE-005 契約發布。部分步驟失敗時，透過檔案雜湊與處理狀態恢復，不重複產生正式待辦。
- 記錄不可包含 API key、完整音訊、完整逐字稿或不必要的會議內容；提供者錯誤訊息須遮蔽授權標頭與機密值。

## 憑證與信任邊界提案

- **瀏覽器／前端**：永不放入 provider API key、雲端存取 token 或讓瀏覽器直接取得這些憑證。公開的本機 dashboard 不具有安全保存長效機密的能力。
- **目前介面／合成驗證**：不需要真實憑證；使用 fixture／模擬 adapter 驗證介面與資料流。若另有本機供應商 smoke test，須先單獨核准；不得把憑證放進 Git、`dashboard_data.js`、工作區 JSON、命令列參數、測試 seed 或日誌。
- **未來部署的 agent**：本階段不指定工作負載身分、secret vault 或其他通用憑證方案。平台和服務方案選定後逐案確認取得方式、最小權限、保存、輪替、到期與稽核要求；不得複製本機使用者憑證到服務端。
- **權限核准**：目前 repo 只記錄設計，不建立或測試任何真實憑證、不改外部服務設定、不發生供應商費用。實際啟用前須由專案負責人核准服務方案、資料傳送與保存條件、預算／配額及憑證部署；環境本身權限仍須符合。真實音訊需另行明確核准，第一階段限合成資料。

## 評估順序與證據狀態

| 順序 | 方向 | 狀態 | 尚需證據 |
|---|---|---|---|
| 1 | 未來部署 agent 可用的原生／整合音訊能力 | 專案負責人指定優先 | 先選定部署環境，再確認可否輸入音訊、輸出有時間點及 speaker ID 的逐字稿、支援格式與限制；目前尚未實測。 |
| 2 | 獨立 STT 工具／供應商（含雲端或離線） | 暫緩 | 只有當 agent 能力無法滿足輸出契約、隱私或部署限制時，再開 issue 比較。供應商、精度、費用、資料保存及公司核准屆時重新查證。 |

目前沒有證據能證明目標部署 agent 的音訊能力、可接受的資料來源或實測品質；本提案也沒有授權建立憑證、連接外部服務或傳送真實會議音訊。

## 後續實作前的決策閘門

- 本設計 issue 不選定部署平台或服務供應商，也不宣稱目標 agent 已具備音訊處理能力。後續實作 issue 須先確認實際可用能力是否滿足輸出契約，再選定部署方案。
- 憑證方式依屆時選定的平台和服務逐案決定；真實憑證建立、外部服務連線、費用和真實音訊傳送都需有該項工作的明確授權。
- 第一階段只用合成音訊／合成逐字稿。agent 無法滿足輸出契約時，才重新提出獨立 STT 或語意分析服務比較。

## 後續實作切分與驗收建議

後續另開實作 issue：provider-neutral PowerShell interface、synthetic fixture adapter、部署 agent 音訊能力 adapter、semantic analyzer adapter、schema/rule validation、retry/idempotency、依選定平台設計的 credential reader、data-flow logging safeguards。只有 agent 能力未滿足輸出契約時，才評估獨立 STT adapter。驗收先用合成音訊 fixture 及模擬回應；真實服務 smoke test、真實會議音訊與憑證建立須另有明確授權。E2E 驗收仍依 ISSUE-003，涵蓋輸入、轉錄、來源時間／speaker ID、狀態 gate、發布、失敗恢復與檔案歸檔。
