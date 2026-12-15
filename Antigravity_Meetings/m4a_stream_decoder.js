(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.M4aStreamDecoder = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function readU32(view, offset) { return view.getUint32(offset, false); }
  function readU64(view, offset) {
    const high = view.getUint32(offset, false);
    const low = view.getUint32(offset + 4, false);
    const value = high * 0x100000000 + low;
    if (!Number.isSafeInteger(value)) throw new Error("M4A atom offset exceeds safe integer range.");
    return value;
  }
  function readType(view, offset) {
    return String.fromCharCode(view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3));
  }

  function parseAtoms(buffer, start = 0, end = buffer.byteLength) {
    const view = new DataView(buffer);
    const atoms = [];
    let offset = start;
    while (offset < end) {
      if (end - offset < 8) throw new Error("Truncated M4A atom header.");
      let size = readU32(view, offset);
      const type = readType(view, offset + 4);
      let headerSize = 8;
      if (size === 1) {
        if (end - offset < 16) throw new Error("Truncated extended M4A atom header.");
        size = readU64(view, offset + 8);
        headerSize = 16;
      } else if (size === 0) {
        size = end - offset;
      }
      if (size < headerSize || offset + size > end) throw new Error(`Invalid M4A atom size for ${type}.`);
      atoms.push({ type, start: offset, size, headerSize, dataStart: offset + headerSize, end: offset + size });
      offset += size;
    }
    return atoms;
  }

  function childAtoms(buffer, atom) {
    return parseAtoms(buffer, atom.dataStart, atom.end);
  }
  function findAtom(atoms, type) { return atoms.find(atom => atom.type === type) || null; }
  function requiredAtom(atoms, type) {
    const atom = findAtom(atoms, type);
    if (!atom) throw new Error(`M4A is missing ${type} atom.`);
    return atom;
  }
  function descendants(buffer, atoms, type, depth = 0) {
    if (depth > 8) return null;
    for (const atom of atoms) {
      if (atom.type === type) return atom;
      if (["wave", "sinf", "schi"].includes(atom.type)) {
        const found = descendants(buffer, childAtoms(buffer, atom), type, depth + 1);
        if (found) return found;
      }
    }
    return null;
  }

  function parseAudioSpecificConfig(buffer, esdsAtom) {
    const view = new DataView(buffer);
    const start = esdsAtom.dataStart + 4; // full box version and flags
    const end = esdsAtom.end;
    // Search ESDS descriptor payload for DecoderSpecificInfo (tag 0x05).
    // Descriptor lengths use a 7-bit continuation encoding.
    for (let offset = start; offset < end; offset++) {
      if (view.getUint8(offset) !== 0x05) continue;
      let length = 0;
      let cursor = offset + 1;
      let byte;
      let count = 0;
      do {
        if (cursor >= end || count++ > 3) { length = 0; break; }
        byte = view.getUint8(cursor++);
        length = (length << 7) | (byte & 0x7f);
      } while (byte & 0x80);
      if (length >= 2 && cursor + length <= end) return new Uint8Array(buffer.slice(cursor, cursor + length));
    }
    throw new Error("M4A AAC AudioSpecificConfig was not found in the ESDS atom.");
  }

  function parseSampleEntry(buffer, stsdAtom) {
    const view = new DataView(buffer);
    if (stsdAtom.end - stsdAtom.dataStart < 8) throw new Error("Invalid M4A stsd atom.");
    const entryCount = readU32(view, stsdAtom.dataStart + 4);
    const entries = parseAtoms(buffer, stsdAtom.dataStart + 8, stsdAtom.end);
    if (entries.length !== entryCount) throw new Error("M4A stsd entry count does not match its table.");
    const entry = entries.find(item => item.type === "mp4a");
    if (!entry || entry.size < entry.headerSize + 28) throw new Error("M4A audio sample entry is not supported (expected mp4a/AAC).");
    const channelCount = view.getUint16(entry.dataStart + 16, false);
    const sampleRate = view.getUint32(entry.dataStart + 24, false) >>> 16;
    const nestedStart = entry.dataStart + 28;
    const children = parseAtoms(buffer, nestedStart, entry.end);
    const esds = descendants(buffer, children, "esds");
    if (!esds) throw new Error("M4A AAC sample entry is missing ESDS decoder configuration.");
    if (!channelCount || !sampleRate) throw new Error("M4A audio channel count or sample rate is invalid.");
    return { codec: "mp4a.40.2", channelCount, sampleRate, description: parseAudioSpecificConfig(buffer, esds) };
  }

  function parseDurations(buffer, sttsAtom, expectedSamples) {
    const view = new DataView(buffer);
    const count = readU32(view, sttsAtom.dataStart + 4);
    const entries = [];
    let offset = sttsAtom.dataStart + 8;
    let total = 0;
    for (let index = 0; index < count; index++, offset += 8) {
      const sampleCount = readU32(view, offset);
      const delta = readU32(view, offset + 4);
      if (!sampleCount || !delta) throw new Error("M4A stts has an empty sample run.");
      total += sampleCount;
      entries.push({ sampleCount, delta });
    }
    if (total !== expectedSamples) throw new Error("M4A stts sample count does not match stsz.");
    return entries;
  }

  function parseSampleSizes(buffer, stszAtom) {
    const view = new DataView(buffer);
    const constantSize = readU32(view, stszAtom.dataStart + 4);
    const sampleCount = readU32(view, stszAtom.dataStart + 8);
    if (constantSize) return { sampleCount, constantSize, sizes: null };
    const sizes = new Uint32Array(sampleCount);
    let offset = stszAtom.dataStart + 12;
    for (let index = 0; index < sampleCount; index++, offset += 4) sizes[index] = readU32(view, offset);
    return { sampleCount, constantSize: 0, sizes };
  }

  function parseChunkOffsets(buffer, atom) {
    const view = new DataView(buffer);
    const count = readU32(view, atom.dataStart + 4);
    const offsets = new Array(count);
    let cursor = atom.dataStart + 8;
    for (let index = 0; index < count; index++) {
      offsets[index] = atom.type === "co64" ? readU64(view, cursor) : readU32(view, cursor);
      cursor += atom.type === "co64" ? 8 : 4;
    }
    return offsets;
  }

  function parseSampleToChunk(buffer, stscAtom) {
    const view = new DataView(buffer);
    const count = readU32(view, stscAtom.dataStart + 4);
    const entries = [];
    let cursor = stscAtom.dataStart + 8;
    for (let index = 0; index < count; index++, cursor += 12) {
      entries.push({ firstChunk: readU32(view, cursor), samplesPerChunk: readU32(view, cursor + 4) });
    }
    if ((entries.length && entries[0].firstChunk !== 1) || entries.some(item => !item.samplesPerChunk)) {
      throw new Error("M4A stsc mapping is invalid.");
    }
    return entries;
  }

  function parseTrack(buffer, trakAtom) {
    const trak = childAtoms(buffer, trakAtom);
    const tkhd = requiredAtom(trak, "tkhd");
    const mdia = childAtoms(buffer, requiredAtom(trak, "mdia"));
    const hdlr = requiredAtom(mdia, "hdlr");
    const view = new DataView(buffer);
    if (readType(view, hdlr.dataStart + 8) !== "soun") return null;
    const tkhdVersion = view.getUint8(tkhd.dataStart);
    const trackId = readU32(view, tkhd.dataStart + (tkhdVersion === 1 ? 20 : 12));
    const mdhd = requiredAtom(mdia, "mdhd");
    const version = view.getUint8(mdhd.dataStart);
    const timescale = readU32(view, mdhd.dataStart + (version === 1 ? 20 : 12));
    if (!timescale) throw new Error("M4A audio media timescale is invalid.");
    const minf = childAtoms(buffer, requiredAtom(mdia, "minf"));
    const stbl = childAtoms(buffer, requiredAtom(minf, "stbl"));
    const sizes = parseSampleSizes(buffer, requiredAtom(stbl, "stsz"));
    const chunkAtom = findAtom(stbl, "stco") || findAtom(stbl, "co64");
    if (!chunkAtom) throw new Error("M4A is missing chunk offsets.");
    const chunkOffsets = parseChunkOffsets(buffer, chunkAtom);
    const chunkMap = parseSampleToChunk(buffer, requiredAtom(stbl, "stsc"));
    const durations = parseDurations(buffer, requiredAtom(stbl, "stts"), sizes.sampleCount);
    const sampleEntry = parseSampleEntry(buffer, requiredAtom(stbl, "stsd"));
    return { trackId, timescale, sampleCount: sizes.sampleCount, sampleSizes: sizes.sizes, constantSampleSize: sizes.constantSize, chunkOffsets, chunkMap, durations, ...sampleEntry };
  }

  function fragmentTrackDefaults(buffer, moovChildren, trackId) {
    const mvex = findAtom(moovChildren, "mvex");
    if (!mvex) return { duration: 0, size: 0 };
    const trex = childAtoms(buffer, mvex).filter(atom => atom.type === "trex");
    const view = new DataView(buffer);
    for (const atom of trex) {
      if (readU32(view, atom.dataStart + 4) === trackId) {
        return { duration: readU32(view, atom.dataStart + 12), size: readU32(view, atom.dataStart + 16) };
      }
    }
    return { duration: 0, size: 0 };
  }

  function parseFragmentSamples(moofBuffer, moofStart, track, trexDefaults, implicitDataStart) {
    const moofAtoms = parseAtoms(moofBuffer);
    const moof = requiredAtom(moofAtoms, "moof");
    const view = new DataView(moofBuffer);
    const samples = [];
    for (const traf of childAtoms(moofBuffer, moof).filter(atom => atom.type === "traf")) {
      const children = childAtoms(moofBuffer, traf);
      const tfhd = requiredAtom(children, "tfhd");
      const flags = readU32(view, tfhd.dataStart) & 0x00ffffff;
      const thisTrackId = readU32(view, tfhd.dataStart + 4);
      if (thisTrackId !== track.trackId) continue;
      let cursor = tfhd.dataStart + 8;
      let baseDataOffset = moofStart;
      let defaultDuration = trexDefaults.duration;
      let defaultSize = trexDefaults.size;
      if (flags & 0x000001) { baseDataOffset = readU64(view, cursor); cursor += 8; }
      if (flags & 0x000002) cursor += 4;
      if (flags & 0x000008) { defaultDuration = readU32(view, cursor); cursor += 4; }
      if (flags & 0x000010) { defaultSize = readU32(view, cursor); cursor += 4; }
      if (flags & 0x000020) cursor += 4;
      if (!defaultDuration) throw new Error("Fragmented M4A has no default sample duration.");
      const tfdt = requiredAtom(children, "tfdt");
      const tfdtVersion = view.getUint8(tfdt.dataStart);
      let decodeTime = tfdtVersion === 1 ? readU64(view, tfdt.dataStart + 4) : readU32(view, tfdt.dataStart + 4);
      let implicitOffset = implicitDataStart;
      for (const trun of children.filter(atom => atom.type === "trun")) {
        const version = view.getUint8(trun.dataStart);
        const runFlags = readU32(view, trun.dataStart) & 0x00ffffff;
        const sampleCount = readU32(view, trun.dataStart + 4);
        let runCursor = trun.dataStart + 8;
        let runOffset = implicitOffset;
        if (runFlags & 0x000001) { runOffset = baseDataOffset + view.getInt32(runCursor, false); runCursor += 4; }
        if (runFlags & 0x000004) runCursor += 4;
        for (let index = 0; index < sampleCount; index++) {
          let duration = defaultDuration;
          let size = defaultSize;
          if (runFlags & 0x000100) { duration = readU32(view, runCursor); runCursor += 4; }
          if (runFlags & 0x000200) { size = readU32(view, runCursor); runCursor += 4; }
          if (runFlags & 0x000400) runCursor += 4;
          if (runFlags & 0x000800) runCursor += 4; // composition-time offset; AAC has no reordering.
          if (!duration || !size) throw new Error("Fragmented M4A sample is missing duration or size.");
          samples.push({ offset: runOffset, size, duration, timestamp: decodeTime });
          runOffset += size;
          decodeTime += duration;
        }
        implicitOffset = runOffset;
        if (version !== 0 && version !== 1) throw new Error("Unsupported M4A trun version.");
      }
    }
    return samples;
  }

  async function readAtomHeader(file, offset) {
    const bytes = new Uint8Array(await file.slice(offset, Math.min(file.size, offset + 16)).arrayBuffer());
    if (bytes.length < 8) throw new Error("Truncated top-level M4A atom.");
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let size = readU32(view, 0);
    const type = readType(view, 4);
    let headerSize = 8;
    if (size === 1) {
      if (bytes.length < 16) throw new Error("Truncated extended top-level M4A atom.");
      size = readU64(view, 8);
      headerSize = 16;
    } else if (size === 0) size = file.size - offset;
    if (size < headerSize || offset + size > file.size) throw new Error(`Invalid top-level M4A atom size for ${type}.`);
    return { type, start: offset, size, headerSize, end: offset + size };
  }

  async function parseM4aIndex(file) {
    if (!file || typeof file.slice !== "function" || !Number.isSafeInteger(file.size)) throw new TypeError("M4A source must be a File or Blob.");
    let offset = 0;
    let moovBuffer = null;
    let mdatRanges = [];
    let fragmented = false;
    while (offset < file.size) {
      const atom = await readAtomHeader(file, offset);
      if (atom.type === "moov") moovBuffer = await file.slice(atom.start, atom.end).arrayBuffer();
      if (atom.type === "mdat") mdatRanges.push({ start: atom.start + atom.headerSize, end: atom.end });
      if (atom.type === "moof") fragmented = true;
      offset = atom.end;
    }
    if (!moovBuffer || !mdatRanges.length) throw new Error("M4A must contain moov metadata and mdat audio samples.");
    const topAtoms = parseAtoms(moovBuffer);
    const moov = requiredAtom(topAtoms, "moov");
    const moovChildren = childAtoms(moovBuffer, moov);
    const tracks = moovChildren.filter(atom => atom.type === "trak").map(atom => parseTrack(moovBuffer, atom)).filter(Boolean);
    if (tracks.length !== 1) throw new Error(`M4A must contain exactly one audio track; found ${tracks.length}.`);
    const track = tracks[0];
    if (track.sampleCount === 0 && !fragmented) throw new Error("M4A sample table is empty and no fragments were found.");
    if (track.sampleCount === 0) {
      const defaults = fragmentTrackDefaults(moovBuffer, moovChildren, track.trackId);
      async function nextMdatStart(from) {
        let cursor = from;
        while (cursor < file.size) {
          const atom = await readAtomHeader(file, cursor);
          if (atom.type === "mdat") return cursor + atom.headerSize;
          cursor = atom.end;
        }
        throw new Error("Fragmented M4A moof has no following mdat atom.");
      }
      async function* iterateFragmentSamples() {
        let cursor = 0;
        while (cursor < file.size) {
          const atom = await readAtomHeader(file, cursor);
          if (atom.type === "moof") {
            const fragment = await file.slice(atom.start, atom.end).arrayBuffer();
            const implicitStart = await nextMdatStart(atom.end);
            for (const sample of parseFragmentSamples(fragment, atom.start, track, defaults, implicitStart)) {
              if (!mdatRanges.some(range => sample.offset >= range.start && sample.offset + sample.size <= range.end)) {
                throw new Error("Fragmented M4A sample points outside an mdat atom.");
              }
              yield sample;
            }
          }
          cursor = atom.end;
        }
      }
      return { ...track, fragmented: true, sampleCount: null, iterateSamples: iterateFragmentSamples, durationMs: null };
    }
    async function* iterateSamples() {
      let sampleIndex = 0;
      let durationEntryIndex = 0;
      let durationRunRemaining = track.durations[0].sampleCount;
      let sampleDuration = track.durations[0].delta;
      let decodeTime = 0;
      for (let chunkIndex = 1; chunkIndex <= track.chunkOffsets.length; chunkIndex++) {
        let mapping = track.chunkMap[0];
        for (const entry of track.chunkMap) if (entry.firstChunk <= chunkIndex) mapping = entry; else break;
        let sampleOffset = track.chunkOffsets[chunkIndex - 1];
        for (let local = 0; local < mapping.samplesPerChunk && sampleIndex < track.sampleCount; local++, sampleIndex++) {
          if (durationRunRemaining === 0) {
            durationEntryIndex++;
            if (durationEntryIndex >= track.durations.length) throw new Error("M4A stts duration table ended early.");
            durationRunRemaining = track.durations[durationEntryIndex].sampleCount;
            sampleDuration = track.durations[durationEntryIndex].delta;
          }
          const size = track.constantSampleSize || track.sampleSizes[sampleIndex];
          if (!size) throw new Error(`M4A sample ${sampleIndex} has zero size.`);
          if (!mdatRanges.some(range => sampleOffset >= range.start && sampleOffset + size <= range.end)) {
            throw new Error("M4A audio sample points outside the media-data atom.");
          }
          yield { offset: sampleOffset, size, duration: sampleDuration, timestamp: decodeTime };
          sampleOffset += size;
          decodeTime += sampleDuration;
          durationRunRemaining--;
        }
      }
      if (sampleIndex !== track.sampleCount) throw new Error("M4A chunk map does not cover all audio samples.");
    }
    const durationTicks = track.durations.reduce((sum, entry) => sum + entry.sampleCount * entry.delta, 0);
    return { ...track, fragmented: false, iterateSamples, durationMs: Math.round(durationTicks * 1000 / track.timescale) };
  }

  function mixToMono(audioData) {
    const channels = Number(audioData.numberOfChannels);
    const frames = Number(audioData.numberOfFrames);
    if (!Number.isSafeInteger(channels) || channels < 1 || !Number.isSafeInteger(frames) || frames < 1) throw new Error("WebCodecs returned empty PCM.");
    const mono = new Float32Array(frames);
    for (let channel = 0; channel < channels; channel++) {
      const plane = new Float32Array(frames);
      audioData.copyTo(plane, { planeIndex: channel, format: "f32-planar" });
      for (let index = 0; index < frames; index++) mono[index] += plane[index] / channels;
    }
    return mono;
  }

  function errorAtStage(error, stage) {
    if (error && error.stage) return error;
    const wrapped = new Error(error && error.message ? error.message : String(error), { cause: error });
    wrapped.stage = stage;
    return wrapped;
  }

  async function decodeM4aToPcm(file, onPcm, options = {}) {
    if (typeof onPcm !== "function") throw new TypeError("onPcm callback is required.");
    const Decoder = options.AudioDecoderClass || globalThis.AudioDecoder;
    const Chunk = options.EncodedAudioChunkClass || globalThis.EncodedAudioChunk;
    let stage = "container-parse";
    const reportStage = value => { stage = value; options.onStage?.(value); };
    if (!Decoder || !Chunk) throw errorAtStage(new Error("This browser does not provide WebCodecs AudioDecoder."), "aac-decode");
    reportStage("container-parse");
    let index;
    try { index = await parseM4aIndex(file); }
    catch (error) { throw errorAtStage(error, stage); }
    reportStage("aac-decode");
    const config = { codec: index.codec, sampleRate: index.sampleRate, numberOfChannels: index.channelCount, description: index.description };
    let support;
    try { support = await Decoder.isConfigSupported(config); }
    catch (error) { throw errorAtStage(error, stage); }
    if (!support || !support.supported) throw errorAtStage(new Error("This browser cannot decode the AAC profile in the selected M4A."), stage);
    let outputChain = Promise.resolve();
    const maxQueuedSamples = Math.max(1, Number(options.maxQueuedSamples || 8));
    const startAtMs = Number(options.startAtMs || 0);
    if (!Number.isFinite(startAtMs) || startAtMs < 0) throw new TypeError("startAtMs must be a non-negative finite number.");
    const startAtTicks = startAtMs * index.timescale / 1000;
    const capacityWaiters = [];
    let outputPending = 0;
    let decoderError = null;
    const notifyCapacity = () => {
      while (capacityWaiters.length && decoder.decodeQueueSize < maxQueuedSamples && outputPending < maxQueuedSamples) capacityWaiters.shift()();
    };
    const waitForCapacity = () => new Promise(resolve => capacityWaiters.push(resolve));
    const decoder = new Decoder({
      output(audioData) {
        outputPending++;
        outputChain = outputChain.then(async () => {
          try {
            const samples = mixToMono(audioData);
            reportStage("stt-persist");
            await onPcm(samples, index.sampleRate, { timestampUs: audioData.timestamp, duration: audioData.duration, recordingId: options.recordingId || null });
          } finally { audioData.close(); }
        }).catch(error => {
          decoderError = error;
          while (capacityWaiters.length) capacityWaiters.shift()();
        }).finally(() => {
          outputPending--;
          notifyCapacity();
        });
      },
      error(error) { decoderError = error; while (capacityWaiters.length) capacityWaiters.shift()(); }
    });
    try {
      decoder.addEventListener?.("dequeue", notifyCapacity);
      decoder.configure(config);
      let previousEndTimestamp = 0;
      let decodedDurationTicks = 0;
      let sampleIndex = 0;
      for await (const sample of index.iterateSamples()) {
        if (options.signal?.aborted) throw new DOMException("Audio decode cancelled.", "AbortError");
        if (sample.timestamp + sample.duration <= startAtTicks) {
          previousEndTimestamp = sample.timestamp + sample.duration;
          sampleIndex++;
          continue;
        }
        while (decoder.decodeQueueSize >= maxQueuedSamples || outputPending >= maxQueuedSamples) {
          if (decoderError) throw decoderError;
          await waitForCapacity();
        }
        const data = await file.slice(sample.offset, sample.offset + sample.size).arrayBuffer();
        const timestamp = Number.isFinite(sample.timestamp) ? sample.timestamp : previousEndTimestamp;
        decoder.decode(new Chunk({ type: "key", timestamp: Math.round(timestamp * 1000000 / index.timescale), duration: Math.round(sample.duration * 1000000 / index.timescale), data }));
        previousEndTimestamp = timestamp + sample.duration;
        decodedDurationTicks = Math.max(decodedDurationTicks, previousEndTimestamp);
        if (options.onProgress && sampleIndex % 256 === 0) options.onProgress({ samplesDecoded: sampleIndex, sampleCount: index.sampleCount, durationMs: index.durationMs });
        sampleIndex++;
        if (decoderError) throw decoderError;
      }
      await decoder.flush();
      await outputChain;
      if (decoderError) throw decoderError;
      return { durationMs: index.durationMs ?? Math.round(decodedDurationTicks * 1000 / index.timescale), sampleRate: index.sampleRate, channelCount: index.channelCount, sampleCount: sampleIndex };
    } catch (error) {
      throw errorAtStage(error, stage);
    } finally {
      decoder.removeEventListener?.("dequeue", notifyCapacity);
      decoder.close();
    }
  }

  return Object.freeze({ parseAtoms, parseM4aIndex, decodeM4aToPcm });
});
