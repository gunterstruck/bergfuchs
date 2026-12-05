import { describe, expect, it } from 'vitest';
import { moonLitPath, moonPhase } from './moon';
import { sunElevation, sunTimes } from './sun';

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
