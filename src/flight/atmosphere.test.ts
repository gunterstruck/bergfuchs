import { describe, expect, it } from 'vitest';
import { archiveUrl, readArchive, tourAtmosphere, weatherChanged, weatherLabel } from './atmosphere';
import { drapeTour } from './drape';

const center = { lat: 52.52, lon: 13.41 };
const start = Date.UTC(2024, 5, 15, 6);
const hour = 3_600_000;
const profile = { start, seconds: [0, 7_200], along: [0, 1_000] };
const line = drapeTour([center, { lat: 52.53, lon: 13.43 }], center, 15, () => 0);

describe('tour atmosphere', () => {
  it('uses the recorded time and position along the drawn line, with local preview time for planned routes', () => {
    const recorded = tourAtmosphere({ sunlight: true, previewTime: start - hour }, profile, line.length / 1_000, center, line);
    expect(recorded.sample(0)?.time).toBe(start);
    expect(recorded.sample(line.length / 2)?.time).toBe(start + hour);
    expect(recorded.sample(0)?.sun?.azimuth).toBeLessThan(recorded.sample(line.length / 2)!.sun!.azimuth);
    expect(tourAtmosphere({ sunlight: true }, null, 1, center, line).sample(0)).toBeNull();
    const planned = tourAtmosphere({ sunlight: true, previewTime: start }, null, 1, center, line);
    expect(planned.sample(line.length)?.time).toBe(start);
  });

  it('uses matching UTC hours, including gaps, and permits weather with fixed light', () => {
    const weather = readArchive({ hourly: {
      time: [start / 1_000, (start + hour) / 1_000, (start + 2 * hour) / 1_000],
      temperature_2m: [15.2, null, 16],
      weather_code: [3, null, 61],
      cloud_cover: [90, null, null],
    } });
    expect(weather).toHaveLength(2);
    const atmosphere = tourAtmosphere({ sunlight: false, weather }, profile, line.length / 1_000, center, line);
    expect(atmosphere.sample(0)).toEqual({ time: start, weather: weather[0], sun: null });
    expect(atmosphere.sample(line.length / 2)?.weather).toBeNull();
    expect(weatherLabel(weather[1])).toBe('16 °C · Regen');
    expect(weatherChanged(weather[0], weather[1])).toBe(true);
    expect(weatherChanged(weather[0], { ...weather[0], temperature: 16 })).toBe(false);
  });

  it('requests a regional point and whole UTC days without route data', () => {
    const url = archiveUrl(center, { ...profile, seconds: [0, 86_400] });
    expect(url.searchParams.get('latitude')).toBe('52.5');
    expect(url.searchParams.get('longitude')).toBe('13.4');
    expect(url.searchParams.get('start_date')).toBe('2024-06-15');
    expect(url.searchParams.get('end_date')).toBe('2024-06-16');
    expect(url.searchParams.get('timeformat')).toBe('unixtime');
  });
});
