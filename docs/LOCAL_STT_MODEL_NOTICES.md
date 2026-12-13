# 本機 STT 模型來源與授權紀錄

查核日期：2026-12-12。此紀錄區分原始模型、ONNX 匯出版本及專案內附 runtime；不把其中一者的授權直接推定為另一者的授權。

## 實際選用模型

| 用途 | 模型與固定 revision | 上游來源／授權證據 | 專案處理方式 |
|---|---|---|---|
| 預設 ASR（WebGPU） | `onnx-community/whisper-large-v3-turbo_timestamped` @ `b3f77bf9a8c4d5ea3415827033d1ffea7955fd9a`，`q4f16` | 固定 ONNX 匯出版本 metadata 指向 `openai/whisper-large-v3-turbo`，但未標示獨立 license。OpenAI 原始模型卡標示 MIT；不推定此授權自動涵蓋 ONNX 匯出版本。 | 模型權重不放入 Git。Chrome 從固定 Hub revision 下載所需量化檔至瀏覽器快取；該目錄總容量不是此路徑的下載量。 |
| 同一 ASR（WASM／CPU fallback） | `onnx-community/whisper-large-v3-turbo_timestamped` @ `b3f77bf9a8c4d5ea3415827033d1ffea7955fd9a`，`q8` | 同上。 | WebGPU 不可用時仍使用同一模型與 revision，不並行載入第二個 ASR 模型。 |
| 已保存音檔的講者分群 | `onnx-community/pyannote-segmentation-3.0` @ `733a93b6473d019a773298e08cefa686894b1854` | 固定模型版本頁標示 MIT。 | 不放入 Git；即時串流 STT 不載入此模型。處理已保存音檔佇列時才按需下載與快取。 |

## 專案隨附的 runtime

`Antigravity_Meetings/vendor/` 只包含 Transformers.js 3.8.1、ONNX Runtime Web、專案 Worker 與各自的授權文字；沒有包含模型權重。Dashboard 顯示實際下載檔案及每檔的下載進度／容量，因上游模型庫同時包含多種量化版本，模型庫的總容量不等於使用者此路徑的實際下載量。

## 使用界線

固定 ONNX Whisper 匯出版本沒有在該 revision 明列獨立授權。MVP 從 Hugging Face 上游下載並在使用者瀏覽器快取模型，不在專案內重打包或再散布模型權重。WebGPU 路徑的 pinned ONNX 檔案清單列出 encoder q4f16 370 MB、decoder q4f16 194 MB；另需 tokenizer/config 等小型檔案，實際下載量以 Dashboard 顯示進度為準。模型庫頁面所列的 10.1 GB 是整個 ONNX 目錄，不是瀏覽器此路徑會下載的總量。若未來要自行託管、提交權重或以其他方式再散布該匯出版本，應先取得轉換版本授權的明確說明。

## 來源

- [OpenAI Whisper large-v3-turbo 原始模型卡／MIT 標示](https://huggingface.co/openai/whisper-large-v3-turbo)
- [固定版 timestamped ONNX 模型卡與 q4f16 檔案容量](https://huggingface.co/onnx-community/whisper-large-v3-turbo_timestamped/tree/b3f77bf9a8c4d5ea3415827033d1ffea7955fd9a/onnx)
- [固定版 pyannote ONNX 模型卡／檔案](https://huggingface.co/onnx-community/pyannote-segmentation-3.0/tree/733a93b6473d019a773298e08cefa686894b1854)
- [ONNX Runtime Web 上游授權](https://github.com/microsoft/onnxruntime/blob/main/LICENSE)
- [Transformers.js 上游授權](https://github.com/huggingface/transformers.js/blob/main/LICENSE)
