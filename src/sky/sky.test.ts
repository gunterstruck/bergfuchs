import { describe, expect, it } from 'vitest';
import { apparentMoonPosition, equatorialFromEcliptic, moonEcliptic, moonLitPath, moonPhase, moonPosition, moonRadius, siderealTime } from './moon';
import { apparentSunPosition, horizontalFromEquatorial, refraction, SUN_RADIUS, sunElevation, sunLongitude, sunPosition, sunTimes } from './sun';

const minutesBetween = (a: Date | null, b: Date) => Math.abs((a?.getTime() ?? Number.NaN) - b.getTime()) / 60_000;

describe('sun', () => {
  // Berlin, published times: 21 June 04:43 / 21:33 CEST, 21 December 08:15 / 15:54 CET.
  const berlin = { lat: 52.52, lon: 13.405 };

  it('rises and sets in Berlin at midsummer within a few minutes', () => {
    const times = sunTimes(new Date('2026-06-21T12:00:00Z'), berlin.lat, berlin.lon);
    expect(minutesBetween(times.sunrise, new Date('2026-06-21T02:43:00Z'))).toBeLessThan(4);
    expect(minutesBetween(times.sunset, new Date('2026-06-21T19:33:00Z'))).toBeLessThan(4);
  });

  it('rises and sets in Berlin at midwinter within a few minutes', () => {
    const times = sunTimes(new Date('2026-12-21T12:00:00Z'), berlin.lat, berlin.lon);
    expect(minutesBetween(times.sunrise, new Date('2026-12-21T07:15:00Z'))).toBeLessThan(4);
    expect(minutesBetween(times.sunset, new Date('2026-12-21T14:54:00Z'))).toBeLessThan(4);
  });

  it('stands about 61° high at noon in Berlin at midsummer and below the horizon at night', () => {
    // Noon height = 90 − 52.52 + 23.44 ≈ 60.9°; solar noon in Berlin is about 11:07 UTC.
    expect(sunElevation(new Date('2026-06-21T11:07:00Z'), berlin.lat, berlin.lon)).toBeCloseTo(60.9, 0);
    expect(sunElevation(new Date('2026-12-21T23:00:00Z'), berlin.lat, berlin.lon)).toBeLessThan(-40);
  });

  it('is at the horizon at the computed sunset', () => {
    const { sunset } = sunTimes(new Date('2026-03-20T12:00:00Z'), 47.49, 11.1);
    expect(sunElevation(sunset!, 47.49, 11.1)).toBeCloseTo(-0.83, 1);
  });
});

describe('moon', () => {
  it('is new at the solar eclipse of 8 April 2024', () => {
    const moon = moonPhase(new Date('2024-04-08T18:21:00Z'));
    expect(moon.illumination).toBeLessThan(0.02);
    expect(moon.name).toBe('Neumond');
  });

  it('is full at the lunar eclipse of 14 March 2025', () => {
    const moon = moonPhase(new Date('2025-03-14T06:59:00Z'));
    expect(moon.illumination).toBeGreaterThan(0.98);
    expect(moon.name).toBe('Vollmond');
  });

  it('waxes after new moon and names the quarters', () => {
    const newMoon = new Date('2024-04-08T18:21:00Z').getTime();
    const day = 86_400_000;
    expect(moonPhase(new Date(newMoon + 3.5 * day))).toMatchObject({ waxing: true, name: 'Zunehmende Sichel' });
    expect(moonPhase(new Date(newMoon + 7.4 * day)).name).toBe('Erstes Viertel');
    expect(moonPhase(new Date(newMoon + 22.1 * day))).toMatchObject({ waxing: false, name: 'Letztes Viertel' });
  });

  it('draws the lit side on the right while waxing and on the left while waning', () => {
    // Crescent: limb over the right (sweep 1), terminator bulging right (sweep 0).
    expect(moonLitPath({ phase: 0.1 }, 50, 50, 10)).toMatch(/^M50 40A10 10 0 0 1 50 60A[\d.]+ 10 0 0 0 50 40Z$/);
    expect(moonLitPath({ phase: 0.9 }, 50, 50, 10)).toMatch(/^M50 40A10 10 0 0 0 50 60A[\d.]+ 10 0 0 1 50 40Z$/);
    // Full: the terminator becomes the opposite limb.
    const full = moonLitPath({ phase: 0.5 }, 50, 50, 10).match(/^M50 40A10 10 0 0 ([01]) 50 60A10 10 0 0 ([01]) 50 40Z$/);
    expect(full?.[1]).toBe(full?.[2]);
  });
});

describe('sun position', () => {
  it('stands in the south at solar noon and in the west at sunset at the equinox', () => {
    const noon = sunPosition(new Date('2026-06-21T11:07:00Z'), 52.52, 13.405);
    expect(noon.azimuth).toBeGreaterThan(178);
    expect(noon.azimuth).toBeLessThan(182);
    const { sunset } = sunTimes(new Date('2026-03-20T12:00:00Z'), 47.49, 11.1);
    const evening = sunPosition(sunset!, 47.49, 11.1);
    expect(evening.azimuth).toBeGreaterThan(269);
    expect(evening.azimuth).toBeLessThan(272);
  });

  it('sets far in the north-west at midsummer in Munich', () => {
    // At the horizon cos(azimuth) = sin(declination) / cos(latitude): 53.4° from north, a little more with refraction.
    const { sunset } = sunTimes(new Date('2026-06-21T12:00:00Z'), 48.14, 11.58);
    const position = sunPosition(sunset!, 48.14, 11.58);
    expect(position.azimuth).toBeGreaterThan(305.5);
    expect(position.azimuth).toBeLessThan(308.5);
    // The upper limb at the computed sunset (0.83° below the true horizon) is seen at the horizon; the
    // conventional 34′ and Saemundsson's 37′ for refraction differ by a few hundredths.
    expect(Math.abs(apparentSunPosition(sunset!, 48.14, 11.58).elevation + SUN_RADIUS)).toBeLessThan(0.08);
  });

  it('lifts low objects by about half a degree and high ones hardly', () => {
    expect(refraction(0)).toBeCloseTo(0.48, 1);
    expect(refraction(5)).toBeCloseTo(0.16, 1);
    expect(refraction(45)).toBeLessThan(0.02);
    expect(refraction(-3)).toBeCloseTo(refraction(-1.9), 9);
  });

  it('gives the sun’s longitude near 0° at the March equinox', () => {
    // March equinox 2026: 20 March, 14:46 UTC.
    expect(Math.abs(((sunLongitude(new Date('2026-03-20T14:46:00Z')) + 180) % 360) - 180)).toBeLessThan(0.02);
  });
});

describe('moon position', () => {
  it('matches the worked example in Meeus (1992 April 12, 0h)', () => {
    const date = new Date(Date.UTC(1992, 3, 12) - 69_000);
    const moon = moonEcliptic(date);
    expect(Math.abs(moon.longitude - 133.162655)).toBeLessThan(0.01);
    expect(Math.abs(moon.latitude - -3.229126)).toBeLessThan(0.01);
    expect(Math.abs(moon.distance - 368_409.7)).toBeLessThan(30);
    const equatorial = equatorialFromEcliptic(moon.longitude, moon.latitude, date);
    // Meeus gives the apparent place (with nutation, 0.005°): 134.688470°, 13.768368°.
    expect(Math.abs(equatorial.rightAscension - 134.68847)).toBeLessThan(0.02);
    expect(Math.abs(equatorial.declination - 13.768368)).toBeLessThan(0.02);
  });

  it('computes the sidereal time of Meeus example 12.a', () => {
    // 1987 April 10, 0h UT: 13h10m46.3668s = 197.693195°.
    expect(siderealTime(new Date(Date.UTC(1987, 3, 10)))).toBeCloseTo(197.693195, 4);
  });

  it('stands lower for an observer than for the earth’s centre, by about its parallax near the horizon', () => {
    const date = new Date('2026-12-05T18:00:00Z');
    const topo = moonPosition(date, 47.49, 11.1, 700);
    const ecliptic = moonEcliptic(date);
    const { rightAscension, declination } = equatorialFromEcliptic(ecliptic.longitude, ecliptic.latitude, date);
    const geo = horizontalFromEquatorial(siderealTime(date) + 11.1 - rightAscension, declination, 47.49);
    const parallax = Math.asin(6_378.14 / ecliptic.distance) / (Math.PI / 180);
    expect(geo.elevation - topo.elevation).toBeCloseTo(parallax * Math.cos(geo.elevation * Math.PI / 180), 1);
    expect(Math.abs(geo.azimuth - topo.azimuth)).toBeLessThan(0.3);
    expect(moonRadius(ecliptic.distance)).toBeGreaterThan(0.24);
    expect(moonRadius(ecliptic.distance)).toBeLessThan(0.28);
    // Refraction lifts it.
    expect(apparentMoonPosition(date, 47.49, 11.1, 700).elevation).toBeGreaterThan(topo.elevation);
  });
});
