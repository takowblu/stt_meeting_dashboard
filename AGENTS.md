# 專案指引

本專案目標是可部署的瀏覽器優先會議追蹤網站：Chrome 處理錄音、本機 STT、Agent 結果匯入／驗證與資料呈現。不選本機資料夾時仍須以 OPFS 瀏覽器暫存區完整工作；選資料夾是可選的保存位置。使用者不需安裝 PowerShell、Node.js 或桌面工具；本機 STT 模型是唯一允許額外下載的執行資料。現有 PowerShell Worker 是待由網站端 JavaScript 取代的過渡實作（GitHub #39）。依任務讀取必要文件，不要求每次變更都載入整份專案文件。

## 開始工作

- 先檢查 Git 狀態與適用的 `AGENTS.md`，確認工作目錄及既有修改。
- 以 GitHub Issues（https://github.com/takowblu/stt_meeting_dashboard/issues）的狀態、決策、依賴和授權紀錄為工作依據，僅透過 GitHub API 讀寫 Issue，不用網頁介面追蹤或更新；不要使用 `docs/archive/ISSUES_ARCHIVE.md` 作為現行狀態。需要程式或文件修改的 GitHub Issue 使用 `codex/issue-<number>-<short-description>` 分支，提交訊息包含 Issue 編號。
- GitHub API 憑證由被 `.gitignore` 排除的根目錄 `.env` 提供：`GIT_KEY` 是 token，`GIT_REPO_URL` 是 repository URL。API 連線失敗時，先確認這兩項存在，再檢查網路連線及 REST API HTTP 狀態；不得只根據 shell 環境變數、`gh` CLI 或 Keychain 沒有憑證就判定 GitHub API 不可用。絕不輸出、提交或記錄 token 值；不得把 `.env` 加入版控。
- 修改看板流程時，閱讀相關 User Story；將 Agent 結果驗證、狀態合併或檔案發布移入網站時，閱讀 `agent_pipeline/AGENT_RUNBOOK.md` 和相關資料契約。除非 GitHub Issue 明確要求維護過渡 Worker，不要新增使用者端 PowerShell／Node 執行依賴。

## 資料與驗收界線

- 一般測試與驗證使用 `test_workspace/` 合成資料，不修改正式會議資料，也不把真實會議內容複製到測試區。
- 狀態檔保留單一寫入者契約：目前過渡期由 PowerShell Worker 寫 `session_state.json`、PM 前端寫 `pm_state.json`；網站端遷移依 #39 由 JavaScript pipeline 模組接手 Worker 狀態與發布，PM 狀態仍由 PM 前端寫入。不得讓兩個模組共寫同一狀態檔。
- Mock fixture 只能證明合成流程，不得描述為真實音訊辨識或模型能力。
- 區分腳本／靜態檢查證據與實際瀏覽器操作證據。錄音、File System Access API、目錄授權及重新載入保存，只有在目標瀏覽器實際操作後才可標示驗收完成；受阻或未執行的項目須如實記錄。
- 真實會議資料、憑證、外部費用、部署、權限擴張及難以復原的資料操作，須在對應 GitHub Issue 中取得專案負責人明確核准後才執行。

## 修改與驗證

- 優先做範圍最小且符合已記錄決策的修改；產品狀態語意或資料契約不明時，先記錄問題與依賴，不自行改寫規則。
- 使用與修改相符的既有驗證工具：網站端狀態遷移以 JavaScript 合成驗證為主；過渡期 PowerShell 契約可參考 `agent_pipeline/verify_state_contract.ps1`。看板狀態合併可參考 `agent_pipeline/verify_dashboard_state_merge.js` 與 `agent_pipeline/verify_dashboard_pending_confirmation.js`。Node.js／PowerShell 是開發驗證工具，不是部署網站的使用者端安裝需求。
- 完成時記錄改動範圍、實際執行的驗證及結果、未解限制，並更新對應 Issue。沒有執行的驗證不可宣稱通過。
