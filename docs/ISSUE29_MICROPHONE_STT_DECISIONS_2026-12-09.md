# 麥克風本機 STT 決議與問題定義（2026-12-09）

## 狀態

產品決議已核准；實作尚未完成。專門追蹤 Issue：[GitHub #29 — US-005 麥克風錄音持久化與 STT 回壓分離](https://github.com/takowblu/stt_meeting_dashboard/issues/29)。母功能 Issue [#11](https://github.com/takowblu/stt_meeting_dashboard/issues/11) 保持 open。使用者指定新 session 由團隊投票選定起始 Issue，並表示應優先考慮 #29；這是優先建議，投票仍待進行。

## 已核准決議

### 模型選擇

- 目前優選：`onnx-community/whisper-large-v3-turbo_timestamped@b3f77bf9a8c4d5ea3415827033d1ffea7955fd9a`，單一模型執行。
- 備案：`markno5/Breeze-ASR-25-ONNX@0b36e70f4eeb88a5c0c14124cdf530511bb222e3`。只在優選模型不可用或後續決策要求時評估；不與優選模型同時載入。
- 依據：候選比較檔中 Breeze 的文字差異指標較低，但其參考 SRT 明確不是 ground truth；Chrome 中 Breeze 初始化／buffer 配置曾失敗。large-v3-turbo 在指定 Chrome profile 成功載入並顯示串流文字。因此本決定優先考慮可實際啟動的初始稿路徑，不宣稱辨識品質勝出。比較資料位置：`錄音測試檔/_stt_acceptance/asr-stream-stitch-prototype-20261208-tainan-a/candidate_runs/candidate_comparison.md` 與 `.json`。
- 這項模型決定不核定延遲、峰值記憶體或品質門檻；效能與品質分別由 #28、#23 管理。

### 錄音期間持久化

- 麥克風音訊須在錄音期間以單調順序寫入瀏覽器管理的 OPFS，格式為原始單聲道 Float32 PCM，並以 recording ID 綁定 run。
- 每個已成功寫入 OPFS 的音訊區塊才算「已保存」；暫存 run 不要求 File System Access API 目錄授權。
- 此處「實體化」指寫入本機瀏覽器管理的持久儲存，不代表建立使用者指定資料夾中的一般音訊檔。OPFS 來源保留到 run 已完成或可恢復資料安全後。
- 音訊保存與 STT 推論分離：擷取／持久化保持有序；辨識端按 OPFS 游標循序讀取有限大小區塊，避免將整段待辨識 PCM 留在記憶體。分別追蹤已保存來源游標與已辨識／已提交游標。
- 若 OPFS 寫入失敗、配額不足或擷取緩衝仍滿載，介面須安全停止並顯示精確已保存終點及未保存範圍，不得暗示未落盤資料可恢復。

### 緩衝溢位定義

AudioWorklet 將即時 PCM 暫存在約 10 秒容量的記憶體環形緩衝，等待主執行緒取走。既有流程雖先把每個一秒區塊寫到 OPFS，卻還要等待 `run.push()` 完成推論／重試後才回覆 ack。若辨識速度持續慢於錄音速度，Worklet 無法取走已傳出的區塊，新音訊便持續堆在環形緩衝。緩衝滿載時，舊程式將觸發滿載的輸入 block 丟棄並停止串流；因此「來源已保留」最多只對成功寫入 OPFS 的部分成立。

2026-12-09 桌面 Chrome 麥克風實測使用暫存 run、未要求目錄授權。單一 large-v3-turbo WebGPU q4f16 成功載入並短暫顯示字幕；約 12 秒後出現緩衝滿載提示。錄音計時器約 00:00:12，字幕來源游標卻約 00:03:23，時間軸需在修正後重新驗證。停止 STT 後觀察到 VRAM 約 106 MiB / 4096 MiB。這只證明初始化和短暫字幕呈現；持續擷取、時間軸、EOF、模型品質及效能尚未通過。獨立程式審查核對了 ack 等待推論及溢位 block 遺失路徑；沒有重跑程式測試。

處理原則是解除「模型速度決定擷取速度」的耦合，而非單純放大記憶體：先有序落盤，再由有界記憶體讀取器追上推論。若持久化本身慢於即時來源，有限緩衝終究可能滿載；該條件仍須明確停錄、保存實際可恢復範圍並回報，不可靜默丟棄或宣稱完整錄音。

## Issue 關係與驗收邊界

- #29：麥克風 OPFS 持久化、擷取／推論回壓分離、保存游標、慢推論與儲存失敗驗證，以及 Chrome 麥克風重測。
- #11：M4A 與麥克風共用本機串流辨識的母功能驗收，保持 open。
- #27：音訊外傳／隱私封包檢查；#28：效能量測及門檻核定；#23：ASR 品質與 PM 可讀性。這些是獨立放行工作，不應造成 #29 程式提交的驗收輪迴。

## 來源

- `docs/USER_STORIES.md`：US-005 AC2、AC2.2、AC3。
- `docs/LOCAL_STT_DATA_CONTRACT.md`：OPFS run、來源時間、checkpoint 與 canonical transcript 規則。
- `docs/MVP_ACCEPTANCE_MATRIX.md`：US-005 驗收列。
- `agent_pipeline/AGENT_RUNBOOK.md`：音訊來源與本機處理流程。
- `docs/CHROME_MANUAL_ACCEPTANCE.md`：真實麥克風瀏覽器驗收限制。

## 2026-12-11 實際錄音備份與工作區保存重試觀察

使用者完成 `001-semantic-01.m4a` 外放與錄音，將頁面下載的音訊存至 Downloads 並試聽，回報聲音較矇但仍可能辨識。唯讀核對 `seg_001.webm`、`seg_002.webm` 均為 575,098 bytes，SHA-256 都是 `BFE3B426B5D705442695268E2F5A6A70E659CA3015A72E78265FD50D2F6DF4D1`，代表兩個下載檔案位元組相同；沒有讀取或複製音訊內容。

Dashboard 顯示「保存失敗，待重試」並阻止一般錄音重新開始。程式檢視發現，`retryFailedRecordingSave()` 直接沿用錄音開始時捕獲的 `failed.target.rootHandle`，沒有重新要求目錄授權；若該 handle 為 null，`saveChunkToInbox()` 會退回下載備份並回傳失敗，`failedRecordingSave` 仍保留，因此按鈕可能再產生下載副本，不能修復場次 `audio/inbox` 的保存狀態。此為程式路徑推論，沒有點擊重試按鈕，也沒有向正式場次寫檔。使用者自行重新整理後，一個看板視圖顯示一般「開始錄音」可用；本機 STT 串流按鈕則因模型未載入而停用。重新整理清除的是頁面記憶體中的失敗鎖，不證明音訊已保存到場次。

同一瀏覽器畫面另顯示 OPFS 游標：保存 82,920 ms、辨識讀取 81,000 ms、提交 80,000 ms；已載入的 run `run-2fbcdf19-6789-4a2a-8f21-f70ae87aae22` 只有一筆定稿，時間 00:00:00、長度 460 ms。UI 將該 run 標成 `M4A`，目前沒有證據把它的來源與 Downloads 的兩個 WebM 逐段對應；此輸出不足以比較參考 SRT 的事件順序／相對間隔，也不代表 ASR 品質或時間驗收通過。使用者表示看板沒有有用資訊；此觀察與目前單筆輸出一致。

三位代理一致建議不重錄、不重複按目前重試；先保留 Downloads 中已核對的檔案，且不寫入未授權的正式會議資料。代理對失敗狀態應由重新授權後重試、或經使用者確認結束並解除鎖定，沒有形成單一產品決策；這項狀態轉移在負責人裁決前不改寫。未驗證目標 Chrome 的檔案授權、Worker 匯入或真實辨識品質。
