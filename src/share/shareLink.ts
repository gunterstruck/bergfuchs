/**
 * Tours and own targets in a link: everything sits behind the „#“, a part of the address that the
 * browser never sends to a server. Pure functions, no DOM, so that they are testable.
 *
 * The content is a small binary record (differences of neighbouring points as variable-length
 * numbers), written in base32 with digits and capital letters only: a QR code stores those in its
 * dense alphanumeric mode, and the link survives messengers, mail and copy and paste.
 */
import { cleanName, type OwnTarget } from '../peaks/ownTargets';
import { simplifyTrack, type Tour, type TourPoint } from '../tour/tour';
import { cleanTourName } from '../tour/tourStore';

export const TOUR_KEY = 'tour';
export const TARGETS_KEY = 'ziele';
const FORMAT = 1;

/** Coordinates in units of 2·10⁻⁵ degrees: about 2 m north–south, 1.5 m east–west in Germany. */
const TOUR_UNIT = 2e-5;
/** Own targets more exactly, 10⁻⁵ degrees (about a metre). */
const TARGET_UNIT = 1e-5;

/**
 * The densest QR code BergFuchs shows: version 20 (97 × 97 modules) with error correction L. Finer
 * codes get hard to read for a phone camera at arm's length, above all for jsQR on the iPhone.
 */
export const QR_MAX_VERSION = 20;
/** Data codewords of version 20 at error correction L (ISO/IEC 18004, table 7). */
const QR_DATA_BITS = 861 * 8;

/**
 * Bytes of code that fit into the QR code behind `prefix` (the address up to „=“, in byte mode),
 * with the code itself in alphanumeric mode: about 750 behind a short address, fewer behind a long one.
 */
export function qrBytes(prefix: string): number {
  // Mode and character count: 4 + 16 bits for bytes, 4 + 11 for alphanumeric (versions 10 to 26).
  const free = QR_DATA_BITS - (4 + 16 + 8 * new TextEncoder().encode(prefix).length) - (4 + 11);
  // Two characters take 11 bits, a single one 6; one base32 character carries 5 bits.
  const chars = Math.floor(free / 11) * 2 + (free % 11 >= 6 ? 1 : 0);
  return Math.max(0, Math.floor((chars * 5) / 8));
}
/** Bytes a link takes in a message (about 6 500 characters). */
export const LINK_BYTES = 4_000;
/** How exactly a tour is drawn in the link (m): the finest first, coarser while it does not fit. */
export const SHARE_TOLERANCES = [3, 4, 6, 8, 11, 15, 20] as const;
/** A tour gets no coarser than this; beyond it goes as a file. */
export const MAX_SHARE_TOLERANCE = SHARE_TOLERANCES[SHARE_TOLERANCES.length - 1];
/** Points a received tour may have (more is not a link from BergFuchs). */
const MAX_LINK_POINTS = 20_000;
const MAX_LINK_TARGETS = 500;

// ---------- bytes ----------

class Writer {
  readonly bytes: number[] = [];

  uint(value: number): void {
    let v = Math.max(0, Math.round(value));
    while (v >= 128) {
      this.bytes.push((v % 128) | 128);
      v = Math.floor(v / 128);
    }
    this.bytes.push(v);
  }

  int(value: number): void {
    const v = Math.round(value);
    this.uint(v >= 0 ? v * 2 : -v * 2 - 1);
  }

  text(value: string): void {
    const bytes = new TextEncoder().encode(value);
    this.uint(bytes.length);
    for (const byte of bytes) this.bytes.push(byte);
  }
}

class Reader {
  private at = 0;

  constructor(private readonly bytes: Uint8Array) {}

  get done(): boolean {
    return this.at === this.bytes.length;
  }

  uint(): number {
    let value = 0;
    let factor = 1;
    for (let i = 0; i < 8; i += 1) {
      if (this.at >= this.bytes.length) throw new Error('short');
      const byte = this.bytes[this.at++];
      value += (byte & 127) * factor;
      if (byte < 128) return value;
      factor *= 128;
    }
    throw new Error('long');
  }

  int(): number {
    const v = this.uint();
    return v % 2 === 0 ? v / 2 : -(v + 1) / 2;
  }

  text(): string {
    const length = this.uint();
    if (this.at + length > this.bytes.length) throw new Error('short');
    const value = new TextDecoder('utf-8', { fatal: true }).decode(this.bytes.subarray(this.at, this.at + length));
    this.at += length;
    return value;
  }
}

// ---------- base32 ----------

/** RFC 4648 „base32hex“: only characters of the QR alphanumeric mode, and safe in any address. */
const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUV';

export function toBase32(bytes: ArrayLike<number>): string {
  let out = '';
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < bytes.length; i += 1) {
    buffer = (buffer << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(buffer >>> (bits - 5)) & 31];
      bits -= 5;
    }
    buffer &= (1 << bits) - 1;
  }
  if (bits > 0) out += ALPHABET[(buffer << (5 - bits)) & 31];
  return out;
}

/** Bytes from base32; null for a character outside the alphabet. Small letters count as capitals. */
export function fromBase32(text: string): Uint8Array | null {
  const out: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const char of text.toUpperCase()) {
    const value = ALPHABET.indexOf(char);
    if (value < 0) return null;
    buffer = (buffer << 5) | value;
    bits += 5;
    if (bits >= 8) {
      out.push((buffer >>> (bits - 8)) & 255);
      bits -= 8;
    }
    buffer &= (1 << bits) - 1;
  }
  return new Uint8Array(out);
}

// ---------- tours ----------

export interface SharedTour {
  name: string;
  points: TourPoint[];
}

export function encodeTourBytes(name: string, points: readonly TourPoint[]): number[] {
  const out = new Writer();
  out.uint(FORMAT);
  out.text(cleanTourName(name));
  const heights = points.length > 0 && points.every((point) => point.ele !== null && Number.isFinite(point.ele));
  const breaks = points.flatMap((point, i) => i > 0 && point.breakBefore ? [i] : []);
  out.uint((heights ? 1 : 0) | (breaks.length ? 2 : 0));
  out.uint(points.length);
  let lat = 0;
  let lon = 0;
  let ele = 0;
  for (const point of points) {
    const qLat = Math.round(point.lat / TOUR_UNIT);
    const qLon = Math.round(point.lon / TOUR_UNIT);
    out.int(qLat - lat);
    out.int(qLon - lon);
    lat = qLat;
    lon = qLon;
    if (heights) {
      const qEle = Math.round(point.ele!);
      out.int(qEle - ele);
      ele = qEle;
    }
  }
  if (breaks.length) {
    out.uint(breaks.length);
    for (const i of breaks) out.uint(i);
  }
  return out.bytes;
}

export function decodeTourBytes(bytes: Uint8Array): SharedTour | null {
  try {
    const input = new Reader(bytes);
    if (input.uint() !== FORMAT) return null;
    const name = cleanTourName(input.text());
    const flags = input.uint();
    if (flags > 3) return null;
    const heights = Boolean(flags & 1);
    const count = input.uint();
    if (count < 2 || count > MAX_LINK_POINTS) return null;
    const points: TourPoint[] = [];
    let lat = 0;
    let lon = 0;
    let ele = 0;
    for (let i = 0; i < count; i += 1) {
      lat += input.int();
      lon += input.int();
      if (heights) ele += input.int();
      const point = { lat: lat * TOUR_UNIT, lon: lon * TOUR_UNIT, ele: heights ? ele : null };
      if (Math.abs(point.lat) > 90 || Math.abs(point.lon) > 180 || (heights && Math.abs(ele) > 9_000)) return null;
      points.push({ lat: Math.round(point.lat * 1e5) / 1e5, lon: Math.round(point.lon * 1e5) / 1e5, ele: point.ele });
    }
    if (flags & 2) {
      const breaks = input.uint();
      if (!breaks || breaks >= count) return null;
      let previous = 0;
      for (let k = 0; k < breaks; k += 1) {
        const index = input.uint();
        if (index <= previous || index >= count) return null;
        points[index].breakBefore = true;
        previous = index;
      }
    }
    return input.done ? { name, points } : null;
  } catch {
    return null;
  }
}

export interface TourCode {
  /** Base32 text behind „#tour=“. */
  code: string;
  bytes: number;
  points: number;
  /** How exactly the line follows the tour (m). */
  tolerance: number;
}

/** The tour as exactly as fits into `budget` bytes; null if even the coarsest form is too large. */
export function tourCode(tour: Pick<Tour, 'name' | 'points'>, budget: number): TourCode | null {
  for (const tolerance of SHARE_TOLERANCES) {
    const points = simplifyTrack(tour.points, tolerance, Math.max(6, tolerance));
    const bytes = encodeTourBytes(tour.name, points);
    if (bytes.length <= budget) return { code: toBase32(bytes), bytes: bytes.length, points: points.length, tolerance };
  }
  return null;
}

// ---------- own targets ----------

/** A received target: without id and date, the receiving device gives its own. */
export type SharedTarget = Pick<OwnTarget, 'name' | 'lat' | 'lon' | 'ele' | 'relief'>;

export function encodeTargetBytes(targets: readonly SharedTarget[]): number[] {
  const out = new Writer();
  out.uint(FORMAT);
  out.uint(targets.length);
  let lat = 0;
  let lon = 0;
  for (const target of targets) {
    const qLat = Math.round(target.lat / TARGET_UNIT);
    const qLon = Math.round(target.lon / TARGET_UNIT);
    out.text(cleanName(target.name));
    out.int(qLat - lat);
    out.int(qLon - lon);
    out.int(target.ele);
    out.uint(Math.max(0, target.relief));
    lat = qLat;
    lon = qLon;
  }
  return out.bytes;
}

export function decodeTargetBytes(bytes: Uint8Array): SharedTarget[] | null {
  try {
    const input = new Reader(bytes);
    if (input.uint() !== FORMAT) return null;
    const count = input.uint();
    if (count < 1 || count > MAX_LINK_TARGETS) return null;
    const targets: SharedTarget[] = [];
    let lat = 0;
    let lon = 0;
    for (let i = 0; i < count; i += 1) {
      const name = cleanName(input.text());
      lat += input.int();
      lon += input.int();
      const ele = input.int();
      const relief = input.uint();
      const target = { name, lat: Math.round(lat * TARGET_UNIT * 1e5) / 1e5, lon: Math.round(lon * TARGET_UNIT * 1e5) / 1e5, ele, relief };
      if (!name || Math.abs(target.lat) > 90 || Math.abs(target.lon) > 180 || Math.abs(ele) > 9_000) return null;
      targets.push(target);
    }
    return input.done ? targets : null;
  } catch {
    return null;
  }
}

/** The targets as base32, or null if they do not fit into `budget` bytes. */
export function targetCode(targets: readonly SharedTarget[], budget: number): { code: string; bytes: number } | null {
  const bytes = encodeTargetBytes(targets);
  return bytes.length <= budget ? { code: toBase32(bytes), bytes: bytes.length } : null;
}

// ---------- links ----------

/** The address of the app without anything behind it, e.g. https://bergfuchs.example/ */
export function appBase(href: string): string {
  const url = new URL(href);
  return `${url.origin}${url.pathname.replace(/[^/]*$/, '')}`;
}

/** The link up to the code, e.g. https://…/#tour= */
export function linkPrefix(base: string, kind: 'tour' | 'targets'): string {
  return `${base}#${kind === 'tour' ? TOUR_KEY : TARGETS_KEY}=`;
}

export type SharedContent = { kind: 'tour'; tour: SharedTour } | { kind: 'targets'; targets: SharedTarget[] };

/** What a link, a scanned text or a pasted text carries; null if it is nothing from BergFuchs. */
export function readShared(text: string): SharedContent | null {
  const match = /#(tour|ziele)=([0-9A-Va-v]+)/.exec(text.trim());
  if (!match) return null;
  const bytes = fromBase32(match[2]);
  if (!bytes) return null;
  if (match[1] === TOUR_KEY) {
    const tour = decodeTourBytes(bytes);
    return tour ? { kind: 'tour', tour } : null;
  }
  const targets = decodeTargetBytes(bytes);
  return targets ? { kind: 'targets', targets } : null;
}

/** Does the address carry something to receive (even if it turns out unreadable)? */
export function hasShared(hash: string): boolean {
  return /^#(tour|ziele)=/.test(hash);
}
