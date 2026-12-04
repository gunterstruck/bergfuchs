import { describe, expect, it } from 'vitest';
import { fromLocal } from '../terrain/reliefMap';
import { coverRadius, hitAt, mapOrigin, mapPoint, niceStep, ringLabel, type MapFrame } from './mapView';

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
