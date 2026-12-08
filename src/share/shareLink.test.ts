import jsQR from 'jsqr';
import { describe, expect, it } from 'vitest';
import { APP_MARKUP } from '../app/markup';
import { haversineDistance } from '../geo/distance';
import { gpxFileName, parseGpx, writeGpx } from '../tour/gpx';
import { prepareTrack, TourGeometry, type TourPoint } from '../tour/tour';
import { qrMatrix, qrPixels } from './qr';
import {
  appBase, decodeTourBytes, encodeTourBytes, fromBase32, hasShared, LINK_BYTES, linkPrefix, MAX_SHARE_TOLERANCE, QR_MAX_VERSION, qrBytes,
  readShared, targetCode, toBase32, tourCode, type SharedTarget,
} from './shareLink';

it('preserves interrupted tracks when sending them by link or QR code', () => {
  const points: TourPoint[] = [
    { lat: 47.49, lon: 11.10, ele: null },
    { lat: 47.49, lon: 11.11, ele: null },
    { lat: 47.50, lon: 11.18, ele: null, breakBefore: true },
    { lat: 47.50, lon: 11.19, ele: null },
  ];
  const code = tourCode({ name: 'Fahrt mit Pause', points }, LINK_BYTES)!;
  expect(decodeTourBytes(fromBase32(code.code)!)?.points).toEqual(points);
});

const M_PER_LAT = 111_320;
const COS = Math.cos((47.5 * Math.PI) / 180);

/**
 * A recorded hike as BergFuchs stores it: a winding path near Garmisch, recorded every 4 m with a few
 * metres of GPS noise, then simplified like any imported tour.
 */
function hike(km: number, seed = 7): TourPoint[] {
  let s = seed;
  const random = () => {
    s = (s * 16_807) % 2_147_483_647;
    return s / 2_147_483_647;
  };
  const points: TourPoint[] = [];
  let x = 0;
  let y = 0;
  let direction = 0;
  let curve = 0;
  let ele = 800;
  for (let i = 0; i < (km * 1_000) / 4; i += 1) {
    curve = (curve + (random() - 0.5) * 0.02) * 0.97;
    direction += curve;
    x += Math.sin(direction) * 4;
    y += Math.cos(direction) * 4;
    ele += Math.sin(i / 300) * 0.6;
    points.push({ lat: 47.5 + (y + (random() - 0.5) * 3) / M_PER_LAT, lon: 11 + (x + (random() - 0.5) * 3) / (M_PER_LAT * COS), ele: ele + (random() - 0.5) * 2 });
  }
  return prepareTrack(points);
}

/** Largest distance (m) from any point of `track` to the line through `line` (flat, fine for a tour). */
function farthest(track: readonly TourPoint[], line: readonly TourPoint[]): number {
  const xy = (p: TourPoint) => [(p.lon - 11) * M_PER_LAT * COS, (p.lat - 47.5) * M_PER_LAT];
  const segments = line.slice(1).map((p, i) => [xy(line[i]), xy(p)]);
  let worst = 0;
  for (const point of track) {
    const [px, py] = xy(point);
    let best = Infinity;
    for (const [[ax, ay], [bx, by]] of segments) {
      const dx = bx - ax;
      const dy = by - ay;
      const t = dx || dy ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))) : 0;
      best = Math.min(best, Math.hypot(px - ax - t * dx, py - ay - t * dy));
    }
    worst = Math.max(worst, best);
  }
  return worst;
}

const BASE = 'https://bergfuchs.example/';
const QR_BYTES = qrBytes(linkPrefix(BASE, 'tour'));

describe('tours and targets in a link', () => {
  it('writes bytes as digits and capitals only, and reads them back', () => {
    for (let length = 0; length < 24; length += 1) {
      const bytes = Array.from({ length }, (_, i) => (i * 97 + length * 31) % 256);
      const text = toBase32(bytes);
      expect(text).toMatch(/^[0-9A-V]*$/);
      expect([...fromBase32(text)!]).toEqual(bytes);
      expect([...fromBase32(text.toLowerCase())!]).toEqual(bytes);
    }
    expect(fromBase32('AB#C')).toBeNull();
    expect(fromBase32('WXYZ')).toBeNull();
  });

  it('keeps a tour to a metre or two, its heights to the metre and its name exactly', () => {
    const points: TourPoint[] = [
      { lat: 47.492046, lon: 11.100524, ele: 708.2 },
      { lat: 47.493, lon: 11.103, ele: 720.5 },
      { lat: 47.5124, lon: 11.1453, ele: 1_780 },
    ];
    const back = decodeTourBytes(Uint8Array.from(encodeTourBytes('Wank & Eckbauer – Runde über den Grat', points)))!;
    expect(back.name).toBe('Wank & Eckbauer – Runde über den Grat');
    back.points.forEach((point, i) => {
      expect(haversineDistance(point, points[i])).toBeLessThan(1.5);
      expect(Math.abs(point.ele! - points[i].ele!)).toBeLessThanOrEqual(0.5);
    });
    const flat = decodeTourBytes(Uint8Array.from(encodeTourBytes('Ohne Höhen', points.map((p) => ({ ...p, ele: null })))))!;
    expect(flat.points.every((p) => p.ele === null)).toBe(true);
  });

  it('fits a 15 km hike into a QR code, a few metres exact, and finer into a link', () => {
    const track = hike(15);
    const qr = tourCode({ name: 'Runde', points: track }, QR_BYTES)!;
    expect(qr.bytes).toBeLessThanOrEqual(QR_BYTES);
    expect(qr.tolerance).toBeLessThanOrEqual(11);
    expect(qr.points).toBeGreaterThan(100);
    const link = tourCode({ name: 'Runde', points: track }, LINK_BYTES)!;
    expect(link.tolerance).toBeLessThan(qr.tolerance);
    // What arrives follows the recorded track within the tolerance, plus a metre or two of rounding.
    for (const code of [qr, link]) {
      const shared = readShared(`${linkPrefix(BASE, 'tour')}${code.code}`);
      if (shared?.kind !== 'tour') throw new Error('no tour');
      expect(shared.tour.points).toHaveLength(code.points);
      expect(farthest(track, shared.tour.points)).toBeLessThan(code.tolerance + 2.5);
      const sent = new TourGeometry(track);
      const received = new TourGeometry(shared.tour.points);
      expect(Math.abs(received.length - sent.length) / sent.length).toBeLessThan(0.03);
      expect(Math.abs(received.ascent - sent.ascent)).toBeLessThan(sent.ascent * 0.1 + 10);
    }
  });

  it('gives up on a tour too long for the budget, which then goes as a file', () => {
    const long = hike(120, 3);
    expect(tourCode({ name: 'Woche', points: long }, QR_BYTES)).toBeNull();
    const link = tourCode({ name: 'Woche', points: long }, LINK_BYTES);
    expect(link === null || link.tolerance <= MAX_SHARE_TOLERANCE).toBe(true);
  });

  it('reads a link from a message, a scanned code or a pasted text, and nothing else', () => {
    const code = tourCode({ name: 'Runde', points: hike(5) }, QR_BYTES)!.code;
    const link = `${linkPrefix(BASE, 'tour')}${code}`;
    expect(link.startsWith('https://bergfuchs.example/#tour=')).toBe(true);
    expect(readShared(link)?.kind).toBe('tour');
    expect(readShared(`Schau mal: ${link.toLowerCase()} – bis Samstag!`)?.kind).toBe('tour');
    expect(readShared(`  ${link}\n`)?.kind).toBe('tour');
    // Cut off (a messenger that shortened it), altered, or not from BergFuchs.
    expect(readShared(link.slice(0, -7))).toBeNull();
    expect(readShared(`${link}00`)).toBeNull();
    expect(readShared(`${linkPrefix(BASE, 'targets')}${code}`)).toBeNull();
    expect(readShared('https://example.com/#t=VFQxOnsidiI6MX0')).toBeNull();
    expect(readShared('BergFuchs')).toBeNull();
    expect(hasShared('#tour=ABC')).toBe(true);
    expect(hasShared('#ziele=ABC')).toBe(true);
    expect(hasShared('#about')).toBe(false);
  });

  it('carries own targets with names, heights and relief', () => {
    const targets: SharedTarget[] = [
      { name: 'Auf dem Pollen', lat: 47.512345, lon: 11.145678, ele: 1_204, relief: 180 },
      { name: 'Hütte am Grat', lat: 47.498765, lon: 11.0912, ele: 1_655, relief: 320 },
    ];
    const coded = targetCode(targets, QR_BYTES)!;
    const shared = readShared(`${linkPrefix(BASE, 'targets')}${coded.code}`);
    if (shared?.kind !== 'targets') throw new Error('no targets');
    expect(shared.targets.map((t) => t.name)).toEqual(['Auf dem Pollen', 'Hütte am Grat']);
    shared.targets.forEach((target, i) => {
      expect(haversineDistance(target, targets[i])).toBeLessThan(1);
      expect(target.ele).toBe(targets[i].ele);
      expect(target.relief).toBe(targets[i].relief);
    });
    const many = Array.from({ length: 80 }, (_, i) => ({ ...targets[0], name: `Ziel Nummer ${i} mit langem Namen`, lat: 47 + i * 0.01 }));
    expect(targetCode(many, QR_BYTES)).toBeNull();
    expect(targetCode(many, LINK_BYTES)).not.toBeNull();
  });

  it('puts the link into a QR code that a reader gets back unchanged', async () => {
    const code = tourCode({ name: 'Wank & Eckbauer', points: hike(15) }, QR_BYTES)!;
    const prefix = linkPrefix(BASE, 'tour');
    const matrix = await qrMatrix(prefix, code.code);
    // Dense, but not denser than a phone reads from a screen.
    expect(matrix.version).toBeLessThanOrEqual(QR_MAX_VERSION);
    const { data, width, height } = qrPixels(matrix, 3);
    const read = jsQR(data, width, height);
    expect(read?.data).toBe(`${prefix}${code.code}`);
    const shared = readShared(read!.data);
    expect(shared?.kind === 'tour' && shared.tour.name).toBe('Wank & Eckbauer');
  });

  it('fills a QR code up to version 20 behind a short or a long address, and not one byte more', async () => {
    const track = hike(40, 5);
    for (const base of ['http://localhost:4173/', 'https://bergfuchs.vercel.app/', 'https://bergfuchs-git-ccr-db96b805-483cqx-gunter-strucks-projects.vercel.app/']) {
      const prefix = linkPrefix(base, 'tour');
      const budget = qrBytes(prefix);
      expect(budget).toBeGreaterThan(650);
      const full = toBase32(Array.from({ length: budget }, (_, i) => (i * 37) % 256));
      expect((await qrMatrix(prefix, full)).version).toBe(QR_MAX_VERSION);
      const over = toBase32(Array.from({ length: budget + 1 }, (_, i) => (i * 37) % 256));
      expect((await qrMatrix(prefix, over)).version).toBe(QR_MAX_VERSION + 1);
      const code = tourCode({ name: 'Lange Runde', points: track }, budget);
      if (code) expect((await qrMatrix(prefix, code.code)).version).toBeLessThanOrEqual(QR_MAX_VERSION);
    }
    expect(qrBytes(linkPrefix('http://localhost:4173/', 'tour'))).toBeGreaterThan(qrBytes(linkPrefix('https://bergfuchs-git-ccr-db96b805-483cqx-gunter-strucks-projects.vercel.app/', 'tour')));
  });

  it('knows the address of the app, wherever it was opened', () => {
    expect(appBase('https://bergfuchs.example/?debug=1#tour=AB')).toBe('https://bergfuchs.example/');
    expect(appBase('http://localhost:4173/index.html')).toBe('http://localhost:4173/');
  });
});

describe('a tour as a file', () => {
  it('writes GPX that BergFuchs and others read back', () => {
    const points: TourPoint[] = [{ lat: 47.492046, lon: 11.100524, ele: 708.2 }, { lat: 47.5, lon: 11.11, ele: 912 }];
    const parsed = parseGpx(writeGpx('Wank & <Eckbauer> "Runde"', points));
    expect(parsed.name).toBe('Wank & <Eckbauer> "Runde"');
    expect(parsed.points).toEqual(points);
    expect(parseGpx(writeGpx('Ohne', points.map((p) => ({ ...p, ele: null })))).points.every((p) => p.ele === null)).toBe(true);
  });

  it('names the file after the tour', () => {
    expect(gpxFileName('Wank & Eckbauer – Runde')).toBe('Wank-Eckbauer-Runde.gpx');
    expect(gpxFileName('Zugspitze über Höllental')).toBe('Zugspitze-ueber-Hoellental.gpx');
    expect(gpxFileName('🦊')).toBe('tour.gpx');
  });
});

describe('where passing on is offered', () => {
  it('has the buttons in the tour sheet, on the start page and in the search, and one window for all', () => {
    for (const id of ['tour-share', 'tour-scan', 'landing-tour-share', 'landing-tour-scan', 'own-export', 'own-import', 'transfer', 'transfer-qr', 'transfer-video', 'transfer-paste-input', 'transfer-accept']) {
      expect(APP_MARKUP).toContain(`id="${id}"`);
    }
    expect(APP_MARKUP.match(/<dialog class="transfer"/g)).toHaveLength(1);
    expect(APP_MARKUP).not.toContain('Exportieren');
  });
});
