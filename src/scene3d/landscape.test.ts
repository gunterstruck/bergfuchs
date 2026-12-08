import { describe, expect, it } from 'vitest';
import { landscapeLight, updateLandscapeLight } from './landscape';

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
