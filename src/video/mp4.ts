/**
 * A small MP4 writer: one H.264 video track and at most one audio track (AAC or Opus), the index
 * (`moov`) in front so that players start at once. It writes nothing about place, device or time:
 * no `udta` or `meta` box, creation and modification time 0, neutral handler names.
 *
 * The samples come from WebCodecs as they are (H.264 in the "avc" format with length prefixes);
 * nothing is decoded or re-encoded here. What encoders get wrong is put right where it is safe:
 * the AAC description is reduced to the bare AudioSpecificConfig (Safari wraps it), ADTS headers
 * are taken off, every AAC frame lasts 1024 samples whatever the encoder says, and empty samples
 * are left out.
 */
import { aacConfig, rawAacFrame } from './aac';

export interface Mp4Sample {
  data: Uint8Array;
  /** Presentation time in microseconds. */
  timestamp: number;
  /** Microseconds. */
  duration: number;
  key?: boolean;
}

export interface Mp4Video {
  width: number;
  height: number;
  /** The AVCDecoderConfigurationRecord (`avcC`), WebCodecs' `decoderConfig.description`. */
  description: Uint8Array;
  /** In decoding order, as the encoder gave them. */
  samples: readonly Mp4Sample[];
}

export type Mp4Audio =
  | {
      codec: 'aac';
      sampleRate: number;
      channels: number;
      /** AudioSpecificConfig; also taken as an ES descriptor or `esds` box and unwrapped. Null: built for AAC-LC. */
      description: Uint8Array | null;
      samples: readonly Mp4Sample[];
    }
  | { codec: 'opus'; sampleRate: number; channels: number; preSkip: number; samples: readonly Mp4Sample[] };

const VIDEO_TIMESCALE = 90_000;
const MOVIE_TIMESCALE = 1_000;
/** Samples of both tracks are grouped into chunks of about this many seconds, interleaved. */
const CHUNK_SECONDS = 0.5;
/** Samples per AAC frame (AAC-LC, as WebCodecs encoders make it). */
export const AAC_FRAME = 1024;

// ---------- bytes ----------

class Bytes {
  private parts: number[] = [];
  u8(value: number): this {
    this.parts.push(value & 0xff);
    return this;
  }
  u16(value: number): this {
    return this.u8(value >>> 8).u8(value);
  }
  u24(value: number): this {
    return this.u8(value >>> 16).u8(value >>> 8).u8(value);
  }
  u32(value: number): this {
    return this.u8(value >>> 24).u8(value >>> 16).u8(value >>> 8).u8(value);
  }
  zeros(count: number): this {
    for (let i = 0; i < count; i += 1) this.parts.push(0);
    return this;
  }
  text(value: string): this {
    for (let i = 0; i < value.length; i += 1) this.parts.push(value.charCodeAt(i) & 0xff);
    return this;
  }
  bytes(value: Uint8Array): this {
    for (const byte of value) this.parts.push(byte);
    return this;
  }
  done(): Uint8Array {
    return Uint8Array.from(this.parts);
  }
}

function concat(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

function box(type: string, ...content: Uint8Array[]): Uint8Array {
  const body = concat(content);
  return concat([new Bytes().u32(8 + body.length).text(type).done(), body]);
}

function fullBox(type: string, version: number, flags: number, ...content: Uint8Array[]): Uint8Array {
  return box(type, new Bytes().u8(version).u24(flags).done(), ...content);
}

const MATRIX = [0x00010000, 0, 0, 0, 0x00010000, 0, 0, 0, 0x40000000];

function matrix(bytes: Bytes): Bytes {
  for (const value of MATRIX) bytes.u32(value);
  return bytes;
}

// ---------- tracks ----------

interface TrackTable {
  id: number;
  kind: 'video' | 'audio';
  timescale: number;
  /** Duration in the track's timescale. */
  duration: number;
  samples: readonly Mp4Sample[];
  /** Decoding times in the track's timescale, one per sample. */
  dts: number[];
  /** Presentation minus decoding time, if any sample has one (B-frames). */
  offsets: number[] | null;
  deltas: number[];
  sampleEntry: Uint8Array;
}

const ticks = (microseconds: number, timescale: number) => Math.round((microseconds * timescale) / 1_000_000);

function videoTable(video: Mp4Video): TrackTable {
  const pts = video.samples.map((sample) => ticks(sample.timestamp, VIDEO_TIMESCALE));
  const first = Math.min(...pts);
  const shifted = pts.map((value) => value - first);
  // In decoding order the presentation times rise, unless the encoder used B-frames: then the
  // decoding times are the sorted presentation times, and the difference goes into `ctts`.
  const sorted = [...shifted].sort((a, b) => a - b);
  const reordered = shifted.some((value, i) => value !== sorted[i]);
  const dts = reordered ? sorted : shifted;
  const deltas = dts.map((value, i) => (i + 1 < dts.length ? dts[i + 1] - value : Math.max(1, ticks(video.samples[i].duration, VIDEO_TIMESCALE))));
  const offsets = reordered ? shifted.map((value, i) => value - dts[i]) : null;
  const entry = new Bytes()
    .zeros(6)
    .u16(1) // data reference index
    .zeros(16)
    .u16(video.width)
    .u16(video.height)
    .u32(0x00480000)
    .u32(0x00480000)
    .u32(0)
    .u16(1) // frames per sample
    .zeros(32) // compressor name: none
    .u16(0x0018)
    .u16(0xffff)
    .done();
  return {
    id: 1,
    kind: 'video',
    timescale: VIDEO_TIMESCALE,
    duration: deltas.reduce((sum, delta) => sum + delta, 0),
    samples: video.samples,
    dts: dts,
    offsets,
    deltas,
    sampleEntry: box('avc1', entry, box('avcC', video.description)),
  };
}

/** An MPEG-4 descriptor: tag, length (one to four bytes of seven bits), content. */
function descriptor(tag: number, ...content: Uint8Array[]): Uint8Array {
  const body = concat(content);
  const length: number[] = [];
  let rest = body.length;
  do {
    length.unshift(rest & 0x7f);
    rest >>>= 7;
  } while (rest > 0);
  for (let i = 0; i < length.length - 1; i += 1) length[i] |= 0x80;
  return concat([Uint8Array.of(tag, ...length), body]);
}

function audioTable(audio: Mp4Audio, id: number): TrackTable {
  // AAC: every frame is 1024 samples long; the durations encoders report are not always right
  // (missing, 0). Opus: the encoder's duration, else the usual 20 ms.
  const samples = audio.codec === 'aac' ? audio.samples.map((sample) => ({ ...sample, data: rawAacFrame(sample.data) })) : audio.samples;
  const deltas =
    audio.codec === 'aac'
      ? samples.map(() => AAC_FRAME)
      : samples.map((sample) => (sample.duration > 0 ? Math.max(1, ticks(sample.duration, audio.sampleRate)) : Math.round(audio.sampleRate / 50)));
  const dts: number[] = [];
  let time = 0;
  for (const delta of deltas) {
    dts.push(time);
    time += delta;
  }
  const entry = new Bytes()
    .zeros(6)
    .u16(1)
    .zeros(8)
    .u16(audio.channels)
    .u16(16)
    .u16(0)
    .u16(0)
    .u32(Math.min(0xffff, audio.sampleRate) * 0x10000)
    .done();
  let sampleEntry: Uint8Array;
  if (audio.codec === 'aac') {
    const bitrate = Math.round((samples.reduce((sum, s) => sum + s.data.length, 0) * 8) / Math.max(0.001, time / audio.sampleRate));
    const asc = aacConfig(audio.description, audio.sampleRate, audio.channels, audio.samples[0]?.data).config;
    const config = descriptor(0x04, new Bytes().u8(0x40).u8(0x15).u24(0).u32(bitrate).u32(bitrate).done(), descriptor(0x05, asc));
    const esds = fullBox('esds', 0, 0, descriptor(0x03, new Bytes().u16(0).u8(0).done(), config, descriptor(0x06, Uint8Array.of(0x02))));
    sampleEntry = box('mp4a', entry, esds);
  } else {
    const dOps = new Bytes().u8(0).u8(audio.channels).u16(audio.preSkip).u32(audio.sampleRate).u16(0).u8(0).done();
    sampleEntry = box('Opus', entry, box('dOps', dOps));
  }
  return { id, kind: 'audio', timescale: audio.sampleRate, duration: time, samples, dts, offsets: null, deltas, sampleEntry };
}

// ---------- boxes of a track ----------

/** Runs of equal values, as `stts` and `ctts` want them. */
function runs(values: readonly number[]): [number, number][] {
  const out: [number, number][] = [];
  for (const value of values) {
    const last = out.at(-1);
    if (last && last[1] === value) last[0] += 1;
    else out.push([1, value]);
  }
  return out;
}

interface Chunk {
  track: number;
  first: number;
  count: number;
  offset: number;
}

function sampleTable(track: TrackTable, chunks: readonly Chunk[]): Uint8Array {
  const own = chunks.filter((chunk) => chunk.track === track.id);
  const stts = new Bytes();
  const sttsRuns = runs(track.deltas);
  stts.u32(sttsRuns.length);
  for (const [count, delta] of sttsRuns) stts.u32(count).u32(delta);
  const stsc = new Bytes();
  const stscRuns: [number, number][] = [];
  own.forEach((chunk, i) => {
    if (stscRuns.at(-1)?.[1] !== chunk.count) stscRuns.push([i + 1, chunk.count]);
  });
  stsc.u32(stscRuns.length);
  for (const [firstChunk, count] of stscRuns) stsc.u32(firstChunk).u32(count).u32(1);
  const stsz = new Bytes().u32(0).u32(track.samples.length);
  for (const sample of track.samples) stsz.u32(sample.data.length);
  const stco = new Bytes().u32(own.length);
  for (const chunk of own) stco.u32(chunk.offset);
  const boxes = [fullBox('stsd', 0, 0, new Bytes().u32(1).done(), track.sampleEntry), fullBox('stts', 0, 0, stts.done())];
  if (track.offsets) {
    const ctts = new Bytes();
    const cttsRuns = runs(track.offsets);
    ctts.u32(cttsRuns.length);
    for (const [count, offset] of cttsRuns) ctts.u32(count).u32(offset >>> 0);
    boxes.push(fullBox('ctts', 1, 0, ctts.done()));
  }
  // Only video has key frames; all audio samples are sync samples.
  if (track.kind === 'video' && track.samples.some((sample) => !sample.key)) {
    const keys = track.samples.flatMap((sample, i) => (sample.key ? [i + 1] : []));
    const stss = new Bytes().u32(keys.length);
    for (const index of keys) stss.u32(index);
    boxes.push(fullBox('stss', 0, 0, stss.done()));
  }
  boxes.push(fullBox('stsc', 0, 0, stsc.done()), fullBox('stsz', 0, 0, stsz.done()), fullBox('stco', 0, 0, stco.done()));
  return box('stbl', ...boxes);
}

function trackBox(track: TrackTable, chunks: readonly Chunk[], width: number, height: number): Uint8Array {
  const movieDuration = Math.round((track.duration * MOVIE_TIMESCALE) / track.timescale);
  const tkhd = matrix(
    new Bytes()
      .u32(0)
      .u32(0)
      .u32(track.id)
      .u32(0)
      .u32(movieDuration)
      .zeros(8)
      .u16(0)
      .u16(0)
      .u16(track.kind === 'audio' ? 0x0100 : 0)
      .u16(0),
  )
    .u32(track.kind === 'video' ? width * 0x10000 : 0)
    .u32(track.kind === 'video' ? height * 0x10000 : 0)
    .done();
  const mdhd = new Bytes().u32(0).u32(0).u32(track.timescale).u32(track.duration).u16(0x55c4 /* und */).u16(0).done();
  const handler = track.kind === 'video' ? 'vide' : 'soun';
  const hdlr = new Bytes().u32(0).text(handler).zeros(12).text(track.kind === 'video' ? 'VideoHandler' : 'SoundHandler').u8(0).done();
  const header = track.kind === 'video' ? fullBox('vmhd', 0, 1, new Bytes().zeros(8).done()) : fullBox('smhd', 0, 0, new Bytes().zeros(4).done());
  const dinf = box('dinf', fullBox('dref', 0, 0, new Bytes().u32(1).done(), fullBox('url ', 0, 1)));
  return box(
    'trak',
    fullBox('tkhd', 0, 3, tkhd),
    box('mdia', fullBox('mdhd', 0, 0, mdhd), fullBox('hdlr', 0, 0, hdlr), box('minf', header, dinf, sampleTable(track, chunks))),
  );
}

/** The samples of both tracks in chunks of about half a second, interleaved by time. */
function layout(tracks: readonly TrackTable[]): Chunk[] {
  const items = tracks.flatMap((track) =>
    track.samples.map((_, i) => ({ track: track.id, index: i, bucket: Math.floor(track.dts[i] / track.timescale / CHUNK_SECONDS) })),
  );
  // Within a track the samples keep their decoding order (the sort is stable).
  items.sort((a, b) => a.bucket - b.bucket || a.track - b.track);
  const chunks: (Chunk & { bucket: number })[] = [];
  for (const item of items) {
    const last = chunks.at(-1);
    if (last && last.track === item.track && last.bucket === item.bucket && last.first + last.count === item.index) last.count += 1;
    else chunks.push({ track: item.track, first: item.index, count: 1, offset: 0, bucket: item.bucket });
  }
  return chunks;
}

function movieBox(tracks: readonly TrackTable[], chunks: readonly Chunk[], video: Mp4Video): Uint8Array {
  const duration = Math.max(...tracks.map((track) => Math.round((track.duration * MOVIE_TIMESCALE) / track.timescale)));
  const mvhd = matrix(new Bytes().u32(0).u32(0).u32(MOVIE_TIMESCALE).u32(duration).u32(0x00010000).u16(0x0100).zeros(10))
    .zeros(24)
    .u32(tracks.length + 1)
    .done();
  return box('moov', fullBox('mvhd', 0, 0, mvhd), ...tracks.map((track) => trackBox(track, chunks, video.width, video.height)));
}

const FTYP = box('ftyp', new Bytes().text('isom').u32(0x200).text('isom').text('iso2').text('avc1').text('mp41').done());

/**
 * The MP4 file as parts (header, then the sample data in file order), ready for a Blob without
 * copying the video once more.
 */
export function mp4Parts(video: Mp4Video, audio?: Mp4Audio | null): Uint8Array[] {
  // An empty sample holds nothing to decode; some players take a sample of size 0 for the end.
  // Video times come from the time stamps, so the gap goes to the picture before.
  video = { ...video, samples: video.samples.filter((sample) => sample.data.length > 0) };
  if (audio) audio = { ...audio, samples: audio.samples.filter((sample) => sample.data.length > 0) };
  if (!video.samples.length) throw new Error('Das Video hat keine Bilder.');
  const tracks = [videoTable(video)];
  if (audio?.samples.length) tracks.push(audioTable(audio, 2));
  const chunks = layout(tracks);
  // The index lies in front of the data: its size does not depend on the offsets it holds.
  const headerSize = FTYP.length + movieBox(tracks, chunks, video).length + 8;
  const byTrack = new Map(tracks.map((track) => [track.id, track]));
  let offset = headerSize;
  const data: Uint8Array[] = [];
  for (const chunk of chunks) {
    chunk.offset = offset;
    const track = byTrack.get(chunk.track)!;
    for (let i = chunk.first; i < chunk.first + chunk.count; i += 1) {
      data.push(track.samples[i].data);
      offset += track.samples[i].data.length;
    }
  }
  if (offset > 0xffffffff) throw new Error('Das Video ist zu groß für eine Datei.');
  const moov = movieBox(tracks, chunks, video);
  const mdatHeader = new Bytes().u32(offset - headerSize + 8).text('mdat').done();
  return [FTYP, moov, mdatHeader, ...data];
}

/** The whole MP4 file in one piece. */
export function muxMp4(video: Mp4Video, audio?: Mp4Audio | null): Uint8Array {
  return concat(mp4Parts(video, audio));
}

/** The parameter sets (SPS, then PPS) in an AVCDecoderConfigurationRecord. */
export function avcParameterSets(avcC: Uint8Array): Uint8Array[] {
  const sets: Uint8Array[] = [];
  let at = 5;
  const read = (count: number) => {
    for (let i = 0; i < count && at + 2 <= avcC.length; i += 1) {
      const length = (avcC[at] << 8) | avcC[at + 1];
      if (at + 2 + length > avcC.length) return;
      sets.push(avcC.subarray(at + 2, at + 2 + length));
      at += 2 + length;
    }
  };
  if (avcC.length < 7) return sets;
  read(avcC[at++] & 0x1f);
  if (at < avcC.length) read(avcC[at++]);
  return sets;
}

/**
 * A picture with the parameter sets of `avcC` in front of it, with the NAL length size of the
 * record in the file header (`trackAvcC`): for an encoder that changes them on the way.
 */
export function withParameterSets(sample: Uint8Array, avcC: Uint8Array, trackAvcC: Uint8Array): Uint8Array {
  const lengthSize = (trackAvcC[4] & 0x03) + 1;
  const parts = avcParameterSets(avcC).flatMap((set) => {
    const prefix = new Uint8Array(lengthSize);
    let rest = set.length;
    for (let i = lengthSize - 1; i >= 0; i -= 1) {
      prefix[i] = rest & 0xff;
      rest >>>= 8;
    }
    return [prefix, set];
  });
  return concat([...parts, sample]);
}

/** The pre-skip of an Opus stream from its identification header (`OpusHead`, little-endian), else the usual 312. */
export function opusPreSkip(head: Uint8Array | null | undefined): number {
  if (!head || head.length < 12 || String.fromCharCode(...head.subarray(0, 8)) !== 'OpusHead') return 312;
  return head[10] | (head[11] << 8);
}

/** Seconds from 1904-01-01 (the MP4 epoch) to 1970-01-01. */
const MP4_EPOCH = 2_082_844_800;

/**
 * What an MP4 file says about itself beyond the pictures: the creation time in its header and
 * boxes that can hold more (`udta`, `meta`). null if the header is not in the bytes given.
 */
export function inspectMp4(file: Uint8Array): { created: Date | null; extra: string[] } | null {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const type = (at: number) => String.fromCharCode(file[at + 4], file[at + 5], file[at + 6], file[at + 7]);
  const size = (at: number) => {
    const small = view.getUint32(at);
    return small === 1 && at + 16 <= file.length ? Number(view.getBigUint64(at + 8)) : small;
  };
  for (let at = 0; at + 8 <= file.length; ) {
    const length = size(at);
    if (length < 8) return null;
    if (type(at) === 'moov') {
      const end = Math.min(file.length, at + length);
      let created: Date | null = null;
      const extra: string[] = [];
      for (let inner = at + 8; inner + 8 <= end; ) {
        const innerLength = size(inner);
        if (innerLength < 8) break;
        const name = type(inner);
        if (name === 'mvhd' && inner + 20 <= end) {
          const seconds = file[inner + 8] === 1 ? Number(view.getBigUint64(inner + 12)) : view.getUint32(inner + 12);
          created = seconds ? new Date((seconds - MP4_EPOCH) * 1_000) : null;
        }
        if (name === 'udta' || name === 'meta') extra.push(name);
        inner += innerLength;
      }
      return { created, extra };
    }
    at += length;
  }
  return null;
}
