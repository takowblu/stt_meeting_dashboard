# 封存：舊版本機 Issue 清單

> 此檔案於 2026-12-12 封存，僅保留歷史紀錄。不要新增內容、判斷現行狀態或以此檔案作為授權依據。唯一現行追蹤來源為 [GitHub Issues](https://github.com/takowblu/stt_meeting_dashboard/issues)。

本清單以 Markdown 保存於本機 Git，供離線追蹤工作、證據、跨角色交接與驗收結果。Issue ID 建立後保持不變；更新狀態或決策時，記錄日期與結果，並在 Git commit 中引用 ID。優先順序與實際負責人由專案負責人指派，未指派前標為「未排定」和「待指派」。

## 狀態與欄位

- **Open**：已記錄，尚未開始。
- **Needs Decision**：需要權責人決定方向、範圍或授權；未決前不執行依賴該決定的動作。
- **Ready**：範圍、依賴和所需授權已確認，可以開始。
- **In Progress**：已有負責角色並開始處理。
- **Blocked**：有明確阻礙，需記錄阻礙與解除條件。
- **Review**：交付物已完成，等待需求方或驗收角色檢視。
- **Done**：完成條件已有可查證結果。
- **Won't Do**：決定不處理，需記錄理由。

每個 issue 記錄狀態、優先順序、提出者、需求／執行／驗收角色、背景與證據、完成條件、依賴及決策紀錄。建議負責角色不代表已指派給實際人員或 subagent。

## 跨角色與權限交接

已採納的協作規則：任何角色在工作中發現需要另一角色提供決策、資料、檢視或執行權限時，先建立或更新 issue，並在該 issue 中交接；不要只靠口頭或分散訊息傳遞跨角色需求。

Issue 是**請求、決策與交接紀錄**，本身不授予檔案、外部服務、資料或部署權限。角色負責人可核准其職責範圍內的工作；若請求需要執行者擴大既有權限，必須由專案負責人明確核准。這項核准記錄在 issue 中，但仍受執行環境本身權限限制。需要權責人決定方向、範圍或授權時，狀態設為 `Needs Decision`；決定完成、依賴解除及所需授權確認後才轉為 `Ready`。

跨角色 issue 至少包含：

- 提出者與請求的目標角色。
- 背景、可查證證據和希望完成的結果。
- 請求對方提供的決策、資料、檢視或具體操作。
- 涉及的檔案、資料、外部服務或環境，以及需要的權限範圍。
- 完成條件、依賴和建議驗收角色。
- 決策者、決策內容、日期及其授權範圍；尚未決定時標示待決。

接手角色應在同一 issue 回覆理解、執行計畫、風險或缺少的授權。完成後附上改動位置或驗證證據，並交給驗收角色檢視。若角色對權限或責任有爭議，保持 `Needs Decision` 或 `Blocked`，由權責人裁決；不得透過自行提高 issue 狀態來推定獲得授權。

本機 Markdown issue 沒有自動指派、通知或留言功能。角色間的交接以共用工作區中的 issue 更新和 Git commit 傳遞；需要即時通知時，另由專案負責人指定通知方式。

## Git 分支與審查

每個需要程式碼或文件修改的 issue 使用自己的分支，避免不同工作互相混在一起。分支由預設整合分支建立，命名格式為 `codex/issue-<id>-<short-description>`，例如 `codex/issue-005-state-integrity`。每個 commit 訊息引用對應 issue ID。

完成後，執行者在 issue 留下改動範圍、驗收證據和未解風險，並將 issue 轉為 `Review`。非執行者完成審查後，普通低風險 issue 可由協調者自行合併並轉為 `Done`。若涉及正式會議資料、憑證、外部費用、難以復原的刪除／遷移、部署或權限擴張，先取得專案負責人明確核准再進行相應動作。需要修改時退回 `In Progress`。小型工作若無法安排獨立審查，須在 issue 中說明並安排後續獨立檢視。

## 目前 Issue

| ID | 狀態 | 優先順序 | 主題 | 建議負責角色 | 依賴 |
|---|---|---|---|---|---|
| ISSUE-001 | Done | 未排定 | 建立可重置的測試工作區 | 專案管理／知識管理者、QA | — |
| ISSUE-002 | Blocked | 未排定 | 確認支援的瀏覽器與啟動方式 | 前端開發者、QA | — |
| ISSUE-003 | Done | 未排定 | 驗證合成音訊 Worker 流程 | 管線／資料工程師、QA | ISSUE-005、ISSUE-006 |
| ISSUE-004 | Blocked | 未排定 | 執行現有看板與原型的新手測試 | UX 研究者、介面設計師 | ISSUE-001、ISSUE-002、ISSUE-009、ISSUE-011 |
| ISSUE-005 | Blocked | 高 | 保護人工狀態與處理記錄免遭回寫遺失 | 前端開發者、管線／資料工程師 | ISSUE-002 |
| ISSUE-006 | Done | 未排定 | 設計真實音訊分析介面與憑證方案 | 管線／資料工程師、專案負責人 | — |
| ISSUE-007 | Done | 未排定 | 記錄 issue 交接、權限核准與分支審查規則 | 專案管理／知識管理者 | — |
| ISSUE-008 | Done | 未排定 | 設計並確認第一階段 user stories | 專案管理／知識管理者、UX 研究者 | ISSUE-007 |
| ISSUE-009 | Done | 未排定 | 設計第一階段新手操作測試計畫 | UX 研究者、專案管理／知識管理者 | ISSUE-008 |
| ISSUE-010 | Blocked | 未排定 | 移除確認待辦時虛構負責人與期限的預設值 | 前端開發者、PM | ISSUE-002、ISSUE-005、ISSUE-008 |
| ISSUE-011 | Done | 未排定 | 建立 user story 可點擊前端原型 | 介面設計師、前端開發者 | ISSUE-008 |
| ISSUE-012 | Open | 未排定 | 驗證部署 agent 的真實音訊分析能力 | 管線／資料工程師、QA | ISSUE-003、部署方案 |
| ISSUE-013 | Done | 未排定 | 建立 Codex 專案開發指引 | 專案管理／知識管理者、技術負責人 | — |
| ISSUE-014 | Done | 未排定 | 明確定義介面黑箱測試員角色 | UX 研究者／測試主持人、QA | ISSUE-001、ISSUE-002、ISSUE-009、ISSUE-011 |
| ISSUE-015 | Done | 未排定 | 記錄產品改進與團隊自主推進共識 | 專案管理／知識管理者、協調者 | ISSUE-009、ISSUE-014 |
| ISSUE-016 | Blocked | 高 | 明確處理含條件語句的待確認事項 | 專案管理／知識管理者、PM、前端開發者、QA | ISSUE-008、ISSUE-010、ISSUE-002 |
| ISSUE-017 | Done | 高 | MVP 完成前採 agent-driven 開發並暫停人工審查等待 | 協調者、專案管理／知識管理者、開發與 QA agents | ISSUE-007、ISSUE-015 |
| ISSUE-018 | Blocked | 高 | 匯出摘要補齊事項脈絡與逐字稿來源 | 前端開發者、QA | ISSUE-008 |
| ISSUE-019 | Done | 高 | 實作 PM 正式風險與待升級資料契約 | PM／知識管理；前端／資料工程；QA；獨立 reviewer | ISSUE-008 |
| ISSUE-020 | Done | 高 | 防止本機會議資料注入 HTML／事件屬性 | 前端開發者、QA；專案管理／知識管理者 | ISSUE-005 |
| ISSUE-021 | Done | 高 | 建立 MVP User Story 驗收追溯矩陣 | 專案管理／知識管理者、QA | ISSUE-008、ISSUE-009 |
| ISSUE-022 | Done | 高 | 讓 PM 從待辦／確認卡回查逐字稿來源 | 前端開發者、QA；專案管理／知識管理者 | ISSUE-008 |
| ISSUE-023 | Blocked | 高 | 讓缺值待辦出現在對應篩選 | 前端開發者、QA；專案管理／知識管理者 | ISSUE-008、ISSUE-010 |
| ISSUE-024 | Review | 高 | 允許 PM 修正待確認事項標題並保留原值 | 前端開發者、QA；專案管理／知識管理者 | ISSUE-008、ISSUE-005 |
| ISSUE-025 | Blocked | 高 | 取消講者角色輸入時中止新增 | 前端開發者、QA；專案管理／知識管理者 | ISSUE-008、ISSUE-005 |
| ISSUE-026 | Done | 高 | 跳脫待辦承接來源場次名稱，避免 HTML 注入 | 前端開發者、QA；專案管理／知識管理者 | ISSUE-020 |
| ISSUE-027 | Done | 高 | 限制 Worker 與場次管理路徑在工作區內 | 管線／資料工程師、QA；專案管理／知識管理者 | ISSUE-005 |
| ISSUE-028 | Done | 高 | 重複場次 ID 時拒絕覆寫既有資料 | 管線／資料工程師、QA；專案管理／知識管理者 | ISSUE-005、ISSUE-027 |
| ISSUE-029 | Done | 高 | 封存場次前與 Worker 互斥 | 管線／資料工程師、QA；專案管理／知識管理者 | ISSUE-005、ISSUE-027 |
| ISSUE-030 | Done | 高 | 略過空壳半初始化場次以保留最近有效待辦承接 | 管線／資料工程師、QA；專案管理／知識管理者 | ISSUE-005、ISSUE-028 |
| ISSUE-032 | Done | 高 | 阻止場次路徑透過 junction 逸出工作區 | 管線／資料工程師、QA；專案管理／知識管理者 | ISSUE-027 |
| ISSUE-031 | Done | 高 | 新測試副本使用目前看板與有效主題／場次 | 專案管理／知識管理者、QA；前端開發者 | ISSUE-001、ISSUE-002 |
| ISSUE-033 | Done | 高 | 防止同一場次重匯入音檔覆寫既有分段 | 前端開發者、QA；專案管理／知識管理者 | ISSUE-005 |
| ISSUE-034 | Done | 高 | 拒絕載入或合併識別不符的 PM 狀態側檔 | 前端開發者、管線／資料工程師、QA；專案管理／知識管理者 | ISSUE-005 |
| ISSUE-035 | Done | 高 | 防止切換場次時舊資料跨場寫入 | 前端開發者、QA；專案管理／知識管理者、獨立 reviewer | ISSUE-005 |
| ISSUE-036 | Done | 高 | 逐條記錄條件承諾的 PM 確認與證據 | 前端開發者、PM／知識管理、QA；獨立 reviewer | ISSUE-008、ISSUE-016 |
| ISSUE-037 | Done | 高 | 固定錄音場次歸屬並阻擋未完成保存後重開錄音 | 專案管理／知識管理者、PM；前端開發者、QA；獨立 reviewer | ISSUE-003、ISSUE-033 |
| ISSUE-038 | Review | 高 | 將完整 M4A 匯入實際切成可追溯 WebM 分段 | 前端開發者、管線／資料工程師、QA；獨立 reviewer | ISSUE-033 |
| ISSUE-039 | Done | 高 | PM 修正待確認事項分類並明確升格風險 | 前端開發者、PM；QA；獨立 reviewer | ISSUE-008 US-001.4、ISSUE-019 |
| ISSUE-040 | Done | 高 | 匯入另一個 Agent session 的分析結果 | 管線／資料工程師、QA；獨立 reviewer | ISSUE-038 |
| ISSUE-041 | Done | 高 | 逐段匯入分析結果並發布已完成分段 | 管線／資料工程師、QA；獨立 reviewer | ISSUE-038、ISSUE-040 |
| ISSUE-042 | Done | 高 | 將 PM 風險與待升級操作改為瀏覽器相容表單 | 前端開發者、PM、QA；獨立 reviewer | ISSUE-019、ISSUE-002、ISSUE-005 |
| ISSUE-043 | In Progress | 高 | 輔導案管理與本機 STT 會議分析 MVP | PM、專案管理／知識管理、前端與管線工程、QA | ISSUE-002、ISSUE-005、ISSUE-008、ISSUE-010、ISSUE-038、ISSUE-040、ISSUE-041 |
| ISSUE-044 | Open | 未排定 | 設計跨場次聲紋辨識庫（未來能力） | AI／管線工程、UX、隱私／資料治理、QA；專案負責人 | ISSUE-043 |
| ISSUE-045 | In Progress | 高 | 以 Intel Mac 為基準重現功能並支援 Apple Silicon | 開發環境／前端與管線工程／QA；專案管理／知識管理 | — |
| ISSUE-046 | In Progress | 高 | 分類 macOS JavaScript verifier 失敗 | 前端工程／QA | ISSUE-045 |
| ISSUE-047 | Open | 高 | 修正 PowerShell Worker 的 macOS 路徑與檔案語意 | 管線工程／QA | ISSUE-046 |
| ISSUE-048 | Open | 高 | 驗收 Intel Mac Chrome 錄音至結構化資料端到端流程 | 前端與管線工程／QA | ISSUE-046、ISSUE-047 |
| ISSUE-049 | Open | 高 | 驗收 Apple Silicon Chrome 端到端功能與效能 | 前端與管線工程／QA | ISSUE-048、Apple Silicon 實機 |
| ISSUE-050 | Open | 高 | 驗證 Worker 修改不破壞 Windows 檔案系統契約 | 管線工程／QA | ISSUE-047 |

## Issue 詳情

### ISSUE-045 以 Intel Mac 為基準重現功能並支援 Apple Silicon

- **核心產品原則**：使用者在 Chrome 中錄音並取得即時 STT；Agent 處理完成後，Chrome 看板呈現可追溯的結構化資料。跨平台調整須維持此瀏覽器端到端流程，不以只開啟頁面或合成 STT 結果代表完成。
- **背景與目標**：使用者要在目前 Intel 架構的本機 Mac 重現現有功能，並要求後續使用 M 系列時也能支援。專案包含靜態 HTML／JavaScript 看板、本機瀏覽器 STT、PowerShell Worker／管理工具及本機資料檔；CPU 架構相容性與 macOS／Windows 作業系統差異須分開驗收。
- **目前主機證據（2026-12-12）**：`uname -m` 回報 `x86_64`；macOS 13.7.6；Node.js v24.22.3。此環境找不到 `npm` 與 `pwsh`，也未操作 Chrome／Edge。這只確認目前開發主機是 Intel Mac，不代表功能已在 Mac 驗收。
- **完成條件**： (1) Intel x64 Mac 上以 Chrome 和合成工作區驗收錄音、即時本機 STT、音訊／逐字稿保存、Agent 結果交接與結構化資料呈現；(2) 驗收 PowerShell Worker／管理工具的可用範圍、狀態發布與失敗復原；(3) Apple Silicon arm64 完成相同端到端流程後，才宣稱兩種 Mac 架構皆受支援；(4) Windows 的路徑、檔案鎖及 junction 語意仍保留 Windows 回歸；(5) 分別記錄 OS、架構、Node／PowerShell、瀏覽器版本及實際操作證據，區分合成驗證和真實瀏覽器操作。
- **已完成的開發入口**：提供 `package.json` 的 `verify:js` 命令及 `scripts/run-js-verifiers.js`；新增 `docs/MACOS_DEVELOPMENT.md` 並由 README 連結。這是跨平台開發入口，不等同功能移植或驗收完成。
- **既有驗證紀錄**：2026-12-12 在 macOS 使用 Node.js v24.22.3 執行 `node scripts/run-js-verifiers.js`，46 支 verifier 中 31 通過、15 失敗。失敗項目為 `verify_dashboard_audio_file_chunking.js`、`verify_dashboard_audio_segment_ids.js`、`verify_dashboard_confirmed_missing_values.js`、`verify_dashboard_m4a_stream.js`、`verify_dashboard_microphone_backpressure.js`、`verify_dashboard_pending_category.js`、`verify_dashboard_recording_session_binding.js`、`verify_dashboard_recording_stt_prompt.js`、`verify_dashboard_risk_escalation.js`、`verify_dashboard_session_switch_identity.js`、`verify_dashboard_speaker_cancel.js`、`verify_dashboard_workspace_selection.js`、`verify_local_stt_contract.js`、`verify_local_stt_diarization_fallback.js`、`verify_local_stt_stream.js`。需追查失敗是測試／產品缺陷或平台差異。該紀錄未執行 `npm`、PowerShell、Chrome／Edge、麥克風、FSA 或 STT 實機操作；腳本結果不可視為完整 Mac 功能驗收。
- **架構風險**：瀏覽器錄音、FSA／OPFS、本機 STT 的 WASM／WebGPU、模型載入與效能需實機確認；PowerShell 可在 macOS 執行不代表 Windows 檔案鎖、symlink／junction 語意相同。Apple Silicon 尚無實機證據。
- **分支**：`codex/issue-045-macos-dev-validation`。
- **狀態**：`In Progress`；Intel x64 Mac 為第一個驗收基準，Apple Silicon arm64 是同一支援目標的後續驗收平台。目前只建立開發入口，兩種架構的功能支援均未驗收完成。
- **優先順序／實際負責人**：高／Codex 執行中。
- **推進模式**：本 Issue 為總目標；階段交付分別由 ISSUE-046 至 ISSUE-050 追蹤。每階段在自己的 `codex/issue-<id>-<short-description>` 分支實作，完成時記錄實際變更、驗證命令／結果、平台資訊與未解限制，再回報本 Issue。平台實機或硬體不可用時，保留明確阻礙，不以靜態檢視替代驗收。

### ISSUE-046 分類 macOS JavaScript verifier 失敗

- **目標**：釐清既有紀錄中 15 支失敗 verifier 各自屬於程式缺陷、verifier 假設、環境問題或平台差異；只修正有證據確認且屬於此目標範圍的問題。
- **完成條件**：建立逐支失敗分類與原因證據；修正必要程式／測試後，在 Intel Mac 重新執行並記錄結果；不可把 Node 合成測試描述為 Chrome、STT 或錄音驗收。
- **依賴／狀態**：ISSUE-045／`In Progress`。不預設 15 項皆為 macOS 相容性缺陷。
- **重跑證據（2026-12-12）**：在目前 Intel Mac（macOS 13.7.6、Node.js v24.22.3）執行 `node scripts/run-js-verifiers.js`，結果仍為 31 通過、15 失敗。失敗皆在 Node verifier／模擬 harness 執行時發生，不能當作 Chrome 或 CPU 架構執行錯誤的證據。
- **初步分類**：已確認部分 verifier 使用與目前程式不一致的舊斷言，例如 M4A 串流身份欄位預期只接受 camelCase、STT 模式預期依工作區 handle 選擇、講者取消測試仍攔截原生 prompt、串流測試預期 5500 ms（目前設定為 5200 ms）。另有測試抽取範圍／行為 harness 需比對現行函式，不可逕自改產品程式以迎合舊斷言。錄音 session binding、STT 啟動失敗回滾等案例仍須判定是 harness 漂移或真實邏輯缺陷。
- **下一步**：逐支確認目前產品行為與 Issue／資料契約；更新過時的 verifier，僅對可重現且違反既定契約的實際缺陷修改程式。此輪未操作 Chrome、麥克風或本機 STT 模型。

### ISSUE-047 修正 PowerShell Worker 的 macOS 路徑與檔案語意

- **目標**：讓既有 PowerShell 7 Worker、場次管理與發布工具可在 macOS Intel 上使用合成工作區，維持原有狀態契約與 fail-closed 安全邊界。
- **檢查範圍**：Join-Path 中嵌入反斜線的路徑、大小寫敏感路徑比較、symlink containment、FileShare.None 鎖、同目錄暫存檔原子替換及失敗復原；不可假設 macOS APFS、同步資料夾與 Windows NTFS 語意相同。
- **完成條件**：修正必要路徑組合；新增或調整合成驗證，覆蓋初始化、處理／發布、鎖競態、路徑逸出拒絕與中斷復原；記錄 Intel Mac macOS／PowerShell 版本及檔案系統。
- **依賴／狀態**：ISSUE-046／`Open`。

### ISSUE-048 驗收 Intel Mac Chrome 錄音至結構化資料端到端流程

- **目標**：在合成工作區與 Intel Mac Chrome 實際完成 Chrome 錄音、即時本機 STT、音訊／逐字稿保存、Agent 結果交接、Worker 驗證發布及看板結構化呈現。
- **完成條件**：記錄瀏覽器／OS／架構及模型實際推論後端；對成功、權限拒絕、保存失敗及 Agent 結果不合約等流程留下可查證結果；不使用真實會議資料，不以 mock STT 代表真實辨識。
- **依賴／狀態**：ISSUE-046、ISSUE-047／`Open`；需可控制目標 Chrome 並實際使用合成工作區。

### ISSUE-049 驗收 Apple Silicon Chrome 端到端功能與效能

- **目標**：在原生 Apple Silicon arm64 Mac 重跑 ISSUE-048 的同一端到端驗收，評估與 Intel Mac 同等功能支援。
- **完成條件**：記錄 macOS／CPU／Chrome／PowerShell／Node 版本、STT 使用 WebGPU 或 WASM、模型載入、記憶體與實際推論耗時；未有 Apple Silicon 實機證據前維持未驗收。
- **依賴／狀態**：ISSUE-048、Apple Silicon 實機／`Open`。

### ISSUE-050 驗證 Worker 修改不破壞 Windows 檔案系統契約

- **目標**：對 ISSUE-047 的 PowerShell 共用程式修改執行 Windows 回歸，確認既有 NTFS 鎖、junction containment、原子發布及復原行為仍成立。
- **完成條件**：在 Windows 使用合成工作區執行相關 Worker／管理驗證，記錄 OS／PowerShell 版本與結果；不得用 macOS 結果代替。
- **依賴／狀態**：ISSUE-047／`Open`。

### ISSUE-001 建立可重置的測試工作區

- **背景與證據**：看板操作可能回寫場次狀態、講者資料與音檔；測試需要和正式資料隔離。
- **完成條件**：建立只含合成資料的 seed；用腳本替每個 subagent 建立獨立執行副本和乾淨 Chrome profile；記錄 Chrome 開啟方式及目錄授權根目錄；確認執行副本與正式場次隔離。
- **建議負責角色**：專案管理／知識管理者、QA。
- **交付**：`test_workspace/seed/Antigravity_Meetings/`、`test_workspace/New-TestRun.ps1`、`test_workspace/Open-TestRun.ps1`。
- **狀態**：已審查並合併至 `master`（commit `4338a21`）；Chrome 實際行為尚未測試。
- **分支**：`codex/issue-001-test-workspace`。
- **優先順序／實際負責人**：未排定／待指派。

### ISSUE-002 確認支援的瀏覽器與啟動方式

- **背景與證據**：系統使用瀏覽器錄音及 File System Access API；文件描述了本機開啟方式，但正式支援範圍和實際相容性尚待確認。
- **完成條件**：記錄正式支援的瀏覽器和啟動方式，並在該環境驗證目錄授權、錄音或音檔匯入，以及資料寫入和重新載入後的保存行為。
- **目前選擇**：第一輪新手測試使用 Google Chrome 直接開啟本機 `dashboard.html`；這是目標設定，尚非實測結果。
- **阻礙與證據（2026-11-24）**：此 Codex 工作階段沒有可控制本機頁面的 Browser／Chrome 工具；Node REPL 環境檢查也沒有 browser／page 物件。Plugin 搜尋找到 TinyFish 雲端瀏覽器，但它不是本機 `file://` 或工作區 File System Access API 測試工具。headless／remote-debugging 嘗試未取得可檢查或可控制的頁面；直接開啟腳本未有可見畫面驗證。目前沒有實際瀏覽器畫面、目錄授權或檔案重載驗證證據。
- **MCP 設定進度（2026-11-24）**：專案負責人指定並授權執行 `codex mcp add chrome-devtools -- npx chrome-devtools-mcp@latest`；命令成功，`codex mcp list` 顯示 `chrome-devtools` 為 `enabled`。目前既有對話的工具目錄尚未載入該 server（無可呼叫的 Chrome DevTools 工具）；需在 Codex 載入新 MCP 的工作階段確認工具可用，再對本機 `dashboard.html` 執行實際驗收。設定成功不等於瀏覽器操作已驗收。
- **重新註冊與工作階段狀態（2026-11-25）**：依專案負責人確認，執行 `codex mcp add chrome-devtools -- npx chrome-devtools-mcp@latest`，命令回報新增成功；以提升權限執行同一 CLI 的 `mcp list`／`mcp get chrome-devtools` 確認 server 為 `enabled`、transport `stdio`、command `npx`。本對話的可用工具目錄仍沒有 Chrome DevTools MCP，尚未開啟或操作 Chrome；需 Codex 載入此設定的新工作階段後才可繼續，設定成功不算 ISSUE-002 瀏覽器驗收。
- **本輪控制工具複核（2026-11-25）**：CLI 仍確認 Chrome DevTools MCP `enabled`，但本輪工具目錄沒有 Chrome DevTools 或 CUA 控制工具，因此沒有瀏覽器操作能力；未載入 Dashboard、未授權 FSA、未操作或傳送真實音訊。目標 Chrome 驗收仍待能載入已啟用 MCP 的 Codex 工作階段。
- **使用者重載後複核（2026-11-25）**：專案負責人回報已重載 Codex；本對話更新後的工具目錄仍只有一般 Node REPL，沒有 Chrome DevTools 工具或 browser/page 物件。這次未操作 Dashboard、授權 FSA、處理音檔或寫入 sidecar；需在初始化時實際載入 `chrome-devtools` MCP 的新工作階段才可執行瀏覽器驗收。
- **CUA 瀏覽器控制複核（2026-11-25）**：新工作階段雖載入 CUA 工具，但 `cua.getState()` 只列出 Codex in-app browser 與 Codex MCP Apps，沒有 Chrome／Edge；以 `createBrowserTab("chrome", ...)` 嘗試開啟目標 Dashboard 回覆 `Browser is not available: chrome`。未載入頁面、未授權 FSA、未操作或傳輸音檔。IAB／MCP Apps 不替代 ISSUE-002 要求的目標 Chrome 驗收。
- **MCP 設定與主機先決條件複核（2026-11-25）**：直接在 Codex 任務 shell 執行 `codex mcp list` 時因該 shell 的 `CODEX_HOME` 未設定而回報空清單；明確指定 `CODEX_HOME=C:\Users\Kevin.B\.codex` 後，`codex mcp list`／`get` 可見 `chrome-devtools` 已啟用，命令為 `npx chrome-devtools-mcp@latest`。目前 `node --version` 為 Codex 隨附 `v24.22.3`，但 PowerShell 找不到 `npm`／`npx`；Chrome 可執行檔存在於 `C:\Program Files\Google\Chrome\Application\chrome.exe`。因此 MCP 設定已存在；server 執行仍依賴讓 Codex host 能呼叫 `npx`。未啟動 MCP server 或下載套件。
- **Chrome 本機 URL 政策阻擋（2026-11-25）**：最新 CUA inventory 已顯示使用者 Chrome extension session 可控。依 ISSUE-043 目標直接開啟專案 `file://.../Antigravity_Meetings/dashboard.html` 時，Browser Use policy 拒絕該 protocol，只允許 `http:`／`https:`，並明確禁止用 localhost、CDP、命令或替代瀏覽器達成相同目的。沒有建立 tab、存取頁面、授權 FSA、處理音訊或寫入 sidecar；此驗收須等待政策允許的本機頁面控制方式，不能自行繞過。
- **本 session 複核（2026-11-24）**：再次執行 `codex mcp list` 與 `codex mcp get chrome-devtools`，兩者皆確認設定為 `enabled`（transport `stdio`，command `npx`，args `chrome-devtools-mcp@latest`）。但本 session 的實際工具清單沒有 Chrome DevTools MCP 工具；可用的 Node REPL 工具中也沒有 browser／page／Chrome 物件。因此這次未嘗試或宣稱完成瀏覽器操作，尚無目錄授權、錄音／音檔匯入、sidecar 寫入或重載證據。需要 Codex 重新載入 MCP／開啟載入該 server 的新工作階段，再確認工具清單後續測。
- **in-app Browser 嘗試（2026-11-24）**：本 session 有 Browser 技能與頁面控制入口；初始化時在取得頁面前失敗，錯誤為 `privileged native pipe bridge is not available; browser-client is not trusted`。未開啟或操作本機看板／原型，亦無法確認該瀏覽器可否授予工作區目錄權限。技能存在不等於瀏覽器連線可用或 File System Access API 已驗收。
- **desktop app 重啟後重試（2026-11-24）**：依專案負責人回報重啟 desktop app 後，重新初始化 in-app Browser，仍在取得頁面前回傳相同錯誤 `privileged native pipe bridge is not available; browser-client is not trusted`。尚未開啟頁面；目錄授權、音訊操作、sidecar 寫入與重新載入均未測試。
- **更換工作環境後複核（2026-11-24）**：本工作階段重新盤點瀏覽器工具，僅看到沒有分頁的 ChatGPT in-app browser 與 Codex MCP Apps；`codex mcp list` 回報目前沒有設定中的 MCP server。嘗試在隔離合成測試副本開啟本機 `file://` 看板時，CUA URL policy 拒絕，僅允許 `http:`／`https:`，並明確禁止以其他瀏覽器操作方式繞過。未實際操作頁面或 File System Access API。這是本次環境的複核結果，不推定未來工作階段相同；環境變更後可再查工具清單和政策。
- **解除條件**：在可控制本機頁面且可存取此工作區檔案的 Codex 工作階段（Chrome DevTools MCP 或可驗證等效的瀏覽器控制能力），明確驗證目錄授權、錄音或音檔匯入、PM sidecar 寫入及重新載入。完成前，Chrome 仍只是目標設定，不宣稱為已支援瀏覽器；ISSUE-005、ISSUE-010 的實際 File System Access API 驗收及 ISSUE-004 新手測試保持未完成。
- **狀態（2026-11-24）**：`Blocked`，等待本機瀏覽器控制能力或可執行的 Chrome 驗收環境。
- **建議負責角色**：前端開發者、QA／相容性檢查者。
- **優先順序／實際負責人**：未排定／待指派。

### ISSUE-003 驗證合成音訊 Worker 流程

- **背景與證據**：目前 `agent_worker.ps1` 會固定寫入示範逐字稿，並將 speaker directory 第一人當成發言者；既有 verifier 使用 4-byte 任意內容，只有 Worker 雜湊、狀態、發布與歸檔證據，不能證明音訊分析或行動項目來源。
- **範圍決策（2026-11-24）**：先以有效合成 WAV、合成逐字稿／行動項目 fixture 與明確標示的 mock agent adapter，驗證 Worker 狀態、發布及復原流程。真實部署 agent 音訊能力另立後續驗收，不把 mock 結果當成真實轉錄或產品能力證據。
- **完成條件**：①fixture 音檔為有效且可重複產生的合成 WAV；mock response 綁定音檔 SHA-256，包含時間、speaker ID 的逐字稿及至少一個可回查來源的待處理行動項目；②Worker 成功處理後，保存標示 mock 的不可變 snapshot、處理記錄及 dashboard 發布，PM 狀態不被覆蓋，音檔才移至 processed；③重跑不重複產生狀態或行動項目；④缺少／無效 fixture 或 mock 分析失敗時，音檔留在 inbox 且不提交成功處理記錄；⑤模擬中斷後可依雜湊恢復，不重複分析；⑥使用隔離合成工作區保存可重複查驗的輸入與輸出。此切片不驗證錄音 UI、真實 STT 或部署 agent 能力。
- **真實能力後續驗收**：另建 ISSUE-012；需等部署 agent／服務方案可用後，驗證實際音訊輸入、逐字稿時間與 speaker ID、行動項目來源及錯誤復原。ISSUE-002 瀏覽器錄音與 File System Access API 仍獨立受阻。
- **驗證結果（2026-11-24）**：`pwsh -NoProfile -File agent_pipeline/verify_issue003_synthetic_pipeline.ps1 -KeepArtifacts` 通過；`pwsh -NoProfile -File agent_pipeline/verify_state_contract.ps1` 通過；PowerShell AST 與 `git diff --check` 通過。輸入 fixture、mock output、Worker state、PM state、published dashboard 與復原副本保存在 `docs/evidence/issue-003/run-9a79f1fe7b074a69917bf0c2dcb168fd/`。測試中的 WAV 是合成靜音，逐字稿與待辦來自明確標記的 mock fixture；不代表 STT／agent 能力。
- **狀態（2026-11-24）**：`Done`；實作已由獨立 QA 複核並合併至 `master`（merge commit `2a91116`），合成 Worker 驗收條件完成。ISSUE-002 的瀏覽器驗收及 ISSUE-012 的真實部署 agent 能力仍分開追蹤，並非本 issue 的完成證據。
- **建議負責角色**：管線／資料工程師、QA。
- **優先順序／實際負責人**：未排定／待指派。
- **依賴**：採用 ISSUE-005 分檔狀態契約及 ISSUE-006 已審核的分析輸出契約；本階段從合成工作區 inbox 啟動 Worker，不依賴瀏覽器錄音入口。ISSUE-005／010 的 UI 儲存驗收仍待 ISSUE-002，不在本切片推定通過。

### ISSUE-004 執行第一次使用者測試

- **背景與證據**：看板包含場次管理、目錄授權、錄音、待確認事項、講者管理及封存等操作；尚無第一次使用者的操作觀察紀錄。
- **完成條件**：以獨立測試工作區執行已定義任務；記錄獨立完成情況、停頓、錯誤、求助、使用者對文字與狀態的理解；將發現整理成可供專案負責人排序的改進項目。
- **建議負責角色**：UX 研究者／測試主持人、介面設計師。
- **優先順序／實際負責人**：未排定／待指派。
- **依賴**：測試資料與瀏覽器環境就緒（ISSUE-001、ISSUE-002）。
- **狀態與解除條件（2026-11-24）**：`Blocked`。ISSUE-009 測試計畫及 ISSUE-011 可點擊原型已存在，但 ISSUE-002 的本機 Chrome 控制及操作驗收仍受阻；本 session 未載入 Chrome DevTools MCP 工具，無法按計畫提供隔離 profile 並觀察受測角色實際操作現有看板及原型。待 Codex 載入該 MCP 的工作階段能操作隔離的本機瀏覽器，並解除 ISSUE-002 前置條件後，再由兩個全新 subagent 分別執行 PM／主持人與高階經理任務，保存原始操作與表述證據。尚未執行任何受測任務。

### ISSUE-005 保護人工狀態與處理記錄免遭回寫遺失

- **背景與證據**：前端 `writeBackSessionState()` 會以只含部分欄位的物件覆寫 `session_state.json`，沒有保留 `processed_files` 等其他欄位。Worker 則先讀取狀態、處理音檔後再整份寫回；若期間前端也有更新，兩邊可能互相覆蓋。這與 Runbook 所述人工狀態優先及重新讀取最新狀態的規則不一致。
- **完成條件**：前端和 Worker 的持久化／合併方式有明確的單一資料契約；處理記錄與未相關欄位不會因 PM 更新而消失；人工確認、講者鎖定及 Worker 更新交錯時，沒有資料倒退或遺失，並有可重複驗證的操作案例。
- **建議負責角色**：前端開發者、管線／資料工程師；QA 驗收。
- **決策（2026-11-24）**：專案負責人採用分檔契約；Worker 寫 `session_state.json`，PM 寫 `pm_state.json`，發布與重新載入時合成。舊場次唯讀相容，不自動改寫或刪除舊資料。
- **狀態（2026-11-24）**：`Blocked`；既有分檔狀態、Worker 復原與本次 PM 寫入競態修正均已合併至 `master`；本次修改 commit `475ccfe`／merge commit `b3083b4`。兩位獨立 reviewer 已確認跨 topic 修正及驗證器無剩餘程式阻擋。尚缺 ISSUE-002 所需目標瀏覽器的 File System Access API 寫入／重載實測。
- **證據**：`dashboard.html` 寫 `session_state.json` 時只組出場次、待確認、已確認和講者鎖定欄位；Worker 讀取整份 JSON、處理音檔後以舊快照整份寫回。兩邊同時修改會遺失欄位或人工更新。
- **資料契約**：Worker 獨占寫入 `session_state.json`（場次處理狀態、版本與 `processed_files`）；PM 前端獨占寫入同場次的 `pm_state.json`（待確認、已確認、講者及封存狀態）；Worker 發布 `dashboard_data.js` 時讀取兩份最新快照並合成。前端重新載入時也合成兩份資料；瀏覽器無目錄授權時，PM 修正只存在本機時須明確標示，不可宣稱已寫入工作區。舊場次先讀取既有狀態作相容回退，不自動改寫或刪除舊資料。
- **替代方案**：讓兩個程序繼續共寫單一 JSON，再加入跨 PowerShell 與瀏覽器可用的鎖定／衝突重試；目前 File System Access API 與 Worker 沒有既定的共同鎖契約，故實作和復原較複雜。
- **決策邊界**：核准的是資料契約實作方向，不授權本任務修改正式會議資料；驗證只使用合成副本。
- **複核修正**：localStorage PM 狀態在未授權目錄與舊場次缺 sidecar 時也可重新套用；Worker 以場次獨占檔鎖避免同一共享路徑上的並行執行；segment snapshot 與 SHA-256、Worker 處理記錄先原子提交，再歸檔音檔；已記錄但尚未歸檔的音檔可驗證雜湊後恢復；沒有 inbox 音檔時仍可重建 dashboard 發布快照。鎖不保證協調不同雲端同步副本，操作上仍須確保每場只有一個 Worker。
- **目前驗證**：`pwsh -NoProfile -File agent_pipeline/verify_state_contract.ps1` 驗證交錯更新、實際 Worker／管理腳本、同場次鎖、歸檔中斷恢復與重新發布；`node agent_pipeline/verify_dashboard_state_merge.js` 驗證分檔合成及 localStorage 重載／缺少 legacy sidecar；PowerShell AST、dashboard inline JavaScript 語法與 `git diff --check` 通過。瀏覽器實際 File System Access API 權限、檔案寫入與重載尚未驗證，見 ISSUE-002。
- **審查修正（2026-11-24）**：獨立靜態審查發現工作區授權提示仍稱 PM 狀態直接寫入 `session_state.json`；已改為明示 PM 寫入 `pm_state.json`、Worker 狀態保存在 `session_state.json`。這修正契約說明，不是瀏覽器寫入或重載驗收；ISSUE-005 仍待 ISSUE-002 的實際 File System Access API 操作證據。
- **重新開啟證據（2026-11-24）**：同一 PM 編輯端快速觸發兩個異步修改時，`writeBackPmState()` 可同時進入兩個 `createWritable()`；合成可控延遲 harness 觀察到最大 2 個並行 writer（預期單一 writer）。原函式也可能在同一個 revision 上建立兩個 sidecar 快照。這不是多 PM 分頁測試；Runbook 對單一 PM 編輯端的假設不應允許該編輯端自己的非同步操作互相覆蓋。
- **重新開啟範圍**：序列化單一頁面內的 PM sidecar 寫入，保留每次呼叫時的不可變資料快照，並確保 revision 遞增；寫入失敗仍使用既有 localStorage fallback。避免重複 session ID 跨 topic 時的 localStorage 碰撞，並確保排隊寫入完成時不修改另一 topic 的同 ID 場次物件。此修正不改多 PM 編輯端支援邊界，也不替代 ISSUE-002 瀏覽器驗收。
- **重新開啟預驗收結果（2026-11-24）**：新增的 `agent_pipeline/verify_dashboard_pm_write_order.js` 起初使用合成狀態與可控延遲 mock writer 重現最大 2 個並行 writer；完成修正後驗證寫入最大併發為 1、快照 revision 依序為 1／2、最終 sidecar 保留兩筆更新。也驗證工作區 writer 失敗時 localStorage 保留最新兩筆更新。
- **跨 topic 防護（2026-11-24）**：PM localStorage key 改為 topic 與 session 組合；舊版 key 僅在其 `topic_slug` 和 `session_id` 都與目前場次完全相同時才回退讀取。延遲寫入完成時只更新仍指向原 topic、原 session 且為呼叫時物件的 revision。合成案例覆蓋兩個 topic 使用相同 session ID、舊 key 不匹配拒絕，以及場次切換時不污染新物件。
- **驗證（2026-11-24）**：`node agent_pipeline/verify_dashboard_pm_write_order.js`、`node agent_pipeline/verify_dashboard_pending_confirmation.js`、`node agent_pipeline/verify_dashboard_state_merge.js`、`node agent_pipeline/verify_dashboard_transcript_tags.js`、`pwsh -NoProfile -File agent_pipeline/verify_state_contract.ps1`、Node 語法檢查及 `git diff --check` 通過。
- **角色分工與複核（2026-11-24）**：專案管理／知識管理 agent 從 Issue 與狀態契約盤點提出並行寫入風險及驗收方案；實作 agent 建立交錯案例及修正；QA 以合成 harness 驗收；兩位非執行 reviewer 分別複核 PM 寫入次序、完整 mock 目錄樹、topic/session 隔離與 localStorage fallback，未發現剩餘阻擋。
- **狀態（2026-11-24）**：`Blocked`；程式、合成資料 QA 及跨 topic 獨立複核均已完成；只等待 ISSUE-002 的目標瀏覽器 File System Access API 寫入／重新載入操作證據。本 session CUA inventory 僅有空白 ChatGPT in-app browser 與 Codex MCP Apps，無可操作的專案瀏覽器；mock 結果不代表真實瀏覽器操作通過。
- **優先順序／實際負責人**：高／agent 執行中。

### ISSUE-006 設計真實音訊分析介面與憑證方案

- **背景與證據**：目前 `agent_worker.ps1` 沒有呼叫 STT 或 LLM，而是寫入固定的示範逐字稿「已由 Agent 自動轉錄」。使用者已確認產品目標是真實音訊分析，並要求先決定分析介面與憑證方案。
- **完成條件**：提出並由專案負責人確認分析介面、憑證取得／保存邊界、錯誤處理及輸出契約；確認不得把憑證放在前端或測試資料中；留下實作切分與驗收方式。此 issue 完成不代表真實分析功能已實作。
- **建議負責角色**：管線／資料工程師提出方案；專案負責人確認方向；安全／QA 視方案檢視。
- **提案**：`docs/ISSUE-006-AUDIO-ANALYSIS-PROPOSAL.md`。已採用兩段式、可替換分析介面；未來部署後由 agent 執行處理，並優先評估 agent 本身可用的音訊能力。獨立 STT 工具／供應商評估暫緩。逐字稿來源驗證由本機規則閘門負責，speaker ID 不直接映射姓名，UI 不持有憑證。
- **已確認**：2026-11-24，專案負責人選擇以未來部署 agent 能力為優先，暫緩 STT 工具評估。這是評估順序，不代表目標 agent 已具備音訊能力。
- **已確認**：第一階段僅使用合成資料；真實會議音訊若要離開本機工作區，須另行取得明確核准。這不代表目標 agent 已具備音訊能力。
- **已確認**：憑證取得／保存方式不先指定通用原則，待部署平台和服務方案明確後逐案決定；真實憑證、外部服務連線、費用或真實音訊傳送，均須該工作有明確授權。
- **後續實作閘門**：部署平台與 agent 實際音訊能力尚未選定／驗證；後續實作 issue 須依輸出契約檢查能力，再決定是否需要獨立 STT 或語意服務。第一階段僅用合成資料，真實音訊另行核准。
- **狀態（2026-11-24）**：`Done`。平台中立設計已經獨立複核並建議合併。本 issue 只完成分析介面與安全邊界設計，不代表產品實作、agent 能力驗證或資料傳送授權；平台選型、能力實測及憑證配置由後續實作 issue 管理。
- **優先順序／實際負責人**：未排定／待指派。

### ISSUE-007 記錄 issue 交接、權限核准與分支審查規則

- **背景與證據**：使用者已確認跨角色工作須透過 issue 溝通；角色負責人核准其範圍內的工作，權限擴張由專案負責人核准；每個 issue 使用獨立分支並在審查後合併。
- **完成條件**：在本機專案文件記錄上述權限邊界、issue 交接欄位、分支命名、審查和合併規則；README 可導向相關文件。
- **建議負責角色**：專案管理／知識管理者。
- **狀態**：文件已審查並合併至 `master`（commit `f32e4c9`）。
- **分支**：`codex/issue-007-team-operating-model`。
- **優先順序／實際負責人**：未排定／待指派。

### ISSUE-008 設計並確認第一階段 user stories

- **背景與證據**：專案負責人逐項確認第一階段 PM 與高階經理的情境、AI 分類和人工修正方式、風險提示、錄音狀態、分享方式及新手測試資料。
- **完成條件**：`docs/USER_STORIES.md` 記錄已確認的故事、驗收條件、第一階段邊界和設計／驗證順序。
- **建議負責角色**：專案管理／知識管理者、UX 研究者；專案負責人確認。
- **狀態**：user stories 已審查並合併至 `master`（commit `43bdcc2`）。
- **分支**：`codex/issue-008-user-stories`。
- **依賴**：ISSUE-007 的 issue 和分支規則。
- **優先順序／實際負責人**：未排定／待指派。

### ISSUE-009 設計第一階段新手操作測試計畫

- **背景與證據**：已確認第一輪測試 PM／主持人及高階經理兩種角色；各由全新 subagent 操作；先測現有看板，再測合成資料原型；不設通過率。
- **完成條件**：`docs/USER_TEST_PLAN.md` 定義受測角色、操作邊界、現有看板與原型的分段任務、主持方式、觀察紀錄和交付物。
- **建議負責角色**：UX 研究者、專案管理／知識管理者。
- **狀態**：測試計畫已審查並合併至 `master`（commit `742863b`）。
- **分支**：`codex/issue-009-usability-test-plan`。
- **依賴**：ISSUE-008。
- **優先順序／實際負責人**：未排定／待指派。

### ISSUE-010 移除確認待辦時虛構負責人與期限的預設值

- **背景與證據**：`Antigravity_Meetings/dashboard.html` 的 `confirmPendingItem()` 曾在待辦負責人或期限為空時寫入「PM 拍板」和「本週驗收」，這些值可能被誤認為會議中已確認的承諾。
- **完成條件**：不得以虛構的人名或期限補齊資料；PM 可在欄位缺值時明確確認，缺值以 null／未提供呈現並可篩選，後續由 PM 補充且保留 AI 原值與 PM 修改歷程。條件承諾仍須逐條有 PM 確認證據後才能確認。
- **建議負責角色**：前端開發者、PM；QA 驗收。
- **依賴**：ISSUE-005 的 PM 狀態分檔與重新載入保存契約，避免 PM 補充／確認記錄被 Worker 回寫覆蓋。
- **歷史實作（2026-11-24）**：當時空白、「未定」及 `MISSING_OWNER`／`VAGUE_DEADLINE` 未解資訊會阻擋 PM 確認；這項語意已由 2026-11-25 決策取代。資料來源、補值及條件證據留痕的既有實作仍保留。
- **PM 缺值確認實作與合成驗證（2026-11-25）**：確認缺 owner／due 的待辦時保存 `null`，並將 AI 原始 owner／due 留在 `ai_original_fields`；不再要求 PM 先補值。條件承諾仍須逐條有 PM 滿足證據。`node agent_pipeline/verify_dashboard_pending_confirmation.js`、`node agent_pipeline/verify_dashboard_conditional_evidence.js`、`node agent_pipeline/verify_dashboard_pending_filters.js`、`node agent_pipeline/verify_dashboard_summary_export.js`、`node agent_pipeline/verify_dashboard_case_tracking.js`、`node agent_pipeline/verify_dashboard_state_merge.js` 及 `git diff --check` 通過。均為合成／靜態驗證，沒有驗證 Chrome FSA 寫入／重載。
- **後續呈現問題（2026-11-24）**：獨立 PM／知識管理與 QA 審查發現，舊版、匯入或外部產生的 `confirmed_items` 即使 owner/due 為空，`renderConfirmedList()` 仍顯示「全體」／「本場次拍板」；同一資料在 Markdown 匯出顯示「未提供」。本次補充切片只修正已確認卡的缺值呈現，不回寫或補造資料，也不改原確認閘門及狀態。
- **補充切片驗證（2026-11-24）**：`node agent_pipeline/verify_dashboard_confirmed_missing_values.js`、`node agent_pipeline/verify_dashboard_summary_export.js`、`node agent_pipeline/verify_dashboard_pending_confirmation.js`、`node agent_pipeline/verify_dashboard_state_merge.js`、`node --check agent_pipeline/verify_dashboard_confirmed_missing_values.js`、`node --check agent_pipeline/verify_dashboard_summary_export.js` 及 `git diff --check` 通過。合成案例涵蓋原值保留、缺欄／null／空字串／空白只顯示「未提供」、卡片與摘要文案一致及 render 不修改資料。
- **補充切片審查（2026-11-24）**：專案管理／知識管理 reviewer 確認只改已確認卡呈現且與匯出一致；獨立程式 reviewer 確認空值路徑僅消費舊／匯入資料、render 不突變資料。未做瀏覽器操作。
- **補充切片狀態（2026-11-24）**：實作、合成 QA 與獨立審查完成；整體 Issue 保持 `Blocked`，等待目標瀏覽器的 PM 缺值確認／已確認卡檢視及 FSA 持久性驗收。不能以此次程式驗證宣稱 ISSUE-010 或瀏覽器驗收完成。
- **補充切片分支**：`codex/issue-010-confirmed-missing-values`。
- **手動新增取消問題（2026-11-24）**：PM／知識管理與 QA reviewer 確認，`promptNewPendingItem()` 已有標題取消即返回，但 owner／due prompt 將 `null` 取消和空字串都用 `|| "未定"` 轉成缺值，於是仍新增、render、toast 並持久化待辦；owner 取消後還會繼續詢問 due。只在任一 owner/due prompt 回傳 `null` 時中止整筆新增；空字串與明確輸入「未定」仍沿用現在轉成未定及原因碼的行為。
- **手動新增取消驗收條件**：合成 QA 驗證 owner 取消時不詢問 due、owner 或 due 任一取消都不新增／render／toast／寫入；空字串、明確「未定」和正常明確欄位維持原行為。這是 ISSUE-010 後續切片，不解除 ISSUE-010 的瀏覽器／FSA 阻礙。
- **手動新增取消 PM 任務**：`docs/USER_TEST_PLAN.md` 現有看板 PM 任務新增第 6 項，於負責人與期限輸入階段各做一次中途放棄，記錄清單與介面回饋；本 session 未執行瀏覽器任務，待可操作目標瀏覽器後重測。
- **手動新增取消驗證（2026-11-24）**：`node agent_pipeline/verify_dashboard_manual_pending_cancel.js`、`node agent_pipeline/verify_dashboard_pending_confirmation.js`、`node agent_pipeline/verify_dashboard_state_merge.js`、`node agent_pipeline/verify_dashboard_pm_write_order.js`、`node agent_pipeline/verify_dashboard_pending_filters.js`、`node agent_pipeline/verify_dashboard_pending_title_correction.js`、`node agent_pipeline/verify_dashboard_summary_export.js`、`node agent_pipeline/verify_dashboard_confirmed_missing_values.js`、`node agent_pipeline/verify_dashboard_source_navigation.js`、`node agent_pipeline/verify_dashboard_transcript_tags.js`、新 verifier 的 `node --check` 及 `git diff --check` 通過。取消 verifier 用合成資料及 render／toast／write spies，確認取消時沒有 side effect；沒有操作正式資料或瀏覽器。
- **手動新增取消審查（2026-11-24）**：專案管理／知識管理 reviewer 確認一般取消即中止、不改空白或明確「未定」規則；獨立程式 reviewer 複查 prompt cancel 分支及合成 verifier。
- **手動新增取消切片分支**：`codex/issue-010-cancel-manual-pending`。
- **介面相容性 follow-up（2026-11-25）**：主執行環境 IAB 在 ISSUE-039 分類操作中回報 `prompt() is not supported`；本 Issue 的負責人／期限補充也依賴原生 prompt。現以頁內表單取代該輸入流程；只呈現並保存未解欄位，保留非缺值欄位，空白／「未定」／未改變原值均 fail closed，保留 AI 原值與 PM 值／時間並只清除已補齊的原因碼。表單鎖定開啟時 topic/session/item／欄位／原因碼快照，避免切場或背景更新後套用過期輸入；加入 Escape／取消、背景 inert、Tab 焦點循環與焦點還原；保存後若原編輯操作消失，焦點移至同卡片標題操作，卡片也消失時移至待確認清單。`verify_dashboard_pending_confirmation.js` 新增單欄補充、空白／未改值拒絕、取消、同場次過期資料與跨場次同 ID 防護、來源／條件閘門、保存契約及焦點 fallback 檢查。
- **主執行環境 IAB 合成操作（2026-11-25，`pm-owner-due-modal-blackbox-20261125`）**：關閉 setup reminder 後，點擊「補齊負責人／期限」開啟頁內對話框，明確顯示負責人及期限欄位，未預填虛構值；輸入「合成負責人-王小姐」與 `2026-12-02` 並保存。卡片顯示兩個新值及各自「AI 原值「未定」→ PM 值」與時間；待確認數仍為 1，條件閘門仍鎖定，來源時間／講者及原條件引文不變，未正式確認；保存後焦點移至穩定的標題操作。頁面提示資料僅保存在瀏覽器、尚未同步 Worker；未授權資料夾，未驗證 FSA 寫入／重新載入。這是主執行環境合成 IAB 操作，不等同獨立 PM 使用者測試。
- **介面相容性 follow-up 驗收限制**：合成 verifier 與指定主執行環境的 IAB 表單操作已完成；FSA `pm_state.json` 寫入／重新載入仍待 ISSUE-002／005，獨立 PM 任務仍待 ISSUE-004。2026-11-25 PM 缺 owner／due 確認規則已更新；本次合成驗證及文件更新不代表 ISSUE-010 或 MVP 的瀏覽器持久化驗收完成。
- **介面相容性 follow-up 分支**：`codex/issue-010-owner-due-modal`。
- **分支**：`codex/issue-010-no-fabricated-confirmation`。
- **優先順序／實際負責人**：未排定／待指派。

### ISSUE-011 建立 user story 可點擊前端原型

- **背景與證據**：現有看板沒有風險提示、待辦編輯、修正歷程或高階經理摘要分類等已確認故事所需的完整介面。
- **完成條件**：建立可供前端操作的獨立原型，使用合成逐字稿與預置分類，呈現 PM 與高階經理故事中的分類、來源回查、修正留痕及唯讀摘要；不連接真實分析服務、不寫正式工作區。
- **建議負責角色**：介面設計師、前端開發者。
- **交付**：`test_workspace/prototype/index.html`、`test_workspace/prototype/README.md`。
- **狀態**：原型已靜態檢視並合併至 `master`（merge commit `14dc255`；原型 commit `e91e446`）；尚未做可用性測試。
- **分支**：`codex/issue-011-clickable-prototype`。
- **優先順序／實際負責人**：未排定／待指派。
- **依賴**：ISSUE-008。

### ISSUE-012 驗證部署 agent 的真實音訊分析能力

- **背景與決策**：專案負責人已指定優先評估未來部署 agent 本身可用的音訊能力，並暫緩獨立 STT 工具評估；第一階段只使用合成資料，真實會議音訊須另行明確核准。
- **完成條件**：部署 agent／服務方案選定且有明確資料授權後，先將 `agent_pipeline/analysis_prompt_template.md` 改成 ISSUE-006 的候選輸出契約（逐字稿來源可回查；模型不能直接決定正式狀態或把 speaker ID 當姓名），再以核准的合成音訊驗證輸入限制、時間分段逐字稿、speaker ID、來源引文、行動項目、錯誤／重試與本機規則閘門；若改用真實會議音訊，須另有明確核准及資料處理／保存條件。不得把 agent 輸出直接視為正式確認。
- **能力與資料處理查核（2026-11-25）**：目前 `agent_worker.ps1` 只載入明確標記的 mock fixture adapter；遇到沒有 fixture 的真實音檔會 fail closed，訊息指出真實 agent 音訊 adapter 尚未實作並將音檔留在 inbox。此 session 可用工具沒有本機音訊轉錄 adapter，因此尚無可選定的模型端點、傳輸路徑或費用可核實；未呼叫外部服務，也未送出錄音。須在部署方案明確後，先核實音訊是否離開本機、收件服務／保留條件與費用，再決定是否請專案負責人核准真實分析。
- **狀態**：`Open`，等待部署方案與能力實測環境；不授權建立資源、憑證、外部連線或傳送真實音訊。
- **建議負責角色**：管線／資料工程師、QA、資安／資料治理；專案負責人核准資料與服務範圍。
- **依賴**：ISSUE-003、未來部署平台／agent 服務實作 issue（待建立）。

### ISSUE-013 建立 Codex 專案開發指引

- **背景**：Codex 進入專案時需要一致遵循資料寫入界線、合成資料驗證與瀏覽器證據範圍，並依專案既有 Issue／分支／提交方式工作。
- **完成條件**：建立精簡的根目錄 `AGENTS.md`，記錄專案概況、按任務讀取文件的方式、資料與驗收界線、既有驗證工具及工作交接要求；不得擴大測試、資料或權限範圍。
- **交付**：`AGENTS.md`。
- **狀態（2026-11-24）**：`Done`；根目錄指引已由獨立 agent 複核並合併至 `master`（merge commit `8583bc6`）。
- **分支**：`codex/issue-013-codex-project-guidance`。
- **建議負責角色**：專案管理／知識管理者、技術負責人。
- **優先順序／實際負責人**：未排定／待指派。

### ISSUE-014 明確定義介面黑箱測試員角色

- **背景**：新手測試需要一個不檢視程式碼或框架、僅從使用者介面操作的角色；現有角色表把 UX 主持與 QA 驗證合併描述，未明確界定黑箱測試的輸入、限制、觀察紀錄及內部驗證邊界。
- **完成條件**：角色表明確記載黑箱測試員的任務、可取得資訊、禁止的內部檢查方式、觀察交付與主持人／QA 的分工；測試計畫同步要求採黑箱方式並避免把介面結果當成持久化證據。
- **交付**：`docs/PROJECT_MANAGEMENT.md`、`docs/USER_TEST_PLAN.md`。
- **狀態（2026-11-24）**：`Done`；角色表及新手測試計畫已由獨立 agent 複核並合併至 `master`（merge commit `8583bc6`）。實際新手測試仍由 ISSUE-004 追蹤，不代表已執行。
- **分支**：`codex/issue-014-black-box-test-role`。
- **建議負責角色**：UX 研究者／測試主持人、QA。
- **優先順序／實際負責人**：未排定／待指派。
- **依賴**：測試環境與入口就緒後才能實際執行；本文件變更本身不代表 ISSUE-002 瀏覽器阻礙已解除或 ISSUE-004 測試已完成。

### ISSUE-015 記錄產品改進與團隊自主推進共識

- **背景**：團隊已有 Issue、審查及測試流程，但產品改進目標、回饋排序、自主權限、共識僵局處理及每版驗收關卡尚未完整記錄。
- **完成條件**：專案管理文件記錄提升決策品質為目標、黑箱回饋優先、風險與普遍痛點排序、低風險自主範圍、僵局裁決方式及每版重測／QA／獨立審查／負責人檢視流程；測試計畫包含可觀察的質性比較結果及明確驗收界線。
- **交付**：`docs/PROJECT_MANAGEMENT.md`、`docs/USER_TEST_PLAN.md`。
- **狀態（2026-11-24）**：`Done`；文件已由獨立 agent 複核並合併至 `master`（merge commit `8583bc6`）。瀏覽器驗收及新手測試仍由 ISSUE-002／004 獨立追蹤，沒有推定通過。
- **分支**：`codex/issue-015-project-consensus`。
- **建議負責角色**：專案管理／知識管理者、協調者。
- **優先順序／實際負責人**：未排定／待指派。
- **依賴**：沿用 ISSUE-009 測試計畫及 ISSUE-014 黑箱測試角色定義；本文件不代表實際產品版本已完成重測。

### ISSUE-016 明確處理含條件語句的待確認事項

- **背景與可重現證據（2026-11-24）**：User Story US-001 規定含條件語句或上下文衝突的事項不能自動列為正式已確認事項。合成原型資料 `test_workspace/seed/Antigravity_Meetings/topics/usability-test/sessions/2026-11-24_synthetic_kickoff/dashboard_data.js` 將 `CONDITIONAL_COMMITMENT` 與 `MISSING_OWNER`、`VAGUE_DEADLINE` 一起標記；來源 `segments/seg_001.json` 亦記錄條件語句。正式看板 `confirmPendingItem()` 只檢查缺負責人及期限標記，對已填有負責人／期限且帶有 `CONDITIONAL_COMMITMENT` 的項目，勾選確認會直接移入已確認清單。既有 `agent_pipeline/verify_dashboard_pending_confirmation.js` 未涵蓋這個標記。
- **決策（2026-11-24，專案負責人）**：採用方案 C。含條件語句的承諾維持獨立、非正式確認的「條件式待確認」狀態，並保留條件來源；PM 記錄條件已釐清／處理的內容後，才可進入正式確認。不得把未處理的條件直接當成正式決議。
- **團隊角色與 subagent 分工（建議配置，尚未指派實際 subagent）**：專案管理／知識管理者整理狀態語意、使用者可見文案及決策紀錄；PM 提供會議實務解讀並操作條件處理；前端開發者實作介面與狀態保存；QA 依合成資料檢查狀態閘門、留痕及重新載入；獨立審查者檢視規則與程式差異。黑箱測試員重做條件式待確認任務，只觀察使用者介面，不接觸程式或資料檔。角色可由不同 subagent 承擔，實際安排須另行指派。
- **完成條件**：條件式待確認在畫面中與正式確認清楚區分，顯示條件來源；PM 記錄條件處理結果後才能確認，且留有 AI 原標記、PM 處理內容與時間；合成驗證涵蓋阻擋、處理、確認與重載；重做同一使用者任務。瀏覽器操作與 File System Access API 持久性依 ISSUE-002 獨立驗收。
- **實作與 QA（2026-11-24）**：看板對條件項目顯示非正式狀態及來源逐字稿；未留下條件處理紀錄時拒絕確認；PM 留下內容後保留 AI 原標記、PM 文字與時間，並隨正式確認保存。更新 US-001、專案管理角色分工及新手測試任務。`node agent_pipeline/verify_dashboard_pending_confirmation.js`、inline JavaScript 語法檢查及 `git diff --check` 通過。
- **IAB prompt 相容性 follow-up（2026-11-25）**：主執行環境在 ISSUE-039 分類任務直接觀察到 `prompt() is not supported`；ISSUE-016 的逐條條件新增、修正及結果輸入都使用原生 `prompt()`，因此無法在該 IAB 完成。三項操作已改用同一個頁內對話框：新增保存條件文字／來源／PM；修正保留歷程、必填理由並重設待確認；狀態操作要求狀態、證據定位／說明及 PM 身分。開啟時保存 topic/session、pending/confirmed 集合、事項及所有條件快照，提交遇到切場、同 ID 跨場或事項／條件變動即拒絕；背景 inert、Tab 焦點循環、Escape／取消與焦點還原。此 follow-up 保留 ISSUE-036 gate 契約，不允許條件滿足越過負責人／期限門檻。`verify_dashboard_conditional_evidence.js` 增加新增／修正／狀態、空白／非法輸入、取消、過期快照、來源及其他條件不變、sidecar 重載與歷程檢查。
- **IAB 合成操作（2026-11-25）**：在 `test_workspace/runs/pm-conditional-modal-blackbox-20261125` 以 IAB 操作新增條件並以 PM 身分記錄滿足證據；先補齊獨立的負責人／期限後，畫面顯示來源、條件、證據、PM 與歷程，條件閘門解除，但待確認數仍為 1，未自動正式確認。資料只存在該瀏覽器的 localStorage，頁面明示 Worker 尚未收到；未授權目錄，因此 FSA 寫入／重載未驗。此為合成瀏覽器操作，不是獨立 PM 任務或 User Story 全面通過證據。
- **獨立審查（2026-11-24）**：獨立 reviewer 未發現阻擋合併的程式問題；建議使用者測試明確涵蓋新增的「記錄條件處理」操作，已更新 `docs/USER_TEST_PLAN.md`。角色分工包含專案管理／知識管理者、PM、前端、QA、獨立審查者及黑箱測試員；沒有實際指派特定 subagent。
- **未解驗收限制（2026-11-24）**：已建立隔離合成測試副本，但 CUA in-app browser 拒絕 `file://` URL（只允許 `http:`／`https:`），並明確禁止以其他方式繞過此限制；未實際操作介面、File System Access API 或重新載入 UI。瀏覽器黑箱任務和本機檔案權限驗收仍待 ISSUE-002 環境解除。
- **狀態（2026-11-25）**：`Blocked`；原條件語意與 ISSUE-036 合成驗證已完成。頁內對話框 follow-up 實作、獨立 reviewer 複核及合成 IAB 條件流程均完成；FSA 寫入／重新載入、獨立 PM 使用者任務及證據可理解性仍未驗收，因此不宣稱 User Story 或 ISSUE-016 完成。
- **建議負責角色**：專案管理／知識管理者、PM、前端開發者、QA；獨立審查者與黑箱測試員。
- **優先順序／實際負責人**：高／待指派。
- **依賴**：沿用 ISSUE-008 的 US-001 與 ISSUE-010 的確認／修正留痕流程；瀏覽器黑箱重測依 ISSUE-002。

### ISSUE-017 MVP 完成前採 agent-driven 開發並暫停人工審查等待

- **決策（2026-11-24，專案負責人）**：MVP 完成前，團隊可以持續自主推進，不因等待人工審查而停止低風險、可逆的工作；由 agents 維護 Issue、分支、合成資料 QA、必要的獨立 agent 審查、交付證據與提交。這是暫行交付流程，不表示 MVP 已完成，也不豁免既有安全授權。
- **角色分工**：協調 agent 維護持續目標並挑選可執行工作；專案管理／知識管理 agent 維護已決定的需求、Issue 和狀態語意；實作 agent 執行改動；QA agent 依合成資料驗收；獨立 reviewer agent 對重要變更進行非執行者複核。實際 subagent 安排記錄在對應 Issue。
- **仍須停下並取得明確核准的工作**：正式會議資料操作、憑證、外部費用、部署、權限擴張、不可逆資料操作，以及尚未決定的產品方向或狀態語意。遇環境阻礙時留下證據並轉做不依賴該環境的工作。
- **完成條件**：持續目標依已確認 user stories 推進 MVP；每項交付有 Issue、合適分支、適用 QA 和證據；所有被暫停的人工審查與環境阻礙均如實記錄；MVP 完成前不把本暫行政策誤解為安全或授權範圍擴大。
- **狀態（2026-11-24）**：`Done`；暫行規則已記錄，持續目標已建立並開始執行。MVP 仍在進行中，這個 Issue 的完成不代表 MVP 完成。
- **建議負責角色**：協調者、專案管理／知識管理者、開發 agents、QA agents；專案負責人保留既有高風險授權決策。
- **優先順序／實際負責人**：高／持續目標執行中。
- **依賴**：沿用 ISSUE-007 的權限及 issue 交接規則、ISSUE-015 的自主推進共識；若將來人工審查需要恢復，由專案負責人更新本決策。

### ISSUE-018 匯出摘要補齊事項脈絡與逐字稿來源

- **背景與可重現證據（2026-11-24）**：US-002 要求高階經理摘要呈現負責人、期限及逐字稿來源時間／發言者；目前 `exportSummaryMarkdown()` 僅輸出已拍板事項標題／負責人／期限，以及待確認事項標題／原始原因碼／催促問句，沒有來源時間、發言者、待辦負責人／期限或 AI 風險提示。這些欄位可從既有 `confirmed_items`、`pending_items`、`live_transcripts`、`risk_prompts`（若有）呈現，不需新增狀態語意。
- **範圍**：改善既有 Markdown 匯出對現有正式確認、待確認與 AI 風險提示欄位的呈現；缺少來源或欄位時清楚標為未提供，不推造姓名、期限、來源或風險狀態。正式風險及待升級事項的資料契約另由 ISSUE-019 決定。
- **完成條件**：摘要對可用資料呈現正式確認與待確認項目的負責人、適用期限、來源時間及發言者；保留 PM 修正／條件處理紀錄；若存在 `risk_prompts`，獨立標示「AI 風險提示／待 PM 確認」和來源；使用合成資料驗證 Markdown 分段、欄位與缺值行為；重做同一高階經理摘要閱讀任務。
- **狀態（2026-11-24）**：`Blocked`；程式及合成 QA 已完成，獨立 agent 複核通過；瀏覽器重做高階經理摘要閱讀任務仍未完成。瀏覽器工作階段已重新盤點，仍無可操作的專案瀏覽器：CUA 僅列出空白 ChatGPT IAB／Codex MCP Apps，嘗試開啟本機 `file://` 看板遭政策拒絕（只接受 http(s)，且明確禁止以替代瀏覽器或 CDP 繞過）；因此未標示 UI 驗收完成。
- **驗證紀錄（2026-11-24）**：`node agent_pipeline/verify_dashboard_summary_export.js`、`node agent_pipeline/verify_dashboard_pending_confirmation.js`、`node agent_pipeline/verify_dashboard_state_merge.js`、`node --check agent_pipeline/verify_dashboard_summary_export.js`、`git diff --check` 全部通過。合成資料涵蓋摘要欄位、PM 修正與條件處理紀錄、缺值標示、Markdown 跳脫、講者 ID／PM 鎖定姓名及未鎖姓名不洩漏；這不等同實際瀏覽器操作證據。
- **環境重測（2026-11-24）**：重新建立合成 run 並以 `http://127.0.0.1` 載入看板；主執行環境可操作，但依測試計畫新派的高階經理黑箱 subagent 回報其自身瀏覽器清單為空、`iab` unavailable，因此沒有看到摘要、判斷介入需求或嘗試編輯。未把主執行者操作替代成獨立黑箱驗收；測試 run/profile 及臨時 server 已清理。阻礙可能是 subagent 工作環境特定，不推定主環境永久受阻。
- **環境重測（2026-11-24，環境更換後）**：重新建立 `executive-20261124-retest` TEMP clone（1 項已拍板、1 項待確認），主執行環境的 IAB 以 localhost 載入目前看板，點擊「匯出紀要」後看到「會議紀要 Markdown 匯出成功」提示；看板同時顯示尚未授權目錄的提示，選擇「稍後提醒」，未授權目錄且未修改 session／PM 資料。IAB 沒有可見的下載清單或匯出 Markdown 內容，因此無法閱讀輸出、判斷介入需求或測唯讀操作；重新派遣的獨立高階經理黑箱 subagent 仍回報 browser inventory 空、`iab unavailable`，沒有看到摘要或執行任務。故本次只證明合成 clone 中匯出按鈕可觸發成功提示，不證明匯出內容正確，也不構成黑箱任務驗收；PM／知識管理 reviewer 確認 ISSUE-018 維持 `Blocked`，並要求分開記錄按鈕觸發、內容未檢視與任務未執行；環境限制是本次觀察，不推論永久阻礙。
- **獨立黑箱重測（2026-11-25）**：重新建立 `executive-20261125-retest` TEMP clone，提供 localhost 看板給新派高階經理黑箱 subagent。主執行環境重新盤點可見 ChatGPT IAB（當時無分頁）；獨立 subagent 嘗試開啟指定 localhost URL 時回報 `Browser is not available: iab`，且沒有 browser/app inventory，因此未能載入頁面、閱讀或匯出摘要、判斷介入需求或嘗試編輯。未授權目錄或麥克風、未修改／保存會議資料；TEMP run/profile/server 已清理。這證明本次獨立受測環境仍不可用，不代表主執行環境永久受阻；獨立黑箱驗收仍未執行，Issue 維持 `Blocked`。
- **環境重查（2026-11-25）**：主執行環境另建 `executive-retest-382eed3` TEMP clone，CUA IAB 成功載入 `http://127.0.0.1` 看板並呈現合成 pending／confirmed 卡片，證明本次主環境可開啟 localhost。未執行摘要匯出或高階經理任務，未授權目錄／麥克風、未修改會議資料；TEMP run/profile/server 已清理。新派獨立黑箱 subagent 的 browser/app inventory 仍為空，摘要任務未執行。故不再概括記為「瀏覽器環境不可用」；目前阻礙是獨立受測程序沒有瀏覽器，且摘要 Markdown 內容未檢視，ISSUE-018 維持 `Blocked`，未宣稱任務或摘要驗收通過。
- **紀錄審查（2026-11-25）**：PM／知識管理 reviewer 與獨立 reviewer 確認本紀錄只證明主環境載入合成看板，沒有把未執行的摘要閱讀、介入判斷或唯讀任務描述為通過；ISSUE-018 維持 `Blocked`，US-002.4 維持「未驗收」。
- **建議負責角色**：前端開發者、QA；專案管理／知識管理者核對文案。
- **優先順序／實際負責人**：高／agent 執行中。
- **依賴**：沿用 ISSUE-008 US-002；正式風險與待升級資料語意不在本 issue 範圍。

### ISSUE-019 決定正式風險與待升級摘要的資料契約

- **背景（2026-11-24）**：US-001.7 及 US-002 要求 AI 風險提示、正式風險、待升級事項分開呈現；既有 `risk_prompts` 不可自動成為正式紀錄。
- **專案負責人決策（2026-11-25）**：採獨立 PM-owned `formal_risks` 與 `escalations` 集合及 `pm_audit_history`。AI 風險提示一直保留為非正式提示；PM 可明確建立正式風險並以穩定提示 ID 關聯原提示，不改寫／移除原提示。PM 也可單獨拒絕升格並保留理由、操作者和時間。待升級與風險分類正交，可由任何有來源 ID 的會議事項建立；必須記錄升級理由、目標／受理角色、狀態及來源。正式風險及升級都由 PM 明確建立／解除，保存變更歷程與來源。每次決策需輸入 PM 姓名／識別與理由；owner、due、升級目標可缺省，摘要明確顯示「未提供」。缺少穩定來源 ID 的 AI 提示不可升格。舊 `risk_prompts`／`confirmed_items` 一律不自動推定或遷移。
- **資料契約**：`session_state.json` 仍由 Worker 獨占寫入；`pm_state.json` 新增 `formal_risks[]`、`escalations[]`、`pm_audit_history[]`，僅由 PM 前端寫入。Worker 在發布 `dashboard_data.js` 時合併最新 PM 集合，但不把它們回寫到 Worker 狀態。正式風險保存 `source_prompt_id`、原提示標題與來源定位；升級紀錄保存來源類型／ID、時間、講者、理由、目標與獨立狀態。Legacy fallback 使用空集合，不從舊資料補值；身分有效但缺少新欄位的舊 `pm_state.json` 只在記憶體正規化成空陣列，不回寫遷移。
- **實作**：新增 PM review 分頁，可明確升格／拒絕 AI 風險提示、建立／解除正式風險與待升級事項並檢視歷程；待確認及已確認項目可直接建立待升級事項。Markdown 摘要分列正式風險、AI 風險提示／待 PM 確認及待升級事項，包含負責人、期限、來源及 PM 歷程。新場次初始化空集合。
- **合成驗證（2026-11-25）**：`node agent_pipeline/verify_dashboard_risk_escalation.js`、`node agent_pipeline/verify_dashboard_summary_export.js`、`node agent_pipeline/verify_dashboard_state_merge.js` 及 `pwsh -NoProfile -File agent_pipeline/verify_state_contract.ps1` 驗證 sidecar 讀回／序列化、Worker 發布不改 Worker 狀態、摘要分離、升格保留原提示及來源 ID、拒絕／升級建立與解除歷程、重複／缺少穩定提示 ID 保持唯讀，以及舊資料與缺少新欄位的舊 sidecar 不自動遷移且原檔雜湊不變。另以相關 Pending／PM identity／Worker contract verifier 回歸。
- **驗收限制**：以上為合成函式與 PowerShell 狀態契約驗證，尚未在目標瀏覽器操作 PM 表單、實際 File System Access API 寫入／重載或讓高階經理閱讀摘要；不能標示 US-001.7／US-002 完成，也不能視為 MVP 完成。
- **獨立程式 reviewer（2026-11-25）**：確認缺少／重複風險提示 ID 時不提供操作、舊身分有效 sidecar 只在記憶體補空集合、相關合成覆蓋完整，無阻擋問題。
- **優先順序／狀態**：高／`Done`；程式、合成 QA 與獨立審查完成。目標瀏覽器 PM 寫入／重新載入及摘要閱讀仍依 ISSUE-002／004 驗收，不代表 User Story 或 MVP 完成。
- **依賴**：ISSUE-008 US-001.7／US-002；目標瀏覽器及使用者驗收仍依 ISSUE-002／004。

### ISSUE-020 防止本機會議資料注入 HTML／事件屬性

- **背景與可重現證據（2026-11-24）**：`renderTranscripts()` 將 `t.tags.join(", ")` 直接插入 `innerHTML`；標記型合成 tag 可形成 HTML。另 `renderPendingList()` 把 PM 輸入的問句傳入 `onclick="copyPrompt('…')"`，但 `escapeJs()` 不處理反斜線及 HTML 屬性解析；合成問句 `x" onmouseover=alert(1) x="` 可閉合雙引號屬性並插入事件屬性。歷史列表的 `s.session_id` 也直接插入 `onclick`。這些值來自本機工作區資料或 PM 輸入，不能假設可信。
- **範圍**：消除已定位的標籤 HTML 注入、動態 inline-handler 參數／屬性注入，以及歷史列表計數的未跳脫 HTML 文字插值；不更動 tag、待辦、場次 ID 語意或資料契約。
- **完成條件**：正常標籤與按鈕操作維持可用；惡意合成 tag 顯示為純文字；PM 問句、item ID 和 session ID 的特殊字元不會新增 HTML 屬性／元素或改變傳入值；有可重複的 verifier。
- **改動**：逐字稿 tag 改為逐項 `escapeHtml()`；動態 inline-handler 參數改用 `JSON.stringify()` 序列化後再做 HTML 屬性跳脫，覆蓋待確認 item ID、問句及歷史 session ID。
- **驗證（2026-11-24）**：`node agent_pipeline/verify_dashboard_transcript_tags.js`、`node --check agent_pipeline/verify_dashboard_transcript_tags.js`、`node agent_pipeline/verify_dashboard_summary_export.js`、`node agent_pipeline/verify_dashboard_pending_confirmation.js`、`node agent_pipeline/verify_dashboard_state_merge.js`、`git diff --check` 全部通過。合成輸入涵蓋 HTML 標記／事件屬性、單雙引號、反斜線、`&`、類 HTML entity 字串及 CRLF；檢查轉義後屬性值可正確解碼回原參數，且 tag 不再產生 raw HTML。驗證器也檢查歷史列表計數值經 HTML 跳脫。
- **獨立審查（2026-11-24）**：非執行 agent 檢查全部動態 inline-handler 與 tag 輸出，未發現剩餘可利用的動態注入點；其唯讀額外檢查及 verifier 均通過。
- **瀏覽器證據／限制**：未執行實際瀏覽器 DOM 或按鈕操作；本 session 的 CUA inventory 只有空白 ChatGPT in-app browser 和 Codex MCP Apps，沒有可用專案瀏覽器。上述結果限於程式／合成 verifier，不宣稱瀏覽器操作驗收完成。
- **狀態（2026-11-24）**：`Done`；Issue 完成條件以可重複程式／合成資料檢查為準，無剩餘阻擋。
- **建議負責角色**：前端開發者、QA；專案管理／知識管理者核對使用者影響與紀錄。
- **優先順序／實際負責人**：高／agent 執行中。
- **依賴**：沿用 ISSUE-005 已記錄的本機資料與分析輸出邊界；只用合成資料驗證。

### ISSUE-021 建立 MVP User Story 驗收追溯矩陣

- **背景與證據（2026-11-24）**：MVP 範圍分散在 `docs/USER_STORIES.md`、`docs/USER_TEST_PLAN.md`、ISSUE 詳情及多個 verifier；多項 Issue 同時有腳本通過和瀏覽器／產品決策未完成的限制。沒有單一文件逐條連接每項已確認 User Story 驗收條件、實作位置、實際執行證據及外部依賴，容易把部分合成驗證誤當整體 MVP 完成。
- **範圍**：只建立追溯紀錄，不改 User Story、產品狀態語意或完成門檻；清楚區分已由程式／合成資料驗證、部分實作、尚未實作、需要瀏覽器操作、需要產品決策和部署條件。
- **完成條件**：US-001 至 US-003 每項驗收條件均有目前狀態、程式／文件位置、可查證驗證證據及剩餘依賴；標明證據層級及覆蓋限制；由專案管理／知識管理角色獨立複核，不據此宣稱 MVP 完成。
- **交付**：`docs/MVP_ACCEPTANCE_MATRIX.md` 逐條追溯 US-001 至 US-003 的條件、目前程式／驗證器、證據等級和未解依賴；另區分 US-003 的已決定範圍與明列驗收條件。
- **驗證與複核（2026-11-24）**：專案管理／知識管理 agent 複核狀態描述，獨立 reviewer 對照目前程式與 Issue 並執行 `verify_dashboard_summary_export.js`、`verify_dashboard_pending_confirmation.js`、`verify_dashboard_state_merge.js`、`verify_dashboard_pm_write_order.js`、`verify_dashboard_transcript_tags.js`，全部通過。矩陣保留未完成瀏覽器與黑箱驗收，並明確指出不代表 MVP 通過。
- **狀態（2026-11-24）**：`Done`；追溯矩陣已完成並獨立複核；後續如程式、verifier 或 Issue 狀態改變，須同步更新矩陣。
- **建議負責角色**：專案管理／知識管理者、QA；協調者核對 Issue 狀態。
- **優先順序／實際負責人**：高／agent 執行中。
- **依賴**：ISSUE-008 已確認的 User Stories、ISSUE-009 測試計畫及目前 master 程式／驗證紀錄。

### ISSUE-022 讓 PM 從待辦／確認卡回查逐字稿來源

- **背景與可重現證據（2026-11-24）**：US-001.1 要求每項決議與待辦能回查逐字稿來源時間和發言者。`renderPendingWorkshop()` 一般卡片沒有來源／發言者，只有條件項目顯示以時間配對的來源文字；`renderConfirmedList()` 只顯示 source_time。資料已有 `source_transcript_id`、`source_time`、`source_speaker_id`、`source_quote`；Worker 的 `source_segment_id` 是音訊 chunk ID，不能假設它與逐字稿 row ID 相同（ISSUE-003 mock fixture 是 `seg_001` 對 `transcript-001`）。
- **範圍**：待確認及已確認卡顯示可用來源時間／發言者，並只在能唯一解析時提供切換逐字稿分頁、捲至並標示來源列的操作。優先以 `source_transcript_id` 配對；舊資料可用同場次 `source_time` 回退，存在同時間多筆時再以 source speaker ID 消歧。未匹配或仍有歧義時不提供錯誤跳轉。確認待辦時保留已有來源欄位。不得改分類、確認狀態、正式風險語意或資料契約。
- **完成條件**：合成 verifier 覆蓋 ID 精確配對、舊資料時間回退、同時間歧義／speaker 消歧、缺來源、PM 鎖定姓名／通用 speaker ID、跳轉到正確逐字稿列並高亮、來源特殊字元安全及確認後來源欄位保存；重做 US-001.1 同一 PM 回查任務。實際瀏覽器操作不得由合成 verifier 代替。
- **角色分工**：專案管理／知識管理 agent 對照 US-001.1 界定呈現與歧義邊界；前端 agent 實作來源解析與回查；QA agent 以合成案例驗收；非執行 reviewer 檢查資料契約及跳轉準確性；黑箱測試員只在可操作目標瀏覽器時重做使用者任務。
- **驗證結果（2026-11-24）**：通過 `node agent_pipeline/verify_dashboard_source_navigation.js`、`verify_dashboard_pending_confirmation.js`、`verify_dashboard_summary_export.js`、`verify_dashboard_state_merge.js`、`verify_dashboard_transcript_tags.js`、來源 verifier 的 `node --check` 與 `git diff --check`。合成測試包含 chunk ID 與 transcript ID 不同、chunk ID 不得單獨定位、時間回退／歧義 speaker 消歧、鎖定姓名／一般 ID／無 ID、跳轉與高亮、可點 handler 的惡意 ID 編碼，以及確認後來源欄位保存。
- **審查結果（2026-11-24）**：專案管理／知識管理審查確認符合 US-001.1 子範圍且未觸及 ISSUE-019；獨立程式 reviewer 確認來源 fail-closed、speaker 隱私邊界與確認保存，沒有剩餘程式阻擋。均為文件／程式審查，不代表瀏覽器驗收。
- **黑箱瀏覽器驗收（2026-11-25）**：使用 `test_workspace/runs/mvp-ui-blackbox-20261125/` 的合成會議資料，以本機 HTTP 在 IAB 操作目前看板。待確認卡顯示來源時間 `09:04:30`、講者 `周雅婷`、原文引句；點「查看逐字稿」後對應的 `09:04:30`／`周雅婷` transcript row 可見並高亮。已確認卡顯示來源時間 `09:03:10`、講者 `陳柏宇`；點擊後對應逐字稿列可見並高亮。只執行讀取／定位，未修改 PM 狀態、未授權工作區目錄或麥克風。獨立 black-box subagent 的 browser inventory 為空，無法操作；以上為主 session 以黑箱角色直接執行的真實瀏覽器證據，非真實會議內容驗收。
- **狀態（2026-11-25）**：`Done`；來源卡片至正確逐字稿列的合成瀏覽器操作、合成 QA 與獨立程式審查完成。真實 `seg_001` 的語意分析及其來源回查仍依 ISSUE-038 驗收，不以合成內容代替。
- **建議負責角色**：前端開發者、QA；專案管理／知識管理者及黑箱測試員。
- **優先順序／實際負責人**：高／agent 執行中。
- **依賴**：ISSUE-008 US-001.1；真實音訊回填後的來源正確性依 ISSUE-038 驗收；其他 PM 新手操作及 FSA 持久性仍依 ISSUE-004／ISSUE-002／ISSUE-005。

### ISSUE-023 讓缺值待辦出現在對應篩選

- **背景與可重現證據（2026-11-24）**：`renderPendingWorkshop()` 的「缺負責人」與「期限不明」篩選只查 `issue_reasons` 是否含原因碼；但 `editPendingOwnerDue()` 和 `confirmPendingItem()` 也會將空白／「未定」的 owner 或 due 視為未解。舊資料或缺少 reason code 的分析資料因此有補齊入口、確認受阻，卻不會出現在使用者選擇的缺值篩選中，造成待追事項被篩選隱藏。
- **範圍**：讓缺負責人／期限篩選沿用既有未解值判斷，並共用判斷 helper，避免篩選與補齊入口漂移；缺值包括空字串、空白及「未定」，既有 `MISSING_OWNER`／`VAGUE_DEADLINE` reason 仍需命中。原 Issue 不改確認／分類語意；PM 確認缺值待辦的新決策另依 ISSUE-010 記錄。
- **完成條件**：合成驗證缺 reason code 但欄位空白／「未定」的項目能出現在正確篩選；明確值且沒有未解 reason 的項目不進缺值篩選；原因碼存在的項目仍被篩選；「全部」清單、補齊入口與確認閘門維持原行為。受影響的同一 PM 篩選任務需在可用瀏覽器重測；合成驗證不可代替瀏覽器操作。
- **角色分工**：專案管理／知識管理者核對篩選與待追語意；前端 agent 共用缺值判斷；QA agent 以合成資料覆蓋原因碼、空值、空白、「未定」及明確值；非執行 reviewer 審查邊界及回歸；黑箱測試員只在可操作目標瀏覽器時重做 PM 篩選任務。
- **驗證結果（2026-11-24，歷史確認規則）**：`node agent_pipeline/verify_dashboard_pending_filters.js` 等合成項目覆蓋缺欄／空值／空白／「未定」、原因碼保留、明確值排除、全部列表及補齊入口、篩選不修改資料。當時的缺值不可確認行為已由 2026-11-25 PM 決策取代；現在缺值仍可篩選並可由 PM 確認，條件承諾閘門不變。
- **審查結果（2026-11-24）**：獨立程式 reviewer 確認篩選、補齊入口及確認閘門共用缺值判斷，未改動項目狀態或原因碼；專案管理／知識管理 reviewer 確認符合 US-001.4 範圍，沒有分類或確認語意變更。
- **狀態（2026-11-24）**：`Blocked`；程式、合成 QA 及獨立審查完成，但相同 PM 篩選任務仍需目標瀏覽器操作驗收。此次 CUA 重查只有空白 ChatGPT IAB／Codex MCP Apps，無專案瀏覽器可操作；未執行黑箱任務，不宣稱瀏覽器通過。待可操作瀏覽器後重測。
- **環境重測（2026-11-24，環境更換後）**：主執行環境 IAB 載入 TEMP clone 後，以看板 UI 將 pending 篩選從「全部」切換為「缺負責人」，畫面仍顯示「確認資料保留期限是否需要調整」，owner／期限均為「未定」；再切換為「缺截止日」，同一項仍顯示。未編輯資料、未授權工作區目錄、未執行 FSA 寫入。新派獨立黑箱 subagent 的 browser inventory 仍為空，未看到畫面或操作。PM／知識管理及獨立 reviewer 同意這補充了狹義 UI 行為證據，但不驗收使用者能否自行找到／理解篩選；依 `docs/USER_TEST_PLAN.md` fresh-subagent 要求，Issue 維持 `Blocked`，解除條件為 browser-capable fresh subagent 完成同一 PM 任務。這是本次環境觀察，不推論永久阻礙。
- **建議負責角色**：前端開發者、QA；專案管理／知識管理者。
- **優先順序／實際負責人**：高／agent 執行中。
- **依賴**：ISSUE-008 US-001.4、ISSUE-010 已確認的缺值閘門；瀏覽器 PM 任務重測依 ISSUE-002。

### ISSUE-024 允許 PM 修正待確認事項標題並保留原值

- **背景與可重現證據（2026-11-24）**：US-001.4 明確要求 PM 可修正內容，US-001.5 要求保留 AI 原判斷、PM 修正及時間；目前待確認卡只可補負責人／期限或記錄條件處理，沒有修正事項標題的入口。`docs/USER_TEST_PLAN.md` 也把待辦內容編輯列為尚未實作行為，並要求受測者辨認 AI 原結果與 PM 修正。
- **決策與範圍（2026-11-24，PM／知識管理審查）**：僅允許未封存場次的 `pending_items.title` 修正；用既有 `ai_original_fields` 與 `pm_changes` 保存 AI 原標題、PM 新標題及每次修改時間。空白／取消不保存；後續修改沿用首次 AI 原值並記錄新的 PM 值／時間。確認項目及封存場次不可透過此入口修改。不得修改 ID、owner/due、issue_reasons、分類／確認狀態、來源欄位或條件處理；AI 釐清問句 `prompt` 保留原文，不因標題變更而靜默改寫。
- **完成條件**：合成 QA 覆蓋成功修正、取消、空白拒絕、多次修改仍保留首次原值、時間留痕、封存阻擋、確認後留痕、localStorage／PM sidecar 合併重載及 Markdown 摘要稽核；同一 PM 任務重測標題修正與留痕。實際瀏覽器及 FSA 操作不得由合成 verifier 代替。
- **角色分工**：PM／知識管理者定義僅修正 pending title 的語意及 prompt 保留邊界；前端 agent 實作入口與留痕；QA agent 驗證更新／取消／重載；非執行 reviewer 檢查資料契約；黑箱測試員只在可操作目標瀏覽器時重做 PM 任務。
- **驗證結果（2026-11-24）**：`node agent_pipeline/verify_dashboard_pending_title_correction.js`、`node agent_pipeline/verify_dashboard_pending_confirmation.js`、`node agent_pipeline/verify_dashboard_summary_export.js`、`node agent_pipeline/verify_dashboard_state_merge.js`、`node agent_pipeline/verify_dashboard_pm_write_order.js`、`node agent_pipeline/verify_dashboard_pending_filters.js`、`node agent_pipeline/verify_dashboard_transcript_tags.js`、新／受影響 verifier 的 `node --check` 與 `git diff --check` 通過。合成覆蓋取消／空白、重複修正保留首個 AI 原值與每次時間、PM 修正 owner/due 後確認、prompt／reason code 不變、封存及已確認項目不可編輯、localStorage 與 mock `pm_state.json` 寫入／讀回合併、Markdown 留痕與 HTML／Markdown 特殊字元跳脫。mock file handle／程式驗證不等於真實瀏覽器 FSA 驗收。
- **審查結果（2026-11-24）**：專案管理／知識管理 reviewer 確認只修 pending title 且 prompt／分類／確認語意維持；獨立程式 reviewer 檢查來源保留、PM audit、保存／重載及輸出跳脫。未宣稱瀏覽器驗收。
- **狀態（2026-11-24）**：`Blocked`；實作、合成 QA 與獨立審查完成；相同 PM 標題修正任務仍需在目標瀏覽器實測。此次 CUA inventory 僅有空白 ChatGPT IAB／Codex MCP Apps，沒有專案瀏覽器，未執行黑箱任務；FSA 瀏覽器寫入／重載也未驗收。待可操作瀏覽器後重測，不將合成結果描述為 UI 驗收通過。
- **IAB prompt 相容性 follow-up（2026-11-25）**：主執行環境先前在分類操作實證 IAB 不支援原生 `prompt()`；待確認標題修正也使用 `prompt()`，故在 IAB 無法可靠完成該 PM 操作。改為頁內標題編輯對話框，保留原 AI 標題／PM 修正歷程契約，並以開啟時的 topic/session/item/title 識別阻止過期對話框或同 ID 新場次被修改。對話框背景 inert、Tab 焦點循環、Escape／取消與保存後焦點復原納入合成 verifier。`node agent_pipeline/verify_dashboard_pending_title_correction.js` 通過既有保存／重載案例，以及對話框取消／空白、鍵盤焦點、同場次標題變更與跨場次同 ID 的 fail-closed 案例；保存標題也確認逐字稿來源、分類及已滿足條件資料不變。主執行環境 IAB 操作另列於下方；FSA 與獨立 PM 使用者測試仍未驗收。
- **主執行環境 IAB 合成操作（2026-11-25）**：在 `pm-title-modal-blackbox-20261125` 副本關閉 setup reminder 後，點擊「修正事項標題」可見頁內對話框及預填目前標題；改為「確認資料保留期限處理方案」並保存後，卡片同時顯示新標題、AI 原值「確認資料保留期限是否需要調整」及 PM 修正時間。來源時間／講者與原條件／來源文字仍顯示，待確認數仍為 1，條件閘門仍鎖定。頁面提示本次修正只保存於瀏覽器、尚未同步 Worker；未授權目錄，未驗證 FSA 寫入／重載。這是主執行環境合成 IAB 操作，不等同獨立 PM 使用者測試。
- **Follow-up 狀態（2026-11-25）**：`Review`；程式、合成 QA、主執行環境 IAB 操作完成，獨立 reviewer 待進行。FSA 寫入／重載及獨立 PM 任務仍由 ISSUE-002／004／005 追蹤。
- **Follow-up 分支**：`codex/issue-024-title-modal`。
- **建議負責角色**：前端開發者、QA；專案管理／知識管理者。
- **優先順序／實際負責人**：高／agent 執行中。
- **依賴**：ISSUE-008 US-001.4／.5；PM 狀態寫入／合併沿用 ISSUE-005 契約；實際 UI 任務依賴 ISSUE-002 瀏覽器環境。

### ISSUE-025 取消講者角色輸入時中止新增

- **背景與可重現證據（2026-11-24）**：`promptAddSpeaker()` 已取得姓名後，角色 prompt 回傳 `null` 會因 `|| "成員"` 被當成預設角色，仍新增並鎖定講者、render/toast，再寫入 topic-level `speakers_directory.json` 與 session `pm_state.json`。誤建姓名可能跨場次出現在講者歸屬。空白輸入或明確「成員」與取消是不同操作。
- **範圍與角色裁定（2026-11-24）**：PM／知識管理及 QA reviewer 同意取消角色輸入即中止整筆新增，不需專案負責人決策。只在 role prompt 回傳 `null` 時、建立講者資料及任何 UI／持久化副作用前返回；保留空字串轉「成員」及明確角色輸入行為。不得改講者識別、鎖定、重新命名或資料契約。
- **完成條件**：合成 QA 驗證有效姓名後取消角色時不新增講者、不 render/toast、不寫講者目錄或 PM 狀態；姓名 prompt 取消時不再詢問角色；空字串、明確輸入「成員」和其他角色仍正常新增並呼叫既有更新路徑。相同 PM 新增講者任務須在可用瀏覽器重測；合成 spy 不代替 UI 或檔案操作驗收。
- **角色分工**：PM／知識管理者核對取消與預設角色的界線；前端 agent 在 prompt null 時中止；QA agent 以 spies 證明沒有 side effect 並驗成功案例；非執行 reviewer 審查寫入界線；黑箱測試員只在可操作目標瀏覽器時重做 PM 任務。
- **實作與合成驗證（2026-11-24）**：`promptAddSpeaker()` 在 role prompt 回傳 `null` 時提前返回。`node agent_pipeline/verify_dashboard_speaker_cancel.js` 覆蓋姓名取消、角色取消、空白預設、明確輸入「成員」及其他明確角色；取消案例確認講者陣列不變且無 render、toast、講者目錄或 PM 狀態寫入。另執行 `node agent_pipeline/verify_dashboard_manual_pending_cancel.js`、`node agent_pipeline/verify_dashboard_pending_confirmation.js`、`node agent_pipeline/verify_dashboard_state_merge.js`、`git diff --check`，均通過。驗證使用 VM spies 與合成狀態，不觸碰正式資料。
- **獨立審查（2026-11-24）**：程式 reviewer 未發現實作或寫入副作用阻擋；PM／知識管理 reviewer 確認範圍及分工一致。依 reviewer 意見補上明確輸入「成員」案例與 PM 黑箱任務。
- **狀態（2026-11-24）**：`Blocked`；程式、合成 QA 與獨立審查完成，但新增講者後取消職稱的相同 PM 任務尚未在目標瀏覽器重測。本 session 瀏覽器 inventory 只有空白 ChatGPT IAB／Codex MCP Apps，沒有專案瀏覽器，因此未執行 UI/FSA 操作；不宣稱瀏覽器驗收通過。環境可用時依 `docs/USER_TEST_PLAN.md` PM 任務重測。
- **環境重測（2026-11-24，環境更換後）**：新建 TEMP clone 並由主執行環境 IAB 以 localhost 正常載入；首次點擊「新增成員」時出現目錄授權說明，選「稍後提醒」且未授權。之後再次點擊及座標重試均未顯示姓名 prompt 或其他可見 UI 變化；講者清單仍為原有三名，AX tree 未變，documented browser JS dialog API 亦無 pending dialog。未輸入姓名／角色，未執行取消 role 或空白 role 任務，未授權目錄、未執行 FSA 寫入驗收。獨立黑箱 subagent 仍無可用 browser，未看畫面或操作。PM／知識管理 reviewer 確認本次只表示任務未能開始，不判定產品流程通過或失敗；此為當前環境觀察，不推論永久阻礙。
- **建議負責角色**：前端開發者、QA；專案管理／知識管理者。
- **優先順序／實際負責人**：高／agent 執行中。
- **依賴**：沿用 ISSUE-005 的 PM 狀態寫入邊界及 ISSUE-008 US-001.1 講者來源／身分理解；實際 UI 任務依賴 ISSUE-002 瀏覽器環境。

### ISSUE-026 跳脫待辦承接來源場次名稱，避免 HTML 注入

- **背景與可重現證據（2026-11-24）**：完成 ISSUE-020 的動態 HTML 注入掃描時，發現 `renderPendingWorkshop()` 將 `item.source_session` 直接插入 `tagsHtml`，其後寫入 `div.innerHTML`。舊場次 ID 是來自本機 `dashboard_data.js`／狀態的資料；合成值 `x</span><img src=x onerror=alert(1)>` 可打破 badge 標籤並建立事件處理元素。這與 ISSUE-020 同為本機資料輸出安全問題，但 ISSUE-020 的當時範圍未涵蓋該承接標籤。
- **範圍**：只對「前次承接」badge 的來源場次文字做 HTML 跳脫，保留一般顯示內容和 `上場` 缺值預設；不改承接資料、場次 ID 或狀態語意。
- **完成條件**：一般來源場次名稱維持可讀；惡意合成場次值只能呈現為文字，不能新增元素或事件屬性；加入可重複的 verifier；相關 dashboard 回歸驗證通過。此靜態／合成驗收不宣稱瀏覽器實測。
- **角色分工**：PM／知識管理者核對只改顯示跳脫且不改承接語意；前端 agent 修正輸出；QA agent 以合成惡意值驗收；非執行 reviewer 檢查輸出安全及回歸。
- **改動與驗證（2026-11-24）**：`renderPendingWorkshop()` 改用 `carriedOverSessionBadgeHtml()`，只跳脫顯示時的 `source_session`，保留「上場」fallback。`node agent_pipeline/verify_dashboard_carried_session_badge.js` 將正常、缺值及標記型惡意來源名稱送入 helper，並以合成 session 執行實際 `renderPendingWorkshop()`，確認生成的 pending item HTML 將 `<img>` 等標記編碼為文字。另執行 `verify_dashboard_transcript_tags.js`、`verify_dashboard_pending_filters.js`、`verify_dashboard_pending_confirmation.js`、`verify_dashboard_state_merge.js`、verifier `node --check` 和 `git diff --check`，全部通過；未操作正式資料或瀏覽器。
- **獨立審查（2026-11-24）**：PM／知識管理 reviewer 確認問題與顯示範圍一致，不改承接語意；獨立程式 reviewer 確認 raw source_session 可注入事件標籤，並複核 helper、實際 render 合成案例、正常／缺值顯示與回歸驗證，未發現阻擋。
- **狀態（2026-11-24）**：`Done`；程式、合成 QA、專案管理／知識管理檢視與獨立程式審查完成。此驗證不代表瀏覽器 DOM 驗收。
- **建議負責角色**：前端開發者、QA；專案管理／知識管理者。
- **優先順序／實際負責人**：高／agent 執行中。
- **依賴**：沿用 ISSUE-020 的本機資料輸出邊界；不需要正式資料、瀏覽器權限或狀態契約變更。

### ISSUE-027 限制 Worker 與場次管理路徑在工作區內

- **背景與可重現證據（2026-11-24）**：`agent_pipeline/agent_worker.ps1` 與 `manage_session.ps1` 以字串拼接 `WorkspaceRoot/topics/<Topic>/sessions/<SessionId>`，沒有檢查 `Topic`、`SessionId` 是單一安全路徑元件。PowerShell `[IO.Path]::GetFullPath()` 對合成 topic `..\..\outside` 解析出 `WorkspaceRoot` 外的路徑；Worker 後續可能讀寫該目錄下狀態、移動音檔及發布檔案，場次管理工具也可能建立目錄或改封存狀態。
- **範圍**：為 topic slug 與 session ID 加共用單一路徑元件檢查；拒絕空值、`.`／`..`、絕對路徑、目錄分隔符、磁碟／ADS 分隔符、平台檔名非法字元及尾端點／空格。WorkspaceRoot 仍由呼叫者指定。不得改狀態合併、歸檔或 PM／Worker 寫入契約。
- **完成條件**：現有合法 topic/session 標識仍可使用；拒絕含路徑跳脫或非法路徑字元的值，且拒絕發生在任何目錄建立、狀態讀寫、音檔搬移或發布前；合成隔離 workspace 驗證 Worker、New-Topic、New-Session、Archive-Session；既有狀態契約驗證通過。此範圍阻擋識別參數的詞法路徑跳脫；不宣稱阻擋 WorkspaceRoot 內已有 symlink／junction 導向外部的 OS 路徑行為。
- **角色分工**：PM／知識管理者確認只限制路徑識別而不改產品狀態；管線 agent 實作共用 validator 並在兩個入口早期執行；QA agent 以合法／惡意合成參數驗證無副作用；獨立安全 reviewer 檢查路徑範圍與失敗時序。
- **改動與驗證（2026-11-24）**：`state_contract.psm1` 新增共用單一路徑元件驗證及標準化後 WorkspaceRoot 前綴檢查；Worker 在輪詢／處理前使用，管理工具在 New-Topic、New-Session、Archive-Session 的檔案操作前使用。`./agent_pipeline/verify_workspace_path_segments.ps1` 在 TEMP 建立合成 root 與外部 canary，驗證空值、`.`／`..`、雙分隔符、rooted／drive／ADS、非法字元與尾端點／空格皆拒絕；逐一測 Worker 與三個管理入口的 topic/session traversal，外部 canary 不變、內外沒有非預期目錄；合法 topic/session 仍能建立分離狀態並完成封存。`./agent_pipeline/verify_state_contract.ps1` 通過，涵蓋 Worker 合成處理、PM 狀態保護、恢復、互斥鎖及管理流程。另在 `docs/MVP_ACCEPTANCE_MATRIX.md` 增列非 User Story 工程防護證據與邊界。兩個驗證器僅操作 TEMP 合成資料。
- **獨立審查（2026-11-24）**：PM／知識管理 reviewer 同意這是路徑識別安全邊界，不改狀態語意；獨立安全 reviewer 複核共用驗證、兩個入口與合成副作用測試，未發現阻擋。確認安全聲明只涵蓋詞法路徑元件，不涵蓋 symlink／junction。
- **狀態（2026-11-24）**：`Done`；程式、合成 QA、既有狀態契約回歸及獨立審查完成。只操作 TEMP 合成資料；未操作瀏覽器或正式會議資料。
- **建議負責角色**：管線／資料工程師、QA；專案管理／知識管理者。
- **優先順序／實際負責人**：高／agent 執行中。
- **依賴**：沿用 ISSUE-005 的狀態完整性及檔案邊界；只用系統 TEMP 內的合成測試資料。

### ISSUE-028 重複場次 ID 時拒絕覆寫既有資料

- **背景與可重現證據（2026-11-24）**：`manage_session.ps1 -Action New-Session` 對已存在的 session path 使用 `New-Item -Force`，接著以 `Write-JsonAtomically` 寫入初始 `session_state.json` 和 `pm_state.json`，會把既有 Worker 處理紀錄、PM 確認／修正、封存及講者鎖定狀態重設。相同 ID 的重複呼叫或操作輸入錯誤即可觸發，不要求真實音訊或外部服務。
- **範圍**：只讓 New-Session 在 session path（目錄或檔案）已存在時 fail closed；以 topic-level 獨占 file lock 序列化同主題的新場次初始化，只有取得鎖且確認目標不存在的呼叫可寫入。不得刪除、遷移或修補既存路徑；不得改 Worker／PM 狀態契約或場次 ID 語意。
- **完成條件**：全新合法 ID 仍建立既有目錄結構與分離狀態檔；既存完整 session 與部分建立目錄均拒絕，原始檔案位元組及目錄內容保持不變；多個程序在同一個共享且具 Windows file-sharing semantics 的路徑同步建立相同新 ID 時只有一個初始化成功，其他呼叫不得寫狀態；TEMP 合成驗收及 `verify_state_contract.ps1` 通過。
- **角色分工**：PM／知識管理者核對 fail-closed 不改場次狀態語意；管線 agent 修改 New-Session 建立邊界；QA agent 驗證完整／部分既存目錄拒絕且資料無變；獨立 reviewer 檢查覆寫與競態窗口。
- **改動與驗證（2026-11-24）**：New-Session 在建立任何 session 子目錄前拒絕既存目標，並透過 `sessions/.new-session.lock` 的 `FileShare.None` 獨占鎖保護同主題初始化；OS 在程序終止時釋放 handle，鎖檔保留供後續呼叫重用。`./agent_pipeline/verify_session_creation_no_overwrite.ps1` 在 TEMP 合成 workspace 測完整舊 session（Worker/PM JSON、音檔、segment、dashboard canary）、半建立目錄及目標同名檔案，驗證拒絕後完整目錄樹／檔案 SHA-256 不變；唯一新 ID 仍建立分離狀態並承接待辦，重複該 ID 再建立也被拒絕且內容不變；8 個同步 PowerShell jobs 競爭同一新 ID 時恰有 1 個初始化成功，狀態 JSON 可讀且一致。`./agent_pipeline/verify_state_contract.ps1` 及 PowerShell parser 對修改檔案檢查通過；`git diff --check` 通過。驗證只使用 TEMP 合成資料。
- **獨立審查（2026-11-24）**：PM／知識管理 reviewer 確認建立新場次不應重設既存資料。獨立程式 reviewer 的 16-job 壓力測試發現僅用 Test-Path 加無 `-Force` New-Item 仍可多次成功；改用 topic-level 獨占鎖後，reviewer 重跑 8-job 競態 verifier 與狀態契約 verifier 均通過，確認沒有競態阻擋。互斥保證限共享同一個具 Windows file-sharing semantics 的路徑，不延伸到離線同步副本。
- **狀態（2026-11-24）**：`Done`；既存資料保護、並行競態合成 QA、狀態契約回歸與獨立審查完成。驗證只操作 TEMP 合成資料。
- **建議負責角色**：管線／資料工程師、QA；專案管理／知識管理者。
- **優先順序／實際負責人**：高／agent 執行中。
- **依賴**：遵守 ISSUE-005 狀態分檔完整性與 ISSUE-027 路徑邊界；驗證僅使用 TEMP 合成資料。

### ISSUE-029 封存場次前與 Worker 互斥

- **背景與可重現證據（2026-11-24）**：Worker 在 `.worker.lock` 獨占鎖內讀取 PM 狀態並可移動 inbox 音檔、更新 `session_state.json`、發布 dashboard；但 `manage_session.ps1 -Action Archive-Session` 未取得此鎖。TEMP 合成場次持有 `.worker.lock` 時呼叫 Archive，操作仍成功將 `pm_state.json.status` 改為 `archived` 並將 revision 從 0 增至 1。若 Worker 已通過 active 閘門，封存可能與後續處理／歸檔交錯；封存後 Worker 本應依 Runbook 略過處理。
- **範圍與裁定（2026-11-24，PM／知識管理審查）**：Archive-Session 取得與 Worker 相同的 `.worker.lock`；若 Worker 忙碌即 fail closed，提供稍後重試提示，不等待、不改 PM 狀態。Archive 先取得鎖時，Worker 後續依既有 archived 狀態閘門略過。此行為不改封存狀態語意或 PM／Worker 分檔契約。
- **完成條件**：Archive 在讀狀態／寫檔前取得獨占鎖並以 `finally` 釋放；鎖忙時錯誤退出且 `pm_state.json` bytes/status/revision、inbox/audio 保持不變；無競爭時維持既有封存行為且 revision 恰增 1；合成驗證覆蓋 Worker 持鎖時 Archive 拒絕、Archive 持鎖時 Worker 不處理、封存後 Worker 不移動 inbox；既有狀態契約驗證通過。互斥保證僅限同一共享且具 Windows FileShare semantics 的路徑，不涵蓋離線同步副本。
- **角色分工**：PM／知識管理者核對封存與 Worker 閘門語意；管線 agent 讓 Archive 共用 Worker lock；QA agent 驗證鎖忙無副作用及正常封存；獨立 reviewer 檢查互斥範圍和 fail-closed 時序。
- **改動與驗證（2026-11-24）**：Archive-Session 在讀 Worker／PM 狀態前以與 Worker 相同的 `.worker.lock`、`FileShare.None` 取得獨占鎖，於 `finally` 釋放；鎖忙時 fail closed 並提示稍後重試，不寫 PM state。`./agent_pipeline/verify_state_contract.ps1` 在 TEMP 合成場次驗證 Worker 持鎖時 Archive 被拒、`pm_state.json` SHA-256 和 inbox 音檔 SHA-256 不變；Archive 鎖持有期間 Worker 無法處理；鎖釋放後封存成功且 revision 恰增 1；封存後 Worker 仍不搬動 inbox。PowerShell parser 與 `git diff --check` 通過。所有驗證使用 TEMP 合成資料。
- **獨立審查（2026-11-24）**：PM／知識管理 reviewer 確認共用鎖及忙碌時不改狀態符合既有封存／Worker 閘門語意；獨立程式 reviewer 複核讀寫鎖涵蓋、try/finally 釋放、fail-closed 錯誤路徑及合成驗收，未發現阻擋。鎖只保證同一個共享且具 Windows FileShare semantics 的路徑，不保證離線同步副本互斥。
- **狀態（2026-11-24）**：`Done`；修正、合成 QA、狀態契約回歸及兩角色檢視完成；不代表正式資料或跨同步副本驗收。
- **建議負責角色**：管線／資料工程師、QA；專案管理／知識管理者。
- **優先順序／實際負責人**：高／agent 執行中。
- **依賴**：沿用 ISSUE-005 分檔狀態契約、ISSUE-027 路徑安全；只操作 TEMP 合成 workspace。

### ISSUE-030 部分初始化場次不得清空前次待辦承接

- **背景與可重現證據（2026-11-24）**：`New-Session` 對先前場次目錄依名稱降冪排序，只讀第一個目錄的 `session_state.json`。若最近目錄是中斷初始化留下、沒有 state 檔的空壳，而更早有效場次仍有 PM pending，程式會建立新場次但靜默承接 0 筆。TEMP 測試建立 `2026-11-23_valid`（1 筆 pending）及 `2026-11-24_partial`（無 state），建立 `2026-11-25_new` 後觀察到 pending count=0。
- **範圍與裁定（2026-11-24，PM／知識管理審查）**：只跳過沒有 `session_state.json` 且沒有任何持久化檔案的空目錄骨架，向較舊場次尋找最近有效 state；不忽略已存在但損壞或身分不符的狀態，也不忽略缺少新格式 PM sidecar 的目錄，這些情況必須 fail closed。最近有效場次明確 pending 為空時承接仍是 0，不往更早場次累積。不得更改承接欄位或 PM 狀態語意。
- **完成條件**：有效場次 pending 可跨越更新但無 state、無檔案的空骨架正常承接且保留 source_session；state JSON 損壞／schema identity 不符、無 state 但目錄有檔案、或新格式缺 PM sidecar 時，在建立新目標目錄／狀態前 fail closed，舊資料不變；最近有效場次 pending 為空時不得復活更舊事項；只有空骨架時仍可正常建立空承接；legacy 與完整新格式正常承接回歸通過。
- **角色分工**：PM／知識管理者界定空骨架與可能含持久化工作的損壞目錄界線；管線 agent 在新目標副作用前尋找／解析最近有效來源；QA agent 使用 TEMP workspace 覆蓋回退、損壞拒絕及無復活情境；獨立 reviewer 檢查資料保留與 fail-closed 行為。
- **改動與驗證（2026-11-24）**：`manage_session.ps1` 現在先從最新往舊尋找有效來源，再建立新場次；只略過無 state 且無任何檔案的空目錄骨架。Worker／PM state JSON 損壞、識別資料不符、state/sidecar 路徑不是檔案、新格式缺 PM sidecar、PM sidecar 身分不符，或無 state 但有持久化檔案，都會在新目標目錄建立前 fail closed；最近有效來源即使 pending 為空也停止搜尋，不復活更舊項目。新增 `./agent_pipeline/verify_session_carry_over_after_partials.ps1`，使用 TEMP 合成 workspace 驗證跨空骨架承接及 `source_session`、來源 hash 不變、最近有效空值不復活、Worker／PM JSON 損壞或身分不符、state/sidecar 路徑型別錯誤、sidecar 缺失、孤立 PM／音檔在建立目標前拒絕、空骨架-only 與 legacy 相容；通過。`./agent_pipeline/verify_state_contract.ps1`、兩個 PowerShell 檔案的 Parser 檢查及 `git diff --check` 均通過。沒有使用正式會議資料。PM／知識管理 reviewer 核對裁定和追溯文件；獨立實作／資料保留 reviewer 審查最新工作樹並批准，指出拒絕前只會建立 ISSUE-028 預期的 topic lock 檔，沒有目標場次或舊資料副作用。專案瀏覽器重新盤點僅見空的 ChatGPT 內嵌瀏覽器，未執行瀏覽器驗收。
- **狀態（2026-11-24）**：`Done`；實作分支 `codex/issue-030-carry-over-partials` 經 PM／知識管理與獨立實作／資料保留審查後，以 fast-forward 合併至 `master`，功能提交 `056519c`。
- **建議負責角色**：管線／資料工程師、QA；專案管理／知識管理者。
- **優先順序／實際負責人**：高／agent 執行中。
- **依賴**：遵守 ISSUE-005 的 PM sidecar 完整性與 ISSUE-028 對既存目標 fail closed；只使用 TEMP 合成資料。

### ISSUE-031 新測試副本須載入目前看板

- **背景與可重現證據（2026-11-24）**：`test_workspace/New-TestRun.ps1` 只複製 `test_workspace/seed/Antigravity_Meetings/dashboard.html`，而 seed 看板與目前 `Antigravity_Meetings/dashboard.html` SHA-256 不同且少 478 行。瀏覽器實際開啟由 `New-TestRun.ps1` 產生的合成副本後，授權對話框仍稱 PM 確認／講者改名直接更新 `session_state.json`；目前主看板則已明示 PM 寫 `pm_state.json`、Worker 寫 `session_state.json`。舊 seed 會使黑箱測試操作過期介面、留下錯誤資料契約印象，並使近期產品驗收結果無法代表目前程式。
- **範圍**：新測試副本仍從 seed 複製合成 workspace 資料，但將其 `dashboard.html` 以目前專案根目錄看板取代；若內建預設 topic 不存在於 workspace index，初始化選第一個含有效 session 的 topic，若沒有任何有效 session 則選第一個有效 topic 並保持 session 空白；若預設 topic 仍有效則保留它，即使沒有 session；不改 seed 狀態資料、不覆蓋既存 run、不接觸正式會議資料。
- **完成條件**：`New-TestRun.ps1` 產生的看板 bytes 與目前專案看板一致；clone 內 seed 的合成 topic/session/逐字稿仍存在且保持不變；新副本初載即選取有效合成 topic/session，瀏覽器顯示正確 Worker／PM 檔案契約及合成卡片；加入可重複 verifier，驗證 script 建置副本的 source parity、合成資料保留、selector fallback 及既存 run 拒絕覆寫。
- **角色分工**：PM／知識管理者界定測試介面必須與正式看板同步、fixture 資料仍需維持合成隔離；QA／測試工作區 agent 修正 clone 流程及驗證 source parity；瀏覽器測試員確認授權提示使用正確 PM／Worker 檔案契約；獨立 reviewer 檢查測試副本隔離與驗收證據有效性。
- **改動與驗證（2026-11-24）**：`New-TestRun.ps1` 先確認 canonical 看板存在，再以 `Antigravity_Meetings/dashboard.html` 取代新 clone 的舊 seed UI；原始 seed 與既存 run/profile 不變。`renderTopicAndSessionSelectors()` 在硬編碼預設 topic 不存在時，優先選第一個含有效 session 的 topic；若都沒有則選第一個有效 topic，若目前預設 topic 有效則保留；只改初始讀取目標、不寫 session/PM state。新增 TEMP verifier `./test_workspace/verify_current_dashboard_clone.ps1`，在模擬 repo 且不同工作目錄呼叫建置腳本，檢查新 dashboard hash 與 canonical 相同、全部合成 seed 檔案 bytes 保留、來源 seed/canonical 未改、RunId collision 拒絕；`node ./agent_pipeline/verify_dashboard_workspace_selection.js` 覆蓋缺省 topic、先空 topic 後有效 session、有效預設、失效 session 與空場次。上述 verifier、`verify_dashboard_state_merge.js`、`verify_dashboard_pending_confirmation.js`、PowerShell Parser、`git diff --check` 通過。localhost 瀏覽器於 selector edge 修正前確認新 clone 初載自動顯示合成 topic/session、1 項待確認、1 項已確認及逐字稿來源；之後的 edge 修正只改「第一個 topic 沒有 session」時的 fallback，該分支以合成 verifier 驗證。授權提示正確區分 PM `pm_state.json` 與 Worker `session_state.json`。未授予目錄或麥克風權限，未寫正式資料。
- **審查（2026-11-24）**：PM／知識管理 reviewer 核准無效預設的 selector fallback 順序，確認不改狀態語意或建立／寫入資料；獨立 reviewer 審查最新程式及文件後批准，未發現阻擋，並建議比對 seed 原始 dashboard hash，已加入 verifier。
- **狀態（2026-11-24）**：`Done`；實作分支 `codex/issue-031-current-dashboard-test-run` 經 PM／知識管理與獨立實作／資料保留審查後，以 fast-forward 合併至 `master`，功能提交 `3b767bc`。
- **建議負責角色**：專案管理／知識管理者、QA；前端開發者。
- **優先順序／實際負責人**：高／agent 執行中。
- **依賴**：只修改 `test_workspace/` 建置／驗證腳本；瀏覽器只操作可丟棄的合成 run。

### ISSUE-032 防止 junction／symlink 將場次管理路徑導出工作區

- **背景與可重現證據（2026-11-24）**：ISSUE-027 的 `Get-WorkspaceContainedPath` 只檢查詞法路徑前綴。TEMP 合成測試在 `workspace/topics/escape` 建立指向 workspace 外 sibling `outside/` 的 Junction；呼叫 `manage_session.ps1 -Action New-Topic -Topic escape` 成功，並在 `outside/speakers_directory.json` 建立檔案。測試後刪除 junction 與唯一 TEMP run。這是 ISSUE-027 明列未涵蓋的 symlink／junction 邊界。
- **範圍與裁定（2026-11-24，PM／知識管理審查）**：在 `Get-WorkspaceContainedPath` 使用檔案系統解析後位置判斷已存在的路徑前綴；任何 segment 解析後逸出 WorkspaceRoot 的 path 都在讀寫或目錄建立前拒絕。保留普通路徑、WorkspaceRoot 本身作為使用者選定 trust root，以及解析後仍在 WorkspaceRoot 內的連結；對不能可靠解析的 reparse point fail closed。PM／知識管理 reviewer 確認這符合現有資料契約，不改 PM／Worker 狀態語意。OneDrive／Files On-Demand 等雲端 reparse point 的具體 provider 相容性尚未測試；不得宣稱相關工作區已驗收。
- **完成條件**：TEMP 外部 Junction／symlink 對 Worker、New-Topic、New-Session、Archive-Session 皆在資料副作用前拒絕，outside canary bytes 不變；WorkspaceRoot 內連結（若受支援）與一般合法路徑維持可用；既有路徑 segment 驗證與狀態契約 QA 通過；文件說明對無法解析連結的實際邊界。
- **角色分工**：PM／知識管理者核對 WorkspaceRoot 是實體位置界線及 in-root link 相容界線；管線 agent 實作解析後 containment；QA agent 在 TEMP 測試外部／內部 Junction、canary 與所有管理入口；獨立 reviewer 檢查 TOCTOU 限制、失敗副作用與 Windows reparse point 相容性。
- **改動與驗證（2026-11-24）**：`state_contract.psm1` 新增既有檔案系統路徑逐段解析，透過 `FileSystemInfo.ResolveLinkTarget(true)` 將 WorkspaceRoot 本身與各 segment 解析至實際路徑，再做相等／root-prefix containment；link 解析例外或回傳 null 時 fail closed；回傳 canonical 路徑給後續操作。擴充 `./agent_pipeline/verify_workspace_path_segments.ps1` 使用 TEMP，確認外部 Junction 與 symbolic link 對 `Get-WorkspaceContainedPath`、Worker、New-Topic、New-Session、Archive-Session 皆在副作用前拒絕、外部 canary unchanged；in-root Junction／symbolic link 可解析，經內部 Junction 建立合成 topic 仍成功；Junction／symbolic WorkspaceRoot 依其實際 root 位置正常解析。`./agent_pipeline/verify_state_contract.ps1`、PowerShell parser 及 `git diff --check` 通過。`agent_pipeline/AGENT_RUNBOOK.md` 補充 path/reparse containment、雲端 placeholder fail-closed、TOCTOU 限制。未測試 OneDrive／Files On-Demand provider 形態，不能宣稱相容；這是路徑檢查而非 handle-relative open，無法防止檢查與後續操作間的惡意並行目錄替換（TOCTOU）。僅操作 TEMP 合成資料，未操作正式 workspace。
- **獨立審查（2026-11-24）**：PM／知識管理 reviewer 核准以 WorkspaceRoot 實際位置為 trust boundary、保留 root 內 link、不改狀態語意；獨立實作 reviewer 複核 containment、管理入口前置拒絕及 TEMP QA，未發現阻擋，並確認雲端 provider 相容與 TOCTOU 是明列限制。
- **狀態（2026-11-24）**：`Done`；獨立審查完成，實作分支 `codex/issue-032-resolve-workspace-links` 以 fast-forward 合併至 `master`，功能提交 `7d78ec8`。OneDrive／Files On-Demand provider 相容性及並行路徑替換仍未驗證。
- **建議負責角色**：管線／資料工程師、QA；專案管理／知識管理者。
- **優先順序／實際負責人**：高／agent 執行中。
- **依賴**：沿用 ISSUE-027 的路徑段驗證；只能操作 TEMP 合成 root/canary。

### ISSUE-033 防止同一場次重匯入音檔覆寫既有分段

- **背景與可重現證據（2026-11-25）**：看板啟動時 `chunkCounter` 從 0 開始，`toggleRecording()` 每次開始錄音也重設為 0；`handleAudioFileUpload()` 依計數呼叫 `saveChunkToInbox()`，後者使用 `getFileHandle("seg_<序號>.webm", { create: true })`。同一場次第一次匯入後重新載入看板，再匯入不同內容的音檔，會再次寫入 `seg_001.webm` 並覆蓋既有檔案；Worker 以檔名作為 `processed_files.file_name` 及 segment snapshot ID，重複檔名亦會造成處理歷史衝突。PM／知識管理 reviewer 已以 canonical 匯入函式與合成記憶體 inbox 重現兩次均產生 `seg_001.webm`，最後只剩第二份內容；此問題不依賴 ISSUE-019 未決語意。
- **範圍**：只修正前端分段 ID 配置及寫入前防覆蓋；不得改 Worker／PM 狀態分檔契約、音檔處理語意或既有資料。為 inbox、processed、segments、`_conflicts` 與 `session_state.json.processed_files` 中既有 `seg_<數字>` 配置下一個可用正整數 ID；合法非數字 legacy ID（例如 `interview`）不阻擋新格式 ID。相同頁面的異步保存序列化。支援邊界沿用 Runbook 的單一 PM 編輯端假設；多 PM 分頁／程序同時寫 inbox 不在保證內，因 FSA `getFileHandle({create:true})` 不提供原子 create-if-absent。
- **完成條件**：同一場次重開看板後第二次匯入及模擬重新錄音後第一段保存皆使用新 ID；已有 inbox、processed、snapshot、衝突隔離檔或 Worker 記錄中的數字 ID 不重用；同頁並行保存各得不同 ID；碰撞／目錄列舉或狀態讀取失敗時不改寫既有檔案，保留本次 blob 並明確提示已嘗試下載備份、需確認下載結果；本輪切檔計數不受歷史 ID 影響；Worker 可依不同音檔名建立各自 snapshot 與處理記錄；合成驗證僅使用 TEMP workspace，並回歸 `verify_state_contract.ps1`。實際麥克風及目標瀏覽器 File System Access API 寫入另依 ISSUE-002 驗收。
- **角色分工**：PM／知識管理者確認保留音檔及 Worker 歷史不改產品狀態語意；前端 agent 實作安全分配與失敗提示；QA agent 以合成目錄樹重做重複匯入、重錄、並行與碰撞任務；獨立程式 reviewer 檢查競態窗口及既有資料不變。
- **優先順序／實際負責人**：高／agent 執行完成。
- **依賴**：沿用 ISSUE-005 分檔狀態契約及 `agent_pipeline/AGENT_RUNBOOK.md` 的不可覆寫音檔／snapshot 規則；不依賴 ISSUE-019。
- **改動與驗證（2026-11-25）**：`saveChunkToInbox()` 以目前場次的 inbox、processed、segments、`_conflicts` 與 `session_state.json.processed_files` 配置下一個未使用的數字 ID；同頁保存排隊，寫入前重查 inbox 目標，無法解析狀態、列舉目錄或安全配置序號時不寫工作區，改以同一 blob 嘗試下載備份並提示使用者核對下載結果。UI 本輪「已切檔」計數與歷史檔名 ID 分開。`node agent_pipeline/verify_dashboard_audio_segment_ids.js` 覆蓋每種歷史來源、重開後 canonical upload handler、模擬重新錄音時重設 counter、同頁並行保存、讀取／列舉／寫入失敗備份、損壞狀態、無法辨識處理記錄、MAX_SAFE_INTEGER、非數字 legacy ID 與 `seg_000`；`pwsh -NoProfile -File agent_pipeline/verify_audio_segment_worker_ids.ps1` 以兩個不同合成音檔驗證 Worker 建立各自快照、processed 檔與處理記錄。另 `node agent_pipeline/verify_dashboard_state_merge.js`、`pwsh -NoProfile -File agent_pipeline/verify_issue003_synthetic_pipeline.ps1`、`pwsh -NoProfile -File agent_pipeline/verify_state_contract.ps1`、verifier `node --check`、dashboard inline JavaScript syntax check 及 `git diff --check` 通過。所有資料測試只用 TEMP／記憶體合成資料；沒有真實音訊、麥克風、目錄授權或正式場次操作。下載 verifier 只證明觸發下載請求，不證明瀏覽器實際保存檔案。
- **PM／知識管理審查（2026-11-25）**：確認新數字 ID 保留 Worker 歷史、不改狀態語意；非數字 legacy ID 與 `seg_000` 保持可用；工作區寫入失敗使用原 blob 觸發備份下載並要求 PM 確認結果。實際瀏覽器 FSA、錄音及下載落地仍未驗收。
- **獨立程式審查（2026-11-25）**：初審發現並要求修正失敗時原音檔備援、歷史序號與本輪計數混用、legacy ID 不相容及 verifier 覆蓋不足；修正後重新審查通過，並獨立重跑看板分段 verifier 與 Worker 雙 ID verifier。確認零位元組新候選檔會嘗試清理；範圍限定單一看板編輯頁與既有 Worker，不保證多 PM 分頁／程序間的原子建檔。
- **狀態（2026-11-25）**：`Done`；程式、TEMP 合成 QA、Worker 雙 ID 整合驗證、PM／知識管理檢視及獨立程式審查完成。錄音重新啟動僅以 counter 重設模擬；實際麥克風、目標瀏覽器 FSA 寫入及瀏覽器下載保存結果仍依 ISSUE-002 驗收，不宣稱已通過。

### ISSUE-034 拒絕載入或合併識別不符的 PM 狀態側檔

- **背景與可重現證據（2026-11-25）**：乾淨 `master` `d45fd52` 上，canonical `loadPmStateFromWorkspace()` 將 `topic_slug=blue, session_id=today` 的既有 sidecar 套入 `green/today`，畫面資料變成另一場的已確認事項與 `archived` 狀態；相同 topic 不同 session 也能重現。之後呼叫正常 `writeBackPmState()` 會開 writer 並將側檔改寫成當前識別，內容仍含錯場確認事項。Worker `Get-EffectivePmState` 原先直接解析並回傳既有 sidecar，處理開始與發布前都可能將錯場 PM 狀態合併至看板。
- **範圍**：前端讀取及 PM 寫入前，核對 `pm_state.json` 的非空字串 `topic_slug`／`session_id` 與目前目標完全相符；錯位、缺識別或無法解析時拒絕套用及覆寫，若有正確識別的本機快取則顯示其未同步內容，PM 編輯保留於現有雙識別 localStorage key 並提示未同步。Worker 讀取 sidecar 時，核對原始 JSON 欄位型別、大小寫完全相符的欄位名稱及其識別值與配對 `session_state.json` 完全相符；不符即在處理／發布前 fail closed。Worker 對 schema v2 缺 PM sidecar 維持 fail closed；前端 PM writer 可在目錄中尚無 sidecar 時建立目前場次的初始側檔。不得自動搬移、修復、刪除或遷移錯配側檔；保留舊場次無 sidecar 時的唯讀 legacy fallback。舊場次首次透過明確 Archive-Session 操作寫入 PM 側檔時，使用已驗證的 Worker 場次識別。
- **完成條件**：涵蓋同 ID 不同 topic、同 topic 不同 ID、缺少識別、數字／陣列型識別、欄位大小寫不符、非物件／損壞 JSON；前端不將錯場資料或 revision 套用，寫入前再驗證、原件 bytes 不變並只更新正確 localStorage key；錯配磁碟檔與正確本機快取並存時重載本機資料並持續顯示未同步提示；Worker 在修改 inbox、session state、dashboard 發布或 segment snapshot 前拒絕 mismatch，全部 canary bytes 不變；正確配對 sidecar、legacy 無 sidecar fallback／封存後重讀、新格式 Worker 缺 sidecar 行為維持；PM session 切換後排隊寫入仍限於呼叫時捕捉的 session；驗證只使用 TEMP／記憶體合成資料。
- **角色分工**：PM／知識管理者界定以現有 topic/session 資料契約 fail closed、不得自動修復；前端 agent 驗證載入及 writer 時序；管線 agent 驗證 Worker 使用相同識別；QA 以雙方向錯配與 canary 資料檢查零副作用；獨立 reviewer 複核資料保留邊界。
- **依賴**：沿用 ISSUE-005 已核准的 `session_state.json`／`pm_state.json` 分檔契約及 Runbook；不依賴 ISSUE-019，也不變更狀態語意。
- **改動與驗證（2026-11-25）**：`dashboard.html` 對 workspace 讀取拒絕身份不符、缺識別、非物件或損壞 PM 側檔；若本場正確 scoped localStorage 存在，重載後保留該未同步資料及提示。寫入佇列執行時再次驗證既有側檔，錯配時不開 writer，原 bytes 不變，修正只保存在本場 localStorage。授權目錄 handler 先設定直寫狀態，再載入 PM 側檔，使 mismatch 提示不被覆蓋。`state_contract.psm1` 先檢查原始 JSON 欄位大小寫及識別值均為非空字串，再對 session/topic 用 `StringComparison.Ordinal` 精確核對；拒絕前不變更檔案。legacy fallback 保持唯讀；`manage_session.ps1` 明確封存前先以原始型別及 ordinal 核對 Worker identity 與命令目標，再建立含 identity 的新側檔。`verify_dashboard_pm_state_identity.js`、`verify_pm_state_identity.ps1` 通過，涵蓋同 ID 異 topic、異 session、數字與陣列識別、欄名大小寫、Unicode 組合字元差異、local fallback 重載、queued writer、legacy Archive 後回讀及缺識別拒絕不落盤。既有 `verify_dashboard_pm_write_order.js`、`verify_dashboard_pending_confirmation.js`、`verify_dashboard_state_merge.js`、`verify_state_contract.ps1`、`verify_issue003_synthetic_pipeline.ps1`、`verify_session_carry_over_after_partials.ps1` 均通過；PowerShell parser、inline JavaScript syntax 與 `git diff --check` 通過。全部腳本驗證僅使用 TEMP／記憶體合成資料，Worker canary 未改變。
- **瀏覽器黑箱重測（2026-11-25）**：目前 CUA 瀏覽器可載入隔離合成看板；本次實際目錄選擇呼叫返回 `Failed to execute 'showDirectoryPicker' on 'Window': File picker already active`，未完成目錄授權、PM 側檔寫入或重載驗收。清理後合成副本與本機伺服器均已停止。此為目前內嵌瀏覽器 File System Access 選擇器限制的實測紀錄，不將 FSA 或 US-002 驗收標示通過。
- **PM／知識管理審查（2026-11-25）**：確認以既有 topic/session 契約拒絕錯配、不遷移原檔及只保留 scoped local fallback 不變更狀態語意；指出切換場次期間舊模型仍可操作是獨立高優先資料完整性風險，另列 ISSUE-035。
- **獨立程式審查（2026-11-25）**：初審找出並要求修正 PowerShell 原始型別／Unicode 序列比對、legacy Archive 缺失識別及授權 handler 同步提示覆蓋；修正後複審接受，獨立重跑前後端 identity verifier。確認錯配拒絕不污染狀態／發布／inbox，legacy Archive 寫入後可由 Worker 回讀。目標瀏覽器 FSA 實際授權仍未驗收。
- **狀態（2026-11-25）**：`Done`；工程修正、TEMP 合成 QA 及獨立審查完成。FSA 目錄授權／寫入／重載黑箱驗收仍依 ISSUE-002 待完成，不能視為 MVP 或 User Story 通過。

### ISSUE-035 防止切換場次載入期間操作舊場資料

- **背景與可重現風險（2026-11-25）**：專案管理與獨立程式審查指出，`switchTopic()`／`switchSession()` 先更新目前 topic/session ID，非同步載入 `dashboard_data.js` 完成前，舊 `currentSessionData` 與其卡片仍可操作。此間確認舊場待辦會呼叫 `writeBackPmState()`，以新場次識別將舊場資料寫入新場 sidecar；sidecar 雙識別正確仍無法偵測來源模型錯置。此為審查定位之可重現控制流程，尚未執行目標瀏覽器重測。
- **範圍**：切換／重新載入場次時立即使舊模型不可操作，停用封存與匯出，直到最新載入完成且 payload 身分與選定場次相符；過時或亂序回呼不得 render、套用 PM sidecar 或重新啟用舊資料。背景輪詢不重啟未完成載入，且相同 Worker 版本不鎖定或重繪看板。載入失敗及空主題維持安全空狀態；PM 寫入、講者目錄寫入、封存索引更新與匯出前核對並捕捉模型來源身分及目標場次。承接建立場次須快照來源待辦、講者與來源 ID；無可用來源且未要求承接時可建立真正空場。已開始的合法 PM 寫入維持呼叫時捕捉的原快照與原目標。錄音期間切場的音檔歸屬另列 ISSUE-037，不在本 Issue 宣稱安全。
- **完成條件**：合成驗收 A→B 延遲載入期間確認／匯出被阻擋、B→A 亂序回呼、同 ID 重載時舊 sidecar 延遲回覆、慢速 sidecar、背景輪詢、載入失敗、空主題、建立場次承接來源延遲、封存 A 時切到 B、講者更新 A 時切到 B，以及完整載入後 B 的正常操作；驗證 PM sidecar、講者目錄與 workspace index 無跨場污染。由 PM／知識管理 reviewer 裁定範圍，前端 agent 實作、QA 覆蓋非同步次序、獨立程式 reviewer 複核失敗封閉與副作用邊界。此項沿用已確認的場次識別規則，不需改狀態語意或等待 ISSUE-019。
- **角色分工**：PM／知識管理確認沿用既有場次歸屬語意，前端 agent 維護載入 generation 與模型目標識別，QA 以延遲／亂序合成回呼驗證，獨立 reviewer 檢查所有可造成跨場副作用的出口。
- **改動與合成驗證（2026-11-25）**：場次切換與載入期間立即鎖住舊模型，並在 payload 身分、選定場次與工作區索引一致後才解除；過時 script、亂序載入、PM sidecar 回應與延遲 inbox handle 不得套用到新模型。背景輪詢不重複啟動或取消未完成載入；只有 Worker／PM 發布版本變更時才進入完整重載，錄音期間仍可停止。PM 寫入、講者更新、封存／索引更新、待辦承接及摘要匯出都捕捉目標與來源模型身分。`node agent_pipeline/verify_dashboard_session_switch_identity.js`、`verify_dashboard_state_merge.js`、`verify_dashboard_pending_confirmation.js`、`verify_dashboard_pm_state_identity.js`、`verify_dashboard_pm_write_order.js`、`verify_dashboard_source_navigation.js`、`verify_dashboard_summary_export.js`、`verify_dashboard_workspace_selection.js` 通過；相關 verifier `node --check` 及 `git diff --check` 通過。驗證使用合成 harness；靜態檢查涵蓋封存／承接／講者目標捕捉，未宣稱實際瀏覽器或 File System Access API 驗收。
- **獨立程式審查（2026-11-25）**：非執行者檢視本 Issue 差異與合成驗證，未發現阻擋缺陷；確認 archive/index 副作用案例中的一項是靜態檢查，不是執行時瀏覽器證據。
- **狀態（2026-11-25）**：`Done`；程式、合成 QA 及獨立審查完成。實際瀏覽器操作與 File System Access API 驗收仍依 ISSUE-002 記錄，不視為本 Issue 的通過證據。

- **後續驗收補記（2026-11-25）**：快速重載時以 document.currentScript request ID 綁定 dashboard_data.js payload；背景 probe 同一代次限制一個進行中請求，分開追蹤原始發布 metadata 與 PM overlay，避免較新側檔被舊發布快照反覆觸發重載。補測較新 PM overlay 後連續三次舊發布快照仍保持 ready，以及慢側檔跨多個 interval tick 後完成套用。錄音期間同場更新持續輪詢，載入遮罩外顯示停止錄音按鈕。
- **補充驗證證據（2026-11-25）**：node agent_pipeline/verify_dashboard_session_switch_identity.js、node agent_pipeline/verify_dashboard_pm_state_identity.js、node agent_pipeline/verify_dashboard_pm_write_order.js、node agent_pipeline/verify_dashboard_pending_confirmation.js、node agent_pipeline/verify_dashboard_state_merge.js、node agent_pipeline/verify_dashboard_audio_segment_ids.js、pwsh -NoProfile -File agent_pipeline/verify_pm_state_identity.ps1、pwsh -NoProfile -File agent_pipeline/verify_state_contract.ps1、pwsh -NoProfile -File agent_pipeline/verify_issue003_synthetic_pipeline.ps1、pwsh -NoProfile -File agent_pipeline/verify_session_carry_over_after_partials.ps1、node --check agent_pipeline/verify_dashboard_session_switch_identity.js 及 git diff --check 均通過。新 deferred harness 另執行封存 A 後切 B、等待授權期間承接 A、講者 PM 寫入啟動時序。
- **瀏覽器補充（2026-11-25）**：新環境能控制 IAB，但既有 8792 分頁服務的是舊合成 clone，未含本分支修改。改以隔離 test_workspace clone 在 localhost:8793 載入目前分支；合成卡片、逐字稿與工作台可見。瀏覽器實測發現 hidden 按鈕仍受 .btn display 規則顯示，修正 .btn[hidden] 後重載確認閒置時停止錄音按鈕消失。未授權目錄或麥克風，FSA 寫入／重載、錄音操作與黑箱任務仍待 ISSUE-002／004。
- **獨立審查補記（2026-11-25）**：獨立程式 reviewer 接受目前修正並重跑 16 組專用驗證；PM／知識管理 reviewer 確認發布 metadata 與 PM overlay 分離後可保留較新狀態，不改既有狀態語意。

### ISSUE-036 追蹤多時點條件的滿足證據

- **背景（2026-11-25）**：US-001.3 的舊 `resolveConditionalCommitment()` 以單段 PM 說明解除條件閘門，無法追蹤多個必要條件在不同時間滿足、未滿足或後來失效。
- **專案負責人決策（2026-11-25）**：PM 將條件承諾拆成多個明確必要條件；每條由 PM 個別確認狀態、時間與可回查證據。任何待確認、未滿足或後續失效狀態都保持／重新鎖定條件閘門。AI 或逐字稿不得推定條件已滿足；舊 `conditional_resolution` 只是歷史文字，不是新契約下的條件證據。所有條件都具 PM 確認的「滿足」狀態及證據後，才解除條件閘門；負責人及期限仍是獨立的確認門檻。
- **資料契約**：條件清單 `conditions[]`、各條狀態／證據／更新者與歷程，以及 `condition_gate_status`／`condition_gate_history` 均保存在 PM-owned `pending_items`／`confirmed_items` 內，沿用 `pm_state.json` 寫入路徑；不新增 Worker 寫入欄位。每條條件保留唯一 ID、條件文字、來源定位、狀態、證據定位／說明、PM 身分、時間和完整事件歷程。條件文字修正會重設為待確認；沒有證據定位或證據說明時不接受狀態更新。已確認事項若後續條件失效，撤回正式確認、移回待確認清單並保留先前確認 ID／時間及閘門歷程。
- **實作**：條件式待確認事項新增逐條拆列、修正、狀態及證據更新操作；狀態包括待確認、滿足、未滿足、後續失效。閘門僅在所有條件最新 PM 狀態事件皆為有證據的滿足時打開；未滿足或失效會重新鎖定。已確認但沒有新格式逐條滿足證據的舊條件項目會保留原確認 ID／時間、退回待確認清單並從正式確認摘要移除。摘要列出條件、證據與 PM 歷程。單段舊式說明保留唯讀顯示但不解除閘門。
- **合成驗證（2026-11-25）**：`node agent_pipeline/verify_dashboard_conditional_evidence.js` 覆蓋缺證據、部分滿足、未滿足、條件修正、全部滿足、負責人／期限門檻、確認後條件失效並退回待確認、legacy 確認退回待確認而不信任舊單段說明，以及保存／重新載入歷程；`node agent_pipeline/verify_dashboard_pending_confirmation.js` 回歸確認條件逐條滿足後才可確認並保留 sidecar 資料。未使用真實會議資料或錄音。
- **驗收限制**：尚未在目標瀏覽器實際操作逐條條件、FSA sidecar 寫入／重新載入或閱讀者摘要；腳本證據不代表瀏覽器／使用者驗收，也不表示外部證據本身真實有效。
- **獨立程式 reviewer（2026-11-25）**：複核條件閘門、舊確認 fail-closed、狀態／證據歷程顯示及合成測試，未發現阻擋問題。
- **優先順序／狀態**：高／`Done`；程式、合成 QA 與獨立審查完成。目標瀏覽器逐條操作、FSA 持久性及閱讀者摘要仍依 ISSUE-002／004／005 驗收，不代表 MVP 完成。
- **依賴**：ISSUE-008 US-001.3、ISSUE-016；狀態仍與負責人／期限閘門並行。

### ISSUE-037 確認錄音跨場切換時的音檔歸屬

- **背景與可重現風險（2026-11-25）**：PM／知識管理及獨立 reviewer 指出，A 場開始錄音後若切換至 B，MediaRecorder 的 `onstop` 才呼叫 `saveChunkToInbox()`；該函式於呼叫時讀取當前 topic/session，可能把 A 場音訊切段存到 B 的 inbox。尚未以目標瀏覽器實際重現，屬可由程式時序定位的資料歸屬風險。
- **PM 決策**：錄音開始時固定捕捉 topic、session 與 WorkspaceRoot；自動切檔、手動切檔、延遲 `onstop`、最後分段及重試一律寫入此目標。使用者可切換看板場次，但錄音狀態持續顯示原始歸屬。停止後直到最後分段與其他保存工作完成前不可開始另一場錄音；保存失敗時保留原始 blob 與目標，顯示失敗並提供同目標重試。不得因目前選取場次變更而重新指派。
- **完成條件**：錄音全生命週期每段均使用開始時的明確目標；A→B 切場後 owner 標示仍為 A；停止與已停用 recorder 的延遲 `onstop` 競態、最後寫入延遲及失敗重試皆不得清除目標或允許新錄音；以合成 deferred harness 驗證 bytes 僅保存至 A、保存完成後才允許 B 開始。實際麥克風及目標瀏覽器操作另行記錄，不由合成驗證替代。
- **實作與合成驗證（2026-11-25）**：錄音開始時保存 `{topicSlug, sessionId, rootHandle}`，每個 recorder closure 捕捉該目標並顯式傳給 `saveChunkToInbox()`。owner 狀態在切換場次時仍顯示；`recordingStopEventPending` 覆蓋 `MediaRecorder.stop()` 已令 state 為 inactive、`onstop` 尚未執行的間隙。最終保存 pending／失敗時停用新錄音；失敗保留原 blob 和目標並提供重試，只有成功後才釋放目標。`node agent_pipeline/verify_dashboard_recording_session_binding.js` 驗證 A→B 後 delayed onstop 與 delayed write 皆只呼叫 A 目標、停止間隙阻擋第二次開始、失敗重試仍寫 A、成功後 B 才可開始。`node --check agent_pipeline/verify_dashboard_recording_session_binding.js`、dashboard inline JavaScript syntax check 及 `git diff --check` 通過。均為合成測試，未操作麥克風或錄音檔。
- **獨立程式 reviewer（2026-11-25）**：複核錄音目標捕捉、延遲停止／保存／重試及第二次錄音閘門；未發現阻擋問題。ISSUE-038 上傳分段路徑無改動。
- **狀態／驗收界線（2026-11-25）**：`Done`；程式、合成 QA 及獨立審查完成。實際麥克風權限、切場中 UI、File System Access API 持久寫入仍待目標瀏覽器驗收（ISSUE-002）；不能以本 verifier 宣稱瀏覽器錄音通過。

### ISSUE-038 將完整 M4A 匯入實際切成可追溯 WebM 分段

- **背景與證據（2026-11-25）**：`錄音測試檔/` 內有兩個完整 M4A。看板上傳路徑原先整份保存每個檔案並以 `.webm` 副檔名命名，沒有真實分段；Worker 原已接受 M4A，但 Runbook 格式清單漏列該格式。
- **資料界線與授權（2026-11-25）**：專案負責人指定兩個完整錄音作為測試目標；原檔保持唯讀，分段與結果預定寫入專用隔離場次，不放入合成 `test_workspace/`。未授權音檔外傳或任何費用；本 Issue 僅實作本機切分與 metadata 管線，未使用模型或讀取／處理原始錄音。
- **實作**：看板以瀏覽器音訊播放與 `captureStream()`／MediaRecorder 逐段產生獨立 60 秒 WebM，末段保留實際長度；算出來源檔 SHA-256，為每段寫入 `.source.json` sidecar（來源檔名／雜湊、全域起訖毫秒、分段 ID）。每次保存捕捉開始時的 topic/session/root，失敗時不下載無來源資訊的替代檔並清除不完整段與 sidecar。Worker 驗證 sidecar 欄位、ID、雜湊格式及起訖，將 `source_audio` 寫入不可變 snapshot 與 `processed_files`，並在復原／衝突隔離／歸檔時保留或配對移動 sidecar。Runbook 和 prompt 明定原錄音相對時間、分段區間及講者 ID 契約；未實作真實 agent adapter 或 transcript timestamp 範圍驗證，留待 ISSUE-012。
- **合成驗證（2026-11-25）**：`node agent_pipeline/verify_dashboard_audio_file_chunking.js` 通過 135 秒合成輸入、60/60/15 秒連續區間、唯一段 ID、來源雜湊、unsupported codec/capture/hash、捕捉場次及寫入失敗 fail-closed。`pwsh -NoProfile -File agent_pipeline/verify_audio_source_manifest.ps1` 通過 Worker metadata 核對、snapshot／狀態追溯、sidecar 配對歸檔／重建發布及錯誤 metadata 零副作用。`node agent_pipeline/verify_dashboard_audio_segment_ids.js`、`verify_dashboard_state_merge.js`、`pwsh -NoProfile -File agent_pipeline/verify_audio_segment_worker_ids.ps1`、`verify_state_contract.ps1`、`verify_issue003_synthetic_pipeline.ps1` 通過；Node syntax、PowerShell AST parse、`git diff --check` 通過。全數只用合成資料；byte fixtures 不證明 WebM 解碼或 STT 能力。
- **瀏覽器檢視（2026-11-25）**：在獨立 `_mvp_audio_validation_workspace/` 建立場次 `mvp-recording-validation/m4a-full-recordings-20261125`（不在 `test_workspace/`），以本機 HTTP 在 IAB 載入目前看板；實際畫面顯示該場次、60 秒切分控制、逐字稿及待確認空狀態。按下目錄授權後可見授權提示，但啟動 `showDirectoryPicker` 回報 `File picker already active`；未完成目錄授權，也未用看板上傳音檔。此為實際瀏覽器頁面顯示及授權失敗證據，不是已回填內容的黑箱驗收。Chrome／Edge browser provider 仍不可用。原檔 SHA-256 基準為 `001.m4a` = `E0DA9DB81B8D5C7882733DDB3E10EBAB5D282E8FFD2E34534C4A300D4B55F2B1`、`002.m4a` = `9F1AC22D14480AFCE3A94FAB91222653B64669F0DD7634E94E9808D3F0680430`；來源處理前後仍相符。
- **隔離場次首段測試（2026-11-25）**：依 PM 指示只讀取 `001.m4a`，在上述專用場次臨時安裝 Python 3.9 相容的 `imageio-ffmpeg==0.6.0`，未將任何音訊傳出本機。生成 `audio/inbox/seg_001.webm` 及配對 `.source.json`，原始來源區間 `0–60000 ms`、全檔時長 `6182570 ms`、來源 SHA-256 與既有基準相同；WebM 可由本機 FFmpeg 解碼，輸出編碼時長回報 `60010 ms`（Opus 編碼延遲／padding），來源 manifest 仍只涵蓋 60000 ms。分段 SHA-256 為 `907AA531532A643630735F6A283F1F076A8CF06559456D2159BB7ACBDA9E4E77`。Worker 在未設定真實分析 adapter 時依預期 fail closed；原段和 sidecar 留在 inbox，`session_state.json` 版本與 `processed_files` 未變、沒有建立 segment snapshot 或成功發布。因此此輪只驗證了本機切片及「無分析結果不得歸檔」，**尚未驗證成功歸檔或真實音訊辨識**；後續需由支援音訊理解的 session 提供經來源核對的 Agent 結果，再透過 Worker 發布／歸檔。
- **兩個完整錄音本機分段（2026-11-25）**：在同一隔離場次沿用臨時 `imageio-ffmpeg==0.6.0`／FFmpeg，唯讀處理兩個指定來源。`001.m4a`（6,182,570 ms）生成 `seg_001`–`seg_104` 共 104 段；`002.m4a`（5,949,000 ms）生成 `seg_105`–`seg_204` 共 100 段。204 段均為獨立可解碼 WebM 並有配對 `.source.json`；QA 核對 ID 連續唯一、每來源區間從 0 起連續無缺口／重疊、每段不超過 60,000 ms、末段分別止於來源時長。原檔前後 SHA-256 維持 `001.m4a` = `E0DA9DB81B8D5C7882733DDB3E10EBAB5D282E8FFD2E34534C4A300D4B55F2B1`、`002.m4a` = `9F1AC22D14480AFCE3A94FAB91222653B64669F0DD7634E94E9808D3F0680430`。沒有音訊外傳或模型呼叫。含 `seg_001.webm` 與 sidecar 的 inbox 目前有 204 段／408 檔，Worker state `version=1`、`processed_files=[]`、snapshot 為 0；對全 inbox 執行未設定 adapter 的 Worker 後，以 exit code 1 fail closed，204 段全部留在 inbox，狀態檔 hash 不變。這驗證了全量本機切分及無分析結果時的保留行為，尚未驗證成功分析或歸檔。
- **獨立數據 QA（2026-11-25）**：QA agent 唯讀複核 204 個 WebM 與 sidecar 配對、ID 連續唯一、兩個來源區間連續且不超過 60 秒、原檔 SHA-256 與基準相符；未重跑解碼、Worker 或黑箱驗收。
- **獨立程式審查（2026-11-25）**：reviewer 檢視 splitter／Worker manifest plumbing，重跑兩個新 verifier，未發現程式阻擋；要求釐清 prompt 時間、來源引用及避免推測姓名／期限，修訂後再次審查沒有剩餘阻擋。Browser codec/autoplay、100 MB 記憶體需求與 FSA 尚未驗收。
- **狀態（2026-11-25）**：`Review`；實作、合成 QA、兩個完整原檔的隔離本機分段及 Worker 無 adapter fail-closed 檢查完成。IAB 可實際載入看板，但目錄授權因 `File picker already active` 失敗，尚未用看板選取完整錄音，也未驗收 FSA 寫入。204 段仍待有來源依據的 agent 分析；第一段若結果經 Worker 驗證才會產生 snapshot、發布及歸檔。尚無成功歸檔、真實語意分析或回填內容黑箱檢查證據；未經明確指定分析目的地／服務及資料處理核准前，不會傳送音訊。
- **分支**：`codex/issue-038-audio-file-chunking`。

### ISSUE-039 PM 修正待確認事項分類並明確升格風險

- **背景**：US-001.4 要求 PM 可改分類；既有待確認資料契約沒有分類操作。PM／專案負責人於 2026-11-25 決議分類為「決議、行動、風險候選」。
- **決策與範圍（2026-11-25）**：分類由 PM 明確設定於待確認事項。風險候選仍是待確認事項，只有經 PM 另行輸入確認理由與身分後才建立正式風險；不因 AI 建議或選擇分類自動升格。正式風險依 ISSUE-019 保留來源、建立歷程與 `pm_audit_history`。升格時正式風險以 `source_pending_id` 關聯原待確認事項，由 PM 側欄位解除該待確認項目，不改寫 Worker 的 `session_state.json`。不遷移舊項目，也不以一般待確認分類繞過確認、owner/due、條件閘門。
- **完成條件**：PM 可設定並持久保存三種分類；分類變更保存操作者／時間／前後值及稽核事件；risk_candidate 不會自動成為正式風險；只有獨立 PM 確認操作建立正式風險並保留來源與理由，原 Worker 待辦不再重現；既有決議確認門檻與條件閘門不因分類變更而解除；PM sidecar 合併及重新載入保留狀態；合成驗證使用 `test_workspace/`，另由獨立 reviewer 檢視。實際目標瀏覽器與 File System Access API 持久化依 ISSUE-002／004 驗收。
- **資料契約**：分類與 `pm_category_history[]` 位於 PM-owned `pending_items[]`；正式風險仍在 PM-owned `formal_risks[]`，增加 `source_pending_id`／標題關聯。Worker merge 遇到 PM formal risk 的 `source_pending_id` 時不發布相同 Worker pending item；Worker 不寫 PM 分類或正式風險。
- **實作與驗證（2026-11-25）**：待確認卡可設定三種 PM 分類，分類與 `pm_category_history[]` 隨 `pm_state.json` snapshot 保存並回套；分類變更要求 PM 身分、保留前後分類／時間並寫入 `pm_audit_history`。risk_candidate 卡片提供獨立正式升格操作，需 PM 輸入風險內容、理由與身分；建立的 `formal_risks[]` 帶 `source_pending_id`、來源時間／講者／片段／引文與建立歷程，原 pending 不再發布。前端與 `state_contract.psm1` 合併均依此來源 ID 隱藏 Worker pending。`node agent_pipeline/verify_dashboard_pending_category.js` 通過分類保存／重載、無自動升格、owner／due／條件 gate 保持、明確升格及來源稽核；`pwsh -NoProfile -File agent_pipeline/verify_state_contract.ps1` 通過 PM 分類合併、正式風險來源 pending 解除與既有狀態回歸；`node agent_pipeline/verify_dashboard_risk_escalation.js`、`node agent_pipeline/verify_dashboard_pending_confirmation.js`、Node syntax 與 `git diff --check` 通過。所有驗證只用合成資料。
- **獨立程式審查（2026-11-25）**：獨立 reviewer 複核分類 sidecar 持久契約、正式風險來源連結、pending 解除合併及新增合成驗證，核准且沒有阻擋項目。
- **驗收限制**：分類及風險升格的真實瀏覽器操作與 FSA 側檔持久化／重載尚未執行；仍依 ISSUE-002／004／005 由目標瀏覽器驗收，合成腳本不代表使用者黑箱驗收。舊資料沒有自動分類或遷移。
- **重新開啟證據（2026-11-25）**：主執行環境 IAB 載入本機合成測試副本後，點擊待確認卡「修改分類」沒有出現可見操作；瀏覽器 console 記錄 `prompt() is not supported`，定位為原生 prompt 對話框依賴，阻止該 IAB 完成分類黑箱任務。此觀察不代表所有目標瀏覽器都不支援 prompt，也不證明分類資料契約有誤。
- **重新開啟範圍與實作（2026-11-25）**：將分類編輯改為頁內可存取對話框，提供決議／行動／風險候選選單及必填 PM 身分；取消原生 prompt 依賴，分類與稽核仍走既有 PM 狀態保存流程。對話框開啟時將背景設為 inert、限制 Tab 焦點循環並支援 Escape；擷取開啟時場次身分，若 topic/session/model 已切換則拒絕提交、關閉對話框且不讓同 ID 的新場次待辦被修改；只在觸發按鈕仍連接文件時還原焦點。`verify_dashboard_pending_category.js` 覆蓋對話框存在、三分類選項、缺少 PM 身分、保存／取消／Escape、焦點循環、背景 inert 恢復、切場同 ID fail closed、分類稽核／sidecar 重載以及不自動升格／不解除條件與缺值閘門。驗證僅使用合成資料。
- **合成瀏覽器操作（2026-11-25，主執行環境 IAB）**：在獨立合成副本 `pm-category-modal-20261125` 關閉 setup reminder 後，操作「修改分類」可見頁內對話框及三種分類、PM 識別欄位；選擇「風險候選」、輸入「合成 PM 測試」並保存後，卡片顯示分類與「未分類 → 風險候選」PM／時間歷程，仍為 1 項待確認，條件閘門仍鎖定，並顯示獨立「PM 確認為正式風險」操作（未點擊）。頁面提示 PM 修正僅保存於此瀏覽器、尚未同步 Worker；未授權目錄，未驗證 FSA 寫入／重新載入。
- **本輪驗收限制**：實作 agent 自身沒有 IAB，故由主執行環境補做上述合成瀏覽器操作。第一次 IAB 觀察只驗證修正前原生 `prompt()` 失敗；合成瀏覽器互動不等於獨立 PM 使用者測試或 FSA 持久化。
- **狀態（2026-11-25）**：`Done`；舊實作提交 `6d14caf` 已合併；本 follow-up 通過獨立程式 reviewer、主執行環境 IAB 合成分類操作及合成 QA。實際 FSA 寫入／重載及獨立 PM 使用者任務仍由 ISSUE-002／004／005 追蹤；本 Issue 完成不代表 User Story 或 MVP 的瀏覽器驗收完成。
- **分支**：原始實作 `codex/issue-039-pm-category-edit`；本次 follow-up `codex/issue-039-category-modal`。

### ISSUE-040 匯入另一個 Agent session 的分析結果

- **背景與範圍（2026-11-25）**：ISSUE-038 已在專用隔離場次生成 `seg_001.webm` 與來源 sidecar，但 Worker 沒有可使用的 Agent 分析結果匯入介面。此 Issue 增加 `-AgentResultDirectory`，讓另一個 session 產生的 JSON 結果經 Worker 驗證後發布與歸檔；不呼叫模型、不讀取或傳送真實音檔，也不代表模型辨識準確度已驗收。
- **資料契約與安全界線**：結果檔名為 `<segment_id>.json`，必須聲明 `schema_version: 1`、`adapter: "agent-session-result"`、segment ID、分段音檔 SHA-256、與 Worker 已驗證 sidecar 完全相符的 `source_audio`、逐字稿、階段摘要及待確認候選。逐字稿提供分段內 `start_ms`／`end_ms`，範圍不得超出來源區間，`time` 必須等於來源全域起始時間；speaker 僅使用通用 speaker ID。候選只接受 `PENDING`，且來源 transcript ID、時間、speaker ID 與原文引句必須可回查。Mock 與 Agent-result adapter 互斥。驗證失敗時保留 inbox，且不寫 snapshot／Worker state／歸檔；成功 snapshot 明確標記 `analysis_source: "agent_session_result"`。Worker 仍是 `session_state.json` 唯一寫入者，不寫 `pm_state.json`，不自動確認候選。
- **合成驗證（2026-11-25）**：`pwsh -NoProfile -File agent_pipeline/verify_agent_result_handoff.ps1` 使用 TEMP 合成音訊 bytes 與 JSON，驗證成功匯入、來源綁定、逐字稿與 PENDING 顯示、發布、音檔／sidecar 配對歸檔及中斷恢復；錯誤 SHA、segment ID、adapter/schema、時間範圍、來源引句、無 adapter 與同時啟用兩種 adapter 均 fail closed。`verify_audio_source_manifest.ps1`、`verify_state_contract.ps1`、`verify_issue003_synthetic_pipeline.ps1` 及 PowerShell parser 通過。未使用任何真實會議內容或音檔；瀏覽器與模型驗證未執行。
- **限制與後續交接**：另一個 session 必須先取得音檔處理路徑／費用核准，再自行產生符合契約的 JSON 放入隔離場次 `analysis_handoff/`；結果完成後才可在指定場次以 `-AgentResultDirectory` 執行 Worker。此 Issue 的合成測試不能取代真實結果驗證或目標瀏覽器黑箱驗收。
- **獨立程式審查（2026-11-25）**：複核來源綁定、hash／sidecar 完全配對、逐字稿時間區間與絕對時間映射、speaker／action 引文、Worker 唯一寫入權、中斷恢復及錯誤輸出零副作用，核准且無阻擋項目；另確認非字串摘要 bullet 被拒絕。
- **狀態（2026-11-25）**：`Done`；提交 `ab807c9`、`f04bdf3` 已快轉合併至 `master`。此 handoff 能力不代表 ISSUE-038 的真實錄音分析／成功歸檔、瀏覽器驗收或 MVP 已完成。
- **分支**：`codex/issue-040-agent-result-handoff`。

### ISSUE-041 逐段匯入分析結果並發布已完成分段

- **背景與證據（2026-11-25）**：ISSUE-038 的隔離場次已放入兩個完整錄音的 204 個分段；另一個分析 session 預計先回傳 `seg_001.json`。目前 Worker 逐段處理並原子提交成功段，但遇到後續缺少或格式錯誤的 Agent result 時會直接 throw，跳過迴圈後的 `Publish-DashboardData`。因此前段即使已成功建立 snapshot、更新 Worker state 並歸檔，使用者仍無法立即在看板驗收；直到所有更前面的段落都有結果才可發布。
- **範圍與失敗封閉**：只調整 `-AgentResultDirectory` 的逐段交接流程。單段缺少或無效的 Agent JSON 時，保留該段音檔／sidecar 於 inbox、不建立 snapshot、不更新 `processed_files`、不歸檔，記錄該段為 deferred，然後繼續檢查其餘段落。Worker 仍須在本輪結尾發布所有已驗證成功的 snapshot 與最新 PM 狀態，並明確回報本輪為部分完成及尚待處理段數；不能印出「全部分析完成」。已成功段維持 snapshot → Worker state → 配對歸檔的原子順序。狀態、snapshot、發布或檔案移動等提交失敗仍應中止，不得當成可略過的 Agent result 錯誤。Mock adapter 與未指定 adapter 的既有 fail-closed 行為不變。
- **完成條件**：使用 `test_workspace/` 合成兩段音訊及 adapter 結果，驗證 `seg_001.json` 有效、`seg_002.json` 缺少時，Worker 成功處理／歸檔 `seg_001`、保留 `seg_002`、發布含 `seg_001` 逐字稿與待確認候選的 dashboard，並明確報告部分完成；之後補上 `seg_002.json` 重跑，無重複處理且 dashboard 同時有兩段。另驗證錯誤雜湊／schema 的一段不被標為完成、不阻擋其他有效段發布，提交階段 I/O 錯誤仍 fail closed。原始真實音訊不複製入合成測試區。
- **驗收界線**：合成測試只證明逐段復原、Worker 狀態隔離及部分發布，不證明真實轉錄品質或瀏覽器顯示；ISSUE-038 真實 `seg_001` 分析結果交接後，仍須由黑箱測試員實際確認逐字稿、候選及來源回查。
- **實作（2026-11-25）**：Agent-result adapter 將缺檔、JSON parse／schema 錯誤、內容契約錯誤分類為 `System.IO.InvalidDataException`；result JSON 讀取、音檔 hash 等檔案 I/O 不包在可復原驗證 catch 內。Worker 只 catch 此型別並將單段記錄為 deferred、保留 inbox，再繼續後續有效分段；本輪結尾仍發布所有已驗證成功的 snapshot 與最新 PM 狀態，輸出明確標記「部分完成」與待處理段數。I/O、狀態／snapshot／歸檔提交及發布錯誤仍會中止。Mock adapter 與完全未設定 adapter 的既有 fail-closed 行為不變。
- **合成驗證（2026-11-25）**：`pwsh -NoProfile -File agent_pipeline/verify_agent_result_incremental_publish.ps1` 通過：seg_001 有效而 seg_002 缺結果時前者發布／歸檔、後者留在 inbox；補入 seg_002 後重跑兩段均出現在 dashboard，無重複處理／pending；seg_001 錯誤音檔雜湊不提交或歸檔，seg_002 仍可發布；將有效結果 JSON 以 `FileShare.None` 開啟時 Worker 中止，沒有部分成功訊息，state／dashboard／inbox／snapshot／processed 均不變；無 adapter 模式維持 fail closed。`pwsh -NoProfile -File agent_pipeline/verify_agent_result_handoff.ps1`、`verify_audio_source_manifest.ps1`、`verify_state_contract.ps1`、`verify_issue003_synthetic_pipeline.ps1` 通過；Worker／兩個 verifier 的 PowerShell AST parse 與 `git diff --check` 通過。使用 `test_workspace/runs/` 自清理合成 bytes／JSON，未操作真實音訊或瀏覽器。
- **獨立程式 reviewer（2026-11-25）**：首輪指出通用 catch 會吞掉 JSON 檔案 I/O 錯誤；修正後複核例外分類與 `FileShare.None` 故障案例，重跑 incremental／handoff verifiers，通過且無剩餘阻擋。
- **狀態（2026-11-25）**：`Done`；實作、合成 QA 及獨立程式審查完成。實際 `seg_001` 分析、成功處理 204 段中的真實首段，以及回填後看板黑箱驗收仍依 ISSUE-038；本 Issue 不代表轉錄品質或瀏覽器驗收通過。

### ISSUE-042 將 PM 風險與待升級操作改為瀏覽器相容表單

- **背景與證據（2026-11-25）**：ISSUE-019 已完成 PM-owned 正式風險、AI 風險提示拒絕與 escalation 資料流程，但相應的升格、拒絕、建立／解除正式風險及升級操作仍呼叫原生 `prompt()`。IAB 明確回報 `prompt() is not supported`，因此 PM 無法在目標瀏覽器操作這些核心流程。
- **範圍**：以鍵盤可操作的頁內對話框取代上述 PM Review `prompt()` 輸入，保留 ISSUE-019 欄位、資料來源、歷程、狀態語意與 PM/Worker sidecar 邊界；缺理由／操作者或來源識別時拒絕提交；取消不變更資料；提交時重驗目前 topic/session 與來源項目，拒絕過期表單。不得讓 AI 提示自動升格，也不得將待升級和正式風險合併。
- **完成條件**：合成 verifier 覆蓋 AI 提示升格／拒絕、risk candidate 升格、manual/source-based escalation、risk/escalation 解除與重開、取消／空值／過期場次、PM audit history 及 sidecar 寫入／重載；獨立 reviewer 複核；IAB 合成流程確認欄位／來源／歷程可見且取消／提交語意正確。FSA 持久化另依 ISSUE-002／005 驗收。
- **限制**：本 Issue 不授權處理真實音訊、不改變正式風險決策權、不宣稱獨立 PM 或高階經理 User Story 通過。
- **實作與合成 QA（2026-11-25）**：新增鍵盤可操作、背景 inert、焦點循環與 Escape/取消的共用 PM Review 對話框；將 risk candidate 升格、AI 風險提示升格／拒絕、來源式／手動 escalation 建立及風險／升級解除／重開改用表單。提交要求理由及 PM 身分，檢查 topic/session 和來源快照，缺唯一風險提示 ID 時維持唯讀；來源 ID、時間／講者及 PM audit history 按 ISSUE-019 保留。`verify_dashboard_risk_escalation.js` 直接呼叫表單開啟、必填驗證及提交 callback，覆蓋取消／Escape 無副作用、Tab/Shift+Tab 焦點循環、topic/session/source 過期拒絕、觸發按鈕移除後聚焦穩定結果容器；risk summary／pending regression verifier 通過。此為合成 DOM harness，不是 IAB 瀏覽器驗收。
- **IAB 合成黑箱操作（2026-11-25）**：在 `test_workspace/runs/pm-risk-modal-blackbox-20261125` 以 IAB 實際操作 AI 風險升格、解除、手動待升級建立／解除，檢查必填欄位、來源 ID、PM 理由／身分、正式風險與待升級歷程及提交後焦點；開啟 risk candidate 升格表單後取消，原待確認候選仍在清單且條件閘門仍鎖定。正式風險與 AI 提示分開顯示，原 AI 提示保留升格歷程。頁面明示 PM 狀態只在本瀏覽器，未授權 FSA；此為合成瀏覽器證據，不是獨立 PM 任務、FSA 寫入／重載或真實音訊驗收。
- **未解驗收限制**：FSA sidecar 寫入／重載、獨立 PM 任務及證據可理解性仍未驗收（ISSUE-002／004／005）。不宣稱 US-001.7、US-002 或 MVP 完成。
- **獨立程式 reviewer（2026-11-25）**：兩輪複核完成，修正後認可；確認實際 submit/cancel/Escape/Tab/focus 及過期 topic/session/source submit harness，未發現剩餘程式阻擋。
- **狀態（2026-11-25）**：`Done`；程式、合成 QA、獨立複核及主執行環境 IAB 合成操作完成。FSA 持久化與獨立使用者驗收依 ISSUE-002／004／005 追蹤。

### ISSUE-043 定義輔導案管理與 Agent 音訊分析 MVP

- **背景與目標（2026-11-25）**：產品負責人以 PM 為首要使用者，確認 MVP 服務輔導案會議的紀錄、待辦確認與跨場追蹤。MVP 操作介面維持本機 HTML；目標為桌面版 Google Chrome。部署、資料庫與免費託管資源留待後續重新評估。本 Issue 將對話中確認的產品決策整理成可實作契約，並記錄尚未解除的服務與驗收依賴。
- **複核快照來源保護（2026-11-25）**：修正案級 Agent 結案複核的物件組合順序，確保呼叫端傳入的 `candidate_snapshot` 不能覆蓋 store 依 `suggestion_id` 找到的原候選；`verify_case_state_store.js` 加入偽造快照的合成回歸案例。僅為本機程式／合成驗證，不代表 Chrome/FSA 驗收。
- **主要輸出**：以輔導案／主題為單位的 PM 總表及個別代辦清單，包含詳細會議紀錄、討論議題與要點、LLM 撰寫的內部改善進度、下次會議追蹤項目及已結案項目。PM 可依此清單後續填寫外部制式文件；制式文件產生不屬於目前 MVP。潛在商開機會留待後續版本，作為 LLM 分析文本的額外摘要項目。
- **會議及跨場資料規則**：每場會議由 PM 指定一個主要輔導案／主題，不以一場會議同時更新多個案為主流程。其他主題只透過參考資料交由 PM 決定是否更新；採用時保存來源會議、原始引文及更新前後內容。未結案待辦延續到同案後續會議。原始資料、LLM 產出與 PM 補充分開保存、互不覆寫。PM 可在來源逐字稿文字及時間戳間追溯內容爭議；不要求串接音訊播放。
- **待辦語意**：LLM 可依會議語意自動結案一般改善／追蹤待辦，PM 可否決或重開；自動結案保留來源會議、逐字稿依據及判斷理由。配對有歧義、內容不足或 Agent 不確定時，維持未結案並標示 PM。PM 重開時可先重開再補新的結案目標／條件，但需優先提示；個別待辦自動結案不代表整個輔導案結案。
- **待辦 owner／due 決策與實作（2026-11-25）**：PM 可先確認待辦，再後補負責人或期限。空值保存為 null，不填造資訊；條件承諾閘門維持不變。只要案級待辦未結案，仍在該案追蹤清單；缺值項目透過篩選器供 PM 檢視，不自動排序或置頂。`confirmPendingItem()` 已按此決策更新，合成 verifier 覆蓋缺值確認；FSA 寫入／重載仍待 ISSUE-002／005。
- **跨會待辦資料模型決策（2026-11-25）**：採用輔導案層級的 `case_tasks` 集合，不延用場次 `confirmed_items` 作為跨會代辦主資料。場次候選由 PM 確認後可建立／連結至 `case_tasks`；場次確認紀錄仍保留其來源與操作事實。`case_tasks` 具穩定 ID、來源會議與逐字稿依據、Agent 原值、PM 欄位、狀態及異動歷程。已確認每案存於 `topics/<topic_slug>/case_state.json`、由 Dashboard/PM 單一寫入；revision 不符時拒絕覆寫並提示重新載入。完整 schema 見 [CASE_STATE_CONTRACT.md](CASE_STATE_CONTRACT.md)。
- **跨場持久化實作進度（2026-11-25）**：新增獨立 `case_state_store.js`，以每案序列化佇列、識別／schema 核對和 revision 比對寫入 `case_state.json`；sidecar 損毀、識別不符或外部 revision 改變時 fail closed。看板已有案況歷程、從已確認項目建立／連結案級待辦、PM 編輯／手動結案／重開、待辦篩選與 Markdown 匯出。合成 verifier 驗證持久化 mock、序列寫入、衝突拒寫、損毀檔保留及 localStorage 草稿續存。IAB localhost smoke 只看案況表單驗證與取消；未授權目錄，FSA 寫入／重新載入未驗收。
- **Agent 輪詢執行盤點（2026-11-25）**：原 `agent_worker.ps1 -Loop` 固定處理單一 `topic/session`，預設 5 秒輪詢，僅有場次鎖。新版 `workspace_agent_worker.ps1` 預設每 30 秒掃描 workspace 所有 active sessions，找出 inbox 音檔及已就緒的逐字稿 revision 結果，逐場呼叫既有 Worker；使用 workspace-wide 鎖協調同一路徑單一消費者，單場失敗後繼續掃描其他場次。輪詢器不啟動／呼叫模型 Agent；文字分析 Agent session 仍須 active 並自行將結果寫入場次 `analysis_handoff/`。工作狀態由檔案保存，重啟後可續跑。`verify_workspace_agent_worker.ps1` 使用 `test_workspace/` 合成資料驗證多主題、結果延後／重啟續跑、封存略過及 consumer lock；未執行長時間背景服務、真實分析或 Chrome 操作。
- **全案狀態**：全案狀態與待辦狀態、LLM 進度摘要分屬不同管制層。初始狀態集合包含「諮詢、開案、進行中、暫停、終止、結案中、已結案」，可依流程補充。Agent 可提出狀態建議，但只有 PM 採納後才改變全案狀態；需保留建議採納／拒絕與狀態異動歷程。全案「結案中」前須逐一處理未結待辦，可結案、保留追蹤或移交；「已結案」須由 PM 確認。「終止」代表非標準結案。暫停須記錄原因、預計恢復日期及恢復條件；終止須記錄原因、未結待辦處置方式、PM 與時間。
- **自動結案放行門檻**：現有範例錄音沒有結案標註。初期採影子／PM 複核流程，所有 Agent 結案候選先由 PM 複核。累計 20 個待辦複核結果後，系統提示進行 Agent／PM 判斷對齊；接受、修正及否決皆計入。20 筆及完成對齊不會自動放行，仍須 PM 明確核准後才可啟用正式自動結案。
- **音訊及 Agent 流程（早期決策，已由下方主要路徑更新取代）**：當時優先評估可直接理解音訊與文本的 Agent VLM，並把本機 STT 列為比較／備援；後續決策已改為 Dashboard 啟用的本機瀏覽器 STT，逐字稿文字再交給獨立 Agent。主要語言為台灣華語、台語與英文混用。案級詞彙來源、修訂及停用規則已寫入 [CASE_STATE_CONTRACT.md](CASE_STATE_CONTRACT.md)；其 Whisper prompt 接線與驗證狀態見下方記錄。
- **主要路徑更新（2026-11-25，取代前述 VLM 優先決策）**：採 Dashboard 啟用的本機瀏覽器 STT；使用者不安裝本機服務。音訊 bytes 留在本機，逐字稿文字才交付獨立 Agent。Transformers.js 3.8.1 與 ONNX Runtime Web 已加入專案；WebGPU 候選 Whisper-small revision `65caa70f294b46e1c33ff820aae6b16d048ab818`、WASM fallback Whisper-base revision `608c49e61301901684bc36cac8f74b95ff6b5a8e`。Dashboard 已加入啟停、持久化每場佇列、逐字稿 JSON、文字 handoff、PM 文字修訂與 SRT 匯出程式路徑。模型首下載容量、runtime/WASM 在 Chrome `file://` 的載入、模型快取及 WebGPU 尚未實測。
- **speaker 路徑**：pyannote segmentation revision 固定為 `733a93b6473d019a773298e08cefa686894b1854`，已接入 Transformers.js Processor／AudioFrameClassification 推論。低 confidence（程式閾值 0.55）標 `unknown`，時間重疊標 `overlap`。此程式路徑未經目標瀏覽器或真實音訊驗收，辨識品質與 overlap 行為仍未證明。
- **資料邊界契約**：[LOCAL_STT_DATA_CONTRACT.md](LOCAL_STT_DATA_CONTRACT.md) 定義 Dashboard 專屬 `stt_state.json`、不可變逐字稿 revisions、sidecar／音檔 SHA、text-only Agent handoff 與 SRT 衍生輸出。Worker 會在首次發布及已發布分段重新分析時核對最新 transcript revision、逐字列與來源 sidecar；revision 變更後的不可變 Worker 分析快照、過期候選標記與 PM 編輯／確認保留已有合成驗證，尚待 Chrome／FSA 與真實音訊驗收。
- **逐字稿／handoff 中斷恢復（2026-11-25）**：修正原本先寫 transcript、再載入案級狀態與 handoff 的部分提交風險。Dashboard 現先載入案級 state 並建構 handoff，再依「不可變 transcript → session memory index → 不可變 handoff」提交；佇列重跑前掃描既有 revision，以 segment ID、音檔 SHA 與來源 sidecar 驗證後可重建缺少的 handoff，成功就標記 done 而不重新跑 STT。既有 handoff 會比對逐字列；版本／來源不一致標 `failed_pm`，避免覆寫並提示人工處理。Agent handoff 的待辦快照欄位已由 PM 確認為待辦 ID、標題及結案條件；實作包括 `task_id`、有效標題、`closure_target`、`completion_conditions`。`verify_local_stt_transcript_recovery.js` 除純資料驗證外，也用合成 File System Access handle 執行 Dashboard 恢復協調函式，覆蓋缺 handoff 重建、不消耗 STT 重試、有效 handoff 不覆寫及逐字／來源不符時轉 `failed_pm`。`verify_local_stt_contract.js` 靜態檢查提交順序與恢復接線已通過。這些不是目標 Chrome 的 FSA 中斷／重載實測；Chrome 驗收仍待 ISSUE-002。
- **PM 逐字稿校正表單與 revision 衝突保護（2026-11-25）**：將原生 `prompt()` 改成 Dashboard 內表單，校正記錄 PM 識別、原始／修訂文字及通用講者 ID；保存前重新載入逐字稿並比較來源 revision，若已有更新即拒寫並提示重開表單。保存成功會建立不可變逐字稿 revision 與 text-only reanalysis handoff，保留原始 STT、舊版本及校正歷程。`verify_dashboard_local_transcript_correction.js` 執行表單 handler，覆蓋成功 revision/handoff、取消不變更、stale revision 與非通用講者 ID 拒寫；`verify_local_stt_contract.js` 及 `git diff --check` 通過。這是 fake File System Access handle 的合成驗證，未驗 Chrome 實際持久化或 Agent 完成重分析。
- **講者新增／校正表單（2026-11-25）**：以 Dashboard 表單取代講者新增與改名的原生 `prompt()`；PM 可編輯姓名／角色，新增或校正都鎖定該講者，並將操作者、變更前後欄位、時間追加到 `pm_audit_history`。保存同步 PM 狀態與主題 `speakers_directory.json`，包含角色欄位。`verify_dashboard_speaker_editor.js` 執行新增、改名、取消及切場拒寫路徑；為合成保存驗證，未證明 Chrome/FSA 寫入／重載。
- **2026-11-25 實作進度與證據界線**：已 vendor 固定版本 runtime 與授權檔；Dashboard 讀取 `audio/inbox/*.webm`、建立 Dashboard-owned queue、呼叫本機 Worker 產生文字稿／speaker segmentation 草稿、產生文字 handoff，並記錄每段 retry、模型版本及耗時。Worker 首次發布及 revision-aware 重新分析皆核對 latest transcript revision、來源 sidecar、逐字列與引用；重新分析以獨立快照發布，只在 Dashboard 投影選用最新版本，合成驗證確認舊快照、PM 編輯與 PM 確認保留。PM 文字／通用 speaker ID 校正路徑已加入，但 runtime／模型及 UI 是否可在目標瀏覽器成功啟動未驗證；這些是程式路徑，非真實音訊辨識證據。音訊網路追蹤、離線／cache、60 秒 GPU 門檻及 M3 8GB 基準仍未驗證。
- **驗證紀錄（2026-11-25）**：`verify_local_stt_contract.js`、`node --check` 兩個 vendor JS、`verify_agent_result_handoff.ps1`（含 stale revision／逐字竄改拒絕）、`verify_agent_result_incremental_publish.ps1`、`verify_state_contract.ps1`、所有 `verify_dashboard_audio_*js` 與 `git diff --check` 均通過。這些是靜態或合成資料驗證，不證明模型推論。真實 `seg_001.webm` 只可經 Dashboard 本機測試，不得把 bytes 或音訊送至 Agent／外部模型。Chrome FSA／Cache/WebGPU 操作及 M3 硬體測試沒有本工作環境證據。
- **分支**：`codex/issue-043-local-stt-primary`；從 `master` 建立，已攜帶先前 ISSUE-043 的未合併輔導案決策／附件改動；不合併原分支。
- **通用附件入口補充（2026-11-25）**：PM 透過一般附件選擇／匯入原始錄音，不需另選或標記「音檔」類別；處理器依 MIME／副檔名和實際格式檢核，辨識支援格式後排入音訊分析。MVP 只保證支援音訊格式的會議分析，不把其他通用附件類型自動納入會議紀錄輸入。
- **通用附件入口實作切片（2026-11-25）**：`Antigravity_Meetings/dashboard.html` 匯入按鈕改為「附加會議檔案」，移除瀏覽器檔案挑選器的音訊類型篩選並允許多選；前端依副檔名及 MIME 白名單，只將 WebM／WAV／MP3／M4A／OGG 交給既有音訊解碼切片流程，其他附件略過並提示。此為程式靜態改動，尚未操作目標瀏覽器、FSA 或測試混合附件選取。
- **佇列及更新**：音檔匯入後自動排隊。Agent 保持 active 時無需 PM 持續下指令，依持久化檔案／資料狀態輪詢；佇列不可只存在記憶體，Agent 重啟後應可續處理。原則上同一工作區一次只有一個 Agent 消費者。現行 60 秒切片以 30 秒輪詢；每段完成即交 Worker 驗證、發布並更新看板，目標從片段完成到看板顯示不超過 60 秒，實際時間需記錄供優化。每段最多自動重試 3 次；仍失敗則標示給 PM，其他片段繼續。分析狀態篩選僅供除錯，非 MVP 必要功能。
- **既有狀態檔邊界**：沿用 Worker 獨占寫入 `session_state.json`、PM 前端獨占寫入 `pm_state.json` 的契約。持久化 Agent 佇列狀態需另行設計，不得讓 Agent 與 Worker／PM 共寫既有狀態檔；結果仍以 ISSUE-040／041 的 Agent JSON handoff 與逐段 Worker 發布契約為基礎。
- **音訊資料與費用決策（已由本機 STT 方案取代）**：舊方案曾討論上傳音訊至雲端；目前決策為音訊 bytes 全程留在本機，不傳送給 Agent 或雲端服務。STT 完成後可將逐字稿文字及必要來源中繼資料交給獨立 Agent；若 Agent 使用雲端服務，須依其適用資料條款處理文字。舊有 `001.m4a` 上傳授權不再適用於本機 STT 驗證，亦不得作為傳送音訊的授權。
- **首個端到端里程碑更新（2026-11-25）**：使用者指定的 `seg_001.webm` 只可在本機 Chrome Dashboard 測試，驗證本機轉錄、逐字稿顯示、文字 handoff、Worker revision 驗證／發布與看板更新。不得將音訊 bytes、音訊路徑或可取回音訊的內容交給雲端服務。若本機模型未能啟動，記錄阻礙及實測證據，不改用雲端音訊分析替代。
- **完成條件（本機 STT 方案）**：①將本 Issue 的產品狀態語意與 ISSUE-008、ISSUE-010 及資料契約差異完成追溯／更新；②在 Chrome Dashboard 以本機 STT 處理 60 秒片段並記錄模型／語言／耗時，完成逐字稿顯示、文字 handoff 及 Worker revision-safe 發布；③持久佇列於分頁關閉後停止、重新開啟後能由持久化狀態續跑，單段最多自動重試 3 次並將失敗標示給 PM；④驗證模型中斷／重試、快取重用、離線、WebGPU／CPU fallback、PM 校正重新分析與舊候選版本保存；⑤在 i7-11800H／32GB／Intel UHD 及可用的 M3／8GB 上測台灣華語、台語、英文及混用；⑥確認網路只含固定模型下載及逐字稿文字交接，不含音訊 bytes；⑦Chrome `file://` 下驗收 Worker/WASM/WebGPU、FSA 授權、寫入及重新載入；⑧完成 `case_tasks` 契約及案級追蹤流程後執行 ISSUE-004 新手測試。腳本／合成檢查不得代替真實音訊與目標瀏覽器驗收。
- **User Story／驗收矩陣對齊（2026-11-25）**：`docs/USER_STORIES.md` 新增輔導案生命週期、詳細會議紀錄／音訊輸入、跨會議待辦與語意結案故事；PM 缺 owner／due 可先確認、全案 PM 狀態管制、20 筆 PM 複核後提示對齊及高階經理摘要待決均明列。產品負責人已確認 `case_tasks`、`topics/<topic_slug>/case_state.json`、PM 單一 writer 及 revision conflict fail-closed 契約；見 [CASE_STATE_CONTRACT.md](CASE_STATE_CONTRACT.md)。本機 STT 及案級資料層已開始實作，矩陣保留腳本、瀏覽器及產品流程各自的驗收狀態。
- **案級切片驗證紀錄（2026-11-25）**：`node agent_pipeline/verify_case_state_store.js`、`node agent_pipeline/verify_dashboard_case_tracking.js` 及相關 9 個既有 Dashboard verifier 通過；`node --check`、`git diff --check` 通過。IAB smoke 操作暫停表單並取消，確認必填操作者／原因／預計恢復日／恢復條件，取消後回到「諮詢」；沒有寫入資料或授權工作區。這些證據不代表 FSA 持久化、獨立 PM 任務或案級流程驗收完成。
- **Agent revision 重新分析切片（2026-11-25）**：`agent_worker.ps1` 會輪詢已處理音檔的最新 transcript handoff；Agent 以 `<segment>.r<n>.json` 提供對應結果後，Worker 核對 handoff、音檔 hash、sidecar、transcript ID/revision 與逐字列，建立不可變 revision snapshot、更新 `session_state.json.analysis_revisions` 並重建 dashboard 投影。舊候選 ID 列入 superseded 集合；未編輯的舊候選不再作為有效待確認項目，PM 已編輯候選與已確認決議則保留並標示需複核。Worker 不寫 `pm_state.json`。`pwsh -NoProfile -File agent_pipeline/verify_agent_result_incremental_publish.ps1`、`verify_agent_result_handoff.ps1`、`verify_state_contract.ps1` 通過；全部使用 `test_workspace/` 合成資料，不驗真實模型或瀏覽器。
- **工作區輪詢器合成驗證（2026-11-25）**：`pwsh -NoProfile -File agent_pipeline/verify_workspace_agent_worker.ps1` 通過多主題掃描、ready／deferred／archived 場次處置、Agent 結果稍後到達後重新啟動續跑及第二 consumer lock 拒絕。僅測單輪 `-Once` 與合成 JSON／音訊 bytes，不等於持續 30 秒長跑或 Agent 模型會自動執行。
- **目前阻礙與解除條件**：案級 sidecar store、PM 案況控制、跨會待辦新增／連結／編輯／手動結案／重開、案況歷程、篩選、Markdown 匯出、PM 進度補充及 Agent 案級進度 revision 匯入均已有程式路徑及合成測試；Chrome IAB smoke 僅驗元件可見，不代表 FSA 寫入／重載。PM 對具逐字稿證據的結案候選接受／修訂／否決及 20 筆提示已接入資料層與 Dashboard；逐字稿 handoff 已附同案未結待辦 ID、標題、結案目標與完成條件，Agent 候選產生、Worker 證據核對、revision snapshot 與 PM 匯入流程已有合成驗證。Chrome／FSA 上的端到端重分析與候選複核尚未驗。工作區級 30 秒輪詢器與 Agent handoff 指令已有程式及合成驗證；新增 `publish_agent_result.ps1`，在 Agent result 進入持久化 handoff 前核對最新 revision、逐字稿原文、候選與摘要欄位，並以唯一新檔原子發佈；Worker 仍獨立重新驗證。`verify_publish_agent_result.ps1` 覆蓋有效／重複／過期／竄改結果，`verify_agent_result_handoff.ps1` 現亦拒絕 null `case_progress`。尚未實際啟動 Agent session，模型是否能長時間保持 active 並依檔案變更持續消費尚未驗。Dashboard 已顯示每段最多三次嘗試後的 PM 失敗清單與錯誤，但尚未於目標 Chrome 實際操作驗收。ISSUE-038 尚無真實本機轉錄與成功發布證據。Chrome `file://` 的模型下載／快取、Worker/WASM/WebGPU、FSA 授權／寫入／重載、網路音訊隔離、60 秒效能、CPU fallback、離線、M3 與多語實測均未完成；ISSUE-002／005 驗收仍阻擋 ISSUE-004 新手測試。尚無真實結案案例可量測自動結案誤判。
- **結案複核流程盤點與實作（2026-11-25）**：PM 接受／修訂候選會明確結案，否決維持未結；複核保留 Agent 候選快照及來源，`reviewed_decision_count` 由事件重算，保存第 20 筆後即提示對齊，不自動放行。逐字稿 handoff 附同案未結待辦 ID、有效標題及結案條件；候選由 Agent 產生、Worker 核對證據與 revision，PM 再複核。Dashboard 採看板內表單，不依賴原生 prompt 對話框；Markdown 匯出包含待辦 ID、逐字稿／片段來源及 PM 複核紀錄。資料層拒絕已被新逐字稿 revision 取代的候選，避免開啟複核表單後仍以舊候選結案。`node agent_pipeline/verify_case_state_store.js` 驗證 19→20、重複／過期候選拒絕、來源缺漏／事件計數不符拒寫及 PM 採納才改狀態；`node agent_pipeline/verify_dashboard_case_tracking.js` 執行實際表單 handler，覆蓋接受／修訂／否決、取消不變更及匯出追溯欄位；`node agent_pipeline/verify_local_stt_contract.js`、`node agent_pipeline/verify_agent_session_prompt.js` 與 `git diff --check` 通過。皆為靜態／合成驗證，未驗 Chrome／FSA 寫入重載、真實 Agent session 或真實音訊。
- **本機 STT／Agent 發布整合回歸掃描（2026-11-25）**：以下現有 verifier 成組通過：`verify_local_stt_queue_policy.js`、`verify_local_stt_transcript_recovery.js`、`verify_local_stt_session_state.js`、`verify_local_stt_diarization_fallback.js`、`verify_local_stt_contract.js`、`verify_whisper_prompt_support.js`、`verify_agent_result_handoff.ps1`、`verify_publish_agent_result.ps1`、`verify_agent_result_incremental_publish.ps1`、`verify_workspace_agent_worker.ps1`、`verify_dashboard_audio_file_chunking.js`、`verify_dashboard_audio_segment_ids.js`、`verify_dashboard_transcript_tags.js`。覆蓋每段最多三次、partial transcript/handoff 復原、跨場隔離、WebGPU→WASM fallback、text-only handoff、revision-safe 發布及分段音訊來源追溯。全部是合成音訊／JSON 或靜態檢查，不證明實際模型轉錄、瀏覽器相容性、速度、speaker 品質或長時間 Agent 服務。
- **PM 進度補充切片（2026-11-25）**：案級看板新增 Agent 輸出唯讀區及 PM 補充追加表單，PM 內容記錄操作者／時間／可選場次與來源參照，透過 `case_state.json` 單一寫入並列入案級 Markdown。store 驗證補充欄位與唯一 ID；合成驗證覆蓋追加持久化及 Agent／PM 資料分離。`node agent_pipeline/verify_case_state_store.js`、`node agent_pipeline/verify_dashboard_case_tracking.js`、`node --check Antigravity_Meetings/case_state_store.js`、`git diff --check` 通過；未作 Chrome FSA 操作。Agent 輸出來源另由下方案級進度切片接入。
- **Agent 案級進度輸入（2026-11-25）**：Agent 結果契約新增依本場逐字稿撰寫的 `case_progress.summary/bullets`；Worker 在不可變 analysis snapshot 保存並只將每段最新已驗證 revision 投影至場次看板。Dashboard 匯入時以 output ID 去重，追加到 PM 單一寫入的 `case_state.json`，新逐字稿 revision 保留前版並記錄 supersedes 關係，PM 補充不覆蓋 Agent 輸出。Agent 收到本場逐字稿及同案未結待辦 ID、有效標題、結案目標與完成條件，不接收其他案件或 PM 內部紀錄。`verify_agent_result_handoff.ps1`、`verify_agent_result_incremental_publish.ps1`、`verify_state_contract.ps1`、`verify_case_state_store.js`、`verify_dashboard_case_tracking.js`、JS syntax check 與 `git diff --check` 通過，均為合成／靜態檢查；case store verifier 另測試重複匯入冪等、revision 2 關聯 revision 1 並保留歷史。Chrome/FSA 與真實音訊未驗。
- **本機 STT 切場佇列隔離修正（2026-11-25）**：盤點發現 STT 回呼在 PM 切換場次後，可能把舊場佇列透過全域狀態寫到新場次。新增以 workspace handle/topic/session 為鍵的 `LocalSttSessionStateRegistry`；掃描、推論完成／失敗、PM 停止及逐字稿保存均攜帶場次狀態參照，舊場結果不回寫目前選取場次。`node agent_pipeline/verify_local_stt_session_state.js` 驗證不同工作區、主題及場次的佇列／逐字稿記錄隔離；`node agent_pipeline/verify_local_stt_contract.js` 驗證 Dashboard 回呼使用捕獲的場次狀態；`node agent_pipeline/verify_dashboard_transcript_tags.js`、`node --check Antigravity_Meetings/local_stt_session_state.js` 及 `git diff --check` 通過。此為合成／靜態驗證，未驗 Chrome/FSA 或真實 STT。
- **本機 STT 失敗佇列 PM 提示與 workspace key 修正（2026-11-25）**：每場佇列摘要會列出 queued／processing／done／failed_pm 數量；failed_pm 項目顯示 segment、三次嘗試與最近錯誤。另修正 Dashboard 停止 STT 時的佇列索引，明確使用當前授權 workspace handle，避免把預設 workspace 的空 queue 寫回同一場次路徑。`verify_local_stt_contract.js`、`verify_local_stt_session_state.js` 與逐字稿標籤 verifier 覆蓋靜態接線／狀態隔離；瀏覽器實際顯示及 FSA 保存未驗。
- **本機 STT 嘗試上限修正（2026-11-25）**：盤點發現切場或 PM 停止會將已開始的辨識嘗試次數遞減，可能突破三次上限。新增純佇列政策模組統一啟動／失敗／中斷恢復規則，不再減少實際開始過的 attempt；第三次中斷或失敗直接標示 `failed_pm`。`verify_local_stt_queue_policy.js` 以合成項目驗證三次上限、停止／切場後續跑與 reload 復原；另重跑 `verify_local_stt_contract.js`。未驗 Chrome 或實際模型推論。
- **案級專有詞彙累積與 Whisper prompt 接線（2026-11-25）**：`case_state.json` 的可選 `case_terms[]` 保存逐字稿來源、狀態與 PM 修訂歷程；舊 schema 1 sidecar 可缺省此欄。Dashboard 從本機 STT 逐字稿重複短語收集候選，使用繁中 `Intl.Segmenter` 或字元片語 fallback；跨兩場重現後標為 active，PM 手動新增即採納啟用，也可修訂、啟用／停用並匯出。詞彙修訂採 Dashboard 頁內表單、記錄 PM 身分並保留來源歷程；revision conflict 仍由 case store 拒絕覆寫。`verify_dashboard_case_tracking.js` 執行實際修訂 handler，覆蓋保存、來源保留與切換輔導案後拒寫。新增 `whisper_prompt_support.js`：Dashboard 只傳目前同案 active terms 到本機 Worker；shim 以 local tokenizer 對 `<|startofprev|>` prompt 編碼，暫時 patch Whisper initial tokens，再從輸出文字與 timestamp 對齊移除提示 token。每段 transcript 留存實際套用詞條 ID／文字、prompt token 數及 unavailable 狀態；tokenizer/hook 不可用、tokenizer 編碼拋錯或 case read 失敗時清空舊 prompt，照常無提示辨識並提示 PM。合成 harness 覆蓋空詞庫、tokenizer 缺失及 tokenizer 拋錯。這是本地程式接線與 mock-method harness，未在固定模型中驗證 prompt 接收、辨識影響或文字品質；需目標 Chrome 與真實音訊實測。
- **Whisper 詞彙提示上游能力查核（2026-11-25）**：Transformers.js upstream PR #1540 提出 Whisper `prompt_ids` 初始提示支援；查核時 PR 為 open，未進入目前固定的 vendor runtime。專案現採獨立 `whisper_prompt_support.js` shim，不升級未合併分支，也不修改原 runtime bundle。shim 的合成 harness 已驗證 mock model hook 與輸出提示 token 移除；固定 Transformers.js pipeline／tokenizer、真實模型推論及提示對台灣華語／台語／英文辨識的影響仍待目標 Chrome 驗證。來源：[Transformers.js PR #1540](https://github.com/huggingface/transformers.js/pull/1540)。
- **Whisper 語言前綴修正（2026-11-25）**：檢查 vendored Transformers.js 3.8.1 發現未傳 `language` 時會預設英文，和主要台灣華語輸入不符。Worker 現在明確傳入 `language: "chinese"`，並將 `recognition_language` 留存在 transcript 與文字 handoff；`language_hint: "zh-TW+Taiwanese+en"` 保留為預期混用語言描述。這只確認解碼設定已接線，不代表台語／英文／混語品質已驗。`verify_local_stt_contract.js`、`verify_local_stt_session_state.js`、`verify_case_state_store.js`、`verify_dashboard_case_tracking.js`、兩個相關 `node --check` 與 `git diff --check` 通過；皆為靜態／合成驗證。Chrome 與真實音訊尚未操作。
- **Agent 案級待辦上下文（2026-11-25）**：依 PM 決定，逐字稿 handoff 附同案未結待辦的 `task_id`、有效標題、結案目標與完成條件，並記錄 case revision；不傳 owner、due date、PM 歷程或其他案件。Agent 候選輸出與發布接線的後續完成紀錄見下方「Agent 語意結案候選完整資料路徑」。此 handoff 僅經靜態／合成檢查，Chrome 寫檔和 FSA 未驗。
- **Agent 語意結案候選完整資料路徑（2026-11-25）**：Agent result 可回傳案級候選；PowerShell adapter 驗證候選 task ID 來自同版 handoff 的同案未結列表，且引文精確命中該 transcript row。Worker 將驗證後候選與 case context 放入不可變 analysis snapshot，`dashboard_data.js.case_task_closure_updates[]` 投影最新分段 revision；PM Dashboard 以 case store 去重追加至 `case_state.json`，閉案仍需 PM 複核。新 transcript revision 會 supersede 舊未複核候選但保留已複核歷史，並將匯入／過期寫入待辦 history。`verify_agent_result_handoff.ps1` 覆蓋有效候選投影及錯誤 task／引文 fail-closed；`verify_agent_result_incremental_publish.ps1` 覆蓋既有 revision 發布與失敗復原；`verify_case_state_store.js` 覆蓋冪等匯入、revision supersede、歷程記錄及跨案 task 拒絕；`verify_dashboard_case_tracking.js`、`verify_local_stt_contract.js`、`verify_state_contract.ps1`、`node --check` 及 `git diff --check` 均通過。證據皆為合成／靜態驗證。Chrome/FSA、真實 Agent session 與語意準確度尚未驗。
- **目標瀏覽器可用性盤點（2026-11-25）**：本機已安裝 Chrome 158.0.8127.37，但 CUA 瀏覽器清單只有 Codex IAB 和 Codex MCP Apps；呼叫 Chrome browser provider 回報 unavailable。以 headless Chrome 嘗試 `file://` Web Worker smoke 未取得可判讀 DOM 輸出，因此不算啟動驗收；未傳入模型 init、未下載模型、未讀取音檔、未操作 FSA。測試建立的隔離 profile 留在系統 `%TEMP%\issue043-chrome-worker-smoke`；清理遇到 `CrashpadMetrics-active.pma` access denied，未再終止無法判定歸屬的 Chrome 程序。後續需要 CUA 可控制的 Chrome／Edge 才能完成實機驗收，不能以 IAB／合成測試替代。
- **User Story／資料契約對齊（2026-11-25）**：更新 `docs/USER_STORIES.md` 的待確認範圍：案級 STT `case_terms[]` 規則已在 `CASE_STATE_CONTRACT.md` 定義，與自動結案語意詞彙表分開；全案狀態管理已定義，20 筆複核門檻只提示 PM 對齊，模型準確度放行指標仍待真實結案標註與 PM 核准。此次對齊為文件變更，未宣稱 ISSUE-010 Chrome/FSA 或模型品質驗收完成。
- **跨 Agent session 持續處理交接（2026-11-25）**：新增 `agent_pipeline/AGENT_SESSION_PROMPT.md`，作為 Codex／Antigravity 可重用的初始指令，要求 Agent 只讀取本機 text-only handoff、按 revision 產生不可覆寫的結果並持續掃描；`verify_agent_session_prompt.js` 對照 Dashboard handoff 欄位及輸出路徑。盤點時發現 workspace poller verifier 的 synthetic Agent result 未含現已必填的 `case_progress`，補上合成 fixture；`verify_workspace_agent_worker.ps1` 與 `verify_agent_result_handoff.ps1` 重新通過。此證據仍不代表實際 Agent session 會保持 active 或產生正確語意結果，也不驗 Chrome/FSA。
- **Agent 結果安全寫入器（2026-11-25）**：新增 `publish_agent_result.ps1`，以最新 Dashboard handoff 為準驗證 Agent JSON 的 segment／audio hash／transcript revision、逐字稿列與來源時間、`case_progress`、PENDING actions、同案結案候選及來源 sidecar；只建立 `<segment>.r<n>.json`，使用同目錄唯一暫存檔與 atomic rename，拒絕重複或過期 revision。agent_result_adapter 的共用 payload validator 現拒絕 null `case_progress`。`verify_publish_agent_result.ps1` 覆蓋有效發佈、重複拒寫、舊 revision 與竄改逐字列；`verify_agent_result_handoff.ps1` 覆蓋 null 進度 fail-closed；workspace/incremental Worker verifier、`verify_agent_session_prompt.js` 與 parser 檢查通過。皆使用合成 JSON，不讀真實會議音訊；Worker 消費時仍會重新驗證，Chrome/FSA 與真實 Agent session 未驗。
- **Agent 分析 Prompt 與本機 STT 契約對齊（2026-11-25）**：清除分析模板中與 text-only 路徑衝突的「Agent 執行 STT／跨場聲紋對齊」指令與未提供的講者名單 placeholder；明訂 `stage_summary` 記錄討論議題與具體要點、`case_progress` 僅依本段、`extracted_actions` 承接明確的下次追蹤，以及 `case_task_closure_candidates` 僅供 PM 複核。範例改用 handoff 的 transcript IDs，並以原逐字列驗證 action 引文。`verify_agent_session_prompt.js` 現檢查禁用衝突指令、解析 result JSON 範例並核對 revision／來源／行動引用一致；驗證通過。此為 Prompt／合成檢查，不證明 Agent session 語意品質或真實分析結果。
- **本機 STT 啟動失敗回滾（2026-11-25）**：若瀏覽器拒絕建立 Worker 或 init `postMessage` 失敗，Dashboard 現在會 terminate 部分啟動的 Worker、重設 `localSttEnabled`／pump 與按鈕，PM 可重試。`verify_local_stt_contract.js` 執行實際啟用函式於兩種模擬失敗模式，確認狀態回復；此為程式層合成測試，不證明 Chrome `file://` Worker 可用，仍需目標瀏覽器操作。
- **WebGPU 推論錯誤時 CPU fallback（2026-11-25）**：原 fallback 只處理 WebGPU pipeline 載入失敗；模型雖載入成功但片段推論拋錯時，佇列會重試同一條 GPU 路徑。Worker 現在同一次 segment attempt 內降級至固定 revision Whisper-base/WASM，重跑該片段並將最終 device/model/revision 回報 Dashboard；CPU 也失敗才消耗一般佇列重試。`verify_local_stt_diarization_fallback.js` fake runtime 覆蓋「WebGPU ready → inference failure → pinned WASM/base 重試成功」及前有的 speaker degradation 案例；`verify_local_stt_contract.js`、JS syntax check 通過。這是合成驗證，不證明真實 Chrome WebGPU／CPU 執行或速度。
- **speaker segmentation 降級隔離（2026-11-25）**：pyannote 模型下載／初始化或單段推論錯誤不再連帶失敗 Whisper ASR；Worker 保留逐字稿、講者標記 unknown，並在 ready／transcript metadata 記錄失敗原因。`verify_local_stt_diarization_fallback.js` 以 fake runtime 覆蓋模型載入失敗與分段推論失敗；`verify_local_stt_contract.js`、Worker／verifier 語法檢查與 `git diff --check` 通過。此為合成驗證，真實 speaker 品質及目標瀏覽器仍未驗。
- **IAB 案級進度介面 smoke（2026-11-25）**：以 loopback localhost 載入看板並開啟「輔導案總表／代辦」，AX 畫面顯示案況、Agent 分析唯讀區、PM 進度補充表單（內容／來源）及待辦篩選。關閉未授權目錄提醒；未填表、未寫入 localStorage 或工作區 sidecar、未進行 FSA 操作。只證明本次 IAB 介面可見性，不代表 Chrome、資料持久化或 PM 流程驗收。測試伺服器綁定 `127.0.0.1` 並已停止。
- **Codex 工作階段能力盤點（2026-11-25）**：本 session 的可見工具清單未提供音訊解碼、STT 或直接音訊分析工具，因此無法在此 session 執行 `001.m4a` 首段分析。本機環境也未找到 `whisper`、`faster-whisper`、`ffmpeg` 或 `sox` 命令；Python 未安裝 `whisper`、`faster_whisper`、`transformers` 或 `speech_recognition` 模組（雖有 `torch`，但沒有可用 STT adapter／模型）。這只描述當前 session 與本機環境，不證明 Codex 平台或其他工作階段無法處理音訊；未安裝模型、未呼叫外部服務、未傳送音檔。
- **VLM 服務能力查核（2026-11-25）**：OpenAI Help Center 說明上傳音訊轉錄目前不適用於 Work／Codex；Google Gemini 官方文件則列出支援音訊理解的模型，並要求以 `audioTimestamp` 啟用音訊時間戳。因此可行候選是由 Codex／Antigravity 背景 Agent 呼叫多模態服務 API，這不是目前桌面 Agent 內建音訊能力已可用的證明。Gemini Developer API 的付費層文件表示提示、檔案與輸出不會用於改善產品，免費層則有不同資料使用條件；Files API 提供明確刪除操作。Google Cloud 文件另指出服務可能為濫用監控記錄提示，因此「刪除上傳檔案物件」不能推定服務端所有暫存資料立即消失。價格依模型／層級／token 變動，未選定或啟用付費服務。
- **VLM 查核來源**：[OpenAI：Uploading files and audio to ChatGPT](https://help.openai.com/en/articles/8555545-uploading-files-and-audio-to-chatgpt)、[Google Cloud：Audio understanding](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/capabilities/audio-understanding)、[Gemini API：Files API delete](https://ai.google.dev/api/files)、[Gemini API：Pricing and data use](https://ai.google.dev/gemini-api/docs/pricing)、[Google Cloud：Zero data retention](https://docs.cloud.google.com/gemini-enterprise-agent-platform/resources/zero-data-retention)。此查核未確認特定會議資料處理條款，亦未傳送音檔。
- **狀態（2026-11-25 更新）**：`In Progress`。產品負責人已選定 Dashboard 控制的本機 STT 作為主要路徑，取代 VLM 直接處理音訊的舊方案；音訊 bytes 留在本機，逐字稿文字才交給 Agent。案級追蹤、Agent 案級待辦 handoff 與結案候選複核流程、Worker revision-safe 重新分析及 workspace 級 30 秒輪詢程式已有合成驗證；Agent session 實際持續消費、ISSUE-010／ISSUE-002／005 的 Chrome FSA 驗收、Chrome `file://`／模型快取、本機 Whisper prompt 實際相容性、多語硬體與真實音訊端到端驗收仍未完成；完成目標瀏覽器與真實音訊驗收前不宣稱 MVP 通過。
- **建議負責角色**：PM／專案負責人、專案管理／知識管理者、管線／資料工程師、前端開發者、QA／資料治理；實際負責人待指派。
- **依賴**：ISSUE-002、ISSUE-005、ISSUE-008、ISSUE-010、ISSUE-012、ISSUE-038、ISSUE-040、ISSUE-041。
- **分支**：`codex/issue-043-case-closure-review`。
- **Dashboard 表單操作與全案結案不變量（2026-11-25）**：手動新增待確認事項、手動補充逐字稿、案級／案待辦結案確認及場次封存／解除封存改為頁內表單或明確核取確認，避免主流程依賴瀏覽器原生 `prompt()`／`confirm()`。PM 已確認任何未結案級待辦都會阻擋整案 `closed`；除了表單開啟時檢查外，transaction 現依最新案級狀態再次檢查並拒絕結案，以防表單期間待辦狀態改變。表單在取消或切換場次後不寫入；合成 verifier `verify_dashboard_manual_pending_cancel.js`、`verify_dashboard_manual_transcript_form.js`、`verify_dashboard_case_closure_confirmation.js`、`verify_dashboard_archive_confirmation.js` 及案級追蹤、speaker、逐字稿修正、本機 STT 契約 verifier 均通過。`rg` 掃描 Dashboard 未找到原生 `prompt()`／`confirm()`，`git diff --check` 通過。驗證使用合成資料／mock；Chrome 目標瀏覽器、FSA 寫入與重新載入、真實 STT 尚未驗收，MVP 不因此視為完成。
- **STT／Agent revision 回歸（2026-11-25）**：重新執行 11 個既有 verifier：local STT contract、transcript recovery、session isolation、retry policy、diarization／GPU fallback、case state store、Agent session prompt、safe result publisher、workspace worker、incremental publish 及 result handoff，全部 exit code 0。範圍是靜態與 `test_workspace` 合成資料，未驗模型推論、真實音訊、瀏覽器持久化或 Agent session 持續消費。
- **STT 音訊外傳靜態盤點（2026-11-25）**：檢查 Dashboard 與本機 STT 專用 worker／queue／recovery 模組，未發現 app 自有的 `fetch`、`XMLHttpRequest`、`sendBeacon` 或 `WebSocket` 呼叫；Dashboard 將音訊 buffer 以 transferable `postMessage` 傳給同來源 Web Worker，辨識由固定本機 pipeline 呼叫。Vendored Transformers.js 內含模型、WASM 及通用遠端資料載入 `fetch`，預期供固定模型／runtime 資產下載及快取；Agent handoff 只落地逐字稿文字 JSON。`verify_local_stt_contract.js` 現加入上述 app-owned transport 禁止項、音訊 transferable worker 邊界及 handoff 僅逐字稿斷言，實際執行通過。CUA 可見 Chrome extension session，但 URL policy 阻擋 Dashboard `file://`；此靜態驗證不是瀏覽器網路封包證據，runtime 真實請求是否只含模型／runtime 資產仍待 Chrome 網路觀察。
- **案級追蹤回歸（2026-11-25）**：重新執行 10 個 verifier：case state store／revision 衝突、Dashboard case tracking、案與待辦結案確認、場次封存確認、逐字稿手動追加／校正、待確認事項表單、speaker 編輯、PM 狀態身份及序列寫入，全部 exit code 0。測試為靜態或合成 persistence；不能替代 Chrome/FSA、獨立 PM 流程或實際重載驗收。
- **案況與待辦歷程 fail-closed 驗證（2026-11-25）**：`CaseStateStore.assertCaseState()` 現檢查案況事件欄位、合法狀態／連續性／最新狀態一致、PM／原因／時間，並驗證暫停恢復條件及結案中／終止逐筆處置清單；非初始案況不可缺少歷程。待辦 `closed` 也必須有完整連續的 PM `status_history`，最新事件須符合目前狀態。`verify_case_state_store.js` 覆蓋缺歷程、歷程與目前狀態不符、缺暫停條件、無待辦結案事件及全案 closed 仍有 open 待辦時在交易寫檔前拒絕。Dashboard 合成 fixture 已補齊既有結案事件；`verify_dashboard_case_tracking.js`、`verify_dashboard_case_closure_confirmation.js` 及 store verifier 通過。Chrome/FSA 未驗收。
- **本機 STT 模型來源／授權紀錄（2026-11-25）**：新增 [LOCAL_STT_MODEL_NOTICES.md](LOCAL_STT_MODEL_NOTICES.md)，逐一記錄目前固定的 Whisper small/base 與 pyannote revision。原始 OpenAI Whisper 專案聲明權重採 MIT；固定 timestamped ONNX 匯出版本有 base model 來源但未明列自己的 `license` metadata；pyannote 固定模型頁標示 MIT。模型權重不在 repository，Dashboard 從上游下載至瀏覽器快取；未把原始模型授權推定為 ONNX 匯出版本的獨立授權。
- **單一錄音入口整合（2026-12-11）**：團隊三票均支持整合，附條件為錄音前顯示並固定本次保存目的地／場次、未就緒或權限失效時不得靜默改存其他位置。已依負責人決定：未設定工作區目錄時，既有「開始錄音」控制轉入本機 OPFS 麥克風 run；模型未啟用／未就緒時不取得麥克風，提示先啟用本機 STT。頁面初始化不再強迫開啟目錄授權彈窗。工作區 handle 存在時先核對讀寫授權，授權失敗就不開始；授權期間場次或 handle 改變亦拒絕啟動。若工作區改為已授權，僅在沒有暫存 run／佇列工作時切換本機 STT worker 至工作區 inbox 模式。兩個重複的暫存串流開始／停止按鈕已隱藏，由同一錄音控制負責停麥；停麥確認時立即停止麥克風 tracks，再等待 OPFS 寫入／推論排空，畫面明示排空中且禁止重複停錄。啟動未成功時將已建立的 OPFS run 設為 paused；OPFS 不可用時不請求麥克風並清除啟動鎖。介面顯示本次目的地及 run 狀態。`verify_local_stt_contract.js`、`verify_dashboard_microphone_backpressure.js`、`verify_microphone_capture_backpressure.js`、`verify_local_stt_stream.js` 與 `git diff --check` 均通過；驗證為靜態／合成資料，Chrome 實際麥克風、OPFS/FSA 權限、寫入／重載仍未驗收，不宣稱完整端到端通過。
- **串流逐字稿版面與主頁更新（2026-12-11）**：實際 Chrome 畫面顯示串流 rows 佔據錄音控制區高度；程式追查確認 `renderStreamTranscript()` 只更新控制區面板，而「分段即時轉錄」只投影 `currentSessionData.live_transcripts`，兩路未連接。已將控制區縮為定稿列／暫定列／定稿游標／未涵蓋視窗摘要，OPFS run 歷史管理折疊；串流 rows 與未涵蓋視窗明細改由主逐字稿頁的獨立即時區呈現，使用 DOM text nodes 並限於目前 topic/session 投影，不寫入持久會議逐字稿或 PM 狀態，也不與正式分段自動合併／去重。OPFS 歷史載入的 snake_case 身份欄位已正規化；切換 topic/session 清除失效 feed；恢復歷史時標示 run/revision，狀態不再把定稿游標稱為保存時間，且以單一狀態列播報進度，避免重建整個 feed 造成重複螢幕閱讀器播報。程式與 UX 獨立複核已完成，修正後的 Chrome 畫面以既有 OPFS run 驗證載入及投影；`verify_local_stt_contract.js`、`verify_local_stt_stream.js`、`verify_dashboard_microphone_backpressure.js`、`verify_dashboard_transcript_tags.js` 及 `git diff --check` 通過。未啟動模型／麥克風，因此真實新辨識片段的即時更新尚未驗收。
- **串流詞級結果組句顯示（2026-12-11）**：worker 使用 Whisper word timestamps，stitcher 因此保存逐詞列，原 UI 將每詞分行顯示。新增呈現用組句器：中文／日文相鄰詞不加空格，英文／數字詞以空格連接；標點、說話者改變或詞間停頓超過 900 ms 時分句；混有暫定詞的句子仍標暫定。小數點、常見英文稱謂、小撇號、連字號及引號有對應黏合規則。畫面顯示每句相對起訖時間。只在 UI 合併呈現，OPFS 詞級列、原始時間與 finalized 狀態不改寫。`verify_local_stt_stream.js` 的中英、標點、停頓、說話者、時間與狀態合成案例通過；Chrome 以既有 13 列 OPFS run 確認顯示為 2 句，控制區仍保持精簡。未啟動模型／麥克風，真實辨識文字與分句觀感仍待實際收音確認。
- **串流分析視窗降延遲嘗試（2026-12-11）**：依負責人要求將預設視窗由左側上下文 2 秒、核心 1 秒、前瞻 0.5 秒調為 1+1+0.5 秒；恢復 run 的前置音訊長度同步改為 1 秒。每次重疊分析音訊由最多 3.5 秒降至 2.5 秒，推論觸發節奏仍每秒一次、前瞻仍 0.5 秒；因此是降低每輪處理量與定稿等待水位，不代表已量到端到端延遲改善。較短左上下文可能影響片段邊界辨識與拼接穩定性；需以同一音訊比較辨識錯誤、重複／漏詞及實際延遲。`verify_local_stt_stream.js` 已更新預設值、視窗裁切與 resume pre-roll 斷言通過；尚未執行模型／真實音訊比較。
- **串流分析核心區間調整為 3 秒（2026-12-11）**：依負責人指示，保留 1 秒左上下文與 0.5 秒前瞻，將核心區間／觸發間隔由 1 秒調為 3 秒。`verify_local_stt_stream.js` 合成驗證通過。此設定會將單輪最大音訊由 2.5 秒增至 4.5 秒、推論間隔由 1 秒增至 3 秒；若推論成本隨音訊長度近似線性，理論上每分鐘送入推論的總音訊量由約 150 秒降至約 90 秒，但首輪觸發及 UI 更新會更晚／更稀疏，單輪延遲也可能上升。這只是負載估算，尚無相同真實音訊 A/B 效能或辨識品質證據，不能宣稱已改善。
- **串流視窗試調為 2+10+0.5（2026-12-11）**：依負責人要求，預設左上下文 2 秒、核心區間／觸發間隔 10 秒、前瞻 0.5 秒。以現行 1+3+0.5 為基準，單輪分析長度由最多 4.5 秒升至 12.5 秒，推論頻率由每分鐘約 20 輪降至約 6 輪；若成本與輸入音訊長度近似線性，估算每分鐘處理音訊量由約 90 秒降至約 75 秒（約減 17%）。首輪送出預計由錄音後約 3.5 秒延至約 10.5 秒，後續更新間隔由 3 秒增至 10 秒，單輪推論時間可能增加。依負責人要求，本次不執行驗證；真實延遲與辨識品質尚未實測。
- **串流視窗改為 1+5+0.5（2026-12-11）**：依負責人要求，左上下文 1 秒、核心區間／觸發間隔 5 秒、前瞻 0.5 秒。相較 2+10+0.5，首輪送出預計由錄音後 10.5 秒提前至 5.5 秒，更新間隔由 10 秒縮短至 5 秒；單輪分析長度由 12.5 秒降至 6.5 秒、每分鐘推論次數約由 6 輪增至 12 輪。若成本與音訊長度近似線性，每分鐘送入模型的音訊約由 75 秒增至 78 秒。依負責人要求，本次不執行驗證；真實延遲與辨識品質尚未實測。
- **即時逐字稿簡體輸出修正（2026-12-11）**：Whisper `language: "chinese"` 指定辨識語言但不限定繁體字形，原串流 Worker 直接將模型文字存入 OPFS，故繁簡混出。看板現在於 Worker 回覆進入串流／批次保存前，以本機 vendored OpenCC `cn → twp` 詞彙轉換；句子組合後再執行一次詞組轉換，讓既存 OPFS run 顯示也符合臺灣繁體。轉換器缺失時 STT 拒絕啟動，避免靜默退回簡體。`verify_local_stt_traditional.js` 覆蓋簡繁字、臺灣詞彙、句子跨詞組合、時間 metadata 保留與看板接線；合成轉換與串流驗證通過。Chrome 確認轉換器可載入，STT 模型亦已就緒；尚未用真實收音確認逐字稿文字。
- **錄音入口詢問是否啟用 STT（2026-12-11）**：開始錄音時若本機 STT 關閉，先顯示頁內確認對話框。未設定工作區時，錄音走 OPFS 必須啟用 STT；使用者確認後記住本次錄音意圖，模型就緒即自動開始，不需再次按錄音。有工作區時可選擇啟用 STT，或直接錄音並將音訊保存到工作區（不即時轉錄）。模型載入中一律不啟動麥克風；待啟動意圖綁定目前主題、場次與工作區，切換場次、開啟工作區選擇器或手動停止 STT 時取消，切離再切回也不會復活；OPFS 初始化後、呼叫麥克風 API 前再次核對 STT 與啟動權杖，避免停止 STT 後延遲開麥。STT 初始化採單一共用 promise，重複按錄音或確認不會建立第二個 Worker。一次性「不啟用 STT 繼續」選擇會在錄音入口立刻消耗，避免 STT 狀態改變後略過下一次詢問。`verify_dashboard_recording_stt_prompt.js`、`verify_dashboard_recording_session_binding.js`、`verify_dashboard_microphone_backpressure.js`、`verify_dashboard_pending_confirmation.js` 與 `git diff --check` 通過；均為程式／合成驗證，未驗 Chrome 真實對話框、模型載入或麥克風行為。
- **錄音確認視窗繁體文案校正（2026-12-11）**：標題精簡為「開始錄音」；未連結工作區時說明音訊會暫存於瀏覽器，STT 模型載入完成會自動開啟麥克風並錄音，主按鈕標為「載入並開始錄音」、取消按鈕標為「取消錄音」。已連結工作區時則明確區分「啟用並開始錄音」與「直接錄音」；後者只保存音訊，不即時轉錄。`verify_dashboard_recording_stt_prompt.js` 對繁體用語及按鈕／行為一致性新增斷言並通過；尚未以 Chrome 實際檢視字型換行或按鈕版面。
- **錄音 STT 路徑統一與 OPFS 音訊匯出（2026-12-12）**：本機 STT 啟用後，不論是否已授權工作區，麥克風 PCM 都先依同一 OPFS 持久化／串流推論流程處理；串流預設依負責人指示改為左上下文 2 秒、核心／步進 5 秒、前瞻 0.2 秒。已授權工作區時，另以固定 60 秒 WebM 檔案分段寫入 inbox，這是保存／Agent 交接粒度，不再作為 STT 更新間隔，也移除使用者可調的 30／60／120 秒選項；未啟用 STT 而直接錄音仍使用工作區 MediaRecorder 保存。看板可直接從 OPFS 匯出所選或最新麥克風 run 的 WAV，不必重新載入模型；PCM 只留在瀏覽器本機，下載由使用者瀏覽器處理。依負責人先前指示，本次不執行驗證；工作區雙寫、瀏覽器匯出及實際辨識尚未驗收。

### ISSUE-044 設計跨場次聲紋辨識庫（未來能力）

- **背景與目前狀態（2026-12-11）**：現有 `speakers_directory.json` 是主題層級的講者名冊，保存講者 ID、姓名、角色及 PM 鎖定狀態；它不保存或比對聲學聲紋。非串流逐字稿雖有單段分講者程式，串流短視窗目前略過跨窗講者推斷。看板原有「同主題多場次共用聲紋庫」文字容易造成能力已存在的誤解，已改為「目前主題的講者名冊」。跨場聲紋辨識列為未來能力，未納入目前 MVP 能力宣告。
- **目標**：在明確定義產品用途及資料治理規則後，評估並設計以聲學特徵進行跨場次講者比對的能力，與人工講者名冊及逐字稿校正清楚分界。
- **完成條件**：記錄可驗收的辨識／未知講者門檻與錯誤處理；定義聲紋建立、同意／告知、儲存位置、存取控制、保留與刪除、跨主題隔離及人工更正流程；評估本機處理、模型／效能成本與目標瀏覽器限制；取得專案負責人對產品範圍及資料治理方案的核准；建立使用合成及經授權資料的驗證計畫。未完成決策與核准前不得把現有名冊描述為聲紋辨識，也不開始收集聲紋資料。
- **建議負責角色**：AI／管線工程、UX、隱私／資料治理、QA；實際負責人待指派。
- **依賴**：ISSUE-043；資料治理與產品範圍核准。
- **狀態／優先順序**：`Open`／未排定；未開始實作。
- **本次標示修正驗證（2026-12-11）**：看板僅將誤導性的聲紋庫標示改為主題講者名冊，人工新增／校正控制保留。`node agent_pipeline/verify_dashboard_speaker_editor.js` 與 `git diff --check` 通過；獨立唯讀複核核准。驗證為合成資料與程式檢視，不代表瀏覽器 FSA 寫入／重載或任何聲紋辨識能力已驗收。

## 建議處理順序

依專案負責人已確認的方向，先完成 user stories（ISSUE-008）和測試計畫（ISSUE-009），再準備合成資料與隔離測試環境（ISSUE-001、ISSUE-002）及可點擊原型（ISSUE-011）；之後執行新手測試並依證據調整介面（ISSUE-004）。真實資料操作前須完成狀態完整性修正（ISSUE-005、ISSUE-010）；再完成真實音訊分析介面／憑證方案（ISSUE-006）和端到端驗證（ISSUE-003）。
