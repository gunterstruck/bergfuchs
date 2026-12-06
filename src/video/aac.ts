/**
 * AAC for MP4: the AudioSpecificConfig (ASC) that belongs into the `esds` box, whatever form the
 * encoder gave its description in, and raw AAC frames without ADTS headers.
 *
 * Safari's AudioEncoder hands out its description wrapped in an MPEG-4 ES descriptor (Apple's
 * "magic cookie", WebKit bug 302253) instead of the bare ASC the WebCodecs AAC registration asks
 * for. Written into the file as it is, players find no channels and stay silent.
 */

/** Where the ASC in the file came from. */
export type AscSource = 'encoder' | 'unwrapped' | 'adts' | 'built';

export interface Asc {
  objectType: number;
  sampleRate: number;
  channels: number;
}

const RATES = [96_000, 88_200, 64_000, 48_000, 44_100, 32_000, 24_000, 22_050, 16_000, 12_000, 11_025, 8_000, 7_350];

/** Audio object types an AAC decoder for "mp4a.40.x" understands. */
const KNOWN_TYPES = new Set([1, 2, 3, 4, 5, 29]);

class Bits {
  private at = 0;
  constructor(private readonly bytes: Uint8Array) {}
  read(count: number): number | null {
    let value = 0;
    for (let i = 0; i < count; i += 1) {
      const byte = this.bytes[this.at >> 3];
      if (byte === undefined) return null;
      value = value * 2 + ((byte >> (7 - (this.at & 7))) & 1);
      this.at += 1;
    }
    return value;
  }
}

/** The main fields of an ASC, or null if the bytes are none. */
export function parseAsc(bytes: Uint8Array): Asc | null {
  const bits = new Bits(bytes);
  let objectType = bits.read(5);
  if (objectType === 31) {
    const extra = bits.read(6);
    objectType = extra === null ? null : 32 + extra;
  }
  const index = bits.read(4);
  const sampleRate = index === 15 ? bits.read(24) : index === null ? null : RATES[index];
  const channels = bits.read(4);
  if (!objectType || !sampleRate || channels === null) return null;
  return { objectType, sampleRate, channels };
}

/** The ASC for AAC-LC at this rate and channel count (GASpecificConfig: all flags 0). */
export function buildAsc(sampleRate: number, channels: number): Uint8Array {
  const index = RATES.indexOf(sampleRate);
  if (index >= 0) {
    const value = (2 << 11) | (index << 7) | ((channels & 0x0f) << 3);
    return Uint8Array.of(value >> 8, value & 0xff);
  }
  // Rate not in the table: written out in 24 bits. 5 + 4 + 24 + 4 + 3 bits = 40 bits, 5 bytes.
  const high = (2 << 4) | 15; // object type 2, index 15: the first 9 bits
  const bits = high * 2 ** 31 + (sampleRate & 0xffffff) * 2 ** 7 + (channels & 0x0f) * 2 ** 3;
  const out = new Uint8Array(5);
  for (let i = 0; i < 5; i += 1) out[i] = Math.floor(bits / 2 ** (8 * (4 - i))) % 256;
  return out;
}

/** An MPEG-4 descriptor at `at`: tag, content start and end, or null. */
function readDescriptor(bytes: Uint8Array, at: number): { tag: number; start: number; end: number } | null {
  if (at >= bytes.length) return null;
  const tag = bytes[at];
  let length = 0;
  let i = at + 1;
  for (let n = 0; n < 4; n += 1, i += 1) {
    if (i >= bytes.length) return null;
    length = length * 128 + (bytes[i] & 0x7f);
    if (!(bytes[i] & 0x80)) {
      i += 1;
      break;
    }
  }
  const end = i + length;
  return end <= bytes.length ? { tag, start: i, end } : null;
}

/** The first descriptor with `tag` among those from `start` to `end`. */
function findDescriptor(bytes: Uint8Array, start: number, end: number, tag: number): { start: number; end: number } | null {
  for (let at = start; at < end; ) {
    const found = readDescriptor(bytes, at);
    if (!found || found.end > end) return null;
    if (found.tag === tag) return found;
    at = found.end;
  }
  return null;
}

/**
 * The ASC inside an ES descriptor (tag 3), a decoder config descriptor (tag 4) or a whole `esds`
 * box; null if the bytes are none of these.
 */
export function unwrapAsc(bytes: Uint8Array): Uint8Array | null {
  let data = bytes;
  // A whole box: size, "esds", version and flags.
  if (data.length > 12 && String.fromCharCode(data[4], data[5], data[6], data[7]) === 'esds') data = data.subarray(12);
  let config: { start: number; end: number } | null = null;
  if (data[0] === 0x03) {
    const es = readDescriptor(data, 0);
    if (!es) return null;
    let at = es.start + 2; // ES_ID
    const flags = data[at];
    at += 1;
    if (flags & 0x80) at += 2; // dependsOn_ES_ID
    if (flags & 0x40) at += 1 + (data[at] ?? 0); // URL
    if (flags & 0x20) at += 2; // OCR_ES_Id
    config = findDescriptor(data, at, es.end, 0x04);
  } else if (data[0] === 0x04) {
    config = readDescriptor(data, 0);
  }
  if (!config) return null;
  // objectTypeIndication, streamType, bufferSizeDB (3), maxBitrate (4), avgBitrate (4): 13 bytes.
  const info = findDescriptor(data, config.start + 13, config.end, 0x05);
  return info && info.end > info.start ? data.slice(info.start, info.end) : null;
}

/** Length of the ADTS header the frame starts with (7 or 9), or 0 if it is a raw frame. */
export function adtsHeaderLength(frame: Uint8Array): number {
  if (frame.length < 7 || frame[0] !== 0xff || (frame[1] & 0xf6) !== 0xf0) return 0;
  const length = ((frame[3] & 0x03) << 11) | (frame[4] << 3) | (frame[5] >> 5);
  if (length !== frame.length) return 0;
  return frame[1] & 0x01 ? 7 : 9;
}

/** The ASC an ADTS header describes. */
function ascFromAdts(frame: Uint8Array): Asc | null {
  if (!adtsHeaderLength(frame)) return null;
  const objectType = ((frame[2] >> 6) & 0x03) + 1;
  const sampleRate = RATES[(frame[2] >> 2) & 0x0f];
  const channels = ((frame[2] & 0x01) << 2) | (frame[3] >> 6);
  return sampleRate && channels ? { objectType, sampleRate, channels } : null;
}

function usable(asc: Asc | null): boolean {
  return Boolean(asc && KNOWN_TYPES.has(asc.objectType) && asc.channels >= 1 && asc.channels <= 7);
}

/**
 * The ASC to write for an AAC track: the encoder's own if it is one, else the one inside the
 * wrapper it came in, else one from the first ADTS header, else one built for AAC-LC.
 */
export function aacConfig(
  description: Uint8Array | null | undefined,
  sampleRate: number,
  channels: number,
  firstFrame?: Uint8Array,
): { config: Uint8Array; source: AscSource } {
  if (description?.length) {
    if (description[0] !== 0x03 && description[0] !== 0x04 && usable(parseAsc(description))) return { config: description, source: 'encoder' };
    const inner = unwrapAsc(description);
    if (inner && usable(parseAsc(inner))) return { config: inner, source: 'unwrapped' };
  }
  const adts = firstFrame ? ascFromAdts(firstFrame) : null;
  if (adts && usable(adts) && adts.objectType === 2) return { config: buildAsc(adts.sampleRate, adts.channels), source: 'adts' };
  return { config: buildAsc(sampleRate, channels), source: 'built' };
}

/** The frame without an ADTS header (the same array if it has none). */
export function rawAacFrame(frame: Uint8Array): Uint8Array {
  const header = adtsHeaderLength(frame);
  return header ? frame.subarray(header) : frame;
}
