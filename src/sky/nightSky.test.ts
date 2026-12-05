import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compassWord, computeNightSky, NightSkyModel, planetSentence, skyObject } from './nightSky';
import { NIGHT_LIGHT_KEY, readNightLight, readStarMode, STAR_KEY, writeNightLight, writeStarMode } from './nightSettings';
import { parseCatalog } from './stars';

const catalog = parseCatalog(JSON.parse(readFileSync(new URL('../../public/data/sky.json', import.meta.url), 'utf8')));
const garmisch = { observer: { lat: 47.49, lon: 11.1, height: 750 }, profile: null };
const elevationOf = (v: ArrayLike<number>, i: number) => Math.asin(v[i * 3 + 2]) * 180 / Math.PI;

describe('night sky', () => {
  it('turns every star into the local sky, refraction included', () => {
    const sky = computeNightSky(catalog, garmisch, new Date('2026-01-15T22:00:00Z'));
    expect(sky.stars.length).toBe(catalog.ra.length * 3);
    for (let i = 0; i < 50; i += 1) {
      const length = Math.hypot(sky.stars[i * 3], sky.stars[i * 3 + 1], sky.stars[i * 3 + 2]);
      expect(length).toBeCloseTo(1, 5);
    }
    // Without a computed horizon the flat one counts: what is below 0° is hidden.
    for (let i = 0; i < catalog.ra.length; i += 1) expect(sky.hidden[i] === 1).toBe(elevationOf(sky.stars, i) < 0);
  });

  it('hides what stands behind the terrain', () => {
    const sky = computeNightSky(catalog, garmisch, new Date('2026-01-15T22:00:00Z'), () => 30);
    let shown = 0;
    for (let i = 0; i < catalog.ra.length; i += 1) {
      expect(sky.hidden[i] === 1).toBe(elevationOf(sky.stars, i) < 30);
      shown += sky.hidden[i] ? 0 : 1;
    }
    expect(shown).toBeGreaterThan(200);
    expect(sky.constellations.every((c) => c.hidden === c.elevation < 30)).toBe(true);
    expect(sky.lines.some((line) => line.hidden.includes(1))).toBe(true);
  });

  it('names the figures in their middle', () => {
    const sky = computeNightSky(catalog, garmisch, new Date('2026-01-15T22:00:00Z'));
    const wagon = sky.asterisms.find((a) => a.name === 'Großer Wagen');
    // In a January night the Großer Wagen stands in the north-east.
    expect(wagon?.label.azimuth).toBeGreaterThan(20);
    expect(wagon?.label.azimuth).toBeLessThan(70);
    expect(wagon?.label.elevation).toBeGreaterThan(25);
  });

  it('keeps the moon with its size and phase', () => {
    // Full moon on 3 January 2026, 10:03 UTC; at midnight it stands high in the south.
    const sky = computeNightSky(catalog, garmisch, new Date('2026-01-03T23:00:00Z'));
    expect(sky.moon.phase).toBeGreaterThan(0.45);
    expect(sky.moon.phase).toBeLessThan(0.55);
    expect(sky.moon.radius).toBeGreaterThan(0.24);
    expect(sky.moon.radius).toBeLessThan(0.28);
    expect(sky.moon.elevation).toBeGreaterThan(50);
    expect(sky.moon.hidden).toBe(false);
    expect(sky.sun.elevation).toBeLessThan(-30);
  });

  it('caches for two seconds and for one horizon', () => {
    const model = new NightSkyModel();
    const a = model.snapshot(catalog, garmisch, new Date('2026-01-15T22:00:00.100Z'));
    expect(model.snapshot(catalog, garmisch, new Date('2026-01-15T22:00:01.900Z'))).toBe(a);
    expect(model.snapshot(catalog, garmisch, new Date('2026-01-15T22:00:02.000Z'))).not.toBe(a);
    const b = model.snapshot(catalog, garmisch, new Date('2026-01-15T22:00:02.500Z'));
    expect(model.snapshot(catalog, { ...garmisch, observer: { ...garmisch.observer, lat: 48.1 } }, new Date('2026-01-15T22:00:02.500Z'))).not.toBe(b);
  });
});

describe('night sky: words', () => {
  it('names the compass directions', () => {
    expect(compassWord(0)).toBe('Norden');
    expect(compassWord(359)).toBe('Norden');
    expect(compassWord(130)).toBe('Südosten');
    expect(compassWord(-90)).toBe('Westen');
  });

  it('lists the planets in sight, brightest first', () => {
    const sky = computeNightSky(catalog, garmisch, new Date('2026-01-15T22:00:00Z'));
    sky.planets = sky.planets.map((planet) => ({ ...planet, hidden: false, elevation: 20, azimuth: planet.id === 'jupiter' ? 95 : 225, magnitude: planet.id === 'jupiter' ? -2.6 : planet.id === 'saturn' ? 1 : 9 }));
    expect(planetSentence(sky, 5)).toBe('Jupiter im Osten, 20° hoch · Saturn im Südwesten, 20° hoch');
    expect(planetSentence(sky, 0)).toBe('Jupiter im Osten, 20° hoch');
    sky.planets = sky.planets.map((planet) => ({ ...planet, hidden: true }));
    expect(planetSentence(sky, 5)).toBeNull();
  });

  it('finds the anchor objects, and not when they are hidden', () => {
    const sky = computeNightSky(catalog, garmisch, new Date('2026-01-03T23:00:00Z'));
    expect(skyObject(sky, 'moon')).toMatchObject({ label: 'den Mond', azimuth: sky.moon.azimuth, elevation: sky.moon.elevation });
    const sirius = skyObject(sky, 'star:0');
    expect(sirius?.label).toBe('Sirius');
    expect(sirius?.elevation).toBeCloseTo(elevationOf(sky.stars, 0), 4);
    const jupiter = sky.planets.find((p) => p.id === 'jupiter')!;
    expect(skyObject(sky, 'jupiter')?.label).toBe(jupiter.hidden ? undefined : 'Jupiter');
    sky.moon = { ...sky.moon, hidden: true };
    expect(skyObject(sky, 'moon')).toBeNull();
    expect(skyObject(sky, 'pluto')).toBeNull();
    expect(skyObject(sky, 'star:999999')).toBeNull();
  });
});

describe('night switches', () => {
  const store = () => {
    const values = new Map<string, string>();
    return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); }, values };
  };

  it('shows stars from dusk unless chosen otherwise, and keeps the choice', () => {
    const s = store();
    expect(readStarMode(s)).toBe('dusk');
    writeStarMode('always', s);
    expect(s.values.get(STAR_KEY)).toBe('always');
    expect(readStarMode(s)).toBe('always');
    writeStarMode('off', s);
    expect(readStarMode(s)).toBe('off');
    s.setItem(STAR_KEY, 'quatsch');
    expect(readStarMode(s)).toBe('dusk');
  });

  it('keeps the red night light off unless switched on', () => {
    const s = store();
    expect(readNightLight(s)).toBe(false);
    writeNightLight(true, s);
    expect(s.values.get(NIGHT_LIGHT_KEY)).toBe('1');
    expect(readNightLight(s)).toBe(true);
    const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
    expect(readStarMode(broken)).toBe('dusk');
    expect(() => writeNightLight(true, broken)).not.toThrow();
  });
});
