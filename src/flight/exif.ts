/**
 * A small reader for the few EXIF fields that place a photo on the tour: when it was taken (and in
 * which time zone) and where. JPEG only; it reads the first bytes of the file, never changes it, and
 * what it reads stays in memory on this device (it is neither stored nor sent, and the copies of the
 * photos carry no metadata).
 */

export interface ExifFields {
  /** Local time of the camera as written, e.g. "2026:12:05 18:31:07" (DateTimeOriginal). */
  dateTime: string | null;
  /** Its time zone if the camera wrote it, e.g. "+01:00" (OffsetTimeOriginal). */
  offset: string | null;
  /** Where the photo was taken (GPS). */
  lat: number | null;
  lon: number | null;
  /** UTC date and time of the GPS fix: "2026:12:05" and [h, m, s]. */
  gpsDate: string | null;
  gpsTime: [number, number, number] | null;
}

/** The EXIF block sits at the start of a JPEG; this much of the file is read for it. */
export const EXIF_BYTES = 256 * 1024;

const TAG_EXIF_IFD = 0x8769;
const TAG_GPS_IFD = 0x8825;
const TAG_DATE_ORIGINAL = 0x9003;
const TAG_DATE_DIGITIZED = 0x9004;
const TAG_OFFSET_ORIGINAL = 0x9011;
const TAG_OFFSET_DIGITIZED = 0x9012;
const GPS_LAT_REF = 0x0001;
const GPS_LAT = 0x0002;
const GPS_LON_REF = 0x0003;
const GPS_LON = 0x0004;
const GPS_TIME = 0x0007;
const GPS_DATE = 0x001d;

/** Bytes per value of the TIFF types (BYTE, ASCII, SHORT, LONG, RATIONAL, SBYTE, UNDEFINED, SSHORT, SLONG, SRATIONAL). */
const TYPE_SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8 };

interface Entry {
  type: number;
  count: number;
  /** Absolute position of the value in the bytes. */
  at: number;
}

class Tiff {
  private readonly view: DataView;

  constructor(
    private readonly bytes: Uint8Array,
    /** Position of the TIFF header; offsets count from here. */
    private readonly base: number,
    private readonly end: number,
    private readonly little: boolean,
  ) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  u16(at: number): number {
    return this.view.getUint16(at, this.little);
  }

  u32(at: number): number {
    return this.view.getUint32(at, this.little);
  }

  /** The entries of the directory at `offset`, by tag; empty if it lies outside the block. */
  directory(offset: number): Map<number, Entry> {
    const entries = new Map<number, Entry>();
    const start = this.base + offset;
    if (offset < 8 || start + 2 > this.end) return entries;
    const count = this.u16(start);
    if (count > 1_000) return entries;
    for (let i = 0; i < count; i += 1) {
      const at = start + 2 + i * 12;
      if (at + 12 > this.end) break;
      const tag = this.u16(at);
      const type = this.u16(at + 2);
      const n = this.u32(at + 4);
      const size = (TYPE_SIZE[type] ?? 0) * n;
      if (size === 0 || n > 65_536) continue;
      const valueAt = size <= 4 ? at + 8 : this.base + this.u32(at + 8);
      if (valueAt < this.base || valueAt + size > this.end) continue;
      entries.set(tag, { type, count: n, at: valueAt });
    }
    return entries;
  }

  ascii(entry: Entry | undefined): string | null {
    if (!entry || entry.type !== 2) return null;
    let text = '';
    for (let i = 0; i < entry.count; i += 1) {
      const code = this.bytes[entry.at + i];
      if (code === 0) break;
      text += String.fromCharCode(code);
    }
    text = text.trim();
    return text || null;
  }

  /** A LONG or SHORT value, as for pointers to other directories. */
  pointer(entry: Entry | undefined): number | null {
    if (!entry || entry.count < 1) return null;
    if (entry.type === 4) return this.u32(entry.at);
    if (entry.type === 3) return this.u16(entry.at);
    return null;
  }

  rationals(entry: Entry | undefined, count: number): number[] | null {
    if (!entry || entry.type !== 5 || entry.count < count) return null;
    const values: number[] = [];
    for (let i = 0; i < count; i += 1) {
      const numerator = this.u32(entry.at + i * 8);
      const denominator = this.u32(entry.at + i * 8 + 4);
      if (denominator === 0) return null;
      values.push(numerator / denominator);
    }
    return values;
  }
}

/** Degrees from degrees, minutes, seconds and N/S/E/W; null if they make no position. */
function degrees(parts: number[] | null, ref: string | null, positive: string, negative: string, max: number): number | null {
  const direction = ref?.toUpperCase();
  if (!parts || (direction !== positive && direction !== negative)) return null;
  const [d, m, s] = parts;
  if (m >= 60 || s >= 60) return null;
  const value = (d + m / 60 + s / 3_600) * (direction === negative ? -1 : 1);
  return Number.isFinite(value) && Math.abs(value) <= max ? value : null;
}

function readTiff(bytes: Uint8Array, base: number, end: number): ExifFields | null {
  if (base + 8 > end) return null;
  const order = String.fromCharCode(bytes[base], bytes[base + 1]);
  if (order !== 'II' && order !== 'MM') return null;
  const tiff = new Tiff(bytes, base, end, order === 'II');
  if (tiff.u16(base + 2) !== 42) return null;
  const main = tiff.directory(tiff.u32(base + 4));
  const exifAt = tiff.pointer(main.get(TAG_EXIF_IFD));
  const gpsAt = tiff.pointer(main.get(TAG_GPS_IFD));
  const exif = exifAt === null ? new Map<number, Entry>() : tiff.directory(exifAt);
  const gps = gpsAt === null ? new Map<number, Entry>() : tiff.directory(gpsAt);
  const original = tiff.ascii(exif.get(TAG_DATE_ORIGINAL));
  const dateTime = original ?? tiff.ascii(exif.get(TAG_DATE_DIGITIZED));
  const offset = original ? tiff.ascii(exif.get(TAG_OFFSET_ORIGINAL)) : tiff.ascii(exif.get(TAG_OFFSET_DIGITIZED));
  let lat = degrees(tiff.rationals(gps.get(GPS_LAT), 3), tiff.ascii(gps.get(GPS_LAT_REF)), 'N', 'S', 90);
  let lon = degrees(tiff.rationals(gps.get(GPS_LON), 3), tiff.ascii(gps.get(GPS_LON_REF)), 'E', 'W', 180);
  // Some cameras write 0° 0° when they had no fix.
  if (lat === null || lon === null || (lat === 0 && lon === 0)) lat = lon = null;
  const time = tiff.rationals(gps.get(GPS_TIME), 3);
  return {
    dateTime,
    offset,
    lat,
    lon,
    gpsDate: tiff.ascii(gps.get(GPS_DATE)),
    gpsTime: time ? [time[0], time[1], time[2]] : null,
  };
}

/** The EXIF fields of a JPEG (its first bytes suffice, see EXIF_BYTES); null if there are none. */
export function readExif(bytes: Uint8Array): ExifFields | null {
  const length = bytes.length;
  if (length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let at = 2;
  while (at + 4 <= length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1];
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    // Start of the picture data or end of the file: no EXIF before it.
    if (marker === 0xda || marker === 0xd9) return null;
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      at += 2;
      continue;
    }
    const size = (bytes[at + 2] << 8) | bytes[at + 3];
    if (size < 2) return null;
    const start = at + 4;
    const end = at + 2 + size;
    if (end > length) return null;
    const isExif = marker === 0xe1 && end - start >= 14
      && bytes[start] === 0x45 && bytes[start + 1] === 0x78 && bytes[start + 2] === 0x69 && bytes[start + 3] === 0x66
      && bytes[start + 4] === 0 && bytes[start + 5] === 0;
    if (isExif) {
      const fields = readTiff(bytes, start + 6, end);
      if (fields) return fields;
    }
    at += 2 + size;
  }
  return null;
}

/** How the time of a photo is known. */
export type PhotoTimeSource =
  /** The camera wrote its time zone. */
  | 'offset'
  /** The zone follows from the GPS clock (UTC) in the photo. */
  | 'gps'
  /** No zone in the photo: read as German time (the tours of BergFuchs lie in that zone). */
  | 'zone'
  /** Common camera filename, with no EXIF time. */
  | 'filename';

export interface PhotoTime {
  /** ms since 1970, UTC. */
  time: number;
  source: PhotoTimeSource;
}

/** The time zone of the area BergFuchs covers (Germany, Austria, Switzerland, Liechtenstein, Slovenia, northern Italy: all CET/CEST). */
export const TOUR_ZONE = 'Europe/Berlin';

let zoneFormat: Intl.DateTimeFormat | null = null;

/** Minutes the zone is ahead of UTC at `utc`; null if the browser does not know the zone. */
export function zoneOffsetMinutes(utc: number, zone = TOUR_ZONE): number | null {
  try {
    if (!zoneFormat || zoneFormat.resolvedOptions().timeZone !== zone) {
      zoneFormat = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    }
    const parts = zoneFormat.formatToParts(new Date(utc));
    const value = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value);
    const local = Date.UTC(value('year'), value('month') - 1, value('day'), value('hour') % 24, value('minute'), value('second'));
    const minutes = Math.round((local - Math.floor(utc / 1_000) * 1_000) / 60_000);
    return Number.isFinite(minutes) ? minutes : null;
  } catch {
    return null;
  }
}

/** Midnight UTC, rejecting dates that Date.UTC would roll over to a different day. */
function utcDay(year: number, month: number, day: number): number | null {
  if (year < 2001 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const start = Date.UTC(year, month - 1, day);
  return new Date(start).getUTCDate() === day ? start : null;
}

/** The camera's local time as if it were UTC (ms); null if it is no time. */
export function cameraTime(text: string | null): number | null {
  const match = /^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(text ?? '');
  if (!match) return null;
  const [y, mo, d, h, mi, s] = match.slice(1).map(Number);
  const day = utcDay(y, mo, d);
  if (day === null || h > 23 || mi > 59 || s > 60) return null;
  return day + (h * 3_600 + mi * 60 + s) * 1_000;
}

/** Minutes of an offset like "+01:00" or "-0230"; null otherwise. */
function offsetMinutes(text: string | null): number | null {
  const match = /^([+-])(\d{2}):?(\d{2})$/.exec(text ?? '');
  if (!match) return null;
  const part = Number(match[3]);
  if (part > 59) return null;
  const minutes = Number(match[2]) * 60 + part;
  return minutes <= 14 * 60 ? (match[1] === '-' ? -minutes : minutes) : null;
}

/** The GPS clock (UTC) of the photo; null without one. */
function gpsClock(fields: ExifFields): number | null {
  const date = /^(\d{4})[:-](\d{2})[:-](\d{2})$/.exec(fields.gpsDate ?? '');
  if (!date || !fields.gpsTime) return null;
  const day = utcDay(Number(date[1]), Number(date[2]), Number(date[3]));
  const [h, m, s] = fields.gpsTime;
  if (day === null || h >= 24 || m >= 60 || s >= 61) return null;
  return day + Math.round((h * 3_600 + m * 60 + s) * 1_000);
}

/** The GPS clock may lag the shutter by this much (the last fix), and still tell the zone. */
const GPS_LAG = 10 * 60_000;

/** When a photo was taken, and how sure the zone is; null without any time in it. */
export function photoTime(fields: ExifFields, zone = TOUR_ZONE): PhotoTime | null {
  const local = cameraTime(fields.dateTime);
  const gps = gpsClock(fields);
  if (local === null) return gps === null ? null : { time: gps, source: 'gps' };
  const offset = offsetMinutes(fields.offset);
  if (offset !== null) return { time: local - offset * 60_000, source: 'offset' };
  if (gps !== null) {
    // The zone in quarter hours, if the GPS clock is close enough to tell it.
    const quarter = Math.round((local - gps) / 900_000) * 15;
    if (Math.abs(quarter) <= 14 * 60 && Math.abs(local - gps - quarter * 60_000) <= GPS_LAG) return { time: local - quarter * 60_000, source: 'gps' };
  }
  return localPhotoTime(local, zone, 'zone');
}

/** Some photo pickers preserve the name even if they hand over a copy without EXIF. */
export function photoTimeFromFilename(name: string, zone = TOUR_ZONE): PhotoTime | null {
  const match = /^(?:IMG_)?(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})(?: \(\d+\))?\.jpe?g$/i.exec(name);
  if (!match) return null;
  const [, y, mo, d, h, m, s] = match;
  const local = cameraTime(`${y}:${mo}:${d} ${h}:${m}:${s}`);
  if (local === null) return null;
  return localPhotoTime(local, zone, 'filename');
}

/** German time: the offset of the zone at that moment (summer time included). */
function localPhotoTime(local: number, zone: string, source: 'zone' | 'filename'): PhotoTime {
  const guess = zoneOffsetMinutes(local, zone);
  if (guess === null) {
    // A browser without time zone data: the zone of this device.
    const t = new Date(local);
    return { time: new Date(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate(), t.getUTCHours(), t.getUTCMinutes(), t.getUTCSeconds()).getTime(), source };
  }
  const exact = zoneOffsetMinutes(local - guess * 60_000, zone) ?? guess;
  return { time: local - exact * 60_000, source };
}
