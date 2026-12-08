import { describe, expect, it } from 'vitest';
import { cameraTime, photoTime, photoTimeFromFilename, readExif, zoneOffsetMinutes, type ExifFields } from './exif';

it('estimates local capture time from a camera filename, including a duplicate suffix', () => {
  expect(photoTimeFromFilename('20260510_093508 (1).jpg')).toEqual({ time: Date.parse('2026-05-10T07:35:08Z'), source: 'filename' });
  expect(photoTimeFromFilename('IMG_20261208_190315.JPEG')).toEqual({ time: Date.parse('2026-12-08T18:03:15Z'), source: 'filename' });
  expect(photoTimeFromFilename('20260230_093508.jpg')).toBeNull();
  expect(photoTimeFromFilename('image4.jpeg')).toBeNull();
});

type Value = { type: 2; text: string } | { type: 4; value: number } | { type: 5; values: [number, number][] };

/**
 * A JPEG start with an EXIF block, written the way cameras do: TIFF header, main directory with
 * pointers to the EXIF and GPS directories, values that do not fit into an entry behind them.
 */
function jpegWithExif(exif: Record<number, Value>, gps: Record<number, Value>, little = true, before: number[] = []): Uint8Array {
  const out: number[] = [];
  const u16 = (n: number) => (little ? [n & 0xff, n >> 8] : [n >> 8, n & 0xff]);
  const u32 = (n: number) => (little ? [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, n >>> 24] : [n >>> 24, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff]);
  const size = (v: Value) => (v.type === 2 ? v.text.length + 1 : v.type === 4 ? 4 : v.values.length * 8);
  const bytesOf = (v: Value) => (v.type === 2 ? [...v.text].map((c) => c.charCodeAt(0)).concat(0) : v.type === 4 ? u32(v.value) : v.values.flatMap(([a, b]) => [...u32(a), ...u32(b)]));
  // Layout: header (8), main directory, EXIF directory, GPS directory, then the long values.
  const dirSize = (n: number) => 2 + n * 12 + 4;
  const exifTags = Object.keys(exif).map(Number);
  const gpsTags = Object.keys(gps).map(Number);
  const mainAt = 8;
  const exifAt = mainAt + dirSize(2);
  const gpsAt = exifAt + dirSize(exifTags.length);
  let dataAt = gpsAt + dirSize(gpsTags.length);
  const data: number[] = [];
  const directory = (entries: [number, Value][]) => {
    const bytes = [...u16(entries.length)];
    for (const [tag, value] of entries.sort((a, b) => a[0] - b[0])) {
      const count = value.type === 2 ? value.text.length + 1 : value.type === 4 ? 1 : value.values.length;
      bytes.push(...u16(tag), ...u16(value.type), ...u32(count));
      const raw = bytesOf(value);
      if (size(value) <= 4) bytes.push(...raw, ...new Array(4 - raw.length).fill(0));
      else {
        bytes.push(...u32(dataAt));
        data.push(...raw);
        dataAt += raw.length;
      }
    }
    return [...bytes, ...u32(0)];
  };
  const tiff = [
    ...(little ? [0x49, 0x49] : [0x4d, 0x4d]), ...u16(42), ...u32(mainAt),
    ...directory([[0x8769, { type: 4, value: exifAt }], [0x8825, { type: 4, value: gpsAt }]]),
    ...directory(Object.entries(exif).map(([k, v]) => [Number(k), v])),
    ...directory(Object.entries(gps).map(([k, v]) => [Number(k), v])),
  ];
  tiff.push(...data);
  const app1 = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  out.push(0xff, 0xd8, ...before, 0xff, 0xe1, (app1.length + 2) >> 8, (app1.length + 2) & 0xff, ...app1, 0xff, 0xda, 0, 2);
  return Uint8Array.from(out);
}

const ascii = (text: string): Value => ({ type: 2, text });
const dms = (d: number, m: number, s: number): Value => ({ type: 5, values: [[d, 1], [m, 1], [Math.round(s * 100), 100]] });

const PHONE = {
  exif: { 0x9003: ascii('2026:01:17 10:15:07'), 0x9011: ascii('+01:00') },
  // 47.421111 N, 10.985278 E (Zugspitze), GPS clock 09:15:05 UTC.
  gps: {
    0x0001: ascii('N'), 0x0002: dms(47, 25, 16), 0x0003: ascii('E'), 0x0004: dms(10, 59, 7),
    0x0007: { type: 5, values: [[9, 1], [15, 1], [5, 1]] } as Value, 0x001d: ascii('2026:01:17'),
  },
};

describe('EXIF reader', () => {
  it('reads time, zone and position of a phone photo, in both byte orders', () => {
    for (const little of [true, false]) {
      const fields = readExif(jpegWithExif(PHONE.exif, PHONE.gps, little))!;
      expect(fields.dateTime).toBe('2026:01:17 10:15:07');
      expect(fields.offset).toBe('+01:00');
      expect(fields.lat).toBeCloseTo(47.421111, 5);
      expect(fields.lon).toBeCloseTo(10.985278, 5);
      expect(fields.gpsDate).toBe('2026:01:17');
      expect(fields.gpsTime).toEqual([9, 15, 5]);
    }
  });

  it('finds the block behind other segments and reads south and west', () => {
    const jfif = [0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0];
    const fields = readExif(jpegWithExif({}, { 0x0001: ascii('S'), 0x0002: dms(33, 51, 0), 0x0003: ascii('W'), 0x0004: dms(70, 30, 0) }, true, jfif))!;
    expect(fields.lat).toBeCloseTo(-33.85, 5);
    expect(fields.lon).toBeCloseTo(-70.5, 5);
    expect(fields.dateTime).toBeNull();
  });

  it('takes no position from a camera without a fix', () => {
    const zero = { 0x0001: ascii('N'), 0x0002: dms(0, 0, 0), 0x0003: ascii('E'), 0x0004: dms(0, 0, 0) };
    expect(readExif(jpegWithExif({}, zero))!.lat).toBeNull();
    const empty = { 0x0001: ascii('N'), 0x0002: { type: 5, values: [[0, 0], [0, 0], [0, 0]] } as Value };
    expect(readExif(jpegWithExif({}, empty))!.lat).toBeNull();
  });

  it('rejects a position with an invalid direction', () => {
    const fields = readExif(jpegWithExif(PHONE.exif, { ...PHONE.gps, 0x0001: ascii('E') }))!;
    expect(fields.lat).toBeNull();
    expect(fields.lon).toBeNull();
  });

  it('returns null for other files and never reads past the bytes', () => {
    expect(readExif(Uint8Array.from([0x89, 0x50, 0x4e, 0x47]))).toBeNull();
    expect(readExif(Uint8Array.from([0xff, 0xd8, 0xff, 0xda, 0, 2]))).toBeNull();
    const whole = jpegWithExif(PHONE.exif, PHONE.gps);
    // Cut anywhere: no exception, at most fewer fields.
    for (let cut = 0; cut < whole.length; cut += 7) expect(() => readExif(whole.slice(0, cut))).not.toThrow();
    // Offsets pointing anywhere: no exception.
    const broken = whole.slice();
    for (let i = 30; i < 60; i += 1) broken[i] = 0xff;
    expect(() => readExif(broken)).not.toThrow();
  });
});

describe('time of a photo', () => {
  const fields = (patch: Partial<ExifFields>): ExifFields => ({ dateTime: null, offset: null, lat: null, lon: null, gpsDate: null, gpsTime: null, ...patch });

  it('uses the zone the camera wrote', () => {
    expect(photoTime(fields({ dateTime: '2026:01:17 10:15:07', offset: '+01:00' }))).toEqual({ time: Date.UTC(2026, 0, 17, 9, 15, 7), source: 'offset' });
    expect(photoTime(fields({ dateTime: '2026:07:05 10:15:07', offset: '+02:00' }))!.time).toBe(Date.UTC(2026, 6, 5, 8, 15, 7));
  });

  it('takes the zone from the GPS clock, even if that lags a few minutes', () => {
    const t = photoTime(fields({ dateTime: '2026:01:17 10:15:07', gpsDate: '2026:01:17', gpsTime: [9, 11, 40] }));
    expect(t).toEqual({ time: Date.UTC(2026, 0, 17, 9, 15, 7), source: 'gps' });
  });

  it('reads a time without zone as German time, summer time included', () => {
    expect(photoTime(fields({ dateTime: '2026:01:17 10:15:07' }))).toEqual({ time: Date.UTC(2026, 0, 17, 9, 15, 7), source: 'zone' });
    expect(photoTime(fields({ dateTime: '2026:07:05 10:15:07' }))!.time).toBe(Date.UTC(2026, 6, 5, 8, 15, 7));
    expect(zoneOffsetMinutes(Date.UTC(2026, 6, 5, 12))).toBe(120);
    expect(zoneOffsetMinutes(Date.UTC(2026, 11, 5, 12))).toBe(60);
  });

  it('has no time for empty or invalid fields', () => {
    expect(photoTime(fields({}))).toBeNull();
    expect(cameraTime('0000:00:00 00:00:00')).toBeNull();
    expect(cameraTime('    :  :     :  :  ')).toBeNull();
    expect(cameraTime('2026:02:29 10:15:07')).toBeNull();
    expect(photoTime(fields({ gpsDate: '2026:04:31', gpsTime: [9, 0, 0] }))).toBeNull();
    expect(photoTime(fields({ gpsDate: '2026:01:17', gpsTime: [9, 0, 0] }))).toEqual({ time: Date.UTC(2026, 0, 17, 9), source: 'gps' });
  });
});
