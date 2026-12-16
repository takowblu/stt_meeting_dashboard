# 第一階段新手操作測試計畫

本計畫用於檢視第一階段已確認的 PM 與高階經理 user stories。測試先觀察現有看板，再用合成資料的可點擊前端原型測試尚未實作的流程；這是形成性評估，不以小樣本宣稱整體使用者成功率，也不驗證真實音訊分析品質。

## 受測角色與操作邊界

- 每個角色由一個全新 subagent 試跑：一個扮演熟悉會議工作、但未使用過本系統的 PM／會議主持人；另一個扮演會後閱讀摘要的高階經理。
- 受測 subagent 擔任「介面黑箱測試員」，只取得角色情境、逐項任務指示、前端入口和合成測試資料；不提供程式碼、專案文件、預期結果或正式工作區存取。
- 黑箱測試員只能使用一般使用者可見的介面，不得讀原始碼、資料檔或使用 DevTools、終端機、API 等內部檢查方式。任務描述目標，不暗示控制項位置或操作步驟。
- 主持人只朗讀任務並以中立問題回應，不示範或代為操作；觀察結果需記錄實際操作路徑、停頓、錯誤、求助、原話／理解及未觀察項目。
- 黑箱測試只評估可見介面、理解和操作結果。若要確認資料寫入、重新載入後保存或 Worker 處理，另由 QA 在獨立案例中檢查，不以黑箱結果推論內部正確性。
- 第一輪不使用真實會議音訊。測試需要的逐字稿與 AI 分類結果均為合成或預置資料。
- 受測者是 subagent，不需執行人類受測者同意流程；可保存其操作軌跡和回覆供分析。測試資料仍與正式場次隔離。

## 測試分段

### 第一段：觀察現有看板

使用可重置的測試工作區檢視目前操作是否容易理解，任務只涵蓋已實作行為：

- 找出一筆待確認事項，說出目前缺少的資訊，並找到可複製的釐清問句。
- 修正一筆待確認事項的標題，完成後說明畫面上出現了哪些變化。
- 找出一筆已拍板事項，說明目前能看到哪些負責人、期限及來源資訊。
- 透過現有 Markdown 匯出摘要，找出已拍板與待確認項目，說明摘要目前呈現哪些欄位。

觀察者需把目前功能和已同意的 user story 分開。現有畫面支援待確認事項標題及分類修正，並留存 AI 原值／PM 值／時間；另有正式風險、待升級事項、AI 風險提示與 PM 決策歷程的獨立工作區。分類為「風險候選」不會自動升格，必須另由 PM 確認。標題修正不改寫原 AI 釐清問句。Markdown 匯出程式路徑已包含正式風險、AI 風險提示與待升級事項；需以有代表性的合成資料操作匯出並檢視內容後，才可視為該項 UI 驗收完成。不得把空清單呈現或合成資料當成真實 Agent 分析證據。

### 2026-12-14 瀏覽器操作證據（IAB localhost）

- 由靜態建置產物在 localhost 啟動看板，使用瀏覽器暫存的合成工作區 `browser-temp-check`；建立場次 `codex_delivery_20261214`，重載後場次仍存在。
- 手動新增合成待確認事項，將分類從未分類改為行動，再改為風險候選；UI 明確說明分類本身不確認事項或升格風險，並顯示 PM／時間歷程。
- 透過明確的 PM 確認表單將該合成候選升格為正式風險，重新載入後正式風險、來源關聯與決策歷程仍存在。
- 風險與升級工作區可見正式風險、待升級事項、AI 風險提示與 PM 決策歷程分區；本次沒有 Agent 產生的 AI 風險資料，因此只驗證區域存在，沒有驗證 AI 提示呈現內容。
- 這是實際瀏覽器操作證據，但瀏覽器為 IAB，並非目標桌面 Chrome。未操作麥克風、STT 模型、Agent JSON 匯入、FSA 目錄授權或正式資料；不代表這些功能已驗收。
- 另以 repo 的 `scripts/verify_browser_agent_import_chrome.js` 在隔離 headless Chrome 中實際驗證 OPFS session-state 初始化、合成 Agent JSON 匯入／發布、重新載入呈現及 fixture 清理；結果通過。該腳本以 DataTransfer 注入檔案，不測原生檔案挑選器、麥克風、STT 模型、HTTPS 部署或其他平台。

### 2026-12-15 FSA／麥克風授權邊界驗證（IAB localhost）

- 專案負責人授權 FSA 測試範圍僅限 `test_workspace/`。在 IAB 透過網站選擇目錄後，介面顯示「目錄直寫已啟用 (test_workspace)」；建立合成主題與場次，重新載入後主題、場次與資料路徑仍可見。這證明本次 IAB localhost 的 FSA 寫入／重載路徑，不代表目標桌面 Chrome 或 HTTPS 部署驗收完成。
- 測試建立的 `test_workspace/Antigravity_Meetings/topics/codex-fsa-qa-20261215/` 和 `workspace_index.json` 已清除；沒有觸碰 `test_workspace/` 以外的位置。
- 麥克風授權限於本機合成聲音回授。IAB 點擊「直接錄音」後停留在「正在確認保存路徑並啟動錄音…」，沒有產生錄音／檔案證據；沒有播放測試聲音或使用真實會議音訊。麥克風回授仍未驗收，不能據此判定產品錄音功能失敗。
- 後續程式修正為錄音啟動流程（取得麥克風、載入 AudioWorklet、恢復 AudioContext、初始化 OPFS）共用取消控制與 60 秒逾時；每次請求綁定主題、場次及工作區。遲到的串流會停止；若 OPFS 初始化在取消後才完成，僅依本次啟動 token 清除完全空白的 run，非空資料或 token 不符時保留。主題、場次或工作區切換也會立即取消普通及延遲啟動並釋放啟動鎖。合成 verifier 覆蓋取消／逾時、延遲初始化清理與保留條件、範圍切換、較新啟動狀態保護。靜態網站建置通過，JS verifier 54 passed / 0 failed，`git diff --check` 通過。這些不取代目標 Chrome 的原生權限提示、實際收音或播放回授驗收。
- 本輪另以 `node scripts/verify_browser_agent_import_chrome.js` 重跑隔離 headless Chrome 合成驗收：OPFS session-state 初始化與重試防覆寫、Agent JSON 匯入／發布、重載後結果呈現及合成 topic 清理均通過；8765／9222 關閉，暫存 Chrome profile 已移除。此流程以 DataTransfer 注入 JSON，只證明 OPFS 匯入發布路徑，不涵蓋原生檔案挑選器、FSA 目錄授權、麥克風、STT 模型、HTTPS 部署或其他平台。
- 先前 IAB 重測無法重新取得目錄選擇器授權，當時未播放聲音或再次啟動麥克風。目標 Chrome 的 FSA 重新授權、實際麥克風與 STT 仍未驗收。
- 同日後續 IAB localhost 重測使用 `test_workspace/mic-loopback-audio.html` 播放 8 秒 440 Hz 合成音；看板按「直接錄音」後仍停在舊版「正在確認保存路徑並啟動錄音…」，未進入錄音中，也沒有音訊檔證據。按「取消啟動」後立即回到停止狀態、開始按鈕恢復。合成音頁確認播放並自動停止；唯讀權限查詢回報麥克風 `prompt`、可見 1 個音訊輸入裝置。沒有使用真實會議音訊、下載模型或授予 FSA 目錄。
- 為此等待情境新增明確提示後，再以 IAB localhost 實際觸發一次：頁面顯示「等待瀏覽器麥克風授權；若未出現提示，請檢查網站權限或按『取消啟動』。錄音尚未開始。」；按取消後立即回到停止並恢復開始按鈕。這驗證 IAB 權限等待提示和取消復原，不能證明麥克風收到合成聲音或錄音成功。IAB 唯讀權限狀態為 `prompt`，且沒有可操作的原生授權 UI。
- 2026-12-15 新增並執行 `node scripts/verify_browser_microphone_capture.js` 三次：在 Chrome 159.0.8154.59 headless（此主機 macOS 13.7.6、x86_64）使用 `--use-fake-device-for-media-stream`、`--use-fake-ui-for-media-stream` 及在 `test_workspace/` 暫時生成的 440 Hz WAV。最新一次以全新 profile、未載入 STT 模型，選擇「直接錄音」；Dashboard 於隔離 OPFS 暫存工作區進入錄音中，停止後找到非零 `audio/inbox/seg_001.webm`（800 bytes）。此前兩次為 814、842 bytes。三次皆清除本次合成 topic/session、臨時 Chrome profile 及 WAV，並確認 8765／9222 埠已釋放。這證明無 STT 時可現場收音並將 WebM 分段保存到瀏覽器 OPFS；它是 headless fake-device 的 Dashboard／MediaRecorder／OPFS 整合證據，不代表實體麥克風、原生授權 UI、語音辨識、STT、FSA 或 HTTPS 驗收。本機沒有 `npm`，因此 package script `verify:browser-mic` 未能在本機以 npm 呼叫；等效的 Node 建置與驗證命令已直接通過。

### 2026-12-15 合成現場收音／本機 STT／Worker 網路中繼資料診斷（隔離 headless Chrome）

- `node scripts/diagnose_live_microphone_local_stt.js` 以 `test_workspace/local_stt/q4-input-guard/meijia-known-utterance.wav` 注入合成 `MediaStream`，在隔離 OPFS run 完成 25 秒收音與本機 STT。48 kHz PCM 共 1,206,016 frames（4,824,064 bytes），OPFS durable cursor 與捕捉終點一致；checkpoint `finalized`、transcript durable、revision 5、62 rows、5 windows、0 failed windows。唯一合成 OPFS topic/session 與錄音 run 已清除，固定埠 8765／9222 已釋放。
- 診斷器透過 CDP 監看頁面與本機 STT Worker，只輸出 target type、hostname、HTTP method、MIME、`hasPostData` 及傳輸 byte 中繼資料；不讀取或保存 request／response body。首次新 profile 模型載入期間觀察到 Worker 對 `huggingface.co` 與 `us.aws.cdn.hf.co` 的 GET，回應傳輸量合計約 764 MB；沒有觀察到 POST。此後同一隔離 profile 的快取執行沒有外部請求。Content-Length 缺席時 request bytes 顯示 0 不能證明無上傳；本次只使用合成 TTS，不能代替 #27 對實際現場音訊路徑的放行證據。
- 診斷工具必須在 STT Worker 初始化期間啟用 CDP `Target.setAutoAttach`，且在開始麥克風前關閉新 target 附加。先前整段保持附加時，雖 `getUserMedia` 返回並建立音軌，`AudioWorklet.addModule` 約 60 秒後失敗；限制附加範圍後，AudioWorklet 與合成串流正常。這是診斷器隔離設定的修正，不是實體麥克風故障證據。
- 證據等級：Chrome 159 headless、macOS x86_64、合成音訊的端到端程式整合；不代表桌面 Chrome 原生權限 UI、實體麥克風、自然語音／STT 品質、HTTPS、FSA、Apple Silicon 或 Windows 驗收。

### 2026-12-16 桌面 Chrome 麥克風／OPFS 重載（localhost）

- 環境：使用者安裝的桌面 Chrome 159.0.8154.59；macOS 13.7.6、x86_64；測試網站為 `http://127.0.0.1:8765/dist/index.html`。使用 Chrome 內建麥克風，資料只寫入此 Chrome 的 Browser Temporary Workspace，未選擇 FSA 目錄。
- 合成主題／場次：`codex-live-mic-qa-20261216`／`2026-12-15_kickoff`。從 `test_workspace/mic-loopback-audio.html` 播放 8 秒 440 Hz 合成音；測試頁回報播放完成。Dashboard 停止錄音後顯示 OPFS 原始音訊保存至 21,840 ms、已切出 1 段，run `run-d7d8bffa-0241-4d45-a98c-83a7b306a9f2` 顯示 `finalized`。這是桌面 Chrome 實際麥克風與 OPFS UI 路徑證據；沒有直接比對保存音訊位元或證明內建麥克風收到特定播放波形。
- 以同源唯讀檢查頁讀取這個合成 Chrome OPFS run：`source-audio.pcm` 為 4,193,280 bytes／1,048,320 frames，48 kHz；`capture-endpoint.json` 為 `capture_saved`，持久游標等於終點 21,840 ms。`seg_001.webm` 為 350,954 bytes，Chrome 解碼長度 21.72 秒。逐字稿 `seg_001.r1.json` 有 8 列，第一列時間為 29,380–29,980 ms，其餘 7 列皆為 29,980–29,980 ms；佇列狀態 `done`，`source_audio` 為 null。這確認顯示的超界時間戳確實超出保存 WebM 長度，並非兩種音訊計時來源不同所致。
- 在桌面 Chrome 以相同 9.37 秒合成中文語音再次透過內建麥克風錄音：run `run-f648c8fb-c487-4306-af1b-7939aac02b1a`，OPFS 保存 24,597.33 ms、48 kHz、1,180,672 frames。對保存 PCM 只計算波形能量，整體 RMS 0.01168、peak 0.42526，故不是全零靜音；能量非零不能證明錄到指定語句。5 個即時視窗全拒絕，回傳首詞時間戳分別為 `[10.38, 10.38]`、`[14.38, 14.38]`、`[14.38, 14.38]`、`[14.38, 14.38]`、`[13.16, 13.16]` 秒，視窗長 5,200–7,200 ms，全部零長度且超界。工作區 `seg_004.webm` 解碼 24.54 秒，整段 STT 首詞時間戳 `[29.98, 29.98]` 秒，Worker 拒絕且沒有保存逐字稿。這證明本次測試輸出的時間戳契約錯誤並由 guard 正確阻擋；因無法證明麥克風確實收到參考語句，不能據此判定語音辨識品質或根因。run 與音訊仍留在 Browser Temporary Workspace，沒有刪除。
- 在同一桌面 Chrome／q4 WebGPU／固定產品 Worker 直接辨識固定 TTS WAV（9.36775 秒、16 kHz 重採樣），得到參考文字 CER 0%，33 列時間戳皆有效。將同一 PCM 尾端補零至 24,597 ms 後，模型仍返回完整文字，但 33 個詞時間戳全部塌縮至 29.98 秒；Worker guard 拒絕。這把失效定位到長靜音／時間戳解碼，不是固定模型完全無法辨識該句。
- 用產品 scheduler 重播同一 TTS（5 秒 hop、2 秒 left context、200 ms lookahead）：第一個 5.2 秒切窗截斷語句，模型原始文字包含語句前段但詞時間戳全塌縮至 10.38 秒；包含完整句尾的 7.2 秒第二窗時間戳有效；後續靜音窗產生「優優獨播劇場」等幻覺文字，時間戳為 14.38／13.16 秒且越界。將 lookahead 增至 2 秒，第一窗仍以 13.98 秒退化；lookahead 5 秒時，9.37 秒輸入只產生單一 EOF final 窗且結果有效，因此這不是可直接採用的即時切片修正。
- 將保存的麥克風 PCM 旁路重採樣後直接送 Worker，仍只辨識出「我」，首詞 `[29.98, 29.98]` 秒。另一個「Steam Streaming Speakers」輸入錄音的 20.747 秒 PCM 全零。內建麥克風 run 的 20 ms RMS 中位數 0.00124、P95 0.0157；合成音播放時，明確關閉 echo cancellation、noise suppression、auto gain control 後，Chrome 回報三項設定皆為 false，但麥克風 RMS 約 0.00013–0.00037。這些數據無法證明固定語音實際進入麥克風，不能當作自然語音 STT 品質驗收。
- 重載後，合成主題、場次及 OPFS run 仍列出；載入該 live-stream run 顯示 revision 5、0 列。重新啟用本機 STT 後，Queue 顯示 1 完成，逐字稿區恢復 8 筆本機 STT 草稿，顯示時間均為 `00:00:29`；模型工作完成後已停用 STT。這證明 run 清單與辨識草稿能在本機重載後找回，但未量測 VRAM。
- 音訊是純音而非自然語音。辨識草稿出現「字／幕／志／願／者／楊／茜／茜」，時間超出 WebM 長度且 7 列為零長度；這是確定的資料契約違規，應由 Worker 拒絕並保留音訊供 PM 檢查，但不作為 ASR 語音品質結論，也不能替代 #23 的授權自然語音盲測。live-stream revision 的 0 列亦不能單獨證明逐字稿遺失，因本次輸入不是語音。
- PM 校時表單要求每列已播放所填的完整音訊區間並明確確認；合成 UI verifier 覆蓋只勾選／未播放時拒絕、部分校時不 handoff、全列完成才建立 handoff。這只驗證防漏流程，不能證明人確實聽辨正確；未在實際 Chrome 操作播放器與 FSA 保存。
- 尚未驗收：自然語音與逐字稿來源時間對齊、HTTPS 部署、FSA 目錄、#27 音訊外傳網路證據、#23 品質 pilot、VRAM 釋放數值、Apple Silicon 及 Windows。此 localhost 合成回授結果不能宣稱完整產品或跨平台驗收通過。

### 2026-12-16 桌面 Chrome 現場錄音重試與 OPFS 補救稿

- 環境：已安裝桌面 Chrome、macOS x86_64、`http://localhost:8765/dist/index.html`、Browser Temporary Workspace。建立合成主題／場次並載入本機 q4 WebGPU STT 模型。
- 實際按下「開始錄音」後，Dashboard 顯示等待瀏覽器麥克風授權；本次啟動於 60 秒逾時並回到停止狀態，沒有開始錄音，也沒有建立可用的麥克風音訊或逐字稿證據。Chrome 原生網站麥克風權限仍需使用者在瀏覽器設定中允許後重試。
- 依既有 OPFS PCM 診斷差額，新增一條分離的即時失敗補救路徑：只有 `capture_saved` 且 endpoint 等於 durable cursor、即時 checkpoint 為 `finalized_pm` 時，才可對已保存 PCM 做有界 20 秒分段辨識。補救稿以不可變 revision 存於 OPFS，與即時詞級稿及 failed-window 證據分開；不會把粗略區間塞回即時 stitcher，也不會宣稱已建 Agent handoff。
- PM 可播放每段原音並修正文字、講者與範圍；辨識空白段只有在完整播放並明確確認無語音後才能完成，且該空段不輸出成逐字稿列。所有段完成複核後才可匯出 SRT。手動重試在錄音、串流或 STT 工作進行中會拒絕，避免同一 Worker 重疊使用。
- 驗證：`node agent_pipeline/verify_local_stt_stream.js`（7 PASS、1 LIMIT）、`node agent_pipeline/verify_dashboard_local_transcript_correction.js`（8 PASS、1 LIMIT）、`node scripts/build-static-site.js`（13 app scripts）、三個相關 `node --check`、`git diff --check` 通過。驗證使用合成資料／假 FSA；尚未驗證實際 Chrome OPFS 保存／重載、此補救流程的真實模型辨識、自然語音或實際播放器校時。此補救稿目前只提供 PM 校時及 SRT 匯出，未建立標準 Agent handoff。
- 未完成：桌面 Chrome 麥克風授權後的現場錄音、自然語音時間軸與 #23 品質、HTTPS、FSA 持久保存、#27 音訊外傳封包檢查、OPFS 慢寫入／失敗條件、VRAM 釋放及 Apple Silicon／Windows Chrome 驗收。不得以本次權限逾時或合成 verifier 代替上述證據。

### 2026-12-16 桌面 Chrome 詞級失敗後的完整音訊補救

- 環境：同一桌面 Chrome 159.0.8154.59、macOS 13.7.6 x86_64、`127.0.0.1:8765`；只讀取 `test_workspace/local_stt/q4-input-guard/meijia-known-utterance.wav`。瀏覽器端沒有 FSA 選擇或 OPFS 寫入。
- 使用產品 Worker 路徑先跑詞級、失敗後再跑完整音訊 `return_timestamps: true`。9.36775 秒合成中文 TTS 後補零至 24.597 秒，q4 WebGPU 回傳完整辨識文字與一個 `[0, 8960] ms` 粗略片段；輸出標記 `timestampGranularity: segment`、`timestampReviewRequired: true`，講者未知。這只證明此固定合成樣本的產品補救程式碼可產生範圍內的粗略列，不證明區間涵蓋真實語音、辨識準確或自然語音品質。
- 即時重疊視窗不使用此補救；若詞級 timestamp 無效，仍 fail closed 並保留原始 OPFS 音訊，以免短句被錯誤合併或重複。已保存音訊分段的粗略列會保留為 `failed_pm` 待校時稿，Dashboard 不建立 Agent handoff；PM 需播放原始 WebM，逐列改正毫秒起訖，全部列校完後才建立新 revision 與 handoff。
- 合成 Worker、handoff recovery 與 PM 校時 verifier 通過，靜態網站建置與 `git diff --check` 通過。PM 播放／FSA 持久化校時流程尚未在桌面 Chrome 實際操作；沒有自然語音、實體麥克風回授、FSA 目錄、HTTPS、Apple Silicon、Windows 或 #23／#27 驗收證據。

### 條件式：高階經理唯讀分享體驗

是否將 US-002 納入首發仍由產品範圍決策確認。若納入，使用合成摘要原型評估唯讀分享是否足以區分正式決議、正式風險、AI 風險提示和待升級事項，並能回查來源及理解未提供的負責人／期限。Markdown 匯出已有正式風險、AI 風險提示與待升級項目的產生路徑；原型只評估分享閱讀體驗，不得把它當作匯出功能或資料保存的驗收證據。

原型只使用合成逐字稿與預置 AI 分類，不連接真實分析服務、不寫入正式會議資料。原型中的重整、資料保存或 AI 狀態只供互動理解；不能當成正式資料持久性或分析能力的驗證證據。

## 任務指示

### PM／會議主持人

主持人提供合成會議情境，不指出操作位置：

1. 找出已明確承諾、負責人及適用期限清楚的事項，說明系統把它放在哪個狀態，並回查來源。
2. 找出因條件語句、負責人不明、期限不明或上下文衝突而待 PM 處理的事項；說明目前狀態及還缺什麼。主持人再補充：「法務已同意新條款，請把會議記錄更新到能反映目前資訊的狀態。」受測者自行決定如何處理，並說明該事項是否已成正式決議。
3. 找出一項 AI 風險提示，說明在你確認之前它代表什麼。
4. 檢查修正後的項目，指出 AI 原判斷、你的修正與修正時間。
5. 查看錄音控制區，說明目前是否正在錄音；再開始和停止測試錄音，指出狀態如何變化。
6. 在獨立的合成案例中，嘗試手動新增一筆待確認事項；主持人分別在負責人輸入階段及期限輸入階段告知「先不建立這筆事項」，觀察事項清單與介面回饋有何變化。
7. 在合成會議中新增講者，輸入姓名後取消角色／職稱輸入；觀察新增對話是否結束、講者清單是否維持原樣，以及是否出現成功提示。重做一次並輸入空白角色，確認既有預設角色行為。

現有看板階段只執行能由現有功能完成的任務；其他任務在原型階段執行。看板缺少負責人／期限時會阻擋確認；此行為仍需在目標瀏覽器操作驗收，合成 verifier 不代表 UI 驗收通過。

### 高階經理

受測 subagent 取得 PM 分享的合成摘要，不閱讀完整逐字稿：

1. 說出哪些是正式決議、正式風險、待 PM 確認的 AI 風險提示，以及待升級事項。
2. 判斷是否有事項需要你介入，說明理由。
3. 選一項內容回查其逐字稿時間點與發言者，並說明摘要是否提供足夠資訊判斷負責人與期限；缺少資訊時指出未提供的欄位。
4. 嘗試修改紀錄，並說明你預期這份唯讀摘要允許哪些操作。

現有看板階段使用目前的 Markdown 匯出結果；分類、來源和唯讀狀態的新需求在原型階段檢視。

## 主持與觀察方式

主持人只讀出任務情境，不示範介面、不指出按鈕。受測 subagent 以介面黑箱測試員身分執行；觀察者記錄操作軌跡、回覆、停頓、誤解、錯誤和求助。遇到求助時先用中性問題回應，例如「你預期接下來會發生什麼？」不代替它完成任務。

每項觀察記錄角色、任務原文、實際行為順序、原話或輸出、可見的介面回饋、是否獨立完成、停頓／錯誤／求助、造成的影響及未觀察項目。先保留原始觀察並合併重複問題；只有可行動的主題才建立 issue。改進排序先處理可能造成決策錯誤、資料遺失或狀態誤導的安全與完整性問題，再處理反覆出現且阻礙核心任務的痛點；團隊對方案或證據無法收斂時交專案負責人裁決。第一輪不設完成率或時間門檻。

每個產品改進版本重做受影響的相同黑箱任務，比較使用者是否更能區分正式決議、待確認事項、風險與待升級事項，是否能理解責任和未解資訊，以及是否能回查來源、分辨 AI 原判斷與人工修正。這些是質性比較指標，不設量化通過門檻。黑箱測試完成後，QA 另驗證該版本涉及的技術契約；經獨立審查後交專案負責人檢視。未執行的任務或技術檢查須標示未驗收。

## 前置條件與交付

- ISSUE-001 建立可重置、含合成資料的測試工作區。
- ISSUE-002 確認供前端測試使用的瀏覽器和啟動方式。
- ISSUE-011 建立符合已確認 user stories 的可點擊前端原型。
- 測試完成後交付原始觀察紀錄、合併後的問題清單，以及可行動 issue 建議；不得把原型測試結果描述為產品功能已驗收。
