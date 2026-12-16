(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.LocalSttStream = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const DEFAULTS = Object.freeze({ hopMs: 5000, leftContextMs: 2000, lookaheadMs: 200, maxBufferedMs: 15000 });

  function positiveNumber(value, label) {
    const number = Number(value);
    if (!Number.isFinite(number) || number <= 0) throw new TypeError(`${label} must be a positive finite number.`);
    return number;
  }

  function concatFloat32(left, right) {
    const joined = new Float32Array(left.length + right.length);
    joined.set(left, 0);
    joined.set(right, left.length);
    return joined;
  }

  function createWindowScheduler(options = {}) {
    const hopMs = positiveNumber(options.hopMs ?? DEFAULTS.hopMs, "hopMs");
    const leftContextMs = Number(options.leftContextMs ?? DEFAULTS.leftContextMs);
    const lookaheadMs = Number(options.lookaheadMs ?? DEFAULTS.lookaheadMs);
    const maxBufferedMs = positiveNumber(options.maxBufferedMs ?? DEFAULTS.maxBufferedMs, "maxBufferedMs");
    if (!Number.isFinite(leftContextMs) || leftContextMs < 0 || !Number.isFinite(lookaheadMs) || lookaheadMs < 0) {
      throw new TypeError("Context durations must be finite and non-negative.");
    }
    let sampleRate = null;
    let buffer = new Float32Array(0);
    let bufferStartFrame = 0;
    let nextCoreStartFrame = 0;
    let sequence = Number(options.startWindowSeq || 0);
    let closed = false;
    let initialBufferStartMs = Number(options.startBufferMs ?? options.startCursorMs ?? 0);
    let initialCoreStartMs = Number(options.startCursorMs || 0);
    let positionInitialized = false;
    if (!Number.isFinite(initialBufferStartMs) || initialBufferStartMs < 0 || !Number.isFinite(initialCoreStartMs) || initialCoreStartMs < initialBufferStartMs || !Number.isSafeInteger(sequence) || sequence < 0) {
      throw new TypeError("Initial stream position is invalid.");
    }

    function makeWindow(coreStartFrame, coreEndFrame, totalFrames, final) {
      const leftFrames = Math.round(leftContextMs * sampleRate / 1000);
      const lookaheadFrames = final ? 0 : Math.round(lookaheadMs * sampleRate / 1000);
      const analysisStartFrame = Math.max(0, coreStartFrame - leftFrames);
      const analysisEndFrame = Math.min(totalFrames, coreEndFrame + lookaheadFrames);
      const localStart = analysisStartFrame - bufferStartFrame;
      const localEnd = analysisEndFrame - bufferStartFrame;
      if (localStart < 0 || localEnd > buffer.length || localEnd <= localStart) {
        throw new Error("PCM ring buffer no longer contains the requested source window.");
      }
      return {
        recording_id: String(options.recordingId || "recording"),
        window_seq: ++sequence,
        analysis_start_ms: Math.round(analysisStartFrame * 1000 / sampleRate),
        analysis_end_ms: Math.round(analysisEndFrame * 1000 / sampleRate),
        core_start_ms: Math.round(coreStartFrame * 1000 / sampleRate),
        core_end_ms: Math.round(coreEndFrame * 1000 / sampleRate),
        left_context_ms: Math.round((coreStartFrame - analysisStartFrame) * 1000 / sampleRate),
        left_context_target_ms: leftContextMs,
        lookahead_ms: Math.round((analysisEndFrame - coreEndFrame) * 1000 / sampleRate),
        final,
        samples: buffer.slice(localStart, localEnd)
      };
    }

    function prune() {
      const keepFrom = Math.max(0, nextCoreStartFrame - Math.round(leftContextMs * sampleRate / 1000));
      const discard = Math.min(buffer.length, Math.max(0, keepFrom - bufferStartFrame));
      if (discard) {
        buffer = buffer.slice(discard);
        bufferStartFrame += discard;
      }
    }

    function drainReady() {
      const windows = [];
      const hopFrames = Math.max(1, Math.round(hopMs * sampleRate / 1000));
      const lookaheadFrames = Math.round(lookaheadMs * sampleRate / 1000);
      const totalFrames = bufferStartFrame + buffer.length;
      while (nextCoreStartFrame + hopFrames + lookaheadFrames <= totalFrames) {
        windows.push(makeWindow(nextCoreStartFrame, nextCoreStartFrame + hopFrames, totalFrames, false));
        nextCoreStartFrame += hopFrames;
        prune();
      }
      return windows;
    }

    return Object.freeze({
      push(samples, rate) {
        if (closed) throw new Error("Audio stream is already closed.");
        if (!(samples instanceof Float32Array)) throw new TypeError("PCM input must be Float32Array mono samples.");
        const inputRate = positiveNumber(rate, "sampleRate");
        if (sampleRate === null) {
          sampleRate = inputRate;
          if (!positionInitialized) {
            bufferStartFrame = Math.round(initialBufferStartMs * sampleRate / 1000);
            nextCoreStartFrame = Math.round(initialCoreStartMs * sampleRate / 1000);
            positionInitialized = true;
          }
        }
        if (sampleRate !== inputRate) throw new Error("Sample rate changed during one recording.");
        if (!samples.length) return [];
        const maxFrames = Math.floor(maxBufferedMs * sampleRate / 1000);
        if (buffer.length + samples.length > maxFrames) {
          throw new Error(`PCM backpressure limit exceeded (${maxBufferedMs} ms); pause the source and drain pending windows.`);
        }
        buffer = concatFloat32(buffer, samples);
        return drainReady();
      },
      flush() {
        if (closed) return [];
        closed = true;
        if (sampleRate === null || buffer.length === 0) return [];
        const totalFrames = bufferStartFrame + buffer.length;
        const remaining = totalFrames - nextCoreStartFrame;
        if (remaining <= 0) return [];
        const window = makeWindow(nextCoreStartFrame, totalFrames, totalFrames, true);
        nextCoreStartFrame = totalFrames;
        prune();
        return [window];
      },
      getBufferedDurationMs() {
        return sampleRate ? Math.round(buffer.length * 1000 / sampleRate) : 0;
      },
      setStartPosition(bufferStartMs, coreStartMs) {
        if (sampleRate !== null || buffer.length || positionInitialized) throw new Error("Initial stream position is already fixed.");
        const bufferMs = Number(bufferStartMs);
        const coreMs = Number(coreStartMs);
        if (!Number.isFinite(bufferMs) || bufferMs < 0 || !Number.isFinite(coreMs) || coreMs < bufferMs) throw new TypeError("Initial stream position is invalid.");
        initialBufferStartMs = bufferMs;
        initialCoreStartMs = coreMs;
      },
      getNextWindowSequence() { return sequence + 1; }
    });
  }

  function normalizeWord(text) {
    return String(text || "").normalize("NFKC").toLocaleLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");
  }

  function overlapRatio(a, b) {
    const intersection = Math.max(0, Math.min(a.end_ms, b.end_ms) - Math.max(a.start_ms, b.start_ms));
    const union = Math.max(a.end_ms, b.end_ms) - Math.min(a.start_ms, b.start_ms);
    return union > 0 ? intersection / union : (Math.abs(a.start_ms - b.start_ms) <= 100 ? 1 : 0);
  }

  function createTranscriptStitcher(recordingId, initialSnapshot = null) {
    const id = String(recordingId || "recording");
    const rows = new Map();
    const failedWindows = new Map();
    const rawModelOutputs = new Map();
    let nextRow = 1;
    let lastSequence = 0;
    let finalizedThroughMs = 0;
    if (initialSnapshot) {
      if (String(initialSnapshot.recording_id) !== id || !Array.isArray(initialSnapshot.rows) || !Number.isSafeInteger(Number(initialSnapshot.window_seq)) || Number(initialSnapshot.window_seq) < 0) {
        throw new Error("Initial transcript snapshot is invalid or belongs to another recording.");
      }
      lastSequence = Number(initialSnapshot.window_seq);
      if (initialSnapshot.failed_windows !== undefined && !Array.isArray(initialSnapshot.failed_windows)) {
        throw new Error("Initial transcript snapshot has invalid failed window records.");
      }
      if (initialSnapshot.raw_model_outputs !== undefined && !Array.isArray(initialSnapshot.raw_model_outputs)) {
        throw new Error("Initial transcript snapshot has invalid raw model output records.");
      }
      for (const output of initialSnapshot.raw_model_outputs || []) {
        const sequence = Number(output?.window_seq);
        if (!Number.isSafeInteger(sequence) || sequence < 1 || sequence > lastSequence ||
            typeof output.raw_text !== "string" || !Number.isFinite(Number(output.analysis_start_ms)) ||
            !Number.isFinite(Number(output.analysis_end_ms)) || Number(output.analysis_end_ms) <= Number(output.analysis_start_ms) ||
            !Number.isFinite(Number(output.core_start_ms)) || !Number.isFinite(Number(output.core_end_ms)) ||
            Number(output.core_end_ms) <= Number(output.core_start_ms) || rawModelOutputs.has(sequence)) {
          throw new Error("Initial transcript snapshot contains an invalid raw model output record.");
        }
        rawModelOutputs.set(sequence, { ...output });
      }
      for (const failure of initialSnapshot.failed_windows || []) {
        if (!failure || !Number.isSafeInteger(Number(failure.window_seq)) || Number(failure.window_seq) < 1 ||
            !Number.isFinite(Number(failure.core_start_ms)) || !Number.isFinite(Number(failure.core_end_ms)) ||
            Number(failure.core_end_ms) <= Number(failure.core_start_ms) || !Number.isSafeInteger(Number(failure.attempts)) || Number(failure.attempts) < 1) {
          throw new Error("Initial transcript snapshot contains an invalid failed window record.");
        }
        failedWindows.set(Number(failure.window_seq), { ...failure });
      }
      for (const row of initialSnapshot.rows) {
        if (!row || !row.transcript_id || !["final", "provisional"].includes(row.status) || !Number.isFinite(Number(row.start_ms)) || !Number.isFinite(Number(row.end_ms)) || Number(row.end_ms) <= Number(row.start_ms)) {
          throw new Error("Initial transcript snapshot contains an invalid row.");
        }
        if (rows.has(row.transcript_id)) throw new Error("Initial transcript snapshot has duplicate transcript IDs.");
        rows.set(row.transcript_id, { ...row });
        const match = new RegExp(`^${id}-t(\\d+)$`).exec(String(row.transcript_id));
        if (match) nextRow = Math.max(nextRow, Number(match[1]) + 1);
      }
      refreshFinalizedFrontier();
    }

    function orderedRows() {
      return [...rows.values()].sort((a, b) => a.start_ms - b.start_ms || a.end_ms - b.end_ms);
    }

    function publicRows() {
      return orderedRows().map(row => ({ ...row }));
    }

    function finalizeRow(row) {
      if (row.status === "final") return;
      row.status = "final";
      row.finalized_at_window_seq = lastSequence;
    }

    function refreshFinalizedFrontier() {
      finalizedThroughMs = 0;
      const failureBoundary = earliestFailedBoundary();
      for (const row of publicRows()) {
        if (row.status !== "final") break;
        finalizedThroughMs = Math.max(finalizedThroughMs, Number(row.end_ms));
        if (row.end_ms >= failureBoundary) break;
      }
      finalizedThroughMs = Math.min(finalizedThroughMs, failureBoundary);
    }

    function finalizeStablePrefix(window) {
      const failureBoundary = earliestFailedBoundary();
      const watermark = Math.min(Number(window.core_end_ms) - Number(window.left_context_target_ms ?? window.left_context_ms ?? 0), failureBoundary);
      for (const row of orderedRows()) {
        if (row.status === "final") continue;
        if (row.end_ms > watermark || (row.confirmations < 2 && row.last_seen_window_seq === lastSequence)) break;
        finalizeRow(row);
      }
      refreshFinalizedFrontier();
    }

    function earliestFailedBoundary() {
      return failedWindows.size ? Math.min(...[...failedWindows.values()].map(item => Number(item.core_start_ms))) : Number.POSITIVE_INFINITY;
    }

    function acceptWindow(window, localWords, failure = null, rawModelText = null) {
      if (!window || String(window.recording_id) !== id) throw new Error("Window belongs to a different recording.");
      const seq = Number(window.window_seq);
      if (!Number.isSafeInteger(seq) || seq !== lastSequence + 1) throw new Error("Window sequence is missing, duplicated, or out of order.");
      if (!Array.isArray(localWords)) throw new TypeError("Window transcript must be an array.");
      if (failure) {
        const attempts = Number(failure.attempts);
        if (!Number.isSafeInteger(attempts) || attempts < 1 || attempts > 4) throw new TypeError("Failed window attempts must include at most three retries.");
        failedWindows.set(seq, {
          window_seq: seq,
          core_start_ms: Number(window.core_start_ms),
          core_end_ms: Number(window.core_end_ms),
          attempts,
          retries: attempts - 1,
          status: "failed_pm",
          error: String(failure.error || "Inference failed").slice(0, 1000)
        });
      }
      lastSequence = seq;
      if (!failure && typeof rawModelText === "string") {
        rawModelOutputs.set(seq, {
          window_seq: seq,
          analysis_start_ms: Number(window.analysis_start_ms),
          analysis_end_ms: Number(window.analysis_end_ms),
          core_start_ms: Number(window.core_start_ms),
          core_end_ms: Number(window.core_end_ms),
          raw_text: rawModelText
        });
      }
      const candidates = localWords.map(word => ({
        start_ms: Math.max(0, Math.round(Number(word.start_ms) + Number(window.analysis_start_ms))),
        end_ms: Math.max(0, Math.round(Number(word.end_ms) + Number(window.analysis_start_ms))),
        text: String(word.text || "").trim(),
        speaker_id: String(word.speaker_id || "unknown"),
        speaker_status: String(word.speaker_status || "unknown")
      })).filter(word => word.text && Number.isFinite(word.start_ms) && Number.isFinite(word.end_ms) && word.end_ms > word.start_ms)
        .sort((a, b) => a.start_ms - b.start_ms || a.end_ms - b.end_ms);
      const uniqueCandidates = [];
      for (const candidate of candidates) {
        const duplicate = uniqueCandidates.some(prior => normalizeWord(prior.text) === normalizeWord(candidate.text) && overlapRatio(prior, candidate) >= 0.6);
        if (!duplicate) uniqueCandidates.push(candidate);
      }

      const seen = new Set();
      for (const candidate of uniqueCandidates) {
        const token = normalizeWord(candidate.text);
        if (!token) continue;
        let best = null;
        let bestScore = 0;
        for (const row of rows.values()) {
          if (seen.has(row.transcript_id)) continue;
          const sameTime = overlapRatio(row, candidate) >= 0.25 ||
            Math.abs((row.start_ms + row.end_ms) / 2 - (candidate.start_ms + candidate.end_ms) / 2) <= 180;
          if (!sameTime) continue;
          const sameText = normalizeWord(row.text) === token;
          const score = overlapRatio(row, candidate) + (sameText ? 1 : 0);
          if (score > bestScore) { best = row; bestScore = score; }
        }
        if (!best) {
          const transcriptId = `${id}-t${String(nextRow++).padStart(6, "0")}`;
          best = { transcript_id: transcriptId, ...candidate, status: "provisional", confirmations: 1, last_seen_window_seq: seq };
          rows.set(transcriptId, best);
        } else {
          if (best.status === "final") {
            seen.add(best.transcript_id);
            continue;
          }
          // Confirm temporal lineage across consecutive windows even when ASR refines
          // punctuation or phrase boundaries. A row can also become stable by leaving
          // the rolling context, even if the model used different phrase boundaries.
          if (best.last_seen_window_seq === seq - 1) best.confirmations += 1;
          else best.confirmations = 1;
          best.text = candidate.text;
          best.start_ms = candidate.start_ms;
          best.end_ms = candidate.end_ms;
          best.speaker_id = candidate.speaker_id;
          best.speaker_status = candidate.speaker_status;
          best.last_seen_window_seq = seq;
        }
        seen.add(best.transcript_id);
      }
      finalizeStablePrefix(window);
      if (window.final) flush();
      return snapshot();
    }

    function flush() {
      const boundary = earliestFailedBoundary();
      for (const row of orderedRows()) {
        if (row.start_ms >= boundary || row.end_ms > boundary) continue;
        finalizeRow(row);
      }
      refreshFinalizedFrontier();
      return snapshot();
    }

    function snapshot() {
      const ordered = publicRows();
      return {
        recording_id: id,
        window_seq: lastSequence,
        finalized_through_ms: finalizedThroughMs,
        transcript_revision: lastSequence,
        failed_windows: [...failedWindows.values()].sort((a, b) => a.window_seq - b.window_seq).map(item => ({ ...item })),
        raw_model_outputs: [...rawModelOutputs.values()].sort((a, b) => a.window_seq - b.window_seq).map(item => ({ ...item })),
        rows: ordered,
        finalized_rows: ordered.filter(row => row.status === "final"),
        provisional_rows: ordered.filter(row => row.status === "provisional")
      };
    }

    return Object.freeze({ acceptWindow, flush, snapshot });
  }

  function resampleMonoLinear(input, sourceRate, targetRate = 16000) {
    if (!(input instanceof Float32Array)) throw new TypeError("PCM input must be Float32Array.");
    positiveNumber(sourceRate, "sourceRate");
    positiveNumber(targetRate, "targetRate");
    if (sourceRate === targetRate) return input.slice();
    if (!input.length) return new Float32Array(0);
    const length = Math.max(1, Math.round(input.length * targetRate / sourceRate));
    const output = new Float32Array(length);
    const ratio = sourceRate / targetRate;
    for (let index = 0; index < length; index++) {
      const sourcePosition = index * ratio;
      const left = Math.min(input.length - 1, Math.floor(sourcePosition));
      const right = Math.min(input.length - 1, left + 1);
      const fraction = sourcePosition - left;
      output[index] = input[left] * (1 - fraction) + input[right] * fraction;
    }
    return output;
  }

  function formatSrtTime(ms) {
    const value = Math.max(0, Math.round(Number(ms) || 0));
    const hours = Math.floor(value / 3600000);
    const minutes = Math.floor((value % 3600000) / 60000);
    const seconds = Math.floor((value % 60000) / 1000);
    const millis = value % 1000;
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")},${String(millis).padStart(3, "0")}`;
  }

  function finalizedRowsToSrt(rows) {
    if (!Array.isArray(rows)) throw new TypeError("Transcript rows must be an array.");
    return rows.filter(row => row.status === "final" && String(row.text || "").trim() && Number(row.end_ms) > Number(row.start_ms))
      .sort((a, b) => a.start_ms - b.start_ms || a.end_ms - b.end_ms)
      .map((row, index) => `${index + 1}\n${formatSrtTime(row.start_ms)} --> ${formatSrtTime(row.end_ms)}\n${row.text.trim()}`)
      .join("\n\n");
  }

  function createOpfsRunStore(storage = globalThis.navigator && globalThis.navigator.storage) {
    if (!storage || typeof storage.getDirectory !== "function") throw new Error("Browser-managed OPFS is unavailable.");
    const rootPromise = storage.getDirectory();
    const microphoneWriteChains = new Map();
    const captureEndpointWriteChains = new Map();

    function serializeCaptureEndpointWrite(recordingId, operation) {
      const previous = captureEndpointWriteChains.get(recordingId) || Promise.resolve();
      const write = previous.catch(() => {}).then(operation);
      captureEndpointWriteChains.set(recordingId, write.catch(() => {}));
      return write;
    }

    function assertRecordingId(recordingId) {
      const value = String(recordingId || "");
      if (!/^[A-Za-z0-9_-]{1,128}$/.test(value)) throw new TypeError("recording_id is not a safe OPFS directory name.");
      return value;
    }

    async function getRunDirectory(recordingId, create = true) {
      const root = await rootPromise;
      const namespace = await root.getDirectoryHandle("local-stt-stream-v1", { create });
      return namespace.getDirectoryHandle(assertRecordingId(recordingId), { create });
    }

    async function writeBlob(directory, name, blob) {
      const handle = await directory.getFileHandle(name, { create: true });
      const writable = await handle.createWritable({ keepExistingData: false });
      try {
        await writable.write(blob);
        await writable.close();
      } catch (error) {
        try { await writable.abort(); } catch (_) {}
        throw error;
      }
      return { name, size: blob.size ?? blob.byteLength ?? null };
    }

    async function initializeCheckpoint(directory, recordingId) {
      const snapshot = {
        recording_id: recordingId, window_seq: 0, finalized_through_ms: 0,
        transcript_revision: 0, rows: [], finalized_rows: [], provisional_rows: []
      };
      await writeBlob(directory, "checkpoint.json", new Blob([JSON.stringify({
        schema_version: 1, recording_id: recordingId, window_seq: 0, source_cursor_ms: 0,
        finalized_through_ms: 0, transcript_revision: 0, status: "active", transcript_durable: true,
        updated_at: new Date().toISOString()
      }, null, 2)], { type: "application/json" }));
      await writeBlob(directory, "transcript-r1.json", new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" }));
    }

    async function readJson(directory, name) {
      const handle = await directory.getFileHandle(name, { create: false });
      return JSON.parse(await (await handle.getFile()).text());
    }

    async function discardStartupRun(recordingId, expected) {
      const id = assertRecordingId(recordingId);
      const token = String(expected?.startup_token || "");
      if (!token) return false;
      const root = await rootPromise;
      let namespace;
      try { namespace = await root.getDirectoryHandle("local-stt-stream-v1", { create: false }); }
      catch (error) { if (error?.name === "NotFoundError") return false; throw error; }
      let directory;
      try { directory = await namespace.getDirectoryHandle(id, { create: false }); }
      catch (error) { if (error?.name === "NotFoundError") return false; throw error; }
      let marker;
      try { marker = await readJson(directory, "startup-token.json"); }
      catch (error) { if (error?.name === "NotFoundError") return false; throw error; }
      if (String(marker.recording_id) !== id || marker.startup_token !== token ||
          String(marker.topic_slug || "") !== String(expected.topic_slug || "") ||
          String(marker.session_id || "") !== String(expected.session_id || "")) return false;
      const allowedNames = new Set(["startup-token.json", "source-audio.pcm", "recording-manifest.json", "checkpoint.json", "transcript-r1.json"]);
      const names = [];
      for await (const [name] of directory.entries()) names.push(name);
      if (names.some(name => !allowedNames.has(name))) return false;
      let source;
      try { source = await (await directory.getFileHandle("source-audio.pcm", { create: false })).getFile(); }
      catch (error) { if (error?.name !== "NotFoundError") throw error; }
      if (source && source.size !== 0) return false;
      let manifest;
      try { manifest = await readJson(directory, "recording-manifest.json"); }
      catch (error) { if (error?.name !== "NotFoundError") throw error; }
      if (manifest && (String(manifest.recording_id) !== id || manifest.source_kind !== "microphone_pcm" ||
          manifest.startup_token !== token || String(manifest.topic_slug || "") !== String(expected.topic_slug || "") ||
          String(manifest.session_id || "") !== String(expected.session_id || ""))) return false;
      let checkpoint;
      try { checkpoint = await readJson(directory, "checkpoint.json"); }
      catch (error) { if (error?.name !== "NotFoundError") throw error; }
      if (checkpoint && (String(checkpoint.recording_id) !== id || checkpoint.status !== "active" ||
          Number(checkpoint.window_seq) !== 0 || Number(checkpoint.transcript_revision) !== 0 ||
          Number(checkpoint.source_cursor_ms) !== 0 || Number(checkpoint.finalized_through_ms) !== 0)) return false;
      let snapshot;
      try { snapshot = await readJson(directory, "transcript-r1.json"); }
      catch (error) { if (error?.name !== "NotFoundError") throw error; }
      if (snapshot && (String(snapshot.recording_id) !== id || Number(snapshot.window_seq) !== 0 ||
          Number(snapshot.transcript_revision) !== 0 || !Array.isArray(snapshot.rows) || snapshot.rows.length !== 0 ||
          !Array.isArray(snapshot.finalized_rows) || snapshot.finalized_rows.length !== 0 ||
          !Array.isArray(snapshot.provisional_rows) || snapshot.provisional_rows.length !== 0)) return false;
      await namespace.removeEntry(id, { recursive: true });
      return true;
    }

    return Object.freeze({
      async saveSourceBlob(recordingId, blob, manifest) {
        if (!blob || typeof blob !== "object" || typeof blob.size !== "number") throw new TypeError("Source must be a Blob or File.");
        const directory = await getRunDirectory(recordingId);
        await writeBlob(directory, "source-audio.blob", blob);
        await writeBlob(directory, "recording-manifest.json", new Blob([JSON.stringify({
          schema_version: 1, recording_id: recordingId, source_kind: "file", mime_type: String(blob.type || "application/octet-stream"),
          source_size_bytes: blob.size, created_at: new Date().toISOString(), ...manifest
        }, null, 2)], { type: "application/json" }));
        await initializeCheckpoint(directory, recordingId);
      },
      async initializeMicrophone(recordingId, manifest) {
        const sampleRate = manifest?.sample_rate == null ? null : positiveNumber(manifest.sample_rate, "sample_rate");
        const id = assertRecordingId(recordingId);
        try {
          await getRunDirectory(id, false);
          throw new Error(`Refusing to overwrite existing microphone run ${id}.`);
        } catch (error) {
          if (!error || error.name !== "NotFoundError") throw error;
        }
        const directory = await getRunDirectory(id, true);
        const startup = { ...manifest, recording_id: id };
        try {
          await writeBlob(directory, "startup-token.json", new Blob([JSON.stringify({
            recording_id: id, startup_token: startup.startup_token,
            topic_slug: startup.topic_slug, session_id: startup.session_id
          })], { type: "application/json" }));
          await writeBlob(directory, "source-audio.pcm", new Blob([], { type: "application/octet-stream" }));
          await writeBlob(directory, "recording-manifest.json", new Blob([JSON.stringify({
            schema_version: 1, recording_id: id, source_kind: "microphone_pcm", sample_format: "f32le",
            ...(sampleRate ? { sample_rate: sampleRate } : {}), saved_cursor_frames: 0, saved_cursor_ms: 0,
            created_at: new Date().toISOString(), ...startup
          }, null, 2)], { type: "application/json" }));
          await initializeCheckpoint(directory, id);
        } catch (error) {
          await discardStartupRun(id, startup).catch(cleanupError => console.warn("空白麥克風啟動 run 清理失敗:", cleanupError));
          throw error;
        }
      },
      async saveFinalizationPending(recordingId, marker) {
        const id = assertRecordingId(recordingId);
        const endpoint = marker?.source_endpoint_frames;
        const durable = marker?.durable_cursor_frames;
        const rate = positiveNumber(marker?.sample_rate, "sample_rate");
        if (!Number.isSafeInteger(endpoint) || endpoint < 0 || !Number.isSafeInteger(durable) || durable < 0 || durable > endpoint) {
          throw new TypeError("Pending microphone finalization requires valid endpoint and durable frame cursors.");
        }
        const value = {
          schema_version: 1, recording_id: id, status: "finalization_pending",
          source_endpoint_frames: endpoint, durable_cursor_frames: durable, sample_rate: rate,
          pending_range: {
            source_start_frame: Number.isSafeInteger(marker?.pending_range?.sourceStartFrame)
              ? marker.pending_range.sourceStartFrame : durable,
            source_end_frame: endpoint
          },
          checkpoint_window_seq: Number.isSafeInteger(marker?.checkpoint_window_seq) ? marker.checkpoint_window_seq : 0,
          transcript_revision: Number.isSafeInteger(marker?.transcript_revision) ? marker.transcript_revision : 0,
          reason: String(marker?.reason || "OPFS microphone finalization did not settle before the response deadline").slice(0, 1000),
          updated_at: new Date().toISOString()
        };
        const directory = await getRunDirectory(id, false);
        await writeBlob(directory, "finalization-pending.json", new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }));
        return value;
      },
      async markMicrophoneCaptureEndpoint(recordingId, endpointFrames, sampleRate) {
        const id = assertRecordingId(recordingId);
        const endpoint = endpointFrames;
        const rate = positiveNumber(sampleRate, "sampleRate");
        if (!Number.isSafeInteger(endpoint) || endpoint < 0) throw new TypeError("Microphone capture endpoint must be a non-negative safe frame cursor.");
        return serializeCaptureEndpointWrite(id, async () => {
          const directory = await getRunDirectory(id, false);
          const actualFrames = await this.getMicrophonePcmSavedCursor(id);
          if (actualFrames > endpoint) throw new Error(`OPFS PCM durable cursor ${actualFrames} exceeds confirmed capture endpoint ${endpoint}.`);
          const manifest = await readJson(directory, "recording-manifest.json");
          if (String(manifest.recording_id) !== id || manifest.source_kind !== "microphone_pcm") {
            throw new Error("Microphone capture endpoint does not match its OPFS manifest.");
          }
          const indexedFrames = Number(manifest.saved_cursor_frames || 0);
          if (!Number.isSafeInteger(indexedFrames) || indexedFrames < 0 || indexedFrames > actualFrames) {
            throw new Error("OPFS microphone manifest cursor is invalid or ahead of the durable PCM file.");
          }
          if (manifest.sample_rate != null && Number(manifest.sample_rate) !== rate) {
            throw new Error("Microphone capture endpoint sample rate does not match the OPFS manifest.");
          }
          let priorEndpoint = null;
          try { priorEndpoint = await readJson(directory, "capture-endpoint.json"); }
          catch (error) { if (error?.name !== "NotFoundError") throw error; }
          if (priorEndpoint && String(priorEndpoint.recording_id) === id &&
              ["capture_saved", "capture_partial"].includes(priorEndpoint.status) &&
              Number.isSafeInteger(priorEndpoint.endpoint_frames) && priorEndpoint.endpoint_frames !== endpoint) {
            throw new Error("Microphone capture endpoint is immutable once confirmed.");
          }
          const updatedAt = new Date().toISOString();
          const next = {
            ...manifest,
            sample_rate: rate,
            saved_cursor_frames: actualFrames,
            saved_cursor_ms: Math.floor(actualFrames * 1000 / rate),
            capture_endpoint_frames: endpoint,
            capture_status: actualFrames === endpoint ? "capture_saved" : "capture_partial",
            capture_endpoint_updated_at: updatedAt
          };
          const captureEndpoint = {
            schema_version: 1, recording_id: id, status: next.capture_status,
            endpoint_frames: endpoint, durable_cursor_frames: actualFrames, sample_rate: rate,
            updated_at: updatedAt
          };
          // Persist the confirmed endpoint independently first, so a manifest-index
          // write failure cannot erase the only recovery proof of where capture ended.
          await writeBlob(directory, "capture-endpoint.json", new Blob([JSON.stringify(captureEndpoint, null, 2)], { type: "application/json" }));
          let manifestError = null;
          try {
            await writeBlob(directory, "recording-manifest.json", new Blob([JSON.stringify(next, null, 2)], { type: "application/json" }));
          } catch (error) { manifestError = error; }
          return { manifest: next, captureEndpoint, actualFrames, endpointFrames: endpoint,
            status: next.capture_status, manifestError };
        });
      },
      async markMicrophoneCaptureEndpointUnknown(recordingId, sampleRate, reason = "AudioWorklet did not confirm a capture endpoint") {
        const id = assertRecordingId(recordingId);
        const rate = positiveNumber(sampleRate, "sampleRate");
        return serializeCaptureEndpointWrite(id, async () => {
          const directory = await getRunDirectory(id, false);
          const manifest = await readJson(directory, "recording-manifest.json");
          if (String(manifest.recording_id) !== id || manifest.source_kind !== "microphone_pcm") {
            throw new Error("Unknown microphone endpoint does not match its OPFS manifest.");
          }
          if (manifest.sample_rate != null && Number(manifest.sample_rate) !== rate) {
            throw new Error("Unknown microphone endpoint sample rate does not match the OPFS manifest.");
          }
          let priorEndpoint = null;
          try { priorEndpoint = await readJson(directory, "capture-endpoint.json"); }
          catch (error) { if (error?.name !== "NotFoundError") throw error; }
          const actualFrames = await this.getMicrophonePcmSavedCursor(id);
          const manifestEndpoint = manifest.capture_endpoint_frames;
          if (manifestEndpoint != null && (!Number.isSafeInteger(manifestEndpoint) || manifestEndpoint < 0)) {
            throw new Error("Microphone manifest contains an invalid confirmed capture endpoint.");
          }
          const sidecarConfirmed = priorEndpoint && String(priorEndpoint.recording_id) === id &&
            ["capture_saved", "capture_partial"].includes(priorEndpoint.status) &&
            Number.isSafeInteger(priorEndpoint.endpoint_frames) && priorEndpoint.endpoint_frames >= 0;
          if (sidecarConfirmed || manifestEndpoint != null) {
            const endpoint = sidecarConfirmed ? priorEndpoint.endpoint_frames : manifestEndpoint;
            if (sidecarConfirmed && manifestEndpoint != null && endpoint !== manifestEndpoint) {
              throw new Error("Microphone manifest and capture endpoint sidecar disagree; refusing to replace either endpoint.");
            }
            if (actualFrames > endpoint) throw new Error("Durable microphone PCM extends beyond its previously confirmed endpoint.");
            const status = actualFrames === endpoint ? "capture_saved" : "capture_partial";
            const confirmedEndpoint = {
              schema_version: 1, recording_id: id, status, endpoint_frames: endpoint,
              durable_cursor_frames: actualFrames, sample_rate: rate,
              updated_at: new Date().toISOString()
            };
            await writeBlob(directory, "capture-endpoint.json", new Blob([JSON.stringify(confirmedEndpoint, null, 2)], { type: "application/json" }));
            return { captureEndpoint: confirmedEndpoint, actualFrames, status, confirmedEndpointPreserved: true };
          }
          const captureEndpoint = {
            schema_version: 1, recording_id: id, status: "endpoint_unknown", endpoint_frames: null,
            durable_cursor_frames: actualFrames, sample_rate: rate, reason: String(reason || "AudioWorklet did not confirm a capture endpoint").slice(0, 1000),
            updated_at: new Date().toISOString()
          };
          await writeBlob(directory, "capture-endpoint.json", new Blob([JSON.stringify(captureEndpoint, null, 2)], { type: "application/json" }));
          return { captureEndpoint, actualFrames, status: "endpoint_unknown" };
        });
      },
      async appendMicrophonePcm(recordingId, samples, sampleRate) {
        if (!(samples instanceof Float32Array)) throw new TypeError("Microphone PCM must be Float32Array.");
        const id = assertRecordingId(recordingId);
        const rate = positiveNumber(sampleRate, "sampleRate");
        const previous = microphoneWriteChains.get(id) || Promise.resolve();
        const write = previous.then(async () => {
          const directory = await getRunDirectory(id);
          const handle = await directory.getFileHandle("source-audio.pcm", { create: true });
          const prior = await handle.getFile();
          if (prior.size % Float32Array.BYTES_PER_ELEMENT !== 0) throw new Error("OPFS 麥克風來源尾端不是完整 Float32 frame；已停止追加。");
          const savedCursorFrames = prior.size / Float32Array.BYTES_PER_ELEMENT;
          const writable = await handle.createWritable({ keepExistingData: true });
          try {
            await writable.seek(prior.size);
            await writable.write(samples);
            await writable.close();
          } catch (cause) {
            try { await writable.abort(); } catch (_) {}
            const error = new Error(`OPFS 麥克風音訊保存失敗；已保存至 ${savedCursorFrames} frame（${Math.floor(savedCursorFrames * 1000 / rate)} ms），本區塊未確認保存。`, { cause });
            error.savedCursorFrames = savedCursorFrames;
            error.savedCursorMs = Math.floor(savedCursorFrames * 1000 / rate);
            throw error;
          }
          const nextSavedCursorFrames = savedCursorFrames + samples.length;
          let priorManifest = {};
          try { priorManifest = await readJson(directory, "recording-manifest.json"); }
          catch (error) { if (!error || error.name !== "NotFoundError") throw error; }
          const manifest = {
            ...priorManifest,
            schema_version: 1, recording_id: id, source_kind: "microphone_pcm",
            sample_rate: rate, sample_format: "f32le", saved_cursor_frames: nextSavedCursorFrames,
            saved_cursor_ms: Math.floor(nextSavedCursorFrames * 1000 / rate), updated_at: new Date().toISOString()
          };
          try {
            await writeBlob(directory, "recording-manifest.json", new Blob([JSON.stringify(manifest, null, 2)], { type: "application/json" }));
          } catch (cause) {
            const error = new Error(`OPFS PCM 已保存至 ${nextSavedCursorFrames} frame（${Math.floor(nextSavedCursorFrames * 1000 / rate)} ms），但保存游標索引更新失敗；請保留來源並停止錄音。`, { cause });
            error.savedCursorFrames = nextSavedCursorFrames;
            error.savedCursorMs = Math.floor(nextSavedCursorFrames * 1000 / rate);
            error.audioSaved = true;
            throw error;
          }
          return nextSavedCursorFrames;
        });
        microphoneWriteChains.set(id, write.catch(() => {}));
        return write;
      },
      async getMicrophonePcmSavedCursor(recordingId) {
        const directory = await getRunDirectory(recordingId, false);
        const handle = await directory.getFileHandle("source-audio.pcm", { create: false });
        const file = await handle.getFile();
        if (file.size % Float32Array.BYTES_PER_ELEMENT !== 0) throw new Error("OPFS 麥克風來源尾端不是完整 Float32 frame。");
        return file.size / Float32Array.BYTES_PER_ELEMENT;
      },
      async reconcileMicrophonePcmManifest(recordingId, sampleRate) {
        const id = assertRecordingId(recordingId);
        const rate = positiveNumber(sampleRate, "sampleRate");
        const directory = await getRunDirectory(id, false);
        const actualFrames = await this.getMicrophonePcmSavedCursor(id);
        let manifest = await readJson(directory, "recording-manifest.json");
        if (String(manifest.recording_id) !== id || manifest.source_kind !== "microphone_pcm") {
          throw new Error("Microphone PCM manifest does not match the requested run.");
        }
        const indexedFrames = Number(manifest.saved_cursor_frames || 0);
        if (!Number.isSafeInteger(indexedFrames) || indexedFrames < 0 || indexedFrames > actualFrames) {
          throw new Error("OPFS microphone manifest cursor is invalid or ahead of the durable PCM file; refusing recovery.");
        }
        if (manifest.sample_rate != null && Number(manifest.sample_rate) !== rate) {
          throw new Error("Microphone PCM sample rate does not match its persisted manifest.");
        }
        manifest = {
          ...manifest, sample_rate: rate, sample_format: "f32le",
          saved_cursor_frames: actualFrames, saved_cursor_ms: Math.floor(actualFrames * 1000 / rate),
          reconciled_at: new Date().toISOString()
        };
        await writeBlob(directory, "recording-manifest.json", new Blob([JSON.stringify(manifest, null, 2)], { type: "application/json" }));
        return { manifest, actualFrames };
      },
      async readMicrophonePcm(recordingId, startFrame, frameCount) {
        const start = Number(startFrame);
        const count = Number(frameCount);
        if (!Number.isSafeInteger(start) || start < 0 || !Number.isSafeInteger(count) || count <= 0) throw new TypeError("PCM frame range must use a non-negative start and positive safe frame count.");
        const directory = await getRunDirectory(recordingId, false);
        const handle = await directory.getFileHandle("source-audio.pcm", { create: false });
        const file = await handle.getFile();
        if (file.size % Float32Array.BYTES_PER_ELEMENT !== 0) throw new Error("OPFS 麥克風來源尾端不是完整 Float32 frame。");
        const availableFrames = file.size / Float32Array.BYTES_PER_ELEMENT;
        if (start + count > availableFrames) throw new RangeError(`OPFS 麥克風資料只保存至 ${availableFrames} frame，無法讀取要求的 ${start + count} frame。`);
        const bytes = await file.slice(start * Float32Array.BYTES_PER_ELEMENT, (start + count) * Float32Array.BYTES_PER_ELEMENT).arrayBuffer();
        return new Float32Array(bytes);
      },
      async saveTranscript(recordingId, snapshot) {
        if (!snapshot || String(snapshot.recording_id) !== String(recordingId)) throw new Error("Transcript snapshot belongs to another recording.");
        const directory = await getRunDirectory(recordingId);
        const revision = positiveNumber(snapshot.transcript_revision || 1, "transcript_revision");
        return writeBlob(directory, `transcript-r${Math.trunc(revision)}.json`, new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" }));
      },
      async saveCheckpoint(recordingId, checkpoint) {
        if (!checkpoint || String(checkpoint.recording_id) !== String(recordingId)) throw new Error("Checkpoint belongs to another recording.");
        const directory = await getRunDirectory(recordingId);
        const cursor = Number(checkpoint.window_seq);
        if (!Number.isSafeInteger(cursor) || cursor < 0) throw new TypeError("Checkpoint window_seq must be a non-negative safe integer.");
        return writeBlob(directory, "checkpoint.json", new Blob([JSON.stringify({ schema_version: 1, ...checkpoint }, null, 2)], { type: "application/json" }));
      },
      async loadCheckpoint(recordingId) {
        return readJson(await getRunDirectory(recordingId, false), "checkpoint.json");
      },
      async loadMicrophoneReviewDraft(recordingId) {
        const directory = await getRunDirectory(recordingId, false);
        try {
          let draft = null;
          let highestRevision = 0;
          for await (const [name, handle] of directory.entries()) {
            if (handle.kind !== "file") continue;
            const match = /^pm-review-draft-r(\d+)\.json$/.exec(name);
            if (!match || Number(match[1]) <= highestRevision) continue;
            const candidate = await readJson(directory, name);
            if (Number(candidate.draft_revision) !== Number(match[1])) throw new Error("OPFS microphone PM review draft revision file is inconsistent.");
            draft = candidate;
            highestRevision = Number(match[1]);
          }
          if (!draft) draft = await readJson(directory, "pm-review-draft.json");
          if (draft.schema_version !== 1 || String(draft.recording_id) !== String(recordingId) ||
              !Number.isSafeInteger(Number(draft.draft_revision)) || Number(draft.draft_revision) < 1 ||
              !Number.isSafeInteger(Number(draft.sample_rate)) || Number(draft.sample_rate) <= 0 ||
              !Number.isSafeInteger(Number(draft.source_end_frame)) || Number(draft.source_end_frame) <= 0 ||
              !["processing", "pm_review", "partial_pm", "failed", "complete"].includes(draft.status) ||
              !Array.isArray(draft.sections) || !Array.isArray(draft.failed_windows)) {
            throw new Error("OPFS microphone PM review draft is invalid.");
          }
          return draft;
        } catch (error) {
          if (error?.name === "NotFoundError") return null;
          throw error;
        }
      },
      async saveMicrophoneReviewDraft(recordingId, draft) {
        const id = assertRecordingId(recordingId);
        if (!draft || draft.schema_version !== 1 || String(draft.recording_id) !== id ||
            !["processing", "pm_review", "partial_pm", "failed", "complete"].includes(draft.status) ||
            !Number.isSafeInteger(draft.sample_rate) || draft.sample_rate <= 0 ||
            !Number.isSafeInteger(draft.source_end_frame) || draft.source_end_frame <= 0 ||
            !Number.isSafeInteger(draft.draft_revision) || draft.draft_revision < 1 ||
            !Array.isArray(draft.failed_windows) || !draft.failed_windows.length || !Array.isArray(draft.sections)) {
          throw new TypeError("Microphone PM review draft metadata is invalid.");
        }
        const directory = await getRunDirectory(id, false);
        const [manifest, checkpoint, endpoint] = await Promise.all([
          readJson(directory, "recording-manifest.json"), readJson(directory, "checkpoint.json"), readJson(directory, "capture-endpoint.json")
        ]);
        if (String(manifest.recording_id) !== id || manifest.source_kind !== "microphone_pcm" ||
            Number(manifest.sample_rate) !== draft.sample_rate ||
            (manifest.capture_endpoint_frames != null && Number(manifest.capture_endpoint_frames) !== draft.source_end_frame) ||
            checkpoint.status !== "finalized_pm" || checkpoint.transcript_durable !== true ||
            !Array.isArray(checkpoint.failed_windows) || !checkpoint.failed_windows.length ||
            endpoint.status !== "capture_saved" || String(endpoint.recording_id) !== id ||
            endpoint.endpoint_frames !== draft.source_end_frame || endpoint.durable_cursor_frames !== draft.source_end_frame ||
            Number(endpoint.sample_rate) !== draft.sample_rate ||
            JSON.stringify(checkpoint.failed_windows) !== JSON.stringify(draft.failed_windows)) {
          throw new Error("Microphone PM review draft requires the exact durable source, confirmed endpoint, and failed finalized checkpoint.");
        }
        const framesPerMs = draft.sample_rate / 1000;
        for (const section of draft.sections) {
          if (!section || !Number.isSafeInteger(section.source_start_frame) || !Number.isSafeInteger(section.source_end_frame) ||
              section.source_start_frame < 0 || section.source_end_frame <= section.source_start_frame || section.source_end_frame > draft.source_end_frame ||
              !["pending", "done", "empty", "failed"].includes(section.status) ||
              (section.text != null && typeof section.text !== "string")) throw new TypeError("Microphone PM review section is invalid.");
          if (section.review_status === "no_speech") {
            const sectionDurationMs = Number(section.end_ms) - Number(section.start_ms);
            if (section.timestamp_review_required !== false || section.timestamp_precision !== "pm-reviewed" ||
                String(section.corrected_text || "").trim() || !String(section.reviewed_by || "").trim() ||
                !Number.isFinite(Date.parse(section.reviewed_at)) || section.timestamp_review_confirmed !== true ||
                section.no_speech_confirmed !== true || Number(section.reviewed_start_ms) !== 0 || Number(section.reviewed_end_ms) !== sectionDurationMs) {
              throw new Error("A no-speech microphone section requires full-section playback confirmation, an empty corrected transcript, and PM review metadata.");
            }
          } else if (section.review_status === "reviewed") {
            const sectionDurationMs = Number(section.end_ms) - Number(section.start_ms);
            if (section.timestamp_review_required !== false || section.timestamp_precision !== "pm-reviewed" ||
                !String(section.corrected_text || "").trim() || !String(section.reviewed_by || "").trim() ||
                !Number.isFinite(Date.parse(section.reviewed_at)) || section.timestamp_review_confirmed !== true ||
                !/^(unknown|speaker_[A-Za-z0-9_-]+)$/.test(String(section.corrected_speaker_id || "")) ||
                !Number.isSafeInteger(section.reviewed_start_ms) || !Number.isSafeInteger(section.reviewed_end_ms) ||
                section.reviewed_start_ms < 0 || section.reviewed_end_ms <= section.reviewed_start_ms || section.reviewed_end_ms > sectionDurationMs) {
              throw new Error("Reviewed microphone draft section is missing its confirmed audio range or PM correction metadata.");
            }
          } else if (section.status === "done" && (!String(section.text || "").trim() || section.timestamp_precision !== "segment" || section.timestamp_review_required !== true)) {
            throw new Error("Every recovered microphone transcript section must remain a non-empty PM-review-only coarse draft.");
          }
          if (Math.abs(Number(section.start_ms) - section.source_start_frame / framesPerMs) > 2 ||
              Math.abs(Number(section.end_ms) - section.source_end_frame / framesPerMs) > 2) {
            throw new Error("Microphone PM review section timestamps do not match its OPFS source-frame range.");
          }
        }
        const prior = await this.loadMicrophoneReviewDraft(id);
        const expectedRevision = Number(prior?.draft_revision || 0) + 1;
        if (draft.draft_revision !== expectedRevision) throw new Error("Microphone PM review draft revision changed; reload before saving.");
        if (prior && prior.status === "complete") throw new Error("A fully reviewed microphone PM draft is immutable.");
        if (draft.status === "complete" && draft.sections.some(section => !["reviewed", "no_speech"].includes(section.review_status) || section.timestamp_review_required !== false)) {
          throw new Error("Microphone review cannot be completed until every section has a PM-confirmed transcript or no-speech outcome.");
        }
        const saved = { ...draft, updated_at: new Date().toISOString() };
        const immutableName = `pm-review-draft-r${expectedRevision}.json`;
        try {
          await directory.getFileHandle(immutableName, { create: false });
          throw new Error(`Immutable microphone PM review revision already exists: ${immutableName}`);
        } catch (error) { if (error?.name !== "NotFoundError") throw error; }
        await writeBlob(directory, immutableName, new Blob([JSON.stringify(saved, null, 2)], { type: "application/json" }));
        await writeBlob(directory, "pm-review-draft.json", new Blob([JSON.stringify(saved, null, 2)], { type: "application/json" }));
        return saved;
      },
      async loadTranscript(recordingId, revision) {
        const version = Math.trunc(positiveNumber(revision, "transcript_revision"));
        return readJson(await getRunDirectory(recordingId, false), `transcript-r${version}.json`);
      },
      async loadCheckpointTranscript(recordingId, checkpoint) {
        if (!checkpoint || String(checkpoint.recording_id) !== String(recordingId)) throw new Error("Checkpoint belongs to another recording.");
        const windowSeq = Number(checkpoint.window_seq);
        const revision = Number(checkpoint.transcript_revision);
        if (!Number.isSafeInteger(windowSeq) || windowSeq < 0 || !Number.isSafeInteger(revision) || revision < 0 || revision !== windowSeq) {
          throw new Error("Checkpoint window sequence and transcript revision are invalid or inconsistent.");
        }
        if (revision === 0) {
          return { recording_id: String(recordingId), window_seq: 0, finalized_through_ms: Number(checkpoint.finalized_through_ms) || 0,
            transcript_revision: 0, rows: [], finalized_rows: [], provisional_rows: [] };
        }
        const snapshot = await readJson(await getRunDirectory(recordingId, false), `transcript-r${revision}.json`);
        if (String(snapshot.recording_id) !== String(recordingId) || Number(snapshot.window_seq) !== windowSeq || Number(snapshot.transcript_revision) !== revision || !Array.isArray(snapshot.rows)) {
          throw new Error("Durable transcript does not match the checkpoint; refusing to skip or duplicate audio.");
        }
        return snapshot;
      },
      async discardEmptyMicrophoneRun(recordingId, expected) {
        return discardStartupRun(recordingId, expected);
      },
      async listRuns() {
        const root = await rootPromise;
        let namespace;
        try { namespace = await root.getDirectoryHandle("local-stt-stream-v1", { create: false }); }
        catch (error) { if (error && error.name === "NotFoundError") return []; throw error; }
        const result = [];
        for await (const [recordingId, handle] of namespace.entries()) {
          if (handle.kind !== "directory") continue;
          let manifest = null;
          let checkpoint = null;
          let finalization = null;
          let captureEndpoint = null;
          let microphoneReviewDraft = null;
          let transcriptRevision = 0;
          try { manifest = await readJson(handle, "recording-manifest.json"); } catch (_) {}
          try { checkpoint = await readJson(handle, "checkpoint.json"); } catch (_) {}
          try { finalization = await readJson(handle, "finalization-pending.json"); } catch (_) {}
          try { captureEndpoint = await readJson(handle, "capture-endpoint.json"); } catch (_) {}
          try { microphoneReviewDraft = await readJson(handle, "pm-review-draft.json"); } catch (_) {}
          let reviewDraftRevision = Number(microphoneReviewDraft?.draft_revision || 0);
          for await (const [name, fileHandle] of handle.entries()) {
            if (fileHandle.kind !== "file") continue;
            const match = /^transcript-r(\d+)\.json$/.exec(name);
            if (match) transcriptRevision = Math.max(transcriptRevision, Number(match[1]));
            const draftMatch = /^pm-review-draft-r(\d+)\.json$/.exec(name);
            if (draftMatch && Number(draftMatch[1]) > reviewDraftRevision) {
              try {
                const candidate = await readJson(handle, name);
                if (Number(candidate.draft_revision) === Number(draftMatch[1]) && String(candidate.recording_id) === recordingId) {
                  microphoneReviewDraft = candidate;
                  reviewDraftRevision = Number(draftMatch[1]);
                }
              } catch (_) {}
            }
          }
          const terminalCheckpoint = ["paused", "finalized", "finalized_pm"].includes(checkpoint?.status);
          const captureEndpointConfirmed = Number.isSafeInteger(manifest?.capture_endpoint_frames) ||
            (String(captureEndpoint?.recording_id) === recordingId && Number.isSafeInteger(captureEndpoint?.endpoint_frames) &&
              Number.isSafeInteger(captureEndpoint?.durable_cursor_frames) && captureEndpoint.durable_cursor_frames <= captureEndpoint.endpoint_frames &&
              Number(captureEndpoint.sample_rate) > 0);
          const finalizationPending = finalization?.status === "finalization_pending" && !captureEndpointConfirmed;
          const captureEndpointUnknown = String(captureEndpoint?.recording_id) === recordingId &&
            captureEndpoint?.status === "endpoint_unknown" && captureEndpoint.endpoint_frames === null &&
            Number.isSafeInteger(captureEndpoint.durable_cursor_frames) && captureEndpoint.durable_cursor_frames >= 0 &&
            Number(captureEndpoint.sample_rate) > 0;
          const captureStatus = captureEndpoint?.status || manifest?.capture_status;
          const captureSavedSttDraining = captureStatus === "capture_saved" && !terminalCheckpoint;
          const capturePartialSttDraining = captureStatus === "capture_partial" && !terminalCheckpoint;
          result.push({ recording_id: recordingId, manifest, checkpoint, finalization, finalization_pending: finalizationPending,
            capture_endpoint: captureEndpoint,
            capture_endpoint_confirmed: captureEndpointConfirmed, capture_endpoint_unknown: captureEndpointUnknown,
            capture_saved_stt_draining: captureSavedSttDraining,
            capture_partial_stt_draining: capturePartialSttDraining, transcript_revision: transcriptRevision,
            microphone_review_draft: microphoneReviewDraft });
        }
        return result.sort((a, b) => String(b.manifest?.created_at || "").localeCompare(String(a.manifest?.created_at || "")) || a.recording_id.localeCompare(b.recording_id));
      },
      async readSource(recordingId) {
        const directory = await getRunDirectory(recordingId, false);
        try { return await (await directory.getFileHandle("source-audio.blob", { create: false })).getFile(); }
        catch (error) {
          if (error && error.name === "NotFoundError") return await (await directory.getFileHandle("source-audio.pcm", { create: false })).getFile();
          throw error;
        }
      },
      async removeFinalizedRun(recordingId, checkpoint) {
        if (!checkpoint || checkpoint.status !== "finalized" || !checkpoint.transcript_durable || (Array.isArray(checkpoint.failed_windows) && checkpoint.failed_windows.length)) {
          throw new Error("Cannot remove source audio before finalized transcript state is durable.");
        }
        const directory = await getRunDirectory(recordingId, false);
        for (const name of ["source-audio.blob", "source-audio.pcm"]) {
          try { await directory.removeEntry(name); }
          catch (error) { if (!error || error.name !== "NotFoundError") throw error; }
        }
      }
    });
  }

  function groupTranscriptRowsIntoSentences(rows, options = {}) {
    if (!Array.isArray(rows)) throw new TypeError("Transcript rows must be an array.");
    const pauseBoundaryMs = Number(options.pauseBoundaryMs ?? 900);
    if (!Number.isFinite(pauseBoundaryMs) || pauseBoundaryMs < 0) throw new TypeError("pauseBoundaryMs must be a non-negative finite number.");
    const ordered = rows.filter(row => row && String(row.text || "").trim() && Number.isFinite(Number(row.start_ms)) && Number.isFinite(Number(row.end_ms)))
      .slice().sort((a, b) => Number(a.start_ms) - Number(b.start_ms) || Number(a.end_ms) - Number(b.end_ms));
    const sentences = [];
    let current = null;

    function endsSentence(text, nextText = "") {
      const value = String(text || "").trim();
      const next = String(nextText || "").trim();
      if (/^["'’”」』】)\]}]$/u.test(next)) return false;
      if (/[!?。！？…]["'’”）)\]}」』】]*$/u.test(value)) return true;
      if (!/\.["'’”）)\]}」』】]*$/u.test(value)) return false;
      if (/\d\.$/u.test(value) && /^\d/u.test(next)) return false;
      if (/\b(?:Dr|Mr|Mrs|Ms|Prof|Sr|Jr|St)\.$/iu.test(value) && /^[\p{Lu}]/u.test(next)) return false;
      return true;
    }

    function appendText(left, right) {
      const prior = String(left || "").trimEnd();
      const next = String(right || "").trimStart();
      if (!prior) return next;
      if (!next) return prior;
      if (/\d\.$/u.test(prior) && /^\d/u.test(next)) return prior + next;
      if (/^[,.;:!?，。！？；：、…%)\]}”」』】\-‐‑‒–—]/u.test(next) || /[(\[{（「『【“‘\-‐‑‒–—]$/u.test(prior)) return prior + next;
      if (/^['’]/u.test(next) || /['’]$/u.test(prior)) return prior + next;
      if (/\b(?:Dr|Mr|Mrs|Ms|Prof|Sr|Jr|St)\.$/iu.test(prior)) return `${prior} ${next}`;
      const last = Array.from(prior).at(-1);
      const first = Array.from(next)[0];
      if (/[,;:]$/u.test(prior) && /^[\p{Script=Latin}\p{N}]/u.test(next)) return `${prior} ${next}`;
      if (/^"/u.test(next)) {
        const quoteCount = (prior.match(/"/gu) || []).length;
        if (quoteCount % 2 === 1 || /[.!?。！？…]$/u.test(prior)) return prior + next;
        return /[\p{Script=Latin}\p{N}]$/u.test(prior) ? `${prior} ${next}` : prior + next;
      }
      if (/"$/u.test(prior) && (prior.match(/"/gu) || []).length % 2 === 1) return prior + next;
      if (/^[“‘]/u.test(next) && /[\p{Script=Latin}\p{N}]$/u.test(prior)) return `${prior} ${next}`;
      const latinOrNumber = /[\p{Script=Latin}\p{N}]/u;
      const hangul = /\p{Script=Hangul}/u;
      const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
      return (latinOrNumber.test(last) && latinOrNumber.test(first)) || hangul.test(last) || hangul.test(first) ||
        (cjk.test(last) && latinOrNumber.test(first)) || (latinOrNumber.test(last) && cjk.test(first))
        ? `${prior} ${next}` : prior + next;
    }

    function flush() {
      if (!current) return;
      const sentenceText = current.parts.reduce((text, part) => appendText(text, part.text), "");
      current.text = globalThis?.LocalSttTraditional?.ready
        ? globalThis.LocalSttTraditional.toTraditionalText(sentenceText)
        : sentenceText;
      current.status = current.parts.every(part => part.status === "final") ? "final" : "provisional";
      delete current.parts;
      sentences.push(current);
      current = null;
    }

    for (const row of ordered) {
      const startMs = Number(row.start_ms), endMs = Number(row.end_ms);
      const speakerId = String(row.speaker_id || "unknown");
      if (current) {
        const prior = current.parts.at(-1);
        const gapMs = startMs - Number(prior.end_ms);
        if (speakerId !== current.speaker_id || gapMs > pauseBoundaryMs || endsSentence(current.parts.map(part => part.text).join(""), row.text)) flush();
      }
      if (!current) current = { start_ms: startMs, end_ms: endMs, speaker_id: speakerId, parts: [] };
      current.parts.push({ text: String(row.text || "").trim(), status: row.status, end_ms: endMs });
      current.end_ms = Math.max(current.end_ms, endMs);
    }
    flush();
    return sentences;
  }

  function createStreamingRun(options) {
    if (!options || typeof options !== "object") throw new TypeError("Streaming run options are required.");
    const recordingId = String(options.recordingId || "");
    if (!recordingId) throw new TypeError("recordingId is required.");
    if (!options.store || typeof options.store.saveCheckpoint !== "function" || typeof options.store.saveTranscript !== "function") {
      throw new TypeError("An OPFS-compatible run store is required.");
    }
    if (typeof options.transcribeWindow !== "function") throw new TypeError("transcribeWindow callback is required.");
    const initialSnapshot = options.initialSnapshot || null;
    const startCursorMs = Math.max(0, Number(options.startCursorMs ?? 0));
    const startWindowSeq = Number(options.startWindowSeq ?? initialSnapshot?.window_seq ?? 0);
    if (!Number.isFinite(startCursorMs)) throw new TypeError("startCursorMs must be finite.");
    const scheduler = createWindowScheduler({
      ...options.schedulerOptions,
      recordingId,
      startCursorMs,
      startBufferMs: options.startBufferMs ?? startCursorMs,
      startWindowSeq
    });
    const stitcher = createTranscriptStitcher(recordingId, initialSnapshot);
    let closed = false;
    let operation = Promise.resolve();
    let lastInputRate = null;
    let lastSourceCursorMs = startCursorMs;
    let sourcePositionInitialized = false;
    const maxWindowRetries = Math.min(3, Math.max(0, Math.trunc(Number(options.maxWindowRetries ?? 3))));
    if (!Number.isFinite(maxWindowRetries)) throw new TypeError("maxWindowRetries must be between zero and three.");

    async function commitWindow(window) {
      const reportTiming = typeof options.onWindowTiming === "function";
      const startedAt = reportTiming ? performance.now() : 0;
      const timing = reportTiming ? {
        windowSeq: window.window_seq,
        coreStartMs: window.core_start_ms,
        coreEndMs: window.core_end_ms,
        analysisDurationMs: window.analysis_end_ms - window.analysis_start_ms
      } : null;
      let phaseStartedAt = startedAt;
      const audio = resampleMonoLinear(window.samples, lastInputRate, 16000);
      if (timing) {
        timing.resampleMs = performance.now() - phaseStartedAt;
        phaseStartedAt = performance.now();
      }
      const request = {
        recordingId,
        windowSeq: window.window_seq,
        analysisStartMs: window.analysis_start_ms,
        analysisEndMs: window.analysis_end_ms,
        coreStartMs: window.core_start_ms,
        coreEndMs: window.core_end_ms,
        final: window.final,
        samples: audio,
        sampleRate: 16000
      };
      let result = null;
      let failure = null;
      let attempts = 0;
      for (let attempt = 1; attempt <= maxWindowRetries + 1; attempt++) {
        attempts = attempt;
        try {
          // A worker adapter may transfer/detach the sample buffer. Give every retry
          // a fresh copy so one failed attempt cannot poison later attempts.
          result = await options.transcribeWindow({ ...request, samples: audio.slice() });
          failure = null;
          break;
        } catch (error) {
          if (error?.name === "AbortError") throw error;
          failure = error;
          if (error?.retryable === false) break;
          if (attempt <= maxWindowRetries && typeof options.onWindowRetry === "function") {
            options.onWindowRetry({ recordingId, windowSeq: window.window_seq, attempt, retriesRemaining: maxWindowRetries - attempt + 1, error });
          }
        }
      }
      if (timing) {
        timing.workerRoundTripMs = performance.now() - phaseStartedAt;
        timing.workerDurationMs = Number.isFinite(Number(result?.durationMs)) ? Number(result.durationMs) : null;
        timing.transcribeAttempts = attempts;
        timing.transcriptionFailed = Boolean(failure);
        phaseStartedAt = performance.now();
      }
      const rows = failure ? [] : (Array.isArray(result) ? result : result?.segments);
      const snapshot = stitcher.acceptWindow(window, rows || [], failure ? { attempts, error: failure?.message || failure } : null, result?.rawText);
      if (timing) {
        timing.stitchMs = performance.now() - phaseStartedAt;
        phaseStartedAt = performance.now();
      }
      await options.store.saveTranscript(recordingId, snapshot);
      if (timing) {
        timing.transcriptSaveMs = performance.now() - phaseStartedAt;
        phaseStartedAt = performance.now();
      }
      await options.store.saveCheckpoint(recordingId, {
        recording_id: recordingId,
        window_seq: snapshot.window_seq,
        source_cursor_ms: window.core_end_ms,
        finalized_through_ms: snapshot.finalized_through_ms,
        transcript_revision: snapshot.transcript_revision,
        status: window.final ? (snapshot.failed_windows.length ? "finalized_pm" : "finalized") : "active",
        transcript_durable: true,
        failed_windows: snapshot.failed_windows,
        updated_at: new Date().toISOString()
      });
      if (timing) {
        timing.checkpointSaveMs = performance.now() - phaseStartedAt;
        phaseStartedAt = performance.now();
      }
      lastSourceCursorMs = window.core_end_ms;
      if (typeof options.onSnapshot === "function") {
        options.onSnapshot(snapshot);
        if (timing) timing.snapshotCallbackMs = performance.now() - phaseStartedAt;
      } else if (timing) {
        timing.snapshotCallbackMs = 0;
      }
      if (timing) {
        timing.commitTotalMs = performance.now() - startedAt;
        options.onWindowTiming(Object.freeze(timing));
      }
      return snapshot;
    }

    async function serialize(task) {
      const next = operation.then(task);
      operation = next.catch(() => {});
      return next;
    }

    return Object.freeze({
      push(samples, sampleRate, metadata = null) {
        if (closed) return Promise.reject(new Error("Streaming run is closed."));
        const rate = positiveNumber(sampleRate, "sampleRate");
        if (lastInputRate !== null && lastInputRate !== rate) return Promise.reject(new Error("Sample rate changed during one recording."));
        lastInputRate = rate;
        if (!sourcePositionInitialized) {
          const sourceStartMs = Number(metadata?.sourceStartMs);
          if (Number.isFinite(sourceStartMs) && sourceStartMs >= 0) scheduler.setStartPosition(sourceStartMs, startCursorMs);
          sourcePositionInitialized = true;
        }
        const windows = scheduler.push(samples, rate);
        return serialize(async () => {
          let snapshot = stitcher.snapshot();
          for (const window of windows) snapshot = await commitWindow(window);
          return snapshot;
        });
      },
      finish() {
        if (closed) return operation.then(() => stitcher.snapshot());
        closed = true;
        const windows = scheduler.flush();
        return serialize(async () => {
          let snapshot = stitcher.snapshot();
          for (const window of windows) snapshot = await commitWindow(window);
          if (!windows.length) {
            snapshot = stitcher.flush();
            await options.store.saveTranscript(recordingId, snapshot);
            await options.store.saveCheckpoint(recordingId, {
              recording_id: recordingId,
              window_seq: snapshot.window_seq,
              source_cursor_ms: snapshot.finalized_through_ms,
              finalized_through_ms: snapshot.finalized_through_ms,
              transcript_revision: snapshot.transcript_revision,
              status: snapshot.failed_windows.length ? "finalized_pm" : "finalized",
              transcript_durable: true,
              failed_windows: snapshot.failed_windows,
              updated_at: new Date().toISOString()
            });
            if (typeof options.onSnapshot === "function") options.onSnapshot(snapshot);
          }
          return snapshot;
        });
      },
      pause(reason = "stream interrupted", metadata = {}) {
        if (closed) return operation.then(() => stitcher.snapshot());
        closed = true;
        return serialize(async () => {
          const snapshot = stitcher.snapshot();
          await options.store.saveTranscript(recordingId, snapshot);
          await options.store.saveCheckpoint(recordingId, {
            ...metadata,
            recording_id: recordingId,
            window_seq: snapshot.window_seq,
            source_cursor_ms: lastSourceCursorMs,
            finalized_through_ms: snapshot.finalized_through_ms,
            transcript_revision: snapshot.transcript_revision,
            status: "paused",
            transcript_durable: true,
            failed_windows: snapshot.failed_windows,
            pause_reason: String(reason || "stream interrupted"),
            updated_at: new Date().toISOString()
          });
          if (typeof options.onSnapshot === "function") options.onSnapshot(snapshot);
          return snapshot;
        });
      },
      snapshot() { return stitcher.snapshot(); },
      get bufferedDurationMs() { return scheduler.getBufferedDurationMs(); },
      get committedSourceCursorMs() { return lastSourceCursorMs; }
    });
  }

  async function recoverMicrophonePcmRun(options) {
    if (!options || !options.store || typeof options.store.reconcileMicrophonePcmManifest !== "function" ||
        typeof options.store.readMicrophonePcm !== "function" || typeof options.createRun !== "function") {
      throw new TypeError("Microphone PCM recovery requires OPFS reconciliation, range reads, and a run factory.");
    }
    const recordingId = String(options.recordingId || "");
    if (!recordingId) throw new TypeError("recordingId is required.");
    const manifest = options.manifest || {};
    if (String(manifest.recording_id) !== recordingId || manifest.source_kind !== "microphone_pcm") {
      throw new Error("Microphone recovery manifest does not match the requested run.");
    }
    const sampleRate = positiveNumber(manifest.sample_rate, "sample_rate");
    const checkpoint = options.checkpoint || {};
    if (String(checkpoint.recording_id) !== recordingId) throw new Error("Microphone checkpoint does not match the requested run.");
    const cursorMs = Number(checkpoint.source_cursor_ms || 0);
    if (!Number.isFinite(cursorMs) || cursorMs < 0) throw new Error("Microphone checkpoint source cursor is invalid.");
    const initialSnapshot = options.initialSnapshot;
    if (!initialSnapshot || String(initialSnapshot.recording_id) !== recordingId || Number(initialSnapshot.window_seq) !== Number(checkpoint.window_seq)) {
      throw new Error("Microphone transcript and checkpoint are inconsistent; refusing recovery.");
    }
    const startAtMs = Math.max(0, cursorMs - Number(options.leftContextMs ?? DEFAULTS.leftContextMs));
    if (!Number.isFinite(startAtMs) || startAtMs > cursorMs) throw new Error("Microphone recovery context is invalid.");
    const reconciliation = await options.store.reconcileMicrophonePcmManifest(recordingId, sampleRate);
    const durableFrames = reconciliation.actualFrames;
    if (!Number.isSafeInteger(durableFrames) || durableFrames < 0) throw new Error("OPFS returned an invalid durable PCM frame count.");
    const checkpointFrames = Math.floor(cursorMs * sampleRate / 1000);
    if (checkpointFrames > durableFrames) throw new Error("Microphone transcript checkpoint is ahead of durable PCM; refusing recovery.");

    const marker = options.finalizationMarker || null;
    let endpointFrames = null;
    if (marker) {
      if (String(marker.recording_id) !== recordingId || marker.status !== "finalization_pending" ||
          !Number.isSafeInteger(marker.source_endpoint_frames) || marker.source_endpoint_frames < 0 ||
          !Number.isSafeInteger(marker.durable_cursor_frames) || marker.durable_cursor_frames < 0 ||
          marker.durable_cursor_frames > marker.source_endpoint_frames || marker.durable_cursor_frames > durableFrames ||
          Number(marker.sample_rate) !== sampleRate) {
        throw new Error("Microphone finalization marker conflicts with the durable OPFS source; refusing recovery.");
      }
      endpointFrames = marker.source_endpoint_frames;
      if (durableFrames > endpointFrames) throw new Error("Durable microphone PCM extends beyond the confirmed endpoint; refusing recovery.");
    } else if (options.captureEndpoint?.status === "endpoint_unknown") {
      const captureEndpoint = options.captureEndpoint;
      if (String(captureEndpoint.recording_id) !== recordingId || captureEndpoint.endpoint_frames !== null ||
          !Number.isSafeInteger(captureEndpoint.durable_cursor_frames) || captureEndpoint.durable_cursor_frames < 0 ||
          captureEndpoint.durable_cursor_frames > durableFrames || Number(captureEndpoint.sample_rate) !== sampleRate) {
        throw new Error("Unknown microphone endpoint sidecar conflicts with durable OPFS source; refusing recovery.");
      }
    } else if (options.captureEndpoint) {
      const captureEndpoint = options.captureEndpoint;
      if (String(captureEndpoint.recording_id) !== recordingId ||
          !Number.isSafeInteger(captureEndpoint.endpoint_frames) || captureEndpoint.endpoint_frames < 0 ||
          !Number.isSafeInteger(captureEndpoint.durable_cursor_frames) || captureEndpoint.durable_cursor_frames < 0 ||
          captureEndpoint.durable_cursor_frames > captureEndpoint.endpoint_frames ||
          captureEndpoint.durable_cursor_frames > durableFrames || Number(captureEndpoint.sample_rate) !== sampleRate ||
          !["capture_saved", "capture_partial"].includes(captureEndpoint.status)) {
        throw new Error("Microphone capture endpoint sidecar conflicts with the durable OPFS source; refusing recovery.");
      }
      endpointFrames = captureEndpoint.endpoint_frames;
      if (durableFrames > endpointFrames) throw new Error("Durable microphone PCM extends beyond the confirmed endpoint; refusing recovery.");
    } else if (Number.isSafeInteger(manifest.capture_endpoint_frames) && manifest.capture_endpoint_frames >= 0) {
      endpointFrames = manifest.capture_endpoint_frames;
      if (durableFrames > endpointFrames) throw new Error("Durable microphone PCM extends beyond the confirmed endpoint; refusing recovery.");
    }
    const endpointComplete = endpointFrames !== null && durableFrames === endpointFrames;
    const hasKnownUnsavedTail = endpointFrames !== null && durableFrames < endpointFrames;
    const unknownInterruptedEndpoint = endpointFrames === null;
    const startFrame = Math.floor(startAtMs * sampleRate / 1000);
    const run = options.createRun({
      initialSnapshot, startCursorMs: cursorMs, startBufferMs: startAtMs,
      startWindowSeq: Number(checkpoint.window_seq) || 0
    });
    for (let frame = startFrame; frame < durableFrames; frame += sampleRate) {
      if (options.signal?.aborted) throw new DOMException("Microphone PCM recovery was cancelled.", "AbortError");
      if (typeof options.isCurrentScope === "function" && !options.isCurrentScope()) {
        throw new Error("Recovery target changed; microphone PCM remains in the original OPFS run.");
      }
      const count = Math.min(sampleRate, durableFrames - frame);
      const samples = await options.store.readMicrophonePcm(recordingId, frame, count);
      if (!(samples instanceof Float32Array) || samples.length !== count) throw new Error("OPFS returned an incomplete microphone PCM range; refusing recovery.");
      await run.push(samples, sampleRate, { sourceStartMs: frame * 1000 / sampleRate });
      options.onProgress?.({ readCursorFrames: frame + count, durableFrames, endpointFrames });
    }

    let snapshot;
    if (endpointComplete) {
      snapshot = await run.finish();
      return { status: "finalized", snapshot, run, sampleRate, durableFrames, endpointFrames, lostRange: null };
    }
    const reason = hasKnownUnsavedTail
      ? `OPFS recovery found confirmed endpoint ${endpointFrames} frames but only ${durableFrames} durable PCM frames.`
      : `Page ended without a durable microphone endpoint marker; recovered only ${durableFrames} verified OPFS frames.`;
    const unsavedRange = hasKnownUnsavedTail ? { start_frame: durableFrames, end_frame: endpointFrames } : null;
    snapshot = await run.pause(reason, {
      source_endpoint_frames: endpointFrames,
      durable_cursor_frames: durableFrames,
      endpoint_status: unknownInterruptedEndpoint ? "unknown_after_interruption" : "confirmed_with_unsaved_tail",
      ...(unsavedRange ? { unsaved_range: unsavedRange } : {})
    });
    return {
      status: unknownInterruptedEndpoint ? "endpoint_unknown" : "paused_with_unsaved_tail",
      snapshot, run, sampleRate, durableFrames, endpointFrames, lostRange: unsavedRange
    };
  }

  function createPersistedPcmInferencePump(options) {
    if (!options || !options.store || typeof options.store.readMicrophonePcm !== "function") throw new TypeError("An OPFS PCM range reader is required.");
    if (!options.run || typeof options.run.push !== "function") throw new TypeError("A streaming inference run is required.");
    const recordingId = String(options.recordingId || "");
    if (!recordingId) throw new TypeError("recordingId is required.");
    const sampleRate = positiveNumber(options.sampleRate, "sampleRate");
    const batchFrames = Number(options.batchFrames ?? sampleRate);
    if (!Number.isSafeInteger(batchFrames) || batchFrames <= 0) throw new TypeError("batchFrames must be a positive safe integer.");
    let savedCursorFrames = Number(options.startFrame || 0);
    let inferenceCursorFrames = savedCursorFrames;
    let pumping = false;
    let closed = false;
    let failure = null;
    const waiters = new Set();

    function notifyProgress() {
      if (typeof options.onProgress === "function") options.onProgress({
        savedCursorFrames,
        inferenceCursorFrames,
        committedCursorMs: Number(options.run.committedSourceCursorMs || 0),
        queuedFrames: Math.max(0, savedCursorFrames - inferenceCursorFrames)
      });
    }

    function settleWaiters() {
      for (const waiter of [...waiters]) {
        if (failure) { waiters.delete(waiter); waiter.reject(failure); }
        else if (inferenceCursorFrames >= waiter.target) { waiters.delete(waiter); waiter.resolve(); }
      }
    }

    async function pump() {
      if (pumping || failure) return;
      pumping = true;
      try {
        while (inferenceCursorFrames < savedCursorFrames) {
          const start = inferenceCursorFrames;
          const count = Math.min(batchFrames, savedCursorFrames - start);
          const samples = await options.store.readMicrophonePcm(recordingId, start, count);
          if (!(samples instanceof Float32Array) || samples.length !== count) throw new Error(`OPFS PCM range ${start}–${start + count} frame 不完整；停止推論讀取。`);
          await options.run.push(samples, sampleRate, start === Number(options.startFrame || 0) ? { sourceStartMs: start * 1000 / sampleRate } : null);
          inferenceCursorFrames = start + count;
          notifyProgress();
          settleWaiters();
        }
      } catch (error) {
        failure = error;
        settleWaiters();
        if (typeof options.onError === "function") options.onError(error);
      } finally {
        pumping = false;
        if (!failure && inferenceCursorFrames < savedCursorFrames) void pump();
      }
    }

    return Object.freeze({
      publishSavedCursor(cursorFrames) {
        if (closed) throw new Error("Persisted PCM inference pump is closed.");
        const cursor = Number(cursorFrames);
        if (!Number.isSafeInteger(cursor) || cursor < savedCursorFrames) throw new TypeError("Saved PCM cursor must be a monotonic non-negative safe integer.");
        savedCursorFrames = cursor;
        notifyProgress();
        void pump();
      },
      waitUntilCaughtUp() {
        if (failure) return Promise.reject(failure);
        const target = savedCursorFrames;
        if (inferenceCursorFrames >= target) return Promise.resolve();
        return new Promise((resolve, reject) => waiters.add({ target, resolve, reject }));
      },
      close() { closed = true; },
      get savedCursorFrames() { return savedCursorFrames; },
      get inferenceCursorFrames() { return inferenceCursorFrames; },
      get queuedFrames() { return Math.max(0, savedCursorFrames - inferenceCursorFrames); },
      get error() { return failure; }
    });
  }

  return Object.freeze({ DEFAULTS, createWindowScheduler, createTranscriptStitcher, groupTranscriptRowsIntoSentences, resampleMonoLinear, finalizedRowsToSrt, createOpfsRunStore, createStreamingRun, createPersistedPcmInferencePump, recoverMicrophonePcmRun });
});
