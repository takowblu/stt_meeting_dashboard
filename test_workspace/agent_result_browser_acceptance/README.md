# Agent 結果瀏覽器匯入驗收

本目錄只含虛構內容，用於驗證瀏覽器暫存工作區（OPFS）的 Agent JSON 匯入流程。音訊檔位元組是合成字串，不是可播放錄音，也不代表 STT 或 Agent 品質。

## 自動 Chrome 執行驗證

需要 Node.js 22 或更新版本（開發驗證工具）及已安裝的 Chrome。確保 TCP 8765 和 9222 沒有其他程序使用，然後在 repository 根目錄執行：

```sh
node scripts/build-static-site.js
node scripts/verify_browser_agent_import_chrome.js
```

若環境有 npm，也可用 `npm run verify:browser-import` 執行同一流程。

命令會建置 `dist/`，再啟動隔離的 headless Chrome。測試伺服器只提供建置後的 `dist/` 與本 fixture 目錄，僅綁定 `127.0.0.1`；不會提供 repository root、`.env` 或 `.git`。兩個連接埠若已被占用會明確失敗，不會改用其他連接埠。測試結束時會清理合成 OPFS 主題、Chrome process tree、暫存 profile，關閉伺服器並確認兩個連接埠已釋放。

可用 `CHROME_BIN` 指定 Chrome 執行檔；macOS、Windows 與 Linux 也會嘗試常見安裝路徑。這個命令只供開發驗證，網站使用者不需安裝 Node.js。

Runner 用 `DataTransfer` 把合成 `File` 指派給實際頁面 file input，再派送 `change` 事件。因此它會執行 Chrome 中的網站匯入 handler、OPFS 寫入及重載呈現，但**不會驗證原生檔案選擇器**。它也不驗證實體麥克風、本機 STT 模型推論、HTTPS 部署、File System Access API 授權或其他作業系統。

## 操作

1. 以 `localhost` 或 `127.0.0.1` 提供安全的本機測試 origin，讓 Chrome 提供 OPFS secure context。伺服器只映射建置後的 `dist/` 與本 fixture 目錄到網站路徑；**不要把 repository root 暴露給 HTTP server**。此 server 僅供開發驗收，不是使用者端依賴。
2. 開啟 `/test_workspace/agent_result_browser_acceptance/opfs-seed.html`，按「建立合成 OPFS 場次」。helper 只新增 `browser-qa-agent` 主題，保留其他暫存工作區資料，完成後導向 `/dist/index.html` Dashboard。
3. 在 Dashboard 確認「瀏覽器暫存工作區」及 `browser-qa-agent` 場次，再按「匯入 Agent 結果」。
4. Chrome 原生選檔器選取本目錄的 `agent-result.json`。成功時應顯示 `seg_browser_qa r1` 已驗證並發布，並在逐字稿、摘要與待確認清單看到合成資料。
5. 返回 helper 頁按「移除合成 OPFS 場次」，確認只移除 QA 主題；其他暫存資料應保留。

此操作只證明目標 Chrome 的合成匯入與暫存保存流程。請另外記錄 OS、CPU、Chrome 版本與實際 UI 結果；不要宣稱麥克風或 STT 模型通過。
