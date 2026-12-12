# 通用 Agent 分析節點作業規範 (Agent Runbook)

> **適用對象**：Google Antigravity、Claude Code、Codex 或任何具備檔案讀寫與模型推理能力的 AI Agent。  
> **系統目標**：Dashboard 在本機以瀏覽器 STT 產生逐字稿，Agent 只取得文字 handoff 並產生摘要與待確認候選。Worker 驗證 Agent 結果並在**絕對保護 PM 人工狀態（Human-in-the-Loop）**的前提下發布。Worker 不呼叫外部模型；目前仍可明確選用合成 mock fixture，或匯入另一個 session 已產生的 Agent 結果。

---

## 🔄 核心執行管線 (Pipeline Cycle)

任何 Agent 在執行一個分析週期時，必須嚴格依循以下六個標準步驟：

```mermaid
flowchart LR
    Audio["Dashboard audio/inbox"] --> Local["Dashboard local STT"]
    Local --> Transcript["stt/transcripts JSON"]
    Transcript --> Handoff["transcript_handoff JSON; text only"]
    Handoff --> Agent["Independent Agent session"]
    Agent --> Worker["PowerShell Worker"]
    Worker --> Snapshot["Immutable analysis snapshot"]
    Worker --> State["session_state.json"]
    State --> Dashboard["dashboard_data.js"]
```

---

## 步驟 1：掃描與檢核
1. 定位目標場次目錄：`Antigravity_Meetings/topics/<topic_slug>/sessions/<session_id>/`。
   * Worker 與場次管理工具會驗證 `topic_slug`／`session_id` 是單一路徑元件，並解析 WorkspaceRoot 及既有 path segment 的 Junction／symbolic link；若解析後超出呼叫者指定的 WorkspaceRoot，會在讀寫／建立檔案前拒絕。WorkspaceRoot 本身可為使用者選定的 alias，仍以其解析後位置作為 trust boundary。無法可靠解析的 reparse point fail closed。
   * OneDrive／Files On-Demand 等同步 provider 的 reparse point 行為未保證；若連結無法解析，場次操作會失敗。此檢查也不防止驗證後遭併發程序替換目錄的 TOCTOU race。
2. 掃描 `audio/inbox/`，篩選 `.webm`、`.wav`、`.mp3`、`.m4a` 或 `.ogg` 音檔。看板的本機音檔匯入會播放來源檔並依切檔間隔轉成獨立 WebM；不得把整份來源檔直接改副檔名冒充 WebM。
3. 若音檔旁存在 `<audio-file-name>.source.json`，先驗證其 schema version、segment ID、音檔名、來源檔名、來源 SHA-256 及正數的來源起訖時間。欄位損壞、識別不符或來源區間無效時 fail closed，保留音檔於 inbox，不分析、不發布、不歸檔。sidecar 格式為：
   ```json
   {
     "schema_version": 1,
     "segment_id": "seg_001",
     "file_name": "seg_001.webm",
     "source_file_name": "meeting.m4a",
     "source_sha256": "<64 lowercase hex characters>",
     "source_start_ms": 0,
     "source_end_ms": 60000,
     "source_duration_ms": 3600000
   }
   ```
4. **Google Drive 衝突副檔名防護**：
   * 凡檔名含 `(1)`、`(2)`、`conflict`、`.tmp` 者，立即搬移至 `_conflicts/` 隔離，嚴禁納入處理隊列。
5. 依流水號升冪排序；對已出現在 `processed_files` 的音檔，先驗證音檔與 segment snapshot SHA-256，再完成未竟歸檔；雜湊／來源不符時保留 inbox 並停止本輪，不把它當成已完成。
6. 同一場次同一共享路徑只允許一個 Worker 同時執行；Worker 以 `.worker.lock` 的獨占檔案控制避免同機／同檔案系統上的並行處理。此鎖不協調不同雲端同步副本；不可在多台離線同步的電腦上同時啟動同一場次的 Worker。

### 瀏覽器錄音場次歸屬（ISSUE-037）

- 麥克風錄音開始時，前端捕捉 `topic_slug`、`session_id` 與 WorkspaceRoot；每個自動／手動切段、延遲 `MediaRecorder.onstop` 回呼及最終段都必須將同一 captured target 明確傳給保存函式。不得在回呼時以目前選取場次代替。
- PM 可在錄音進行期間切換看板場次；錄音狀態仍顯示原錄音 owner。停止後，直到停止事件已處理且所有段落保存成功前，不得開始另一場錄音。
- 若最後分段保存失敗，保留原始 blob 與 captured target、顯示失敗並允許重試同一目標；不可清除歸屬、下載後假裝工作區已保存，或把分段改寫到目前選取場次。合成驗證覆蓋此競態，但麥克風與 File System Access API 必須另在目標瀏覽器驗收。

---

## 步驟 2：分析 adapter 與目前能力

- **本機 STT handoff（ISSUE-043）**：PM 僅透過 Dashboard 啟動／停止瀏覽器本機 STT；Dashboard 是 `stt/queue/stt_state.json` 與 `stt/transcripts/` 唯一寫入者。每段逐字稿產生 `transcript_handoff/<segment>.r<n>.json`，只包含 transcript、speaker ID、時間碼、音檔 SHA-256、來源 sidecar、模型與 revision，及同案未結待辦的 ID／有效標題／結案目標／完成條件快照；不傳 owner、due date、PM 歷程、其他案件或音訊 bytes。Agent 仍須由自己的 session 啟動，消費文字並輸出分析；不得回頭要求或讀取音訊。完整資料欄位見 `docs/LOCAL_STT_DATA_CONTRACT.md`。
- **版本限制**：若場次含本機 STT handoff，Agent full result 必須攜帶所用 `transcript_id`／`transcript_revision`；Worker 在每次發布前比對最新 handoff、音檔 hash 與來源 sidecar，不符即保留結果供修正後重試。已處理音檔可用 `<segment>.r<n>.json` 提交新版 Agent 結果；Worker 將分析快照寫成不可變 `segments/<segment>.r<n>.json`，只發布每段最新分析。舊未確認 Agent 候選以 Worker 狀態標記過期並保留快照；PM 已編輯的候選及已確認決議會繼續顯示並帶 revision 複核提示。Worker 不寫 `pm_state.json`。上述生命週期已有合成驗證，仍未經目標瀏覽器與真實音訊驗收。
- **模型／speaker 限制**：Transformers.js 3.8.1 browser runtime 與 ONNX Runtime Web 依賴隨專案提供，Whisper 與 pyannote segmentation revisions 固定；首次啟用時由 Dashboard 下載模型到瀏覽器快取。ASR 選用 WebGPU 或 WASM；speaker segmentation 固定走 WASM。程式會依 confidence／時間重疊輸出 speaker ID、unknown 或 overlap，實際品質尚未驗收。Chrome `file://` 下 Worker、WASM、WebGPU、Cache API 與 FSA 必須在目標瀏覽器實測前才可驗收。

- **目前實作**：Worker 不呼叫模型。Worker 可使用明確啟用的 `-MockAgentFixtureDirectory` 合成 adapter，或 `-AgentResultDirectory` 匯入另一個 session 已產生的結果 JSON。兩個參數互斥。沒有指定任一 adapter 時，新音檔 fail closed；不得建立示範逐字稿、猜測 speaker 姓名或歸檔成已成功處理。使用另一個 session 前，須先核實其音檔外傳路徑／資料處理方式與費用，並在必要時取得明確核准。
- **Agent session 結果交接**：結果目錄內每個 `<segment_id>.json` 必須包含 `schema_version: 1`、`adapter: "agent-session-result"`、`segment_id`、分段 `audio_sha256`、原樣複製自已驗證 sidecar 的 `source_audio`、`transcripts[]`、`stage_summary`、`case_progress` 與 `extracted_actions[]`；可選 `case_task_closure_candidates[]`。Worker 僅在所有欄位驗證成功後建立快照。`source_audio` 的檔名／來源 SHA-256／起訖時間必須與 inbox sidecar 完全相符；逐字稿時間戳為分段內毫秒且不得超出來源區間，顯示 `time` 必須等於全域來源時間；speaker 僅可保留通用 ID；行動只接受 `PENDING`，其來源逐字稿 ID、時間、講者及原文引用必須一致。案級候選 task ID 必須出自同版 handoff 的同案未結清單，引用必須逐字出現在指定 transcript row。錯誤／缺少結果時保留 inbox，不改 Worker state、不寫 snapshot、不歸檔。Worker 保存成功後會標記 `analysis_source: "agent_session_result"`，不偽裝成 mock。
- **工作區輪詢入口**：在一個 Agent session 保持 active 的同時，從 PowerShell 啟動 `pwsh -NoProfile -File agent_pipeline/workspace_agent_worker.ps1 -WorkspaceRoot <工作區路徑>`。預設每 30 秒掃描所有 `topics/<topic>/sessions/<session>`，只呼叫有 inbox 音檔或新 transcript revision 結果的活躍場次；封存場次略過。一個 workspace-wide `.workspace-agent-worker.lock` 避免同一路徑多個 consumer，底層 Worker 仍以場次 `.worker.lock` 保護處理。輸入音檔／逐字稿 handoff／Agent result／`session_state.json` 是持久工作狀態；重啟輪詢器後依檔案續跑。以 `-Once` 執行單輪掃描。輪詢器只消費 Agent 結果，不呼叫或排程模型；Agent session 須自行讀取文字 handoff 並將符合契約的結果寫入 `<session>/analysis_handoff/`。此鎖只在同一共享路徑與具 Windows file-sharing semantics 的環境有效，不能協調離線同步副本。
- **Agent session 啟動指令**：`agent_pipeline/AGENT_SESSION_PROMPT.md` 是跨 Codex／Antigravity 的可複用初始指令，規定從文字 handoff 讀取、比對同案未結待辦、以 revision 檔案防止重複處理並持續掃描。它不啟動模型，也不取代 Agent session 必須保持 active；Agent session 與 Worker 是兩個獨立程序。
- **安全寫入 Agent result**：Agent 可先將結果 JSON 寫入本機暫存檔，再呼叫 `agent_pipeline/publish_agent_result.ps1`。發布器只讀取文字 handoff 與 Agent JSON，不讀音訊；它檢核最新 transcript revision、SHA／ID、逐字稿列、案級候選及必要摘要，再以唯一新檔名原子寫入 `analysis_handoff/<segment>.r<n>.json`。重複／過期結果拒絕；Worker 發布時仍會獨立完整驗證。`verify_publish_agent_result.ps1` 以合成 JSON 驗證有效、重複、舊 revision 與改動逐字稿拒絕。
- **合成驗收**：ISSUE-003 verifier 明確指定 `-MockAgentFixtureDirectory`，讓檔案型 mock adapter 讀取與音檔 SHA-256 綁定的合成結果。mock response 包含逐字稿來源與至少一個 `PENDING` action；不呼叫外部服務，也不驗證音訊辨識或語意品質。
- **講者身分**：轉錄結果中的 `speaker_id` 只代表分群 ID。不得從 `speakers_directory.json` 自動挑一個姓名套用；只有 PM 已鎖定的對照可在發布時顯示為姓名。
- **未來 agent adapter 契約**：部署後優先評估 agent 可用的音訊能力。adapter 必須回傳有時間範圍、原始文字及通用 `speaker_id` 的逐字稿，以及可回查該逐字稿的 action 候選；Worker 驗證 schema、SHA-256 與來源後才可寫入快照／狀態。高信心正式確認規則須由後續實作 issue 明確驗收。
- **來源錄音位置**：若 `audio/inbox/<segment>.source.json` 存在，Agent 分析該 WebM 內的 segment-local 毫秒時間；保留其 `start_ms`／`end_ms`。顯示時間與 action 的來源時間須加上 sidecar `source_start_ms`，並且不得超出 `source_end_ms`。Worker 將已驗證的 `source_audio` 物件寫入不可變 segment snapshot 和 `session_state.json.processed_files`；歸檔時先將 sidecar 搬到 `audio/processed/`，再搬音檔，以便中斷後驗證／恢復。
- **待確認候選**：缺負責人、適用期限、承諾條件、工作範圍或上下文衝突的候選維持 `PENDING`；mock adapter 僅輸出 `PENDING`，不測試正式確認分類。

---

## 步驟 3：產生唯讀快照 (Snapshot)
將分析結果儲存為：
`Antigravity_Meetings/topics/<topic_slug>/sessions/<session_id>/segments/seg_xxx.json`
* **原則**：此快照一旦寫入即為唯讀歷史事實，後續流程不得修改。
* 後續逐字稿 revision 儲存為 `segments/<segment>.r<n>.json`；Worker 狀態的 `analysis_revisions[]` 綁定其 transcript ID/revision 與 snapshot SHA-256。發布只選用通過驗證的最高 revision，不覆寫初始快照。

---

## 步驟 4：分檔狀態合併（Human-in-the-Loop Precedence）
> ⚠️ **最核心原則**：PM 的手動確認與改名鎖定具備最高優先權，嚴禁被自動分析覆蓋！

1. `session_state.json` 由 Worker 獨占寫入場次識別、處理版本及 `processed_files`；PM 前端不回寫此檔。
2. `pm_state.json` 由 PM 前端獨占寫入待確認、已確認、講者鎖定、封存狀態、待辦中的逐條條件／PM 證據歷程及 PM 分類歷程，以及 PM 明確建立的 `formal_risks`、`escalations` 和 `pm_audit_history`；Worker 不回寫此檔。待確認事項的 PM 分類僅可為決議、行動或風險候選；分類本身不確認事項或升格風險。風險候選須由 PM 明確確認後才可成為正式風險，並以 `source_pending_id` 關聯來源；發布合併時，該來源待確認事項不再出現在 pending 清單。條件閘門只有在每項條件最新狀態均有 PM 確認的滿足證據後才解除；舊 `conditional_resolution` 不作證明。正式風險與升級集合不可從 AI `risk_prompts` 或舊 `confirmed_items` 推定。
3. 發布前重新讀取最新的 `pm_state.json` 與 `speakers_directory.json`，將兩者與 Worker 狀態合成 `dashboard_data.js`。分析開始時讀取的 PM 快照不可用來覆蓋後續人工修正。
4. 舊場次缺少 `pm_state.json` 時，可唯讀回退使用 `session_state.json` 既有 PM 欄位；正式風險、升級及 PM 稽核歷程以空集合處理，不從舊 `risk_prompts`／`confirmed_items` 自動遷移。身分有效的舊 `pm_state.json` 若缺少上述新欄位，Worker 僅在記憶體正規化為空陣列；不要為了讀取而自動改寫或刪除舊檔。
5. PM 若尚未授權工作區目錄，修改可能只在瀏覽器 `localStorage`；此狀態不會傳給 Worker，介面必須標示尚未同步。
6. **比對既有狀態**：
   * 若新擷取之項目，其語意核心與 PM 已勾選之 `confirmed_items` 重複或已被確認，**嚴禁將其倒退回 pending**。
   * 僅將真正全新的待確認項目追加至 `pending_items`。
   * 若 PM 在 `pm_state.json` 或 `speakers_directory.json` 中標註 `locked: true`，講者姓名一律維持 PM 鎖定之名稱；舊場次可回退讀取 `session_state.json`。

---

## 步驟 5：原子發布與歸檔
1. **版本號遞增**：將狀態版本號 `version` + 1。
2. **原子更新 `dashboard_data.js`**：
   * 先寫入暫存檔 `dashboard_data.js.tmp`。
   * 重新命名覆蓋 `dashboard_data.js`（確保前端動態 `<script>` 載入時永遠讀到完整資料）。
3. **可恢復歸檔**：
   * 首次分析先原子寫入含音檔 SHA-256 的不可變 segment snapshot，再原子更新 `session_state.json` 的 `processed_files`（包含 snapshot SHA-256），最後才將音檔自 `audio/inbox/` 搬至 `audio/processed/`；不覆蓋同名檔案。
   * 已歸檔音檔的新逐字稿 revision 使用獨立 revision snapshot 並追加 `analysis_revisions[]`；不修改 `processed_files` 原始歸檔紀錄或舊 snapshot。Worker 狀態提交後即使 dashboard 發布中斷，下次輪詢會依最新狀態重建投影。
   * 復原時重新驗證 snapshot schema、逐字稿與 action 來源；若 Worker 已提交處理記錄，也比對 snapshot SHA-256。驗證不過時保留 inbox 音檔且不提交成功狀態。
   * 若 Worker 在狀態提交後、搬移音檔前中斷，所有雜湊及來源驗證通過後只補做搬移，不重複分析。
   * 若已有處理記錄但沒有 inbox 音檔，下輪仍重建 `dashboard_data.js`，修復發布中斷。
   * 同名或雜湊無法驗證的副本移到 `_conflicts/` 保留，交由人員檢查；不自動覆蓋或丟棄。

### 狀態檔契約

- 不可由 PM 前端和 Worker 共寫同一份 JSON。`session_state.json` 與 `pm_state.json` 分別只有一個寫入者；`dashboard_data.js` 是合成後供前端讀取的發布快照。
- Worker 寫 `session_state.json` 時，以同目錄暫存檔取代正式檔；不要以部分欄位物件覆寫 PM 狀態。
- PM 狀態若只存在 `localStorage`，不得把它當成工作區或 Worker 已保存的資料。
- 讀取既有 `pm_state.json` 時，前端與 Worker 都要核對 `topic_slug`／`session_id` 與目前場次一致；Worker 並須拒絕非字串識別值及欄位名稱大小寫不符的 JSON。錯配側檔不自動修復；PM 編輯只保存在該場次 scoped localStorage 並提示未同步。前端可為目前場次建立缺少的 PM 側檔；Worker 遇到 schema v2 缺少配對側檔時 fail closed。舊場次唯讀 fallback 只供讀取，明確封存操作將已驗證的識別寫入新側檔。
- 第一階段假設每個場次由一個 PM 編輯端操作；多個 PM 分頁同時寫入 `pm_state.json` 尚未支援。
- Worker 的獨占檔案鎖僅在共用同一個具檔案分享鎖語意的路徑時有效；離線同步副本或鎖語意不確定的同步服務不提供跨主機互斥保證。
