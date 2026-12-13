# q4 runtime A/B 合成音訊

`known_mandarin_utterance.wav` 是固定測試輸入，句子為：

> 會議測試，請在明天下午三點前確認預算，並通知負責人。

音訊由 macOS 內建 Meijia（zh-TW）語音合成，轉為單聲道 16-bit PCM WAV，22,050 Hz。這是合成測試音訊，不是會議錄音。SHA-256：

```text
2b8a724be6258799bd2400decc33d3c89cfb16fa9bc96b7959c398e53de077f9
```

## 2026-12-13 可見瀏覽器量測

- 瀏覽器：ChatGPT in-app browser（IAB），不是獨立 Chrome。
- 模型：`onnx-community/whisper-large-v3-turbo_timestamped`，revision `b3f77bf9a8c4d5ea3415827033d1ffea7955fd9a`。
- 執行：WebGPU、`q4`、Whisper language `chinese`、`return_timestamps: "word"`、timestamp frame scale `0.5`。
- Transformers.js 3.8.1 + ONNX Runtime Web 1.22.0-dev 與 ONNX Runtime Web 1.30.0 兩次推論產生完全相同的 40 個 token IDs、完整文字和 word chunks。
- 完整文字：`会议测试,请在明天下午3点前确认预算,并通知负责人。`
- `textHasReplacement=false`、`chunksHaveReplacement=false`、`chunkTextEqualsText=true`。

此結果僅用來建立可重跑的 runtime 對照基線。它沒有重現先前 U+FFFD，不能證明亂碼問題已解決，也不是目標桌面 Chrome 或 ASR 品質驗收。
