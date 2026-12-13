# 本機 STT runtime

- `transformers-3.8.1.js`：Transformers.js 3.8.1 browser bundle，匯出表改為 classic-script global，讓傳統 Worker 可 `importScripts`，不變更推論程式主體。
- `ort-wasm-simd-threaded.jsep.mjs`、`.wasm`：ONNX Runtime Web 1.22.0-dev.20250409-89f8206ba4 runtime assets。Worker 將 WASM 路徑指向此資料夾。
- `local_stt_worker.js`：專案 STT／speaker segmentation 工作程式，不是第三方套件。
- 產品固定使用 revision `b3f77bf9a8c4d5ea3415827033d1ffea7955fd9a` 的 `onnx-community/whisper-large-v3-turbo_timestamped`；目前 Worker 的 WebGPU 路徑使用 `q4`，WASM／CPU fallback 使用同一模型的 `q8`，並拒絕不同 ASR 模型的 Worker 參數。WebGPU `q4f16` 曾有錯誤輸出風險；ONNX Runtime 上游已合併 LayerNorm 修正，但上游驗證使用較新的非 JSEP runtime，不能據此宣稱本專案目前的 `q4` 或舊 JSEP runtime 已修復／受影響。產品使用的 dtype 以 `local_stt_worker.js` 與 `docs/LOCAL_STT_DATA_CONTRACT.md` 為準。新串流略過舊分段流程的 pyannote 講者分群模型。
- `whisper_prompt_support.js`：本機 shim，以 Transformers.js pipeline 的 Whisper tokenizer 為 active 案級詞彙編碼 `prompt_ids`，在 Worker 單段推論期間暫時加到初始 decoder tokens，並從輸出 transcript/timestamp alignment 移除提示 token。原始 Transformers.js 3.8.1 bundle 不修改；runtime 不具相容 hooks 或 tokenizer 時，Worker 退回無提示推論並留下狀態。此接線仍需目標 Chrome 與真實模型確認效果。
- `TRANSFORMERS-LICENSE.txt`、`ONNXRUNTIME-LICENSE.txt`：隨套件提供的授權文本。

上游套件：[Transformers.js 3.8.1](https://www.npmjs.com/package/@huggingface/transformers/v/3.8.1)、[ONNX Runtime Web 1.22.0-dev.20250409-89f8206ba4](https://www.npmjs.com/package/onnxruntime-web/v/1.22.0-dev.20250409-89f8206ba4)。

這些檔案避免使用者安裝本機套件。Chrome `file://` 下 classic Worker、WASM module URL 與快取行為仍須目標瀏覽器實測。
