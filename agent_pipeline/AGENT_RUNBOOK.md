# 通用 Agent 分析節點作業規範 (Agent Runbook)

> **適用對象**：Google Antigravity、Claude Code、Codex 或任何具備讀取文字交接與輸出結構化 JSON 能力的 AI Agent。
> **目前目標架構（ISSUE-039）**：部署網站提供的 Chrome JavaScript 負責錄音／本機 STT、Agent JSON 匯入與驗證、狀態合併、保存和看板發布。使用者不安裝 PowerShell、Node.js、桌面程式或外掛；本機 STT 模型是唯一允許下載的執行資料。下方 PowerShell Worker 與發布器段落是尚待逐步退役的舊流程說明，不得列為部署網站的使用者操作或驗收要求。瀏覽器端合成驗證已涵蓋提交與恢復；Intel Mac、Apple Silicon、Windows Chrome 的實機驗收仍分別追蹤於 GitHub #36–#38。

> **工作區讀寫邊界**：部署來源只提供網站程式與 vendored runtime。使用者未選本機資料夾時，網站以 OPFS 暫存工作區讀寫；選取本機資料夾後改用 FSA 工作區。`workspace_index.json`／`dashboard_data.json` 是新工作區格式；既有 `.js` 包裝檔只允許以瀏覽器端資料解析器讀取／寫回，不能用 `<script>` 執行工作區內容。模型資產是唯一外部執行資料下載；WASM/runtime 檔案由網站來源提供。

---

## 🔄 核心執行管線 (Pipeline Cycle)

任何 Agent 在執行一個分析週期時，必須嚴格依循以下六個標準步驟：

```mermaid
flowchart LR
    Audio["Chrome recording / audio import"] --> Local["Browser local STT"]
    Local --> Handoff["transcript_handoff JSON; text only"]
    Handoff --> Agent["Independent Agent session"]
    Agent --> Import["Select Agent JSON in Dashboard"]
    Import --> Validate["Browser JS validation"]
    Validate --> Snapshot["Immutable analysis snapshot"]
    Validate --> State["session_state.json"]
    State --> Projection["Fresh PM merge / dashboard_data.js"]
    Projection --> Archive["Hash-verified audio archive"]
```

舊 PowerShell Worker 流程只描述既有資料相容性與遷移來源；部署網站不啟動它，也不要求使用者執行它。

---

## 步驟 1：掃描與檢核
1. 定位目標場次目錄：`Antigravity_Meetings/topics/<topic_slug>/sessions/<session_id>/`。
   * Worker 與場次管理工具會驗證 `topic_slug`／`session_id` 是單一路徑元件，並解析 WorkspaceRoot 及既有 path segment 的 Junction／symbolic link；若解析後超出呼叫者指定的 WorkspaceRoot，會在讀寫／建立檔案前拒絕。WorkspaceRoot 本身可為使用者選定的 alias，仍以其解析後位置作為 trust boundary。無法可靠解析的 reparse point fail closed。
   * OneDrive／Files On-Demand 等同步 provider 的 reparse point 行為未保證；若連結無法解析，場次操作會失敗。此檢查也不防止驗證後遭併發程序替換目錄的 TOCTOU race。
2. 掃描 `audio/inbox/`，篩選 `.webm`、`.wav`、`.mp3`、`.m4a` 或 `.ogg` 音檔。來源音訊只能在瀏覽器本機處理；匯入不可將聲音路由至喇叭。現行 WAV／MP3／OGG 相容路徑以 Web Audio `MediaStreamDestination` 產生穩定的本機串流，再依切檔間隔保存 WebM；此相容路徑仍待 #11 逐步併入共用 streaming pipeline。不得把整份來源檔直接改副檔名冒充 WebM。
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
- **模型／speaker 限制**：Transformers.js 3.8.1 browser runtime 與 ONNX Runtime Web 依賴隨專案提供，Whisper 與 pyannote segmentation revisions 固定。啟用本機 STT 時先下載／載入 ASR 模型；只有閒置佇列處理已保存音訊分段時，才按需下載／載入 pyannote segmentation。即時麥克風短視窗不跨窗推斷 speaker；已保存音檔若分群載入或推論失敗，保留 ASR 並將 speaker 標為 unknown。ASR 選用 WebGPU 或 WASM；speaker segmentation 固定走 WASM。程式會依 confidence／時間重疊輸出 speaker ID、unknown 或 overlap，實際品質尚未驗收。Chrome `file://` 下 Worker、WASM、WebGPU、Cache API 與 FSA 必須在目標瀏覽器實測前才可驗收。

- **瀏覽器 Agent 結果匯入（ISSUE-039）**：使用者在 Dashboard 選取 Agent 結果 JSON。網站自行計算工作區音檔雜湊，檢查來源 sidecar 與最新 transcript handoff，驗證逐字稿列、引用、revision、待確認候選及案級結案證據。有效結果先寫入不可變 `segments/<segment>.r<n>.json` 與 Worker 專屬 `session_state.json`；讀取最新磁碟 `pm_state.json` 與 `speakers_directory.json` 後才發布 `dashboard_data.js`。PM 擁有欄位只取自工作區側檔，不將未同步的瀏覽器草稿回寫。完成投影後才雜湊驗證並歸檔音檔和 sidecar。多檔寫入不是原子交易；journal、Web Locks 與重載恢復可辨識及續做中斷提交，且恢復前重驗音檔／sidecar／handoff。處理時頁面必須開啟；若 Chrome 權限未授予，匯入會 fail closed。這些仍須在目標 Chrome 逐平台實測。
- **舊流程（僅相容性參考）**：既有 `agent_worker.ps1` 曾支援明確啟用的 `-MockAgentFixtureDirectory` 合成 adapter，或 `-AgentResultDirectory` 匯入另一個 session 的結果；兩者互斥。這不是部署網站的執行路徑。使用另一個 Agent session 前的音訊外傳／費用核實規則仍適用於任何非本機 Agent 服務。
- **Agent session 結果交接**：結果目錄內每個 `<segment_id>.json` 必須包含 `schema_version: 1`、`adapter: "agent-session-result"`、`segment_id`、分段 `audio_sha256`、原樣複製自已驗證 sidecar 的 `source_audio`、`transcripts[]`、`stage_summary`、`case_progress` 與 `extracted_actions[]`；可選 `case_task_closure_candidates[]`。Worker 僅在所有欄位驗證成功後建立快照。`source_audio` 的檔名／來源 SHA-256／起訖時間必須與 inbox sidecar 完全相符；逐字稿時間戳為分段內毫秒且不得超出來源區間，顯示 `time` 必須等於全域來源時間；speaker 僅可保留通用 ID；行動只接受 `PENDING`，其來源逐字稿 ID、時間、講者及原文引用必須一致。案級候選 task ID 必須出自同版 handoff 的同案未結清單，引用必須逐字出現在指定 transcript row。錯誤／缺少結果時保留 inbox，不改 Worker state、不寫 snapshot、不歸檔。Worker 保存成功後會標記 `analysis_source: "agent_session_result"`，不偽裝成 mock。
- **舊工作區輪詢入口（不屬於網站操作）**：`workspace_agent_worker.ps1` 是舊 Windows 流程，不作為 Mac／Windows 使用者部署需求、網站驗收步驟或未來功能入口。新的 Agent 結果由 Dashboard 使用者選取 JSON；不需要常駐 Worker、shell 或 PowerShell 執行環境。
- **舊 Agent session 啟動指令**：`agent_pipeline/AGENT_SESSION_PROMPT.md` 是先前跨 Agent 的可複用指令，含持續掃描與 Worker handoff 假設；網站第一階段不啟動 Worker，也不要求使用者安裝 Agent runtime。Agent 仍可由各自服務產生 JSON，使用者在 Dashboard 選取該檔案。
- **舊 PowerShell 安全發布器**：`agent_pipeline/publish_agent_result.ps1` 僅供舊 Worker 相容性參考；部署網站不呼叫該檔案。瀏覽器版改由 Dashboard 的 JavaScript 接收選取檔案、檢查最新 handoff、比對音檔雜湊、驗證內容並自行提交 snapshot／狀態。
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
- 同一瀏覽器來源下的多個 PM 分頁以 Web Locks 序列化 `pm_state.json` 寫入，並以 revision 比對拒絕舊快照覆寫。衝突草稿保留於該瀏覽器並由持久面板明確處理；不自動合併。Web Locks 不協調不同裝置、瀏覽器 profile 或離線同步副本，這些情境仍需單一編輯者或另行提供同步保證。
- Worker 的獨占檔案鎖僅在共用同一個具檔案分享鎖語意的路徑時有效；離線同步副本或鎖語意不確定的同步服務不提供跨主機互斥保證。
