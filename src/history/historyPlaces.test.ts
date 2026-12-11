import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseGpx } from '../tour/gpx';
import {
  creditText, dividerX, fillScale, OPEN_LICENCES, toImage, trackCentre, trackPath, usableImage,
  type HistoryImage, type HistoryIndex, type HistoryPlace,
} from './historyPlaces';

// A made-up place near the Zugspitze, 4 × 2 km.
const place: Pick<HistoryPlace, 'bbox' | 'size'> = { bbox: { south: 47.4, west: 10.9, north: 47.42, east: 10.96 }, size: [3000, 2000] };

const image = (patch: Partial<HistoryImage> = {}): HistoryImage => ({
  year: 1955,
  file: '/data/history/test/1955.webp',
  service: 'https://example.invalid/wms',
  layer: 'test_1955',
  licence: { id: 'dl-de/by-2-0', name: 'Datenlizenz Deutschland – Namensnennung – Version 2.0', url: 'https://www.govdata.de/dl-de/by-2-0' },
  attribution: 'Landesamt, Fotograf, Archiv',
  dataset: 'https://example.invalid/dataset',
  changes: 'Ausschnitt, verkleinert',
  serviceText: 'Es gilt die DL-DE BY 2.0.',
  checked: '2026-12-11',
  ...patch,
});

/** Width and height of a lossy, lossless or extended WebP. */
function webpSize(bytes: Buffer): [number, number] {
  expect(bytes.toString('ascii', 0, 4)).toBe('RIFF');
  expect(bytes.toString('ascii', 8, 12)).toBe('WEBP');
  const chunk = bytes.toString('ascii', 12, 16);
  if (chunk === 'VP8 ') return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
  if (chunk === 'VP8L') {
    const bits = bytes.readUInt32LE(21);
    return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1];
  }
  expect(chunk).toBe('VP8X');
  return [bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1];
}

describe('damals und heute: projection', () => {
  it('maps the corners and the middle of the box onto the image', () => {
    expect(toImage(47.42, 10.9, place)).toEqual({ x: 0, y: 0 });
    expect(toImage(47.4, 10.96, place)).toEqual({ x: 3000, y: 2000 });
    const middle = toImage(47.41, 10.93, place);
    expect(middle.x).toBeCloseTo(1500, 6);
    expect(middle.y).toBeCloseTo(1000, 6);
  });

  it('draws a line with a new segment where the track breaks, and finds its middle', () => {
    const points = [{ lat: 47.42, lon: 10.9 }, { lat: 47.41, lon: 10.93 }, { lat: 47.405, lon: 10.95, breakBefore: true }, { lat: 47.4, lon: 10.96 }];
    expect(trackPath(points, place)).toBe('M0.0 0.0L1500.0 1000.0M2500.0 1500.0L3000.0 2000.0');
    expect(trackCentre(points, place)).toEqual({ x: 1500, y: 1000 });
    expect(trackCentre([], place)).toEqual({ x: 1500, y: 1000 });
  });

  it('fills the view and keeps the divider on the image', () => {
    // A tall phone view: the height decides, the image is wider than the view.
    expect(fillScale(390, 600, [3000, 2000])).toBeCloseTo(0.3, 6);
    expect(fillScale(390, 600, [3000, 2000], 2)).toBeCloseTo(0.6, 6);
    expect(fillScale(1200, 400, [3000, 2000])).toBeCloseTo(0.4, 6);
    expect(dividerX(0.5, 300, 390, 900)).toBe(495);
    expect(dividerX(1.4, 0, 390, 900)).toBe(390);
    expect(dividerX(1, 700, 390, 900)).toBe(900);
    expect(dividerX(-1, 0, 390, 900)).toBe(0);
  });
});

describe('damals und heute: licences', () => {
  it('names provider, licence, data set and changes where the licence asks for them', () => {
    expect(creditText(image())).toBe('Luftbild 1955: Landesamt, Fotograf, Archiv · dl-de/by-2-0 · Datensatz https://example.invalid/dataset · Daten geändert (Ausschnitt, verkleinert)');
    const zero = image({ year: 2024, licence: { id: 'dl-de/zero-2-0', name: 'Zero', url: 'https://www.govdata.de/dl-de/zero-2-0' }, attribution: 'Landesamt' });
    expect(creditText(zero)).toBe('Luftbild 2024: Landesamt · dl-de/zero-2-0');
  });

  it('shows only images with a known open licence, a source note, a check date and a file', () => {
    expect(usableImage(image())).toBe(true);
    expect(usableImage(image({ licence: { id: 'alle-rechte-vorbehalten', name: '', url: '' } }))).toBe(false);
    expect(usableImage(image({ checked: '' }))).toBe(false);
    expect(usableImage(image({ attribution: '' }))).toBe(false);
    expect(usableImage(image({ changes: '' }))).toBe(false);
    expect(usableImage(image({ serviceText: '' }))).toBe(false);
    expect(usableImage(image({ licence: { id: 'dl-de/zero-2-0', name: '', url: '' }, attribution: '', changes: '' }))).toBe(true);
  });
});

describe('damals und heute: served data', () => {
  const index = JSON.parse(readFileSync('public/data/history/places.json', 'utf8')) as HistoryIndex;

  it('documents every image fully and serves it in the stated size', () => {
    expect(index.version).toBe(1);
    expect(index.places.length).toBeGreaterThan(0);
    for (const entry of index.places) {
      const { south, west, north, east } = entry.bbox;
      expect(north).toBeGreaterThan(south);
      expect(east).toBeGreaterThan(west);
      expect(entry.images.length).toBeGreaterThanOrEqual(2);
      expect(entry.images.map((i) => i.year)).toEqual([...entry.images.map((i) => i.year)].sort((a, b) => a - b));
      for (const shot of entry.images) {
        expect(usableImage(shot), `${entry.id} ${shot.year}`).toBe(true);
        expect(Object.keys(OPEN_LICENCES)).toContain(shot.licence.id);
        expect(shot.licence.url).toMatch(/^https:\/\//);
        expect(shot.dataset).toMatch(/^https:\/\//);
        expect(shot.service).toMatch(/^https:\/\//);
        // The licence sentence names the licence it stands for.
        expect(shot.serviceText).toContain(shot.licence.url);
        expect(webpSize(readFileSync(`public${shot.file}`)), shot.file).toEqual(entry.size);
      }
      if (entry.tour) {
        expect(existsSync(`public${entry.tour}`)).toBe(true);
        expect(entry.tourCredit).toBeTruthy();
      }
    }
  });

  it('puts the Baldeneysee tour inside its images, 1952 under DL-DE BY 2.0 with the archive named', () => {
    const lake = index.places.find((entry) => entry.id === 'baldeneysee')!;
    const [old, today] = lake.images;
    expect([old.year, today.year]).toEqual([1952, 2024]);
    expect(old.licence.id).toBe('dl-de/by-2-0');
    expect(old.attribution).toBe('Geobasis NRW, Hansa Luftbild AG, Landesarchiv NRW, Bestand RW 0230');
    expect(today.licence.id).toBe('dl-de/zero-2-0');
    const points = parseGpx(readFileSync(`public${lake.tour}`, 'utf8')).points;
    for (const point of points) {
      const { x, y } = toImage(point.lat, point.lon, lake);
      expect(x).toBeGreaterThan(50);
      expect(y).toBeGreaterThan(50);
      expect(x).toBeLessThan(lake.size[0] - 50);
      expect(y).toBeLessThan(lake.size[1] - 50);
    }
  });
});
