import { describe, expect, it } from 'vitest';
import { archiveUrl, findTourDate, readArchive, tourAtmosphere, tourClock, tourDate, tourDateRange, weatherLabel, weatherSymbol } from './atmosphere';
import { BALDENEY_DEMO } from './baldeneyDemo';
import { drapeTour } from './drape';

const center = { lat: 52.52, lon: 13.41 };
const start = Date.UTC(2024, 5, 15, 6);
const hour = 3_600_000;
const profile = { start, seconds: [0, 7_200], along: [0, 1_000] };
const line = drapeTour([center, { lat: 52.53, lon: 13.43 }], center, 15, () => 0);

describe('tour atmosphere', () => {
  it('uses the recorded time and position along the drawn line, with local preview time for planned routes', () => {
    const recorded = tourAtmosphere({ sunlight: true, previewTime: start - hour }, profile, line.length / 1_000, center, line);
    expect(recorded).toMatchObject({ hasTime: true, recorded: true, hasWeather: false });
    expect(recorded.sample(0)?.time).toBe(start);
    expect(recorded.sample(line.length / 2)?.time).toBe(start + hour);
    expect(recorded.sample(0)?.sun?.azimuth).toBeLessThan(recorded.sample(line.length / 2)!.sun!.azimuth);
    expect(tourAtmosphere({ sunlight: true }, null, 1, center, line).sample(0)).toBeNull();
    const planned = tourAtmosphere({ sunlight: true, previewTime: start }, null, 1, center, line);
    expect(planned).toMatchObject({ hasTime: true, recorded: false });
    expect(planned.sample(line.length)?.time).toBe(start);
  });

  it('uses matching UTC hours, including gaps, and permits weather with fixed light', () => {
    const weather = readArchive({ hourly: {
      time: [start / 1_000, (start + hour) / 1_000, (start + 2 * hour) / 1_000],
      temperature_2m: [15.2, null, 16],
      weather_code: [3, null, 61],
      cloud_cover: [90, null, null],
      wind_speed_10m: [8.2, null, -2],
      precipitation: [0, null, 2.4],
    } });
    expect(weather).toHaveLength(2);
    const atmosphere = tourAtmosphere({ sunlight: false, weather }, profile, line.length / 1_000, center, line);
    expect(atmosphere.sample(0)).toEqual({ time: start, weather: weather[0], sun: null });
    expect(atmosphere.sample(line.length / 2)?.weather).toBeNull();
    expect(weatherLabel(weather[1])).toBe('16 °C · Regen');
    expect(weather[0]).toMatchObject({ windSpeed: 8.2, precipitation: 0 });
    expect(weather[1]).toMatchObject({ precipitation: 2.4 });
    expect(weather[1].windSpeed).toBeUndefined();
    expect(weatherSymbol(weather[0], null)).toBe('cloud');
    expect(weatherSymbol(weather[1], null)).toBe('rain');
    expect(weatherSymbol({ ...weather[1], code: 0 }, { azimuth: 180, elevation: -1 })).toBe('moon');
  });

  it('requests a regional point and whole UTC days without route data', () => {
    const url = archiveUrl(center, { ...profile, seconds: [0, 86_400] });
    expect(url.searchParams.get('latitude')).toBe('52.5');
    expect(url.searchParams.get('longitude')).toBe('13.4');
    expect(url.searchParams.get('start_date')).toBe('2024-06-15');
    expect(url.searchParams.get('end_date')).toBe('2024-06-16');
    expect(url.searchParams.get('timeformat')).toBe('unixtime');
    expect(url.searchParams.get('hourly')).toContain('wind_speed_10m,precipitation');
  });

  it('uses archived conditions by default and lets users disable them without affecting tour time', () => {
    const weather = [{ time: start, temperature: 16, code: 3, cloudCover: 95 }];
    const scale = line.length / 1_000;
    expect(tourAtmosphere({ sunlight: true, weather }, profile, scale, center, line).sample(0)?.weather).toBe(weather[0]);
    const disabled = tourAtmosphere({ sunlight: true, weather, archiveWeather: false }, profile, scale, center, line);
    expect(disabled.hasWeather).toBe(false);
    expect(disabled.sample(0)).toMatchObject({ time: start, weather: null });
    expect(tourAtmosphere({ sunlight: true, sunny: true }, null, scale, center, line).sample(0))
      .toEqual({ time: null, sun: null, weather: null, sunny: true });
  });

  it('shares the three Baldeneysee preview times and bundled archive hours with the flight and film', () => {
    const { previewTimeline, weather } = BALDENEY_DEMO;
    const atmosphere = tourAtmosphere({ sunlight: true, previewTimeline, weather }, null, 1, center, line);
    expect(atmosphere.recorded).toBe(false);
    expect(atmosphere.moments.map(({ name }) => name)).toEqual(['Start', 'Mitte', 'Ziel']);
    expect(atmosphere.moments.map(({ sample }) => tourClock(sample!.time!))).toEqual(['18:45 Uhr', '20:00 Uhr', '21:15 Uhr']);
    expect(atmosphere.moments.map(({ sample }) => sample?.weather?.cloudCover)).toEqual([79, 62, 30]);
    expect(atmosphere.moments[0].sample!.sun!.elevation).toBeGreaterThan(atmosphere.moments[2].sample!.sun!.elevation);
    expect(atmosphere.moments.map(({ sample }) => sample)).toEqual([0, line.length / 2, line.length].map(atmosphere.sample));
    const noWeather = tourAtmosphere({ sunlight: true, previewTimeline, weather, archiveWeather: false }, null, 1, center, line);
    expect(noWeather.moments[2].sample).toMatchObject({ time: previewTimeline.end, weather: null });
  });

  it('keeps GPS coverage gaps unknown and tolerates metre rounding at the finish', () => {
    const partial = { ...profile, along: [50, 900] };
    const atmosphere = tourAtmosphere({ sunlight: true }, partial, line.length / 1_000, center, line);
    expect(atmosphere.moments.map(({ sample }) => sample?.time != null)).toEqual([false, true, false]);
    const almost = tourAtmosphere({ sunlight: true }, profile, line.length / 1_000.4, center, line);
    expect(almost.moments[2].sample?.time).toBe(start + 2 * hour);
  });

  it('formats tour dates and finds a date from GPX, photos or the example timeline (never a synthetic sun preview)', () => {
    expect(tourDate(start)).toBe('15. Juni 2024');
    expect(tourDateRange(start, start + 2 * hour)).toBe('15. Juni 2024');
    expect(tourDateRange(start, start + 2 * 24 * hour)).toBe('15.–17. Juni 2024');
    expect(tourDateRange(Date.UTC(2024, 5, 30, 10), Date.UTC(2024, 6, 2, 10))).toBe('30. Juni – 2. Juli 2024');
    expect(tourDateRange(Date.UTC(2025, 11, 30, 10), Date.UTC(2026, 0, 2, 10))).toBe('30. Dezember 2025 – 2. Januar 2026');

    // Recorded GPX takes precedence over photo dates.
    expect(findTourDate(profile, [Date.UTC(2022, 11, 18, 16)])).toEqual({ label: '15. Juni 2024', source: 'gpx' });
    // Planned GPX without times falls back to photo timestamps (EXIF or filename).
    expect(findTourDate(null, [undefined, Date.UTC(2022, 11, 18, 16, 1, 21)])).toEqual({ label: '18. Dezember 2022', source: 'photos' });
    // Demo timeline carries the bundled example date.
    const demoAtmo = tourAtmosphere({ sunlight: true, previewTimeline: BALDENEY_DEMO.previewTimeline }, null, 1, center, line);
    expect(findTourDate(null, [], demoAtmo)).toEqual({ label: '12. Juli 2026', source: 'example' });
    // Synthetic sun preview time alone does not invent a tour date.
    const previewOnly = tourAtmosphere({ sunlight: true, previewTime: start }, null, 1, center, line);
    expect(findTourDate(null, [], previewOnly)).toBeNull();
  });
});
