import { describe, expect, it } from 'vitest';
import type { HorizonProfile } from '../terrain/horizonProfile';
import { dayEvents, FLAT_HORIZON, terrainHorizon, type SkyCrossing } from './skyEvents';
import { bodySentence, clock, crossingSentence, moonText, ridgeText, sunDayText, when, type SkyContext } from './skyText';

const observer = { lat: 47.49, lon: 11.1, height: 750 };

function profile(shape: (azimuth: number) => [number, number] | null): HorizonProfile {
  const elevation = new Float32Array(360).fill(0.1);
  const distance = new Float32Array(360).fill(30_000);
  for (let a = 0; a < 360; a += 1) {
    const value = shape(a);
    if (value) [elevation[a], distance[a]] = value;
  }
  return {
    lat: observer.lat, lon: observer.lon, azimuthStart: 0, azimuthStep: 1, count: 360, fullCircle: true,
    elevation, distance, ridges: [], groundHeight: 748.4, observerHeight: 750,
  };
}

const westRidge = profile((a) => (a >= 230 && a <= 310 ? [5, 7_000] : null));
const ridge: SkyContext = {
  observer, profile: westRidge, horizonAt: terrainHorizon(westRidge), summits: [{ name: 'Kramerspitz', bearing: 263, distance: 7_200 }],
};
const flat: SkyContext = { observer, profile: null, horizonAt: FLAT_HORIZON, summits: [] };
const equinox = new Date('2026-03-20T12:00:00Z');

describe('sky text', () => {
  it('writes clock times and the day', () => {
    const at = new Date(2026, 2, 20, 16, 42);
    expect(clock(at)).toBe('16:42');
    expect(when(at, new Date(2026, 2, 20, 9, 0))).toBe('um 16:42');
    expect(when(at, new Date(2026, 2, 19, 22, 0))).toBe('morgen um 16:42');
    expect(when(at, new Date(2026, 2, 21, 1, 0))).toBe('gestern um 16:42');
  });

  it('names the summit where the sun disappears behind the ridge', () => {
    const events = dayEvents('sun', observer, ridge.horizonAt, equinox);
    const sentence = crossingSentence('sun', events.disappear!, ridge, equinox);
    expect(sentence).toBe(`Die Sonne verschwindet um ${clock(events.disappear!.time)} hinter dem Grat bei Kramerspitz (7,0 km).`);
    const rising: SkyCrossing = { ...events.disappear!, rising: true };
    expect(crossingSentence('moon', rising, ridge, equinox)).toMatch(/^Der Mond kommt um \d\d:\d\d hinter dem Grat bei Kramerspitz \(7,0 km\) hervor\.$/);
  });

  it('names the direction where no summit stands there', () => {
    expect(ridgeText(250, { ...ridge, summits: [] })).toBe('hinter dem Grat im Westen (7,0 km)');
    expect(ridgeText(225, { ...ridge, summits: [] })).toBe('hinter dem Grat im Südwesten (30 km)');
  });

  it('says rise and set where the land is flat', () => {
    const events = dayEvents('sun', observer, FLAT_HORIZON, equinox);
    expect(crossingSentence('sun', events.rise!, flat, equinox)).toBe(`Die Sonne geht um ${clock(events.rise!.time)} auf.`);
    // Under the east, the ridge context is flat too: 0.1° only.
    const morning = dayEvents('sun', observer, ridge.horizonAt, equinox).appear!;
    expect(crossingSentence('sun', morning, ridge, equinox)).toMatch(/^Die Sonne geht um \d\d:\d\d auf\.$/);
  });

  it('looks ahead from the chosen time and says when nothing happens', () => {
    const afternoon = new Date(new Date(dayEvents('sun', observer, ridge.horizonAt, equinox).disappear!.time).getTime() - 3_600_000);
    expect(bodySentence('sun', afternoon, ridge)).toMatch(/^Die Sonne verschwindet um \d\d:\d\d hinter dem Grat bei Kramerspitz/);
    const evening = new Date(dayEvents('sun', observer, ridge.horizonAt, equinox).disappear!.time.getTime() + 3_600_000);
    expect(bodySentence('sun', evening, ridge)).toMatch(/^Die Sonne geht morgen um \d\d:\d\d auf\.$/);
    const walled: SkyContext = { ...flat, horizonAt: () => 89 };
    expect(bodySentence('sun', equinox, walled)).toBe('Die Sonne bleibt hinter den Bergen.');
    expect(bodySentence('sun', equinox, { ...flat, horizonAt: () => -89 })).toBe('Die Sonne bleibt über dem Grat.');
  });

  it('sums up the sun’s day and the moon’s phase', () => {
    const events = dayEvents('sun', observer, ridge.horizonAt, equinox);
    expect(sunDayText(events)).toMatch(/^Über dem Grat \d\d:\d\d–\d\d:\d\d · im Flachland \d\d:\d\d–\d\d:\d\d$/);
    expect(sunDayText(dayEvents('sun', observer, FLAT_HORIZON, equinox))).toMatch(/^Heute \d\d:\d\d–\d\d:\d\d\.$/);
    expect(sunDayText({ appear: null, disappear: null, rise: null, set: null, minutesVisible: 0 })).toBe('Heute bleibt sie hinter den Bergen.');
    expect(moonText(new Date('2025-03-14T06:59:00Z'))).toBe('Vollmond · 100 % beleuchtet');
    expect(moonText(new Date('2024-04-08T18:21:00Z'))).toBe('Neumond · 0 % beleuchtet');
  });
});
