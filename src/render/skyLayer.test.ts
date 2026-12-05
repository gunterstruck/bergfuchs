import { describe, expect, it } from 'vitest';
import { SkyModel, type SkySnapshot } from '../sky/skyModel';
import { drawMap, type MapFrame } from './mapView';
import { cameraBasis, project, type Intrinsics, type Pose } from './projection';
import { chartPoint, drawSkyInCamera, drawSkyOnMap, moonToSunAngle, skyRingRadius } from './skyLayer';

const frame: MapFrame = {
  width: 390, height: 844, originX: 195, originY: 400, heading: 0, mpp: 10,
  center: { lat: 47.49, lon: 11.1 }, top: 70, bottom: 600,
};

/** A canvas that only records what is called. */
function recorder(): { ctx: CanvasRenderingContext2D; calls: string[]; texts: string[] } {
  const calls: string[] = [];
  const texts: string[] = [];
  const ctx = new Proxy({}, {
    get: (_, key) => {
      if (key === 'measureText') return (text: string) => ({ width: text.length * 7 });
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => ({ addColorStop: () => undefined });
      if (key === 'fillText') return (text: string) => { calls.push('fillText'); texts.push(text); };
      return (...args: unknown[]) => { calls.push(String(key)); return args; };
    },
    set: () => true,
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls, texts };
}

function snapshot(time: string): SkySnapshot {
  return new SkyModel().snapshot({ observer: { lat: 47.49, lon: 11.1, height: 750 }, profile: null, summits: [] }, new Date(time));
}

describe('sky layer: map chart', () => {
  it('puts the horizon on the ring and the zenith in the middle, turned with the map', () => {
    expect(chartPoint(frame, 100, 0, 0)).toEqual({ x: 195, y: 300 });
    expect(chartPoint(frame, 100, 0, 90)).toEqual({ x: 195, y: 400 });
    const east = chartPoint(frame, 100, 90, 45);
    expect(east.x).toBeCloseTo(245, 6);
    expect(east.y).toBeCloseTo(400, 6);
    // Looking south: the south is at the top.
    const south = chartPoint({ ...frame, heading: 180 }, 100, 180, 0);
    expect(south.x).toBeCloseTo(195, 6);
    expect(south.y).toBeCloseTo(300, 6);
  });

  it('makes the ring as large as the room around you allows', () => {
    expect(skyRingRadius(frame)).toBeCloseTo(0.42 * 390, 6);
    expect(skyRingRadius({ ...frame, bottom: 480 })).toBe(62);
    expect(skyRingRadius({ ...frame, bottom: 410 })).toBe(56);
  });

  it('draws paths, hour marks and the times of rise and set', () => {
    const { ctx, calls, texts } = recorder();
    drawSkyOnMap(ctx, frame, snapshot('2026-03-20T11:00:00Z'), 'sans-serif');
    expect(texts.some((text) => /^↑ \d\d:\d\d$/.test(text))).toBe(true);
    expect(texts.some((text) => /^↓ \d\d:\d\d$/.test(text))).toBe(true);
    expect(texts.filter((text) => /^\d{1,2}$/.test(text)).length).toBeGreaterThan(4);
    expect(calls.filter((call) => call === 'arc').length).toBeGreaterThan(5);
  });

  it('is part of the map scene, under the labels', () => {
    const { ctx, texts } = recorder();
    drawMap(ctx, frame, {
      relief: null, places: [], target: null, accuracy: null, fontFamily: 'sans-serif', sky: snapshot('2026-03-20T11:00:00Z'),
      pois: [{ id: '1', name: 'Kramerspitz', lat: 47.5, lon: 11.1, kind: 'peak', ele: 1985, own: false, visible: true, target: false, priority: 1 }],
    });
    const time = texts.findIndex((text) => /^↓/.test(text));
    const name = texts.findIndex((text) => text.includes('Kramerspitz'));
    expect(time).toBeGreaterThanOrEqual(0);
    expect(name).toBeGreaterThan(time);
  });
});

describe('sky layer: camera', () => {
  const intrinsics: Intrinsics = { focal: 600, cx: 195, cy: 422 };

  it('turns the lit side of the moon towards the sun', () => {
    const pose: Pose = { heading: 180, pitch: 10, roll: 0 };
    const basis = cameraBasis(pose);
    // Sun to the right of the moon (west of it when facing south): angle about 0.
    const right = moonToSunAngle(basis, intrinsics, { moon: { azimuth: 170, elevation: 20 } as SkySnapshot['moon'], sun: { azimuth: 230, elevation: 20 } as SkySnapshot['sun'] });
    expect(Math.abs(right)).toBeLessThan(0.35);
    // Sun below and to the left: pointing down-left.
    const below = moonToSunAngle(basis, intrinsics, { moon: { azimuth: 200, elevation: 30 } as SkySnapshot['moon'], sun: { azimuth: 120, elevation: -10 } as SkySnapshot['sun'] });
    expect(below).toBeGreaterThan(Math.PI / 2);
    expect(below).toBeLessThan(Math.PI);
  });

  it('draws the sun where it stands and the hour marks in view', () => {
    const sky = snapshot('2026-03-20T11:00:00Z');
    const pose: Pose = { heading: sky.sun.azimuth, pitch: sky.sun.elevation, roll: 0 };
    const { ctx, calls, texts } = recorder();
    drawSkyInCamera(ctx, sky, pose, intrinsics, 390, 844, 'sans-serif');
    expect(texts.some((text) => / Uhr$/.test(text))).toBe(true);
    // The disc is drawn in the middle (the glow and the disc are arcs there).
    expect(calls).toContain('arc');
    const at = project(pose, intrinsics, sky.sun.azimuth, sky.sun.elevation);
    expect(at.x).toBeCloseTo(195, 3);
    // Looking away: nothing but perhaps the paths.
    const away = recorder();
    drawSkyInCamera(away.ctx, sky, { heading: sky.sun.azimuth + 180, pitch: -20, roll: 0 }, intrinsics, 390, 844, 'sans-serif');
    expect(away.texts).toEqual([]);
  });
});
