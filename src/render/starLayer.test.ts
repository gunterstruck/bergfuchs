import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { computeNightSky, type NightSky } from '../sky/nightSky';
import { parseCatalog, starStyle } from '../sky/stars';
import { labelBoxes, type PlacedLabel } from './labels';
import { directionVector, project, type Intrinsics, type Pose } from './projection';
import { drawStarsInCamera, hitSkyTarget, starCount } from './starLayer';

const catalog = parseCatalog(JSON.parse(readFileSync(new URL('../../public/data/sky.json', import.meta.url), 'utf8')));
const intrinsics: Intrinsics = { focal: 600, cx: 195, cy: 422 };

/** A canvas that only records what is called. */
function recorder(): { ctx: CanvasRenderingContext2D; calls: string[]; texts: { text: string; x: number; y: number }[] } {
  const calls: string[] = [];
  const texts: { text: string; x: number; y: number }[] = [];
  const ctx = new Proxy({}, {
    get: (_, key) => {
      if (key === 'measureText') return (text: string) => ({ width: text.length * 6.5 });
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => ({ addColorStop: () => undefined });
      if (key === 'fillText') return (text: string, x: number, y: number) => { calls.push('fillText'); texts.push({ text, x, y }); };
      return (...args: unknown[]) => { calls.push(String(key)); return args; };
    },
    set: () => true,
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls, texts };
}

/** A January night in Garmisch, looking south-west at Orion and the winter sky. */
function night(): NightSky {
  return computeNightSky(catalog, { observer: { lat: 47.49, lon: 11.1, height: 750 }, profile: null }, new Date('2026-01-15T22:00:00Z'));
}

const south: Pose = { heading: 200, pitch: 30, roll: 0 };

describe('star layer', () => {
  it('counts the stars down to a magnitude', () => {
    expect(starCount(catalog, -10)).toBe(0);
    expect(starCount(catalog, 99)).toBe(catalog.mag.length);
    const n = starCount(catalog, 2);
    expect(catalog.mag[n - 1]).toBeLessThanOrEqual(2);
    expect(catalog.mag[n]).toBeGreaterThan(2);
  });

  it('draws nothing while switched off or by day from dusk on', () => {
    const { ctx, calls } = recorder();
    expect(drawStarsInCamera(ctx, night(), starStyle('off', -30), south, intrinsics, 390, 844, 'sans-serif')).toEqual([]);
    expect(drawStarsInCamera(ctx, night(), starStyle('dusk', 20), south, intrinsics, 390, 844, 'sans-serif')).toEqual([]);
    expect(calls).toEqual([]);
  });

  it('draws stars, lines and names at night, and offers bright ones to tap', () => {
    const sky = night();
    const { ctx, calls, texts } = recorder();
    const targets = drawStarsInCamera(ctx, sky, starStyle('dusk', -30), south, intrinsics, 390, 844, 'sans-serif');
    expect(calls.filter((call) => call === 'arc').length).toBeGreaterThan(40);
    expect(calls).toContain('lineTo');
    const names = texts.map((t) => t.text);
    expect(names).toContain('Orion');
    expect(names).toContain('Beteigeuze');
    // Rigel (0.1 mag) is a tap target where it is drawn.
    const rigel = [...catalog.names].find(([, name]) => name === 'Rigel')![0];
    const target = targets.find((t) => t.id === `star:${rigel}`);
    const v = sky.stars.subarray(rigel * 3, rigel * 3 + 3);
    const azimuth = Math.atan2(v[0], v[1]) * 180 / Math.PI;
    const at = project(south, intrinsics, azimuth, Math.asin(v[2]) * 180 / Math.PI);
    expect(target?.x).toBeCloseTo(at.x, 1);
    expect(target?.y).toBeCloseTo(at.y, 1);
  });

  it('keeps the names in the sky clear of the summit labels', () => {
    const sky = night();
    const free = recorder();
    drawStarsInCamera(free.ctx, sky, starStyle('dusk', -30), south, intrinsics, 390, 844, 'sans-serif');
    const orion = free.texts.find((t) => t.text === 'Orion')!;
    // A summit label right over the name of Orion.
    const label: PlacedLabel = {
      id: '1', x: orion.x, y: orion.y + 60, priority: 1, title: 'Zugspitze', subtitle: '2962 m', kind: 'peak',
      row: 0, boxBottom: orion.y + 10, boxWidth: 120, boxCenter: orion.x,
    };
    const blocked = recorder();
    drawStarsInCamera(blocked.ctx, sky, starStyle('dusk', -30), south, intrinsics, 390, 844, 'sans-serif', { obstacles: labelBoxes([label]) });
    expect(blocked.texts.map((t) => t.text)).not.toContain('Orion');
    // The stars themselves stay.
    expect(blocked.calls.filter((call) => call === 'arc').length).toBe(free.calls.filter((call) => call === 'arc').length);
  });

  it('by day draws fewer stars, each with a dark rim', () => {
    const sky = night();
    const dark = recorder();
    drawStarsInCamera(dark.ctx, sky, starStyle('always', -30), south, intrinsics, 390, 844, 'sans-serif');
    const light = recorder();
    drawStarsInCamera(light.ctx, sky, starStyle('always', 30), south, intrinsics, 390, 844, 'sans-serif');
    expect(light.calls.filter((call) => call === 'arc').length).toBeLessThan(dark.calls.filter((call) => call === 'arc').length);
    // The rim: every batch of stars is stroked before it is filled.
    expect(light.calls.filter((call) => call === 'stroke').length).toBeGreaterThan(dark.calls.filter((call) => call === 'stroke').length);
  });

  it('draws the moon only when asked, and always offers it to tap', () => {
    const sky = night();
    sky.moon = { ...sky.moon, azimuth: 200, elevation: 30, v: directionVector(200, 30), hidden: false };
    const without = recorder();
    const targets = drawStarsInCamera(without.ctx, sky, starStyle('dusk', -30), south, intrinsics, 390, 844, 'sans-serif');
    const moon = targets.find((t) => t.id === 'moon');
    expect(moon?.x).toBeCloseTo(195, 3);
    expect(moon?.y).toBeCloseTo(422, 3);
    expect(without.calls).not.toContain('ellipse');
    const withMoon = recorder();
    drawStarsInCamera(withMoon.ctx, sky, starStyle('dusk', -30), south, intrinsics, 390, 844, 'sans-serif', { drawMoon: true });
    expect(withMoon.calls).toContain('ellipse');
  });

  it('draws the planets with their names and offers them to tap', () => {
    const sky = night();
    sky.planets = sky.planets.map((planet) => planet.id === 'jupiter'
      ? { ...planet, azimuth: 210, elevation: 35, v: directionVector(210, 35), hidden: false, magnitude: -2.5 }
      : { ...planet, hidden: true });
    const { ctx, texts } = recorder();
    const targets = drawStarsInCamera(ctx, sky, starStyle('dusk', -30), south, intrinsics, 390, 844, 'sans-serif');
    expect(texts.map((t) => t.text)).toContain('Jupiter');
    const jupiter = targets.find((t) => t.id === 'jupiter')!;
    expect(hitSkyTarget(targets, jupiter.x + 10, jupiter.y - 8)?.id).toBe('jupiter');
    expect(hitSkyTarget(targets, jupiter.x + 200, jupiter.y + 300)?.id).not.toBe('jupiter');
  });
});

describe('star layer: taps', () => {
  it('takes the nearest target within its reach', () => {
    const targets = [{ id: 'moon', x: 100, y: 100, reach: 40 }, { id: 'venus', x: 130, y: 100, reach: 30 }];
    expect(hitSkyTarget(targets, 125, 100)?.id).toBe('venus');
    expect(hitSkyTarget(targets, 105, 100)?.id).toBe('moon');
    expect(hitSkyTarget(targets, 100, 160)).toBeNull();
  });
});
