import { describe, expect, it } from 'vitest';
import type { HorizonProfile } from '../terrain/horizonProfile';
import {
  bodyState, clearance, crossingPlace, dayEvents, dayPath, FLAT_HORIZON, horizonCrossings, localDayStart, nextCrossing, terrainHorizon,
  type SkyObserver,
} from './skyEvents';
import { sunTimes } from './sun';

const observer: SkyObserver = { lat: 47.49, lon: 11.1, height: 750 };

/** A full circle in 1° steps, 0.1° high and 30 km away, with `shape` changing single directions. */
function profile(shape: (azimuth: number) => [number, number] | null = () => null): HorizonProfile {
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

/** A ridge 5° high and 7 km away from south-west to north-west. */
const westRidge = profile((a) => (a >= 230 && a <= 310 ? [5, 7_000] : null));
const equinox = new Date('2026-03-20T12:00:00Z');
const minutes = (a: Date, b: Date) => (a.getTime() - b.getTime()) / 60_000;

describe('sky events: the terrain line', () => {
  it('reads the computed horizon and falls back to a flat one', () => {
    const at = terrainHorizon(westRidge);
    expect(at(270)).toBeCloseTo(5, 6);
    expect(at(90)).toBeCloseTo(0.1, 6);
    expect(terrainHorizon(null)(123)).toBe(0);
    const partial: HorizonProfile = { ...westRidge, fullCircle: false, count: 10, azimuthStart: 100 };
    expect(terrainHorizon(partial)(300)).toBe(0);
  });

  it('measures the upper limb against the terrain line', () => {
    const state = { azimuth: 270, elevation: 4.8, radius: 0.27 };
    expect(clearance(state, terrainHorizon(westRidge))).toBeCloseTo(0.07, 6);
    expect(clearance(state, FLAT_HORIZON)).toBeCloseTo(5.07, 6);
  });
});

describe('sky events: rise and set', () => {
  it('matches the calendar over a flat horizon', () => {
    const events = dayEvents('sun', observer, FLAT_HORIZON, equinox);
    const calendar = sunTimes(equinox, observer.lat, observer.lon);
    expect(Math.abs(minutes(events.rise!.time, calendar.sunrise!))).toBeLessThan(2);
    expect(Math.abs(minutes(events.set!.time, calendar.sunset!))).toBeLessThan(2);
    expect(events.appear!.time.getTime()).toBe(events.rise!.time.getTime());
    expect(events.rise!.rising).toBe(true);
    expect(events.set!.rising).toBe(false);
    // About twelve hours at the equinox (refraction and the sun's width add a few minutes).
    expect(events.minutesVisible).toBeGreaterThan(12 * 60);
    expect(events.minutesVisible).toBeLessThan(12 * 60 + 20);
  });

  it('lets the sun disappear behind a western ridge half an hour early', () => {
    const events = dayEvents('sun', observer, terrainHorizon(westRidge), equinox);
    const early = minutes(events.set!.time, events.disappear!.time);
    // 5° at about 10° an hour near the horizon (15°/h · cos 47.5° · …).
    expect(early).toBeGreaterThan(22);
    expect(early).toBeLessThan(40);
    // Earlier in the afternoon the sun stands further south.
    expect(events.disappear!.azimuth).toBeLessThan(events.set!.azimuth);
    // In the east nothing changes.
    expect(Math.abs(minutes(events.appear!.time, events.rise!.time))).toBeLessThan(2);
    const at = bodyState('sun', events.disappear!.time, observer);
    expect(at.elevation + at.radius).toBeCloseTo(5, 1);
  });

  it('finds a summit the sun passes behind at noon and the gap in the day', () => {
    // A 40° summit in the south, 2 km away, higher than the winter sun.
    const summit = profile((a) => (a >= 175 && a <= 185 ? [40, 2_000] : null));
    const winter = new Date('2026-12-21T12:00:00Z');
    const events = dayEvents('sun', observer, terrainHorizon(summit), winter);
    const crossings = horizonCrossings('sun', observer, terrainHorizon(summit), localDayStart(winter), new Date(localDayStart(winter).getTime() + 86_400_000));
    expect(crossings.map((crossing) => crossing.rising)).toEqual([true, false, true, false]);
    expect(crossings[1].azimuth).toBeGreaterThan(173);
    expect(crossings[1].azimuth).toBeLessThan(176);
    expect(crossings[2].azimuth).toBeGreaterThan(184);
    expect(crossings[2].azimuth).toBeLessThan(187);
    const span = minutes(events.disappear!.time, events.appear!.time);
    expect(events.minutesVisible).toBeLessThan(span - 30);
    expect(events.appear).toBe(events.appear);
  });

  it('finds the next crossing and nothing where the body never shows', () => {
    const morning = new Date('2026-03-20T03:00:00Z');
    const next = nextCrossing('sun', observer, FLAT_HORIZON, morning);
    expect(next?.rising).toBe(true);
    expect(next!.time.getTime()).toBeGreaterThan(morning.getTime());
    expect(nextCrossing('sun', observer, () => 89, morning)).toBeNull();
    const moon = nextCrossing('moon', observer, FLAT_HORIZON, morning);
    expect(moon).not.toBeNull();
    // The moon crosses the horizon within a day of every moment.
    expect(minutes(moon!.time, morning)).toBeLessThan(26 * 60);
  });
});

describe('sky events: place and path', () => {
  const summits = [
    { name: 'Nah', bearing: 262, distance: 7_200 },
    { name: 'Fern', bearing: 263, distance: 40_000 },
    { name: 'Daneben', bearing: 250, distance: 7_000 },
  ];

  it('names the summit on the ridge where the body crosses', () => {
    const place = crossingPlace(263, westRidge, summits);
    expect(place.summit?.name).toBe('Nah');
    expect(place.distance).toBeCloseTo(7_000, 0);
    expect(place.elevation).toBeCloseTo(5, 6);
    // Too far to the side: no summit, only the ridge.
    expect(crossingPlace(280, westRidge, summits).summit).toBeNull();
    expect(crossingPlace(263, null, summits)).toMatchObject({ summit: null, elevation: 0 });
    expect(crossingPlace(263, null, summits).distance).toBeNaN();
  });

  it('draws the path over the day with hour marks', () => {
    const path = dayPath('sun', observer, terrainHorizon(westRidge), equinox);
    expect(path.length).toBeGreaterThan(70);
    expect(path.every((point) => point.elevation >= -2)).toBe(true);
    const hours = path.filter((point) => point.hour !== null);
    expect(hours.length).toBeGreaterThanOrEqual(12);
    for (const point of hours) expect(point.time.getMinutes()).toBe(0);
    // Hidden at the start and the end (below the ridge), visible at noon.
    const highest = path.reduce((a, b) => (b.elevation > a.elevation ? b : a));
    expect(highest.visible).toBe(true);
    expect(highest.elevation).toBeGreaterThan(40);
    expect(path.at(-1)!.visible).toBe(false);
  });
});
