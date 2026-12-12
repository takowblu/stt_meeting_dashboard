# Agent 結果瀏覽器匯入驗收

本目錄只含虛構內容，用於在目標 Chrome 驗證原生 JSON 選檔與瀏覽器暫存工作區（OPFS）的匯入流程。音訊檔位元組是合成字串，不是可播放錄音，也不代表 STT 或 Agent 品質。

## 操作

1. 以本機 HTTP server 從 repository 根目錄提供網站；使用 `localhost` 或 `127.0.0.1`，讓 Chrome 提供 OPFS secure context。此 server 僅供開發驗收，不是使用者端依賴。
2. 開啟 `/test_workspace/agent_result_browser_acceptance/opfs-seed.html`，按「建立合成 OPFS 場次」。helper 只新增 `browser-qa-agent` 主題，保留其他暫存工作區資料，完成後導向 `/dist/index.html` Dashboard。
3. 在 Dashboard 確認「瀏覽器暫存工作區」及 `browser-qa-agent` 場次，再按「匯入 Agent 結果」。
4. Chrome 原生選檔器選取本目錄的 `agent-result.json`。成功時應顯示 `seg_browser_qa r1` 已驗證並發布，並在逐字稿、摘要與待確認清單看到合成資料。
5. 返回 helper 頁按「移除合成 OPFS 場次」，確認只移除 QA 主題；其他暫存資料應保留。

此操作只證明目標 Chrome 的合成匯入與暫存保存流程。請另外記錄 OS、CPU、Chrome 版本與實際 UI 結果；不要宣稱麥克風或 STT 模型通過。
