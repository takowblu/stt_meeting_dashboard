const assert = require("node:assert/strict");
const { parseAtoms, parseM4aIndex, decodeM4aToPcm } = require("../Antigravity_Meetings/m4a_stream_decoder.js");

function concat(...parts) {
  return Buffer.concat(parts.map(part => Buffer.isBuffer(part) ? part : Buffer.from(part)));
}

function u16(value) {
  const out = Buffer.alloc(2);
  out.writeUInt16BE(value);
  return out;
}

function u32(value) {
  const out = Buffer.alloc(4);
  out.writeUInt32BE(value >>> 0);
  return out;
}

function i32(value) {
  const out = Buffer.alloc(4);
  out.writeInt32BE(value);
  return out;
}

function atom(type, ...parts) {
  const body = concat(...parts);
  return concat(u32(body.length + 8), Buffer.from(type, "ascii"), body);
}

function extendedAtom(type, ...parts) {
  const body = concat(...parts);
  const size = BigInt(body.length + 16);
  const header = Buffer.alloc(16);
  header.writeUInt32BE(1, 0);
  header.write(type, 4, 4, "ascii");
  header.writeBigUInt64BE(size, 8);
  return concat(header, body);
}

function zeroSizedAtom(type, ...parts) {
  return concat(u32(0), Buffer.from(type, "ascii"), ...parts);
}

function fullBox(type, version, flags, ...parts) {
  const flagBytes = Buffer.from([(flags >>> 16) & 0xff, (flags >>> 8) & 0xff, flags & 0xff]);
  return atom(type, Buffer.from([version]), flagBytes, ...parts);
}

function sampleEntry(channelCount = 2, sampleRate = 48000, audioSpecificConfig = [0x11, 0x90]) {
  const esds = atom("esds", Buffer.from([0, 0, 0, 0, 0x05, audioSpecificConfig.length, ...audioSpecificConfig]));
  const fixedAudioFields = concat(
    Buffer.alloc(6), u16(1), u16(0), u16(0), u32(0),
    u16(channelCount), u16(16), u16(0), u16(0), u32(sampleRate * 65536),
  );
  return atom("mp4a", fixedAudioFields, esds);
}

function buildTrack({ sampleSizes, durations, chunkOffset, samplesPerChunk, chunkOffsets, chunkMap, useCo64 = false, audioSpecificConfig }) {
  const sampleCount = sampleSizes.length;
  const sizes = concat(...sampleSizes.map(u32));
  const stsz = fullBox("stsz", 0, 0, u32(0), u32(sampleCount), sizes);
  const offsetsToUse = chunkOffsets || [chunkOffset];
  const offsets = useCo64
    ? fullBox("co64", 0, 0, u32(offsetsToUse.length), ...offsetsToUse.map(offset => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(offset)); return b; }))
    : fullBox("stco", 0, 0, u32(offsetsToUse.length), ...offsetsToUse.map(u32));
  const stscToUse = chunkMap || (sampleCount ? [{ firstChunk: 1, samplesPerChunk }] : []);
  const stscEntries = concat(...stscToUse.flatMap(entry => [u32(entry.firstChunk), u32(entry.samplesPerChunk), u32(1)]));
  const stsc = fullBox("stsc", 0, 0, u32(stscToUse.length), stscEntries);
  const durationEntries = [];
  for (const duration of durations) {
    const previous = durationEntries[durationEntries.length - 1];
    if (previous && previous.delta === duration) previous.count++;
    else durationEntries.push({ count: 1, delta: duration });
  }
  const sttsData = concat(u32(durationEntries.length), ...durationEntries.flatMap(entry => [u32(entry.count), u32(entry.delta)]));
  const stts = fullBox("stts", 0, 0, sttsData);
  const stsd = fullBox("stsd", 0, 0, u32(1), sampleEntry(2, 48000, audioSpecificConfig));
  const stbl = atom("stbl", stsd, stts, stsc, stsz, offsets);
  const minf = atom("minf", stbl);
  const mdhd = fullBox("mdhd", 0, 0, u32(0), u32(0), u32(48000), u32(0), u16(0), u16(0));
  const hdlr = fullBox("hdlr", 0, 0, u32(0), Buffer.from("soun", "ascii"), Buffer.alloc(12), Buffer.from([0]));
  const mdia = atom("mdia", mdhd, hdlr, minf);
  const tkhd = fullBox("tkhd", 0, 7, u32(0), u32(0), u32(1), u32(0), u32(0));
  return atom("trak", tkhd, mdia);
}

function buildNormalFile({ sampleSizes = [2, 3, 1], durations = [1024, 1024, 512], extendedMdat = false, zeroSizedTrailingAtom = false, badChunkOffset = false, useCo64 = false, audioSpecificConfig, padMdatBytes = 0, chunkLayout } = {}) {
  const ftyp = atom("ftyp", Buffer.from("M4A ", "ascii"), u32(0), Buffer.from("isom", "ascii"));
  const samplePayload = Buffer.from(Array.from({ length: sampleSizes.reduce((a, b) => a + b, 0) }, (_, i) => 0x30 + i));
  const payloadParts = [];
  const chunkOffsets = [];
  const chunkMap = [];
  let consumedSamples = 0;
  let dataByteOffset = 0;
  const layout = chunkLayout || (sampleSizes.length ? [sampleSizes.length] : []);
  if (layout.reduce((sum, value) => sum + value, 0) !== sampleSizes.length) throw new Error("Fixture chunk layout must cover every sample.");
  for (let index = 0; index < layout.length; index++) {
    chunkOffsets.push(ftyp.length + (extendedMdat ? 16 : 8) + dataByteOffset);
    const chunkSampleCount = layout[index];
    const chunkBytes = sampleSizes.slice(consumedSamples, consumedSamples + chunkSampleCount).reduce((sum, value) => sum + value, 0);
    payloadParts.push(samplePayload.subarray(sampleSizes.slice(0, consumedSamples).reduce((sum, value) => sum + value, 0), sampleSizes.slice(0, consumedSamples + chunkSampleCount).reduce((sum, value) => sum + value, 0)));
    consumedSamples += chunkSampleCount;
    dataByteOffset += chunkBytes;
    if (index + 1 < layout.length) {
      payloadParts.push(Buffer.from([0xee]));
      dataByteOffset++;
    }
    chunkMap.push({ firstChunk: index + 1, samplesPerChunk: chunkSampleCount });
  }
  payloadParts.push(Buffer.alloc(padMdatBytes));
  const payload = concat(...payloadParts);
  const mdat = extendedMdat ? extendedAtom("mdat", payload) : atom("mdat", payload);
  const offsets = chunkOffsets.slice();
  if (badChunkOffset) offsets[0] += payload.length + 1024;
  const track = buildTrack({ sampleSizes, durations, chunkOffset: offsets[0], samplesPerChunk: sampleSizes.length, chunkOffsets: offsets, chunkMap, useCo64, audioSpecificConfig });
  const moov = atom("moov", track);
  const trailing = zeroSizedTrailingAtom ? zeroSizedAtom("free", Buffer.from("tail")) : Buffer.alloc(0);
  return createBlob(concat(ftyp, mdat, moov, trailing));
}

function buildFragmentedFile() {
  const ftyp = atom("ftyp", Buffer.from("M4A ", "ascii"), u32(0), Buffer.from("isom", "ascii"));
  const emptyTrack = buildTrack({ sampleSizes: [], durations: [], chunkOffset: 0, samplesPerChunk: 0 });
  const trex = fullBox("trex", 0, 0, u32(1), u32(1), u32(1024), u32(2), u32(0));
  const moov = atom("moov", emptyTrack, atom("mvex", trex));
  const tfhd = fullBox("tfhd", 0, 0, u32(1));
  const tfdt = fullBox("tfdt", 0, 0, u32(2048));
  const makeMoof = dataOffset => atom("moof", atom("traf", tfhd, tfdt, fullBox("trun", 0, 1, u32(2), i32(dataOffset))));
  const moofTemplate = makeMoof(0);
  const moof = makeMoof(moofTemplate.length + 8);
  const mdat = atom("mdat", Buffer.from([0xa1, 0xa2, 0xb1, 0xb2]));
  return createBlob(concat(ftyp, moov, moof, mdat));
}

function createBlob(bytes) {
  const data = Buffer.from(bytes);
  const sliceRequests = [];
  return {
    size: data.length,
    slice(start = 0, end = data.length) {
      sliceRequests.push({ start, end });
      return new Blob([data.subarray(start, end)], { type: "audio/mp4" });
    },
    sliceRequests,
  };
}

function collect(iterator) {
  return (async () => {
    const rows = [];
    for await (const row of iterator) rows.push(row);
    return rows;
  })();
}

async function verifyNormalSampleTable() {
  const file = buildNormalFile({ extendedMdat: true, zeroSizedTrailingAtom: true, useCo64: true, chunkLayout: [2, 1] });
  const index = await parseM4aIndex(file);
  assert.equal(index.codec, "mp4a.40.2");
  assert.equal(index.channelCount, 2);
  assert.equal(index.sampleRate, 48000);
  assert.equal(index.timescale, 48000);
  assert.equal(index.sampleCount, 3);
  assert.equal(index.fragmented, false);
  assert.equal(index.durationMs, 53);
  assert.deepEqual(Array.from(index.description), [0x11, 0x90]);
  const samples = await collect(index.iterateSamples());
  assert.deepEqual(samples.map(row => [row.size, row.duration, row.timestamp]), [
    [2, 1024, 0], [3, 1024, 1024], [1, 512, 2048],
  ]);
  assert.ok(samples[0].offset >= 16, "extended mdat payload begins after its 16-byte header");
  assert.equal(samples[2].offset - (samples[1].offset + samples[1].size), 1,
    "stsc transitions between chunks without treating the inter-chunk padding as a sample");
}

async function verifyFragmentDefaults() {
  const index = await parseM4aIndex(buildFragmentedFile());
  assert.equal(index.fragmented, true);
  assert.equal(index.sampleCount, null);
  assert.equal(index.durationMs, null);
  const samples = await collect(index.iterateSamples());
  assert.deepEqual(samples.map(row => [row.size, row.duration, row.timestamp]), [
    [2, 1024, 2048], [2, 1024, 3072],
  ]);
  assert.equal(samples[1].offset - samples[0].offset, 2);
}

async function verifyMalformedAndOutOfBounds() {
  const malformed = createBlob(concat(u32(4), Buffer.from("ftyp", "ascii")));
  await assert.rejects(() => parseM4aIndex(malformed), /Invalid top-level M4A atom size/);
  await assert.rejects(() => decodeM4aToPcm(malformed, async () => {}, {
    AudioDecoderClass: FakeAudioDecoder,
    EncodedAudioChunkClass: FakeEncodedAudioChunk,
  }), error => error.stage === "container-parse" && /Invalid top-level M4A atom size/.test(error.message));

  const truncatedExtended = createBlob(concat(u32(1), Buffer.from("mdat", "ascii"), u32(0)));
  await assert.rejects(() => parseM4aIndex(truncatedExtended), /Truncated extended top-level M4A atom/);

  const outOfBounds = await parseM4aIndex(buildNormalFile({ badChunkOffset: true }));
  await assert.rejects(() => collect(outOfBounds.iterateSamples()), /outside the media-data atom/);

  const atomBytes = atom("free", Buffer.from("abc"));
  assert.equal(parseAtoms(atomBytes.buffer.slice(atomBytes.byteOffset, atomBytes.byteOffset + atomBytes.byteLength))[0].type, "free");
}

class FakeEncodedAudioChunk {
  constructor(init) { Object.assign(this, init); }
}

class FakeAudioData {
  constructor(chunk) {
    this.timestamp = chunk.timestamp;
    this.duration = chunk.duration;
    this.numberOfChannels = 2;
    this.numberOfFrames = 2;
    this.closed = false;
  }
  copyTo(destination, { planeIndex }) {
    destination.fill(planeIndex === 0 ? 0.1 : 0.3);
  }
  close() { this.closed = true; }
}

class FakeAudioDecoder {
  static async isConfigSupported(config) {
    const asc = new Uint8Array(config.description);
    const frequencyIndex = ((asc[0] & 0x07) << 1) | (asc[1] >> 7);
    const sampleRates = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
    const ascSampleRate = sampleRates[frequencyIndex];
    const ascChannels = (asc[1] >> 3) & 0x0f;
    if (ascSampleRate !== config.sampleRate || ascChannels !== config.numberOfChannels) return { supported: false, config };
    return { supported: true, config };
  }
  constructor({ output, error }) {
    this.output = output;
    this.error = error;
    this.decodeQueueSize = 0;
    this.maxQueueSize = 0;
    this.listeners = new Map();
    this.pending = [];
    this.closed = false;
  }
  addEventListener(name, callback) { this.listeners.set(name, callback); }
  removeEventListener(name) { this.listeners.delete(name); }
  configure(config) { this.config = config; }
  decode(chunk) {
    this.decodeQueueSize++;
    this.maxQueueSize = Math.max(this.maxQueueSize, this.decodeQueueSize);
    const job = new Promise(resolve => setTimeout(() => {
      this.decodeQueueSize--;
      this.output(new FakeAudioData(chunk));
      this.listeners.get("dequeue")?.();
      resolve();
    }, 2));
    this.pending.push(job);
  }
  async flush() { await Promise.all(this.pending); }
  close() { this.closed = true; }
}

async function verifyBoundedDecodeAndFlush() {
  const file = buildNormalFile({ sampleSizes: [2, 2, 2], durations: [1024, 1024, 1024], padMdatBytes: 2 * 1024 * 1024 });
  const rows = [];
  let decoderInstance;
  const stages = [];
  class RecordingAudioDecoder extends FakeAudioDecoder {
    constructor(config) { super(config); decoderInstance = this; }
  }
  const result = await decodeM4aToPcm(file, async (samples, sampleRate, meta) => {
    await new Promise(resolve => setTimeout(resolve, 3));
    rows.push({ samples: Array.from(samples), sampleRate, timestampUs: meta.timestampUs });
  }, {
    AudioDecoderClass: RecordingAudioDecoder,
    EncodedAudioChunkClass: FakeEncodedAudioChunk,
    maxQueuedSamples: 1,
    onStage: stage => stages.push(stage),
  });
  assert.equal(result.sampleCount, 3);
  assert.equal(result.durationMs, 64);
  assert.equal(result.sampleRate, 48000);
  assert.equal(rows.length, 3, "all decoded PCM output must be delivered before EOF returns");
  assert.deepEqual([...new Set(stages)], ["container-parse", "aac-decode", "stt-persist"], "status callback must identify parser, decoder, and transcript-persistence stages");
  assert.equal(decoderInstance.maxQueueSize, 1, "decode queue must respect the configured bound");
  assert.equal(decoderInstance.closed, true, "decoder must close after EOF flush");
  assert.deepEqual(rows.map(row => row.timestampUs), [0, 21333, 42667]);
  assert.ok(file.size > 2 * 1024 * 1024, "fixture must contain a large mdat payload");
  assert.ok(Math.max(...file.sliceRequests.map(({ start, end }) => end - start)) < 4096,
    "indexing and decoding must read atom metadata and individual samples, not the whole source/mdat");
  for (const row of rows) {
    assert.equal(row.samples.length, 2);
    assert.ok(Math.abs(row.samples[0] - 0.2) < 1e-6, "stereo channels should be mixed to mono");
  }
}

async function verifyRejectsMismatchedAudioConfig() {
  const file = buildNormalFile({ audioSpecificConfig: [0x12, 0x10] });
  await assert.rejects(() => decodeM4aToPcm(file, async () => {}, {
    AudioDecoderClass: FakeAudioDecoder,
    EncodedAudioChunkClass: FakeEncodedAudioChunk,
  }), error => error.stage === "aac-decode" && /cannot decode the AAC profile/.test(error.message));
}

(async () => {
  await verifyNormalSampleTable();
  await verifyFragmentDefaults();
  await verifyMalformedAndOutOfBounds();
  await verifyBoundedDecodeAndFlush();
  await verifyRejectsMismatchedAudioConfig();
  console.log("PASS: M4A sample-table/stsc chunk transitions, co64/extended mdat, fragmented defaults, malformed bounds, bounded source reads/WebCodecs queue, PCM mixing, and EOF flush.");
  console.log("LIMIT: synthetic atoms and mocked AudioDecoder only; target-browser codec coverage, real-file AAC compatibility, and ASR remain separate evidence.");
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
