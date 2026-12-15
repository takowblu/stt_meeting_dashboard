# 智慧會議即時看板與待確認追蹤系統 (Antigravity Meetings)

> 目標為可部署的瀏覽器優先會議網站：以 Chrome 現場錄音與本機 STT 為主要入口，保存並呈現可追溯的會議資料；Agent JSON 匯入用於測試及補充交接。

**產品方向（進行中）**：主要使用流程是現場錄音 → 本機 STT → 音訊與逐字稿保存 → 會議資料呈現。Agent JSON 匯入是測試及補充交接方式，不是主要產品入口。使用者端不安裝 PowerShell、Node.js、桌面程式或外掛；本機 STT 模型是唯一允許額外下載的執行資料。不選本機工作區時，網站以 OPFS 瀏覽器暫存空間進行工作；使用者可選擇授權資料夾作為另一個工作區。網站端 JavaScript 的匯入驗證、journal、PM 合併、看板發布與音訊歸檔已加入，合成 verifier 通過；仍需完成現場錄音部署 Chrome 實機驗收及跨平台驗收 [#36–#39](https://github.com/takowblu/stt_meeting_dashboard/issues)。舊 PowerShell Worker 僅留作遷移來源，不是部署網站的使用者流程。

專案分工與測試方式請見[專案管理文件](docs/PROJECT_MANAGEMENT.md)；第一階段需求見[User Stories](docs/USER_STORIES.md)；新手測試流程見[測試計畫](docs/USER_TEST_PLAN.md)；互動原型位於 `test_workspace/prototype/`；待辦與進度請見[GitHub Issues](https://github.com/takowblu/stt_meeting_dashboard/issues)。

Mac 開發環境與跨平台驗證方式請見[Mac 開發指南](docs/MACOS_DEVELOPMENT.md)。

部署前在 repo 執行 `node scripts/build-static-site.js`，將產生的 `dist/` 內容部署到 HTTPS 靜態網站。打包只帶入 Dashboard、瀏覽器 JavaScript 與 vendored WASM/runtime，不包含 `topics/`、工作區索引、會議資料或 PowerShell 工具。Node.js 只用於開發／部署打包，不會提供給網站使用者安裝或執行。

---

## 📖 系統端對端運作架構 (End-to-End Workflow)

```mermaid
flowchart TD
    subgraph Browser ["Dashboard（dashboard.html）"]
        Mic["真實麥克風收音 (Web Audio / MediaRecorder)"] -->|定時自動切檔 (WebM Opus)| Chunking["音訊分段 (seg_001.webm, seg_002.webm...)"]
        Chunking -->|預設寫入 OPFS；已授權時同步保存| Inbox["audio/inbox/"]
        Inbox -->|PM 從 Dashboard 啟用| LocalSTT["瀏覽器 Worker：Transformers.js / ONNX Runtime Web"]
        LocalSTT -->|本機音訊辨識| Transcript["stt/transcripts/*.json"]
        Transcript -->|文字與 revision，不含音訊 bytes| Handoff["transcript_handoff/*.json"]
        Handoff -->|Agent 輸出結構化 JSON| AgentJson["瀏覽器匯入 Agent JSON"]
        AgentJson --> Validate["網站 JavaScript 驗證 schema／來源／revision"]
        Validate -->|合併場次處理狀態，不覆寫 PM 狀態| Publish["網站 JavaScript 保存與發布"]
        UI["四分區即時看板"] <-->|從 OPFS 暫存區或選用的本機工作區讀取及更新| WorkspaceData["workspace_index.json / dashboard_data.json"]
        UI -->|PM 決議、講者鎖定、封存狀態| PmWrite["網站端 JavaScript 寫入 pm_state.json"]
    end

    subgraph Storage ["預設：瀏覽器 OPFS 暫存區；選用：使用者授權的本機資料夾"]
        Inbox
        Processed["audio/processed/"]
        Transcript
        Handoff
        State["session_state.json (網站 pipeline 處理狀態與 processed_files)"]
        PmState["pm_state.json (PM 待確認、已確認、講者鎖定與封存狀態)"]
        Speakers["speakers_directory.json (主題角色聲紋庫)"]
        Segments["segments/seg_xxx.json"]
        WorkspaceData
    end

    subgraph AgentPipeline ["Agent 結果交接"]
        Handoff --> Trigger["Agent session 消費文字 handoff"]
        Trigger --> Analyze["產生會議紀錄、要點與待辦建議"]
        Analyze --> AgentJson
    end

    Publish --> State
    Publish --> DataJS
    State --> Publish
    PmWrite --> PmState
    PmWrite --> Speakers
    PmState --> Publish
    Transcript -->|另可匯出| SRT["SRT（衍生格式）"]
```

---

## 🚀 快速使用流程 (Quick Start)

### 步驟 1：開啟單一總看板
部署驗收請使用 HTTPS 網址與 Chrome。`file://` 僅作本機開發檢視，不作為部署驗收；麥克風和 File System Access API 需要安全來源及使用者授權。
```text
https://<deployed-site>/
```
1. 網站啟動後會直接使用 Chrome 的 OPFS 瀏覽器暫存工作區；若要把資料保存到指定資料夾，再點擊 **`[📂 選擇本機工作區]`** 授權目錄。未選資料夾仍可建立主題、會議、錄音、STT 與 Agent 結果。
2. 在右上操作區選擇麥克風、設定切檔間隔（預設 60 秒），點擊 **`[▶️ 開始錄音切檔]`**。
3. 系統將在背景定時將分段音檔（`seg_001.webm`, `seg_002.webm`）自動寫入 `audio/inbox/`。
4. 點擊音訊控制區 **`[啟用本機 STT]`**。模型固定 revision，首次啟用時才下載至瀏覽器快取；辨識音訊留在本機。逐字稿 JSON 是主資料，SRT 是匯出。若本機推論或模型載入錯誤，Dashboard 顯示錯誤，不會改用雲端音訊辨識或要求安裝服務。

### 步驟 2：檢查現場錄音與本機 STT 結果
未選本機目錄時，網站從 OPFS 的瀏覽器暫存工作區載入及保存索引、場次資料、PM 狀態、逐字稿與音訊；重新整理後可繼續同一瀏覽器來源下的工作。使用者也可改選本機資料夾。第一次使用任一工作區時會建立 `workspace_index.json`；舊 `workspace_index.js` 和 `dashboard_data.js` 可由瀏覽器以受限解析方式相容讀取，不會當成網頁程式執行。場次重載、背景刷新、Agent 發布與看板呈現都走目前工作區，不從網站部署來源讀取使用者會議資料。瀏覽器暫存資料可能在使用者清除網站資料或瀏覽器回收儲存空間時消失；重要資料應選本機工作區並另行備份。

主要流程在錄音期間由瀏覽器保存音訊並執行本機 STT；停止錄音後應檢查音訊保存狀態、逐字稿及看板資料。`transcript_handoff/<segment>.r<n>.json` 提供逐字文字與來源中繼資料，不含音訊 bytes。Agent JSON 匯入可用於測試驗證、補充交接或重跑結果；網站 JavaScript 會驗證來源、識別值、revision 和引用，再更新場次處理狀態、合併最新 PM 狀態、發布看板並在成功後歸檔音檔。這條流程不啟動 PowerShell Worker，也不要求安裝 Node.js。合成流程 verifier 已覆蓋提交、恢復、雜湊歸檔及重複匯入拒絕；現場錄音、本機 STT 與已授權 FSA 工作區仍需在部署 Chrome 實機驗收。雲端 Agent API 整合延後另行決策。

### 步驟 3：會中即時看板互動與 PM 拍板
* **嚴格預設「待確認」工作台**：所有缺負責人、缺截止日或語意模糊之事項一律預設列出，點擊 **`[📋 複製問句]`** 即可直接發送至通訊軟體催促。
* **PM 勾選拍板**：PM 確認項目與講者鎖定寫入場次 `pm_state.json`。遷移目標由網站端 JavaScript pipeline 單獨寫入 `session_state.json` 並合成 Dashboard 資料，不覆寫 PM 狀態。沒有目錄授權時，修改可能只保存在目前瀏覽器。
* **發言者快速校正與鎖定**：點擊發言者標籤可重新命名，即時鎖定並同步回寫主題角色庫 `speakers_directory.json`。

### 步驟 4：會後原地封存
會議結束後，點擊頂部 **`[🔒 封存場次]`**：
* 錄音自動停止，發言者庫與勾選狀態進入唯讀檢視模式。
* 完整保留全文檢索與催促問句複製功能。
* 下次開啟新會議時，未結案事項將自動複製承接至新場次。

---

## 📁 專案檔案結構

```text
會議記錄網站/
├── Antigravity_Meetings/             # 🚀【核心運作區】
│   ├── dashboard.html                # 開發入口；部署端以 HTTPS 提供
│   ├── browser_workspace_store.js    # 從使用者授權工作區讀寫索引與場次資料
│   ├── workspace_index.js            # 全域主題與場次導航索引
│   └── topics/                       # 主題隔離之角色庫與各場次資料
├── agent_pipeline/                   # 🤖【多 Agent 分析節點協議與 Worker】
│   ├── AGENT_RUNBOOK.md              # 通用 Agent 作業規範
│   ├── analysis_prompt_template.md   # 多模態 STT 與五項缺失判定 Prompt 模板
│   ├── agent_worker.ps1              # 過渡期舊 PowerShell Worker（非最終使用者依賴）
│   ├── state_contract.psm1           # 舊 Worker 與 PM 狀態合成契約
│   ├── verify_state_contract.ps1     # 舊 Worker 合成資料驗證
│   └── verify_dashboard_state_merge.js # 驗證瀏覽器重載合成行為
├── _archive_references/              # 📦【歷史封存區】原始定版書與探索原型
├── init_workspace.ps1                # 舊工作區初始化工具；網站部署不呼叫
├── manage_session.ps1                # 舊場次管理工具；網站部署不呼叫
├── README.md                         # 系統完整操作與規範說明
└── .gitignore                        # Git 忽略設定
```
