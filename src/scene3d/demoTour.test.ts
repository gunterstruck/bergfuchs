import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BALDENEY_DEMO } from '../flight/baldeneyDemo';
import { parseGpx } from '../tour/gpx';

const root = new URL('../../', import.meta.url);
const flightWorld = readFileSync(new URL('src/scene3d/flightWorld.ts', root), 'utf8');
const url = /DEMO_TOUR_URL = '([^']+)'/.exec(flightWorld)?.[1] ?? '';
const file = new URL(`public${url}`, root);

function metres(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

describe('example tour of the tour flight', () => {
  it('is the line computed from OpenStreetMap, with its licence', () => {
    expect(url).toBe('/data/demo/partnachklamm-osm.gpx');
    expect(existsSync(file)).toBe(true);
    const text = readFileSync(file, 'utf8');
    expect(text).toContain('scripts/build_demo_tour.py');
    expect(text).toContain('ODbL');
    // Name and line only: no times, no metadata, no author, no waypoints.
    for (const tag of ['<time', '<metadata', '<author', '<wpt', '<link', '<desc']) expect(text).not.toContain(tag);
  });

  it('is a round of about six and a half kilometres near Garmisch', () => {
    const tour = parseGpx(readFileSync(file, 'utf8'));
    expect(tour.name).toBe('Partnachklamm und Graseck');
    const points = tour.points;
    expect(points.length).toBeGreaterThan(300);
    let length = 0;
    for (let i = 1; i < points.length; i += 1) length += metres(points[i - 1], points[i]);
    expect(length).toBeGreaterThan(6_000);
    expect(length).toBeLessThan(7_000);
    expect(metres(points[0], points[points.length - 1])).toBeLessThan(1);
    for (const point of points) {
      expect(point.lat).toBeGreaterThan(47.455);
      expect(point.lat).toBeLessThan(47.487);
      expect(point.lon).toBeGreaterThan(11.104);
      expect(point.lon).toBeLessThan(11.134);
    }
  });
});

it('ships the three AI illustrations with their source markers and demo disclosures', () => {
  expect(BALDENEY_DEMO.photos).toHaveLength(3);
  expect(BALDENEY_DEMO.credit).toContain('KI-generiert');
  expect(BALDENEY_DEMO.creditText).toContain('KI-generiert');
  for (const { url } of BALDENEY_DEMO.photos) {
    const jpeg = readFileSync(new URL(`public${url}`, root));
    expect(jpeg.readUInt16BE(0)).toBe(0xffd8);
    expect(jpeg.includes('trainedAlgorithmicMedia')).toBe(true);
  }
});
