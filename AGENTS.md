# 專案指引

本專案是以靜態 HTML/JavaScript 看板、本機 JSON 資料和 PowerShell Worker 組成的會議追蹤工具。依任務讀取必要文件，不要求每次變更都載入整份專案文件。

## 開始工作

- 先檢查 Git 狀態與適用的 `AGENTS.md`，確認工作目錄及既有修改。
- 以 `docs/ISSUES.md` 的狀態、決策、依賴和授權紀錄為工作依據。需要程式或文件修改的 Issue 使用 `codex/issue-<id>-<short-description>` 分支，提交訊息包含 Issue ID。
- 修改看板流程時，閱讀相關 User Story；修改 Worker、狀態合併或檔案發布時，閱讀 `agent_pipeline/AGENT_RUNBOOK.md` 和相關資料契約。

## 資料與驗收界線

- 一般測試與驗證使用 `test_workspace/` 合成資料，不修改正式會議資料，也不把真實會議內容複製到測試區。
- Worker 獨占寫入 `session_state.json`；PM 前端獨占寫入 `pm_state.json`。發布時合併最新狀態。不得讓兩者共寫同一狀態檔。
- Mock fixture 只能證明合成流程，不得描述為真實音訊辨識或模型能力。
- 區分腳本／靜態檢查證據與實際瀏覽器操作證據。錄音、File System Access API、目錄授權及重新載入保存，只有在目標瀏覽器實際操作後才可標示驗收完成；受阻或未執行的項目須如實記錄。
- 真實會議資料、憑證、外部費用、部署、權限擴張及難以復原的資料操作，依 `docs/ISSUES.md` 要求取得明確核准。

## 修改與驗證

- 優先做範圍最小且符合已記錄決策的修改；產品狀態語意或資料契約不明時，先記錄問題與依賴，不自行改寫規則。
- 使用與修改相符的既有驗證工具：PowerShell Worker／狀態變更可參考 `agent_pipeline/verify_state_contract.ps1`；看板狀態合併可參考 `agent_pipeline/verify_dashboard_state_merge.js` 與 `agent_pipeline/verify_dashboard_pending_confirmation.js`。
- 完成時記錄改動範圍、實際執行的驗證及結果、未解限制，並更新對應 Issue。沒有執行的驗證不可宣稱通過。
