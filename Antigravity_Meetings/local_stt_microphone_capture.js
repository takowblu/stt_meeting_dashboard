(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.LocalSttMicrophoneCapture = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  function createPcmCoordinator(options) {
    if (!options || typeof options.appendPcm !== "function" || !options.inferencePump || typeof options.postToWorklet !== "function") {
      throw new TypeError("Microphone PCM coordinator requires persistence, inference pump, and Worklet adapters.");
    }
    const state = {
      chain: Promise.resolve(),
      savedCursorFrames: Number(options.startFrame || 0),
      lostRange: null,
      error: null,
      finishPromise: null,
      endpointFrames: null
    };
    const safeCursor = value => Number.isSafeInteger(value) && value >= 0;

    function finishDrain() {
      if (state.finishPromise) return state.finishPromise;
      state.finishPromise = state.chain.then(async () => {
        try { await options.inferencePump.waitUntilCaughtUp(); }
        catch (error) { state.error = state.error || error; }
        return options.finish({ ...state });
      });
      state.finishPromise.catch(error => options.onFinishError?.(error));
      return state.finishPromise;
    }

    function handleMessage(message = {}) {
      if (message.type === "pcm") {
        const samples = new Float32Array(message.samples);
        let persisted = false;
        state.chain = state.chain.then(async () => {
          if (safeCursor(message.sourceStartFrame) && message.sourceStartFrame !== state.savedCursorFrames) {
            throw new Error(`麥克風來源序號不連續；OPFS 已保存至 ${state.savedCursorFrames} frame，收到區塊從 ${message.sourceStartFrame} frame 開始。`);
          }
          const cursor = await options.appendPcm(samples, message.sampleRate);
          persisted = true;
          state.savedCursorFrames = cursor;
          options.onSavedCursor?.(cursor);
          if (safeCursor(message.sourceEndFrame) && cursor !== message.sourceEndFrame) {
            throw new Error(`麥克風保存游標不連續；OPFS 已保存至 ${cursor} frame，區塊應結束於 ${message.sourceEndFrame} frame。`);
          }
          options.inferencePump.publishSavedCursor(cursor);
          if (options.isCurrentScope && !options.isCurrentScope()) {
            throw new Error("錄音期間場次已切換；來源仍保留於原 run，不會寫入目前場次。");
          }
          options.postToWorklet({ type: "ack" });
        }).catch(error => {
          state.error = error;
          const blockSaved = persisted || error.audioSaved === true;
          const durableCursor = safeCursor(error.savedCursorFrames) ? error.savedCursorFrames : state.savedCursorFrames;
          if (blockSaved && safeCursor(durableCursor)) {
            state.savedCursorFrames = durableCursor;
            options.onSavedCursor?.(durableCursor);
            try { options.inferencePump.publishSavedCursor(durableCursor); } catch (_) {}
          }
          if (!blockSaved) {
            state.lostRange = { sourceStartFrame: safeCursor(error.savedCursorFrames) ? error.savedCursorFrames : state.savedCursorFrames, sourceEndFrame: null };
            options.onPersistenceError?.(error, state);
            options.postToWorklet({ type: "abort", sourceStartFrame: state.lostRange.sourceStartFrame });
          } else {
            options.postToWorklet({ type: "ack" });
            options.onSavedBlockError?.(error, state);
          }
          options.onStop?.(error);
        });
      } else if (message.type === "error") {
        state.error = new Error(`${message.message || "麥克風串流發生錯誤。"} 已保存游標將於排空後確認。`);
        state.lostRange = { sourceStartFrame: Number(message.sourceStartFrame), sourceEndFrame: Number(message.sourceEndFrame) };
        options.onWorkletError?.(state.error, state);
        options.onStop?.(state.error);
      } else if (message.type === "aborted") {
        if (state.lostRange) state.lostRange.sourceEndFrame = Number(message.sourceEndFrame);
        void finishDrain();
      } else if (message.type === "drained") {
        void finishDrain();
      } else if (message.type === "endpoint-confirmed") {
        if (safeCursor(message.sourceEndFrame)) state.endpointFrames = message.sourceEndFrame;
      }
    }

    return {
      state,
      handleMessage,
      finishDrain,
      setError(error) { state.error = error || state.error; },
      get savedCursorFrames() { return state.savedCursorFrames; },
      get inferenceCursorFrames() { return options.inferencePump.inferenceCursorFrames; },
      get committedCursorMs() { return options.getCommittedCursorMs?.() ?? 0; }
    };
  }

  return Object.freeze({ createPcmCoordinator });
});
