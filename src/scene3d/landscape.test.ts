import { describe, expect, it } from 'vitest';
import { airShare, hazeAmount, landscapeLight, updateLandscapeLight } from './landscape';

describe('tour light', () => {
  it('lets sunny light override the cloud cover without changing the historical weather or sun direction', () => {
    const sample = { time: 0, sun: { azimuth: 145, elevation: 41 }, weather: { time: 0, temperature: 13, code: 3, cloudCover: 95 } };
    const light = landscapeLight();
    updateLandscapeLight(light, sample);
    expect(light.clouds.value).toBe(0.95);
    const sun = light.lightDir.value.clone();
    const direct = light.sunStrength.value;
    updateLandscapeLight(light, { ...sample, sunny: true });
    expect(light.clouds.value).toBe(0);
    expect(light.sunStrength.value).toBeGreaterThan(5 * direct);
    expect(light.lightDir.value.equals(sun)).toBe(true);
    expect(sample.weather.cloudCover).toBe(95);
  });

  it('renders daylight in sunny mode even on an undated route', () => {
    const light = landscapeLight();
    updateLandscapeLight(light, { time: null, sun: null, weather: null, sunny: true });
    expect(light.daylight.value).toBe(1);
    expect(light.sunDisc.value).toBe(1);
  });
});

describe('haze by air on the line of sight', () => {
  it('keeps a level view and thins the air when looking down from high above', () => {
    expect(airShare(800, 800)).toBe(1);
    expect(airShare(1_200, 600)).toBeGreaterThan(0.85);
    expect(airShare(600, 1_200)).toBe(airShare(1_200, 600));
    expect(airShare(5_000, 800)).toBeLessThan(airShare(2_000, 800));
    expect(airShare(30_300, 800)).toBeLessThan(0.08);
    // No jump where the series for tiny rises takes over (20 m).
    expect(airShare(1_000, 1_000.5)).toBeCloseTo(1, 3);
    expect(airShare(1_000, 1_020 - 1e-6)).toBeCloseTo(airShare(1_000, 1_020 + 1e-6), 6);
  });

  it('never adds haze, and a level view keeps the haze of the panorama', () => {
    for (const distance of [500, 2_000, 10_000, 50_000, 150_000, 400_000]) {
      const level = hazeAmount(distance, 0, 0);
      expect(hazeAmount(distance, 1_500, 1_500)).toBe(level);
      for (const [camera, ground] of [[1_200, 2_500], [3_000, 500], [30_000, 800], [800, 30_000]]) {
        expect(hazeAmount(distance, camera, ground)).toBeLessThanOrEqual(level);
      }
    }
    expect(hazeAmount(150_000, 1_000, 1_000)).toBeCloseTo(0.9, 6);
  });

  it('shows the overview of a long tour clearly instead of milky', () => {
    // Memory film of a 60–70 km ride in portrait: the overview is 48 km away, 29.5 km above the tour.
    expect(hazeAmount(48_000, 800, 800)).toBeGreaterThan(0.6);
    expect(hazeAmount(48_000, 30_300, 800)).toBeLessThan(0.12);
    // The ride itself: 12 km behind and 5.3 km above the tour point.
    expect(hazeAmount(12_000, 800, 800)).toBeGreaterThan(0.3);
    expect(hazeAmount(12_000, 6_100, 800)).toBeLessThan(0.15);
    // A short hike close up has no haze, before as now.
    expect(hazeAmount(1_000, 1_140, 700)).toBe(0);
  });
});
