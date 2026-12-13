# Mac 開發與跨平台驗證

本專案的交付目標是部署型瀏覽器優先網站。Chrome 網頁端負責錄音、本機 STT、Agent 結構化結果匯入與驗證、狀態更新及看板呈現。一般使用者不需安裝 PowerShell、Node.js、桌面程式或外掛；本機 STT 模型是唯一允許另外下載的執行資料。

目前 repo 仍包含 PowerShell Worker、管理腳本和舊 verifier；它們是遷移參考，不是部署網站的啟動、操作或驗收步驟。網站端 JavaScript 遷移由 [GitHub Issue #39](https://github.com/takowblu/stt_meeting_dashboard/issues/39) 追蹤；PowerShell/macOS Issue #35 已 superseded。Node.js 只供開發者執行合成 verifier，不是使用者端依賴。

## 部署架構與瀏覽器界線

- 部署驗收使用 HTTPS 網址。麥克風與 File System Access API 需要安全來源和使用者明確授權；`file://` 下的操作不作為部署驗收。
- Chrome 網頁端使用 MediaRecorder／瀏覽器 Worker 執行錄音與本機 STT。未選資料夾時，OPFS 暫存完整工作區資料；選取本機資料夾後，索引與場次讀取、重新載入、背景更新和發布都經由 `browser_workspace_store.js` 讀寫已授權目錄。部署來源不提供使用者會議資料。瀏覽器暫存可能因使用者清除網站資料或瀏覽器儲存空間回收而消失。
- 第一階段 Agent 結果由瀏覽器匯入結構化 JSON。雲端 Agent API、隱私、授權與費用需另行決策，不是 #39 的前置條件。
- 資料處理在網站頁面開啟時執行。頁面關閉後的背景處理不在目前目標內。
- File System Access API 權限可能被撤回或因重啟而需重新授權；驗收須涵蓋重新載入、重選目錄與保存失敗的處理。

## 平台目標與現有證據

| 平台 | 目標 | 目前證據與狀態 |
| --- | --- | --- |
| Intel x64 Mac | 第一個 Chrome 部署驗收基準 | macOS 13.7.6、x86_64、Node.js v24.22.3（開發驗證工具）。目前 JavaScript verifier 37 項通過、15 項失敗；同一批 15 項亦在基線版本失敗。Chrome localhost 已實際建立 OPFS 測試主題／場次並確認重載可恢復；正式 HTTPS、麥克風錄音、本機模型推論及 FSA 資料夾操作仍未驗收。 |
| Apple Silicon arm64（M 系列） | 與 Intel Mac 同等功能 | 尚無原生 arm64 實機證據；不得以 Intel 或 Rosetta 結果推定支援。 |
| Windows Chrome | 跨平台瀏覽器回歸 | 尚未驗收網站端流程；Windows 測試不再以 NTFS/PowerShell Worker 語意作為產品驗收。 |

完整目標由 GitHub Issue [#33](https://github.com/takowblu/stt_meeting_dashboard/issues/33) 追蹤，網站端遷移由 #39 追蹤，平台驗收由 #36–#38 追蹤。Issue 只透過 GitHub API 讀寫。

## 開發驗證工具

Node.js 可用於開發者執行合成 verifier，並非網站使用者的安裝需求。此 repo 提供直接使用 Node 執行的驗證命令，不要求 npm：

```sh
node scripts/run-js-verifiers.js
```

也可執行單一 verifier：

```sh
node agent_pipeline/verify_dashboard_state_merge.js
```

合成資料只能證明測試涵蓋的程式邏輯，不代表真實麥克風、本機模型推論、Agent 品質或瀏覽器檔案權限已通過。

部署打包使用 `node scripts/build-static-site.js`，輸出 `dist/`；該目錄只包含靜態網站及 vendored runtime，會排除工作區、會議資料與 PowerShell 工具。部署後的使用者只需 Chrome，不需要 Node.js 或 npm。正式部署網址需使用 HTTPS。

目前 PowerShell Worker 尚未完成 JavaScript 遷移，因此歷史 PowerShell verifier 仍可用於比較舊流程。2026-12-12 曾以官方 PowerShell 7.5.4 x64 暫存壓縮包（核對官方 SHA-256，未安裝到系統）在 macOS 13.7.6 執行 `agent_pipeline/verify_state_contract.ps1`，合成驗證通過。此結果只記錄舊 Worker 的合成行為，不是新部署目標的驗收條件。Node verifier 的 15 個失敗項目與基線版本相同；合成測試通過不代表任何目標平台的完整 Chrome 驗收。

## 部署 Chrome 人工驗收

使用獨立合成工作區與部署 HTTPS 網站，逐項記錄 Chrome、macOS、CPU 架構、模型 revision 與推論後端：

1. 開啟部署網址，授權麥克風與工作區目錄。
2. 錄音並確認即時本機 STT；確認模型下載/快取、逐字稿與音訊保存。
   - 麥克風停止時，確認所有音軌停止後才由 AudioWorklet 凍結來源終點；核對 OPFS 實際保存游標與終點。完整保存但逐字稿尚未完成時，畫面應表明音訊已保存、逐字稿待完成。單純處理積壓不作為失敗門檻；只有保存不完整、終點未知或使用者狀態不清時才記錄相應問題。
3. 重新載入頁面、重新授權工作區，確認資料與待處理狀態可恢復。
4. 在瀏覽器匯入有效 Agent JSON，確認網站端驗證來源、revision 和引用，並呈現可回查的結構化資料。
5. 匯入格式錯誤、來源不符、過期及重複結果，確認拒絕且保留原始檔與既有 PM 狀態。
6. 測試目錄/麥克風權限拒絕、保存中斷與頁面重載；記錄錯誤回復結果。

使用合成工作區，不用真實會議內容。Mock STT 不得作為實際辨識品質證據；Node verifier 不得作為 Chrome 操作證據。
