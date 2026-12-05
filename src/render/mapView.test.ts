import { describe, expect, it } from 'vitest';
import { fromLocal } from '../terrain/reliefMap';
import type { Place } from '../types';
import { coverRadius, drawMap, hitAt, mapOrigin, mapPoint, niceStep, placeCandidates, placeScore, ringLabel, scaleBar, type MapFrame, type MapPoi } from './mapView';

const center = { lat: 51.39, lon: 7.03 };

function frame(heading: number): MapFrame {
  const origin = mapOrigin(400, 800);
  return { width: 400, height: 800, originX: origin.x, originY: origin.y, heading, mpp: 10, center, top: 80, bottom: 740 };
}

describe('map in viewing direction', () => {
  it('puts what lies ahead above the user and what lies right to the right', () => {
    const f = frame(90); // looking east
    const ahead = fromLocal(center, 1_000, 0);
    const right = fromLocal(center, 0, -1_000); // south is on the right when looking east
    expect(mapPoint(f, ahead.lat, ahead.lon).x).toBeCloseTo(f.originX, 6);
    expect(mapPoint(f, ahead.lat, ahead.lon).y).toBeCloseTo(f.originY - 100, 6);
    expect(mapPoint(f, right.lat, right.lon).x).toBeCloseTo(f.originX + 100, 6);
    expect(mapPoint(f, right.lat, right.lon).y).toBeCloseTo(f.originY, 6);
  });

  it('places the user below the middle in portrait', () => {
    expect(mapOrigin(400, 800)).toEqual({ x: 200, y: 496 });
    expect(mapOrigin(800, 400).y).toBeCloseTo(232, 6);
  });

  it('covers the farthest screen corner', () => {
    const f = frame(0);
    expect(coverRadius(f)).toBeCloseTo(Math.hypot(200, 496) * 10, 6);
  });

  it('picks round ring steps', () => {
    expect([0.7, 1, 1.9, 2, 4.9, 5, 9.9, 13, 2_400, 7_000].map(niceStep)).toEqual([0.5, 1, 1, 2, 2, 5, 5, 10, 2_000, 5_000]);
  });

  it('labels rings with round distances', () => {
    expect([500, 1_000, 2_000, 20_000].map(ringLabel)).toEqual(['500 m', '1 km', '2 km', '20 km']);
  });

  it('finds the topmost tappable area', () => {
    const hits = [{ id: 'marker', x0: 0, y0: 0, x1: 20, y1: 20 }, { id: 'label', x0: 10, y0: 10, x1: 60, y1: 30 }];
    expect(hitAt(hits, 15, 15)).toBe('label');
    expect(hitAt(hits, 5, 5)).toBe('marker');
    expect(hitAt(hits, 100, 100)).toBeNull();
  });
});

function place(name: string, kind: Place['kind'], east: number, north: number, pop?: number): Place {
  return { id: `wd:${name}`, name, kind, pop, ...fromLocal(center, east, north) };
}

/** A canvas context that records the text it draws; text is 7 px per character wide. */
function recordingContext(): { ctx: CanvasRenderingContext2D; texts: { text: string; x: number; y: number; font: string }[] } {
  const texts: { text: string; x: number; y: number; font: string }[] = [];
  const target: Record<string, unknown> = {
    font: '',
    measureText: (text: string) => ({ width: text.length * 7 }),
    fillText(this: { font: string }, text: string, x: number, y: number) { texts.push({ text, x, y, font: this.font }); },
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
  };
  const ctx = new Proxy(target, {
    get: (object, key: string) => (key in object ? object[key] : () => undefined),
    set: (object, key: string, value) => { object[key] = value; return true; },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, texts };
}

describe('place names', () => {
  const places = [
    place('Weiler', 'hamlet', 0, 300),
    place('Dorf', 'village', 600, 1_200),
    place('Kleinstadt', 'town', -800, 2_000, 12_000),
    place('Großstadt', 'city', 500, 1_800, 500_000),
    place('Hinter mir', 'village', 0, -9_000),
  ];

  it('names villages and hamlets only when zoomed in, cities always', () => {
    const near = placeCandidates({ ...frame(0), mpp: 5 }, places).map((c) => c.place.name);
    expect(near).toEqual(['Großstadt', 'Kleinstadt', 'Dorf', 'Weiler']);
    const far = placeCandidates({ ...frame(0), mpp: 60 }, places).map((c) => c.place.name);
    expect(far).toEqual(['Großstadt', 'Kleinstadt']);
    expect(placeCandidates({ ...frame(0), mpp: 300 }, places).map((c) => c.place.name)).toEqual(['Großstadt']);
  });

  it('leaves out places off the screen', () => {
    // 9 km behind the user is below the screen at 5 m per pixel.
    expect(placeCandidates({ ...frame(0), mpp: 5 }, places).some((c) => c.place.name === 'Hinter mir')).toBe(false);
    expect(placeCandidates({ ...frame(180), mpp: 30 }, places).some((c) => c.place.name === 'Hinter mir')).toBe(true);
  });

  it('prefers bigger and nearer places of a kind', () => {
    expect(placeScore({ pop: 50_000 }, 5_000)).toBeGreaterThan(placeScore({ pop: 5_000 }, 5_000));
    expect(placeScore({}, 1_000)).toBeGreaterThan(placeScore({}, 8_000));
  });

  it('draws names on the map; the city keeps its spot, a village next to it moves aside', () => {
    const { ctx, texts } = recordingContext();
    const f = { ...frame(0), mpp: 10 };
    const crowded = [place('Mitte', 'village', 0, 1_500), place('Großstadt', 'city', 30, 1_500, 500_000)];
    const peak: MapPoi = { id: 'p', name: 'Berg', ...fromLocal(center, 0, 3_000), kind: 'peak', ele: 400, own: false, visible: true, target: false, priority: 10 };
    drawMap(ctx, f, { relief: null, pois: [peak], places: [...crowded, place('Dorf', 'village', -1_200, 600)], target: null, accuracy: null, fontFamily: 'sans-serif' });
    const at = (name: string) => texts.find((t) => t.text === name)!;
    const pointY = f.originY - 150;
    expect(at('Großstadt').y).toBeCloseTo(pointY + 0.5, 6);
    expect(at('Großstadt').font).toContain('800 16px');
    expect(Math.abs(at('Mitte').y - pointY)).toBeGreaterThan(14);
    expect(at('Dorf')).toBeDefined();
    expect(texts.some((t) => t.text.includes('Berg'))).toBe(true);
  });

  it('still names the town the user stands in, next to the user dot', () => {
    const { ctx, texts } = recordingContext();
    const f = { ...frame(207), mpp: 40 };
    drawMap(ctx, f, { relief: null, pois: [], places: [place('Garmisch-Partenkirchen', 'town', 300, 400, 28_000)], target: null, accuracy: null, fontFamily: 'sans-serif' });
    const name = texts.find((t) => t.text === 'Garmisch-Partenkirchen');
    expect(name).toBeDefined();
    // Not over the dot (14 px around the user).
    const half = (22 * 7) / 2 + 3;
    const off = Math.abs(name!.x - f.originX) >= half + 14 || Math.abs(name!.y - 0.5 - f.originY) >= 9 + 14;
    expect(off).toBe(true);
  });

  it('keeps village names off the markers of points', () => {
    const { ctx, texts } = recordingContext();
    const f = { ...frame(0), mpp: 10 };
    const marker: MapPoi = { id: 'p', name: 'Turm', ...fromLocal(center, 0, 2_000), kind: 'tower', ele: 200, own: false, visible: true, target: false, priority: 10 };
    drawMap(ctx, f, { relief: null, pois: [marker], places: [place('Dorf', 'village', 0, 2_000)], target: null, accuracy: null, fontFamily: 'sans-serif' });
    const markerY = f.originY - 200;
    const name = texts.find((t) => t.text === 'Dorf')!;
    // 12.5 px text: the box reaches 8.25 px from its middle, the marker 6 px from its point.
    expect(Math.abs(name.y - 0.5 - markerY)).toBeGreaterThanOrEqual(8.25 + 6);
  });
});

describe('scale bar of the map on the computer', () => {
  it('shows a round length of a sensible width', () => {
    for (const mpp of [1.7, 9, 25, 61, 140, 800]) {
      const bar = scaleBar(mpp);
      expect(bar.px).toBeGreaterThanOrEqual(60);
      expect(bar.px).toBeLessThanOrEqual(200);
      expect(String(bar.meters)).toMatch(/^[125]0*$/);
    }
    expect(scaleBar(25)).toMatchObject({ meters: 5_000, label: '5 km' });
    expect(scaleBar(1.7).label).toBe('200 m');
  });
});
