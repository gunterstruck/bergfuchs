import { describe, expect, it } from 'vitest';
import type { HorizonProfile } from '../terrain/horizonProfile';
import { chosenTime, minutesOfDay, readDetailsChoice, readSkyChoice, SKY_DETAILS_KEY, SKY_KEY, swipeChoice, writeDetailsChoice, writeSkyChoice } from './skyBar';
import { ridgeSummits, SkyModel, type SkyPlace } from './skyModel';

const observer = { lat: 47.49, lon: 11.1, height: 750 };

function westRidge(): HorizonProfile {
  const elevation = new Float32Array(360).fill(0.1);
  const distance = new Float32Array(360).fill(30_000);
  for (let a = 230; a <= 310; a += 1) {
    elevation[a] = 5;
    distance[a] = 7_000;
  }
  return {
    lat: observer.lat, lon: observer.lon, azimuthStart: 0, azimuthStep: 1, count: 360, fullCircle: true,
    elevation, distance, ridges: [], groundHeight: 748.4, observerHeight: 750,
  };
}

describe('sky model', () => {
  const place: SkyPlace = { observer, profile: westRidge(), summits: [{ name: 'Kramerspitz', bearing: 263, distance: 7_200 }] };

  it('puts sun and moon, paths and sentences together', () => {
    const sky = new SkyModel().snapshot(place, new Date('2026-03-20T11:00:00Z'));
    expect(sky.sun.up).toBe(true);
    expect(sky.sun.visible).toBe(true);
    expect(sky.sun.azimuth).toBeGreaterThan(150);
    expect(sky.sun.azimuth).toBeLessThan(200);
    expect(sky.sun.radius).toBeCloseTo(0.267, 3);
    expect(sky.moon.radius).toBeGreaterThan(0.24);
    expect(sky.sunPath.length).toBeGreaterThan(50);
    expect(sky.moonPath.length).toBeGreaterThan(0);
    expect(sky.sunText).toMatch(/^Die Sonne verschwindet um \d\d:\d\d hinter dem Grat bei Kramerspitz \(7,0 km\)\.$/);
    expect(sky.sunDayText).toMatch(/^Über dem Grat/);
    expect(sky.moonText).toMatch(/^Der Mond /);
    expect(sky.phaseText).toMatch(/ % beleuchtet$/);
  });

  it('marks the sun hidden behind the ridge before it sets in open land', () => {
    const model = new SkyModel();
    const noon = model.snapshot(place, new Date('2026-03-20T11:00:00Z'));
    const disappear = noon.sunEvents.disappear!.time.getTime();
    const later = model.snapshot(place, new Date(disappear + 10 * 60_000));
    expect(later.sun.visible).toBe(false);
    expect(later.sun.up).toBe(true);
    const flat = new SkyModel().snapshot({ ...place, profile: null }, new Date(disappear + 10 * 60_000));
    expect(flat.sun.visible).toBe(true);
  });

  it('computes again only when time, place or horizon change', () => {
    const model = new SkyModel();
    const a = model.snapshot(place, new Date('2026-03-20T11:00:01Z'));
    expect(model.snapshot(place, new Date('2026-03-20T11:00:03Z'))).toBe(a);
    const b = model.snapshot(place, new Date('2026-03-20T11:00:07Z'));
    expect(b).not.toBe(a);
    // Same minute: the slow parts are shared.
    expect(b.sunPath).toBe(a.sunPath);
    expect(b.sunText).toBe(a.sunText);
    // A new horizon starts over.
    const c = model.snapshot({ ...place, profile: westRidge() }, new Date('2026-03-20T11:00:07Z'));
    expect(c.sunPath).not.toBe(a.sunPath);
    // The next minute keeps the day's path; the next day draws a new one.
    const fresh = new SkyModel();
    const e = fresh.snapshot(place, new Date('2026-03-20T11:00:07Z'));
    expect(fresh.snapshot(place, new Date('2026-03-20T11:01:07Z')).sunPath).toBe(e.sunPath);
    expect(fresh.snapshot(place, new Date('2026-03-21T11:01:07Z')).sunPath).not.toBe(e.sunPath);
  });

  it('names ridges by peaks and hills only', () => {
    const summits = ridgeSummits([
      { name: 'Gipfel', kind: 'peak', bearing: 10, distance: 5_000 },
      { name: 'Kuppe', kind: 'hill', bearing: 20, distance: 3_000 },
      { name: 'Turm', kind: 'tower', bearing: 30, distance: 2_000 },
    ]);
    expect(summits.map((summit) => summit.name)).toEqual(['Gipfel', 'Kuppe']);
    expect(summits[0]).toEqual({ name: 'Gipfel', bearing: 10, distance: 5_000 });
  });
});

describe('sky bar', () => {
  it('takes the chosen hour on the current day', () => {
    const now = new Date(2026, 11, 5, 15, 23);
    expect(chosenTime(now, null)).toBe(now);
    const chosen = chosenTime(now, 9 * 60 + 30);
    expect([chosen.getDate(), chosen.getHours(), chosen.getMinutes()]).toEqual([5, 9, 30]);
    expect(minutesOfDay(now)).toBe(15 * 60 + 23);
  });

  it('keeps the switch on the device', () => {
    const values = new Map<string, string>();
    const store = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
    expect(readSkyChoice(store)).toBe(false);
    writeSkyChoice(true, store);
    expect(values.get(SKY_KEY)).toBe('1');
    expect(readSkyChoice(store)).toBe(true);
    writeSkyChoice(false, store);
    expect(readSkyChoice(store)).toBe(false);
    const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
    expect(readSkyChoice(broken)).toBe(false);
    expect(() => writeSkyChoice(true, broken)).not.toThrow();
  });

  it('starts narrow and keeps the open sentences on the device', () => {
    const values = new Map<string, string>();
    const store = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
    expect(readDetailsChoice(store)).toBe(false);
    writeDetailsChoice(true, store);
    expect(values.get(SKY_DETAILS_KEY)).toBe('1');
    expect(readDetailsChoice(store)).toBe(true);
    writeDetailsChoice(false, store);
    expect(readDetailsChoice(store)).toBe(false);
    const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
    expect(readDetailsChoice(broken)).toBe(false);
    expect(() => writeDetailsChoice(true, broken)).not.toThrow();
  });

  it('opens with a swipe up and closes with a swipe down, ignoring short and sideways moves', () => {
    expect(swipeChoice(0, -40, false)).toBe(true);
    expect(swipeChoice(5, 40, true)).toBe(false);
    // Already where the swipe points: nothing to do.
    expect(swipeChoice(0, -40, true)).toBeNull();
    expect(swipeChoice(0, 40, false)).toBeNull();
    // Too short, or more sideways than up and down.
    expect(swipeChoice(0, -15, false)).toBeNull();
    expect(swipeChoice(60, -40, false)).toBeNull();
  });
});
