# 智慧會議即時看板與待確認追蹤系統 (Antigravity Meetings)

> 基於前端瀏覽器真實錄音切檔、File System Access API 本地目錄直寫、多 Agent（Antigravity / Claude Code / Codex）背景分析排程之智慧會議系統。

專案分工與測試方式請見[專案管理文件](docs/PROJECT_MANAGEMENT.md)；第一階段需求見[User Stories](docs/USER_STORIES.md)；新手測試流程見[測試計畫](docs/USER_TEST_PLAN.md)；互動原型位於 `test_workspace/prototype/`；待辦工作見[Issue 清單](docs/ISSUES.md)。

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
        UI["四分區即時看板"] <--|每 4 秒動態 script 局部比對版本刷新| DataJS["dashboard_data.js"]
        UI -->|PM 決議、講者鎖定、封存狀態| PmWrite["File System Access API 寫入 pm_state.json"]
    end

    subgraph Storage ["本機工作區 (掛載 Google Drive)"]
        Inbox
        Processed["audio/processed/"]
        Transcript
        Handoff
        State["session_state.json (Worker 處理狀態與 processed_files)"]
        PmState["pm_state.json (PM 待確認、已確認、講者鎖定與封存狀態)"]
        Speakers["speakers_directory.json (主題角色聲紋庫)"]
        Segments["segments/seg_xxx.json"]
        DataJS
    end

    subgraph AgentPipeline ["獨立 Agent 文字分析"]
        Handoff --> Trigger["Agent session 消費文字 handoff"]
        Trigger --> Analyze["產生會議紀錄、要點與待辦建議"]
        Analyze -. "revision-aware Worker 匯入待實作" .-> Merge["Worker 驗證／發布"]
    end

    Merge --> State
    Merge --> DataJS
    State --> DataJS
    PmWrite --> PmState
    PmWrite --> Speakers
    PmState --> Merge
    Transcript -->|另可匯出| SRT["SRT（衍生格式）"]
```

---

## 🚀 快速使用流程 (Quick Start)

### 步驟 1：開啟單一總看板
使用 Chrome 或 Edge 瀏覽器直接開啟：
```text
Antigravity_Meetings/dashboard.html
```
1. 點擊頂部 **`[📂 目錄授權]`**，選取專案工作區目錄（啟用音訊與 PM 狀態寫入）。
2. 在右上操作區選擇麥克風、設定切檔間隔（預設 60 秒），點擊 **`[▶️ 開始錄音切檔]`**。
3. 系統將在背景定時將分段音檔（`seg_001.webm`, `seg_002.webm`）自動寫入 `audio/inbox/`。
4. 點擊音訊控制區 **`[啟用本機 STT]`**。模型固定 revision，首次啟用時才下載至瀏覽器快取；辨識音訊留在本機。逐字稿 JSON 是主資料，SRT 是匯出。若本機推論或 `file://` runtime 載入錯誤，Dashboard 顯示錯誤，不會改用雲端音訊辨識或要求安裝服務。

### 步驟 2：交付文字給獨立 Agent
本機 STT 產生 `transcript_handoff/<segment>.r<n>.json`；其中只含逐字文字與來源中繼資料。Agent 仍須在其獨立 session 中啟動並讀取 handoff，不得讀取或傳送 `audio/inbox/` 的音訊。現有 PowerShell Worker 尚未實作 transcript revision 比對與重新分析結果發布；此部分依 ISSUE-043 持續開發，勿將 handoff 草稿當成 Worker 已驗證的分析結果。

分析 Agent 可參考 `agent_pipeline/analysis_prompt_template.md`；現有 `agent_worker.ps1 -Loop` 仍是舊音訊收件匣流程，不能宣稱已自動消費本機 STT handoff。

* **既有 Worker（尚未接上本機逐字稿）**：
  ```powershell
  # 啟動持續監聽模式（每 5 秒輪詢一次 inbox）
  .\agent_pipeline\agent_worker.ps1 -Loop -PollIntervalSec 5

  # 或執行單次分析週期
  .\agent_pipeline\agent_worker.ps1
  ```
* **使用 Antigravity Agent 自動化**：
  可直接使用 `/schedule` 設定每 1 分鐘執行一次分析任務。
* **使用 Claude Code / Codex**：
  直接提供 `agent_pipeline/AGENT_RUNBOOK.md` 規範與 `analysis_prompt_template.md` 供 Agent 呼叫工具執行。

### 步驟 3：會中即時看板互動與 PM 拍板
* **嚴格預設「待確認」工作台**：所有缺負責人、缺截止日或語意模糊之事項一律預設列出，點擊 **`[📋 複製問句]`** 即可直接發送至通訊軟體催促。
* **PM 勾選拍板**：PM 確認項目與講者鎖定寫入場次 `pm_state.json`；Worker 僅寫 `session_state.json` 的處理狀態與 `processed_files`，發布時再合成看板資料。沒有目錄授權時，修正只保存在目前瀏覽器，Worker 不會收到。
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
│   ├── dashboard.html                # 單一總看板入口（相容本機 file://）
│   ├── workspace_index.js            # 全域主題與場次導航索引
│   └── topics/                       # 主題隔離之角色庫與各場次資料
├── agent_pipeline/                   # 🤖【多 Agent 分析節點協議與 Worker】
│   ├── AGENT_RUNBOOK.md              # 通用 Agent 作業規範
│   ├── analysis_prompt_template.md   # 多模態 STT 與五項缺失判定 Prompt 模板
│   ├── agent_worker.ps1              # 通用背景輪詢與分檔狀態發布 Worker
│   ├── state_contract.psm1           # Worker 與 PM 狀態合成契約
│   ├── verify_state_contract.ps1     # 合成資料交錯更新驗證
│   └── verify_dashboard_state_merge.js # 驗證瀏覽器重載合成行為
├── _archive_references/              # 📦【歷史封存區】原始定版書與探索原型
├── init_workspace.ps1                # 工作區階層初始化腳本
├── manage_session.ps1                # 會議場次建立、衝突防護與封存工具
├── README.md                         # 系統完整操作與規範說明
└── .gitignore                        # Git 忽略設定
```
