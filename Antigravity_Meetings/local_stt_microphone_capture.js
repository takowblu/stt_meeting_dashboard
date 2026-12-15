(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.LocalSttMicrophoneCapture = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  const DEFAULT_FINALIZATION_RESPONSE_MS = 30000;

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
      capturePromise: null,
      endpointFrames: null,
      durableCursorFrames: null,
      captureStatus: "recording",
      inFlightRange: null,
      backpressureStopRequested: false,
      finalizationPending: false,
      finalizationMarkerSaved: false,
      finalizationMarkerError: null,
      finishResponsePromise: null
    };
    let resolveEndpointConfirmation;
    const endpointConfirmationPromise = new Promise(resolve => { resolveEndpointConfirmation = resolve; });
    let resolveWorkletDrain;
    const workletDrainPromise = new Promise(resolve => { resolveWorkletDrain = resolve; });
    const safeCursor = value => Number.isSafeInteger(value) && value >= 0;

    function finishCapture() {
      if (state.capturePromise) return state.capturePromise;
      state.capturePromise = (async () => {
        // The final PCM append can settle before the Worklet processes stop-confirm.
        // Do not freeze an unknown endpoint until both the endpoint handshake and
        // the Worklet's final drain have arrived.
        await endpointConfirmationPromise;
        await workletDrainPromise;
        await state.chain;
        const endpointFrames = safeCursor(state.endpointFrames) ? state.endpointFrames : null;
        const durableCursorFrames = typeof options.getDurableCursor === "function"
          ? await options.getDurableCursor()
          : state.savedCursorFrames;
        if (!safeCursor(durableCursorFrames) || durableCursorFrames < state.savedCursorFrames) {
          throw new Error("無法確認麥克風 PCM 的 OPFS 持久游標；保存狀態未知。");
        }
        state.durableCursorFrames = durableCursorFrames;
        if (endpointFrames === null) {
          state.captureStatus = "endpoint_unknown";
          state.error = state.error || new Error("麥克風來源終點尚未由 AudioWorklet 確認。");
        } else if (durableCursorFrames > endpointFrames) {
          throw new Error(`OPFS 已保存至 ${durableCursorFrames} frame，超過確認的麥克風終點 ${endpointFrames} frame。`);
        } else if (durableCursorFrames === endpointFrames) {
          state.captureStatus = "capture_saved";
        } else {
          state.captureStatus = "capture_partial";
          state.lostRange = state.lostRange || { sourceStartFrame: durableCursorFrames, sourceEndFrame: endpointFrames };
          state.error = state.error || new Error(`OPFS 麥克風音訊只保存至 ${durableCursorFrames} frame；確認終點為 ${endpointFrames} frame。`);
        }
        const snapshot = { ...state, endpointFrames, durableCursorFrames, captureStatus: state.captureStatus };
        await options.onCaptureSettled?.(snapshot);
        state.finalizationPending = false;
        return snapshot;
      })();
      state.capturePromise.catch(() => {});
      return state.capturePromise;
    }

    function finishDrain() {
      if (state.finishPromise) return state.finishPromise;
      state.finishPromise = finishCapture().catch(error => {
        state.error = state.error || error;
        state.captureStatus = "capture_unknown";
        return { ...state, captureStatus: state.captureStatus };
      }).then(async () => {
        try { await options.inferencePump.waitUntilCaughtUp(); }
        catch (error) { state.error = state.error || error; }
        return options.finish({ ...state });
      });
      state.finishPromise.catch(error => options.onFinishError?.(error));
      return state.finishPromise;
    }

    function finishDrainWithin(timeoutMs = DEFAULT_FINALIZATION_RESPONSE_MS) {
      const deadline = Number(timeoutMs);
      if (!Number.isFinite(deadline) || deadline < 0) throw new TypeError("finalization response timeout must be a non-negative finite number.");
      if (state.finishResponsePromise) return state.finishResponsePromise;
      state.finishResponsePromise = new Promise(resolve => {
        let settled = false;
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          state.finalizationPending = true;
          const snapshot = {
            ...state,
            pendingRange: {
              sourceStartFrame: safeCursor(state.inFlightRange?.sourceStartFrame) ? state.inFlightRange.sourceStartFrame : state.savedCursorFrames,
              sourceEndFrame: safeCursor(state.endpointFrames) ? state.endpointFrames : null
            }
          };
          try {
            const marker = options.onFinalizationPending?.(snapshot);
            if (marker && typeof marker.then === "function") {
              Promise.resolve(marker).then(
                () => { state.finalizationMarkerSaved = true; },
                error => { state.finalizationMarkerError = error; }
              );
            } else if (options.onFinalizationPending) {
              state.finalizationMarkerSaved = true;
            }
          } catch (error) {
            state.finalizationMarkerError = error;
          }
          resolve({ status: "finalization_pending", ...snapshot });
        }, deadline);
        finishCapture().then(value => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve({ status: value.captureStatus, value });
        }, error => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          state.captureStatus = "capture_unknown";
          state.error = state.error || error;
          resolve({ status: "capture_unknown", error });
        });
      });
      return state.finishResponsePromise;
    }

    function handleMessage(message = {}) {
      if (message.type === "pcm") {
        const samples = new Float32Array(message.samples);
        let persisted = false;
        state.inFlightRange = {
          sourceStartFrame: safeCursor(message.sourceStartFrame) ? message.sourceStartFrame : state.savedCursorFrames,
          sourceEndFrame: safeCursor(message.sourceEndFrame) ? message.sourceEndFrame : null
        };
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
          state.inFlightRange = null;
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
          state.inFlightRange = null;
        });
      } else if (message.type === "error") {
        state.error = new Error(`${message.message || "麥克風串流發生錯誤。"} 已保存游標將於排空後確認。`);
        state.lostRange = { sourceStartFrame: Number(message.sourceStartFrame), sourceEndFrame: Number(message.sourceEndFrame) };
        options.onWorkletError?.(state.error, state);
        options.onStop?.(state.error);
      } else if (message.type === "backpressure-warning") {
        if (state.backpressureStopRequested) return;
        state.backpressureStopRequested = true;
        options.onBackpressureWarning?.(message, state);
      } else if (message.type === "aborted") {
        if (state.lostRange) state.lostRange.sourceEndFrame = Number(message.sourceEndFrame);
        resolveWorkletDrain();
        void finishDrain();
      } else if (message.type === "drained") {
        resolveWorkletDrain();
        void finishDrain();
      } else if (message.type === "endpoint-confirmed") {
        if (safeCursor(message.sourceEndFrame)) {
          state.endpointFrames = message.sourceEndFrame;
          resolveEndpointConfirmation();
        }
        if (state.lostRange && state.lostRange.sourceEndFrame == null && safeCursor(state.endpointFrames)) {
          state.lostRange.sourceEndFrame = state.endpointFrames;
        }
      }
    }

    return {
      state,
      handleMessage,
      finishCapture,
      finishDrain,
      finishDrainWithin,
      setError(error) { state.error = error || state.error; },
      get savedCursorFrames() { return state.savedCursorFrames; },
      get inferenceCursorFrames() { return options.inferencePump.inferenceCursorFrames; },
      get committedCursorMs() { return options.getCommittedCursorMs?.() ?? 0; }
    };
  }

  return Object.freeze({ DEFAULT_FINALIZATION_RESPONSE_MS, createPcmCoordinator });
});
