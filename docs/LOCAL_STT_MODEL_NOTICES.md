# 本機 STT 模型來源與授權紀錄

查核日期：2026-11-25。此紀錄區分原始模型、ONNX 匯出版本及專案內附 runtime；不把其中一者的授權直接推定為另一者的授權。

## 實際選用模型

| 用途 | 模型與固定 revision | 上游來源／授權證據 | 專案處理方式 |
|---|---|---|---|
| WebGPU ASR | `onnx-community/whisper-small_timestamped` @ `65caa70f294b46e1c33ff820aae6b16d048ab818` | 固定版模型卡指出基於 `openai/whisper-small`；OpenAI Whisper 專案聲明其程式與模型權重採 MIT。該固定 ONNX 匯出版本的 README／metadata 沒有獨立 `license` 欄位。 | 不將權重放入 Git；Dashboard 從上游下載至瀏覽器快取。此紀錄不聲稱上游 MIT 已明確覆蓋 ONNX 匯出版本本身。 |
| WASM／CPU ASR | `onnx-community/whisper-base_timestamped` @ `608c49e61301901684bc36cac8f74b95ff6b5a8e` | 固定版模型卡指出基於 `openai/whisper-base`；OpenAI Whisper 專案聲明其程式與模型權重採 MIT。該固定 ONNX 匯出版本的 README／metadata 沒有獨立 `license` 欄位。 | 不將權重放入 Git；Dashboard 從上游下載至瀏覽器快取。此紀錄不聲稱上游 MIT 已明確覆蓋 ONNX 匯出版本本身。 |
| Speaker segmentation | `onnx-community/pyannote-segmentation-3.0` @ `733a93b6473d019a773298e08cefa686894b1854` | 固定模型版本頁標示 MIT。 | 不將權重放入 Git；Dashboard 從上游下載至瀏覽器快取。 |

## 專案隨附的 runtime

`Antigravity_Meetings/vendor/` 只包含 Transformers.js 3.8.1、ONNX Runtime Web、專案 Worker 與各自的授權文字；沒有包含模型權重。Dashboard 顯示實際下載檔案及每檔的下載進度／容量，因上游模型庫同時包含多種量化版本，模型庫的總容量不等於使用者此路徑的實際下載量。

## 使用界線

固定 ONNX Whisper 匯出版本沒有在該 revision 明列獨立授權。MVP 從 Hugging Face 上游下載並在使用者瀏覽器快取模型，不在專案內重打包或再散布模型權重。若未來要自行託管、提交權重或以其他方式再散布該匯出版本，應先取得轉換版本授權的明確說明。

## 來源

- [OpenAI Whisper 專案與 MIT 授權聲明](https://github.com/openai/whisper)
- [固定版 Whisper small ONNX 模型卡／檔案](https://huggingface.co/onnx-community/whisper-small_timestamped/tree/65caa70f294b46e1c33ff820aae6b16d048ab818)
- [固定版 Whisper base ONNX 模型卡／檔案](https://huggingface.co/onnx-community/whisper-base_timestamped/tree/608c49e61301901684bc36cac8f74b95ff6b5a8e)
- [固定版 pyannote ONNX 模型卡／檔案](https://huggingface.co/onnx-community/pyannote-segmentation-3.0/tree/733a93b6473d019a773298e08cefa686894b1854)
- [ONNX Runtime Web 上游授權](https://github.com/microsoft/onnxruntime/blob/main/LICENSE)
- [Transformers.js 上游授權](https://github.com/huggingface/transformers.js/blob/main/LICENSE)
