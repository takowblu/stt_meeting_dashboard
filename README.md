# 智慧會議即時看板與待確認追蹤系統 (Antigravity Meetings)

> 目標為可部署的瀏覽器優先會議網站：Chrome 錄音、本機 STT、匯入與驗證 Agent 結構化結果，再呈現可追溯的會議資料。

**產品方向（進行中）**：使用者端不安裝 PowerShell、Node.js、桌面程式或外掛；本機 STT 模型是唯一允許額外下載的執行資料。第一階段 Agent 結果由瀏覽器匯入 JSON。網站端 JavaScript 驗證、journal、PM 合併、看板發布與音訊歸檔已加入，合成 verifier 通過；仍需完成部署 Chrome 實機驗收及跨平台驗收 [#36–#39](https://github.com/takowblu/stt_meeting_dashboard/issues)。舊 PowerShell Worker 僅留作遷移來源，不是部署網站的使用者流程。

專案分工與測試方式請見[專案管理文件](docs/PROJECT_MANAGEMENT.md)；第一階段需求見[User Stories](docs/USER_STORIES.md)；新手測試流程見[測試計畫](docs/USER_TEST_PLAN.md)；互動原型位於 `test_workspace/prototype/`；待辦與進度請見[GitHub Issues](https://github.com/takowblu/stt_meeting_dashboard/issues)。

Mac 開發環境與跨平台驗證方式請見[Mac 開發指南](docs/MACOS_DEVELOPMENT.md)。

---

## 📖 系統端對端運作架構 (End-to-End Workflow)

```mermaid
flowchart TD
    subgraph Browser ["Dashboard（dashboard.html）"]
        Mic["真實麥克風收音 (Web Audio / MediaRecorder)"] -->|定時自動切檔 (WebM Opus)| Chunking["音訊分段 (seg_001.webm, seg_002.webm...)"]
        Chunking -->|File System Access API 自動靜默寫入| Inbox["audio/inbox/"]
        Inbox -->|PM 從 Dashboard 啟用| LocalSTT["瀏覽器 Worker：Transformers.js / ONNX Runtime Web"]
        LocalSTT -->|本機音訊辨識| Transcript["stt/transcripts/*.json"]
        Transcript -->|文字與 revision，不含音訊 bytes| Handoff["transcript_handoff/*.json"]
        Handoff -->|Agent 輸出結構化 JSON| AgentJson["瀏覽器匯入 Agent JSON"]
        AgentJson --> Validate["網站 JavaScript 驗證 schema／來源／revision"]
        Validate -->|合併 Worker 狀態，不覆寫 PM 狀態| Publish["網站 JavaScript 保存與發布"]
        UI["四分區即時看板"] <--|每 4 秒動態 script 局部比對版本刷新| DataJS["dashboard_data.js"]
        UI -->|PM 決議、講者鎖定、封存狀態| PmWrite["File System Access API 寫入 pm_state.json"]
    end

    subgraph Storage ["使用者選取的工作區目錄"]
        Inbox
        Processed["audio/processed/"]
        Transcript
        Handoff
        State["session_state.json (網站 pipeline 處理狀態與 processed_files)"]
        PmState["pm_state.json (PM 待確認、已確認、講者鎖定與封存狀態)"]
        Speakers["speakers_directory.json (主題角色聲紋庫)"]
        Segments["segments/seg_xxx.json"]
        DataJS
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
1. 點擊頂部 **`[📂 目錄授權]`**，選取專案工作區目錄（啟用音訊與 PM 狀態寫入）。
2. 在右上操作區選擇麥克風、設定切檔間隔（預設 60 秒），點擊 **`[▶️ 開始錄音切檔]`**。
3. 系統將在背景定時將分段音檔（`seg_001.webm`, `seg_002.webm`）自動寫入 `audio/inbox/`。
4. 點擊音訊控制區 **`[啟用本機 STT]`**。模型固定 revision，首次啟用時才下載至瀏覽器快取；辨識音訊留在本機。逐字稿 JSON 是主資料，SRT 是匯出。若本機推論或模型載入錯誤，Dashboard 顯示錯誤，不會改用雲端音訊辨識或要求安裝服務。

### 步驟 2：在網站匯入 Agent 結果（#39 遷移中）
本機 STT 產生 `transcript_handoff/<segment>.r<n>.json`，內容包含逐字文字及來源中繼資料，不含音訊 bytes。Agent 結果第一階段以結構化 JSON 交由使用者在瀏覽器匯入；網站 JavaScript 驗證來源、識別值、revision 和引用，再更新場次處理狀態、合併最新 PM 狀態、發布看板並在成功後歸檔音檔。這條使用者流程不啟動 PowerShell Worker，也不要求安裝 Node.js。合成流程 verifier 已覆蓋提交、恢復、雜湊歸檔及重複匯入拒絕；尚未在目標 Chrome 實機驗收。雲端 Agent API 整合延後另行決策。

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
├── init_workspace.ps1                # 工作區階層初始化腳本
├── manage_session.ps1                # 會議場次建立、衝突防護與封存工具
├── README.md                         # 系統完整操作與規範說明
└── .gitignore                        # Git 忽略設定
```
