# 本機 STT runtime

- `transformers-3.8.1-ort-1.30.0.mjs`：Transformers.js 3.8.1 與 ONNX Runtime Web 1.30.0 的 browser ESM bundle。保持 Transformers.js 3.8.1 的 Whisper timestamp 行為，並納入 ONNX Runtime Web 的 WebGPU LayerNormFusion 修正。
- `ort-wasm-simd-threaded.jsep.mjs`、`.wasm`：與 bundle 同版本的 ONNX Runtime Web 1.30.0 JSEP runtime assets。Worker 將 WASM 路徑指向此資料夾。
- `local_stt_worker.js`：專案 STT／speaker segmentation 工作程式，不是第三方套件。
- `local_stt_runtime_manifest.json`：記錄套件版本、bundle 命令與 runtime 靜態資產 SHA-256；契約驗證會核對檔案雜湊，避免 runtime bundle 與 WASM 資產意外混版。
- 核准的串流 ASR 初始稿優選是固定 revision 的 `onnx-community/whisper-large-v3-turbo_timestamped`；WebGPU 使用 `q4`，WASM／CPU 使用同一模型的 `q8`。Breeze 固定 revision 是備案，未另行核准前不會啟用，也不與優選模型並行。新串流略過舊分段流程的 pyannote 講者分群模型。
- `whisper_prompt_support.js`：本機 shim，以 Transformers.js pipeline 的 Whisper tokenizer 為 active 案級詞彙編碼 `prompt_ids`，在 Worker 單段推論期間暫時加到初始 decoder tokens，並從輸出 transcript/timestamp alignment 移除提示 token。原始 Transformers.js 3.8.1 bundle 不修改；runtime 不具相容 hooks 或 tokenizer 時，Worker 退回無提示推論並留下狀態。此接線仍需目標 Chrome 與真實模型確認效果。
- `TRANSFORMERS-LICENSE.txt`、`ONNXRUNTIME-LICENSE.txt`：隨套件提供的授權文本。

上游套件：[Transformers.js 3.8.1](https://www.npmjs.com/package/@huggingface/transformers/v/3.8.1)、[ONNX Runtime Web 1.30.0](https://www.npmjs.com/package/onnxruntime-web/v/1.30.0)。Bundle 由 esbuild 0.25.6 將 Transformers.js 官方 web ESM bundle 與 ONNX Runtime Web 及其 common package 打包，僅輸出靜態瀏覽器檔案；使用者不需要安裝 Node.js 或其他工具。

這些檔案避免使用者安裝本機套件。Chrome `file://` 下 module Worker、WASM module URL 與快取行為仍須目標瀏覽器實測。
