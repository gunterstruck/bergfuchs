import { sunPosition, type SkyPosition } from '../sky/sun';
import { timeAtAlong, type TimeProfile } from '../tour/timeProfile';
import { fromLocal, type GeoPoint } from './localFrame';
import { linePoint, type DrapedLine } from './drape';

export const WEATHER_CREDIT = 'Archivwetter: Open-Meteo · open-meteo.com (CC BY 4.0)';

export interface WeatherHour {
  time: number;
  temperature: number;
  code: number;
  cloudCover: number | null;
  windSpeed?: number;
  precipitation?: number;
}

export interface AtmosphereChoice {
  sunlight: boolean;
  sunny?: boolean;
  archiveWeather?: boolean;
  previewTime?: number;
  /** Example itinerary with times estimated from distance. */
  previewTimeline?: { start: number; end: number };
  weather?: readonly WeatherHour[];
}

export interface AtmosphereSample {
  time: number | null;
  sun: SkyPosition | null;
  weather: WeatherHour | null;
  sunny?: boolean;
}

export interface TourAtmosphere {
  sample(along: number): AtmosphereSample | null;
  moments: readonly AtmosphereMoment[];
  hasTime: boolean;
  recorded: boolean;
  hasWeather: boolean;
  sunny: boolean;
}

export const MOMENT_NAMES = ['Start', 'Mitte', 'Ziel'] as const;

export interface AtmosphereMoment {
  name: (typeof MOMENT_NAMES)[number];
  along: number;
  sample: AtmosphereSample | null;
}

const HOUR = 3_600_000;
const clock = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' });
const dateFormat = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Berlin' });
const directions = ['Nord', 'Nordost', 'Ost', 'Südost', 'Süd', 'Südwest', 'West', 'Nordwest'];

export const tourClock = (time: number): string => `${clock.format(time)} Uhr`;

export const tourDate = (time: number): string => dateFormat.format(time);

function dateParts(time: number): { day: string; month: string; year: string } {
  const parts = dateFormat.formatToParts(time);
  return {
    day: parts.find((p) => p.type === 'day')?.value ?? '',
    month: parts.find((p) => p.type === 'month')?.value ?? '',
    year: parts.find((p) => p.type === 'year')?.value ?? '',
  };
}

/** A single day („12. Juli 2026“) or a range for multi-day tours („12.–14. Juli 2026“). */
export function tourDateRange(start: number, end = start): string {
  const first = Math.min(start, end);
  const last = Math.max(start, end);
  const a = dateParts(first);
  const b = dateParts(last);
  if (a.year === b.year && a.month === b.month && a.day === b.day) return tourDate(first);
  if (a.year === b.year && a.month === b.month) return `${a.day}.–${b.day}. ${a.month} ${a.year}`;
  if (a.year === b.year) return `${a.day}. ${a.month} – ${b.day}. ${b.month} ${a.year}`;
  return `${tourDate(first)} – ${tourDate(last)}`;
}

export type TourDateSource = 'gpx' | 'photos' | 'example';

export interface TourDateInfo {
  /** Formatted German date or date range, e.g. „12. Juli 2026“. */
  label: string;
  /** Where the date was found: recorded GPX, photo timestamps, or the example tour. */
  source: TourDateSource;
}

/** Finds a date for the film from GPX timestamps, photo capture times, or an example timeline. */
export function findTourDate(
  times: TimeProfile | null | undefined,
  photoTimes: readonly (number | undefined)[] = [],
  atmosphere?: Pick<TourAtmosphere, 'recorded' | 'moments'>,
): TourDateInfo | null {
  if (times && Number.isFinite(times.start)) {
    const span = times.seconds.at(-1) ?? 0;
    const end = times.start + (Number.isFinite(span) && span > 0 ? span * 1_000 : 0);
    return { label: tourDateRange(times.start, end), source: 'gpx' };
  }
  const photos = photoTimes.filter((t): t is number => typeof t === 'number' && Number.isFinite(t));
  if (photos.length) {
    return { label: tourDateRange(Math.min(...photos), Math.max(...photos)), source: 'photos' };
  }
  if (atmosphere && !atmosphere.recorded && atmosphere.moments.length) {
    const momentTimes = atmosphere.moments
      .map(({ sample }) => sample?.time)
      .filter((t): t is number => typeof t === 'number' && Number.isFinite(t));
    if (momentTimes.length) {
      return { label: tourDateRange(Math.min(...momentTimes), Math.max(...momentTimes)), source: 'example' };
    }
  }
  return null;
}

export function shortSunLabel(sun: SkyPosition): string {
  return sun.elevation < 0 ? 'Sonne unter dem Horizont' : `Sonne ${Math.round(sun.elevation)}° hoch`;
}

export function sunLabel(sun: SkyPosition): string {
  if (sun.elevation < 0) return 'Sonne unter dem Horizont';
  return `Sonne Richtung ${directions[Math.round(sun.azimuth / 45) % 8]} · ${Math.round(sun.elevation)}° über dem Horizont`;
}

function condition(code: number): string {
  if (code === 0) return 'klar';
  if (code <= 2) return 'wolkig';
  if (code === 3) return 'bedeckt';
  if (code < 50) return 'Nebel';
  if (code < 60) return code >= 56 ? 'gefrierender Nieselregen' : 'Nieselregen';
  if (code < 70) return code >= 66 ? 'gefrierender Regen' : 'Regen';
  if (code < 80) return 'Schnee';
  if (code < 90) return code >= 85 ? 'Schneeschauer' : 'Regenschauer';
  return 'Gewitter';
}

export function weatherLabel(weather: WeatherHour): string {
  return `${Math.round(weather.temperature)} °C · ${condition(weather.code)}`;
}

export type WeatherSymbol = 'sun' | 'partly' | 'cloud' | 'rain' | 'snow' | 'fog' | 'storm' | 'moon';

export function weatherSymbol(weather: WeatherHour, sun: SkyPosition | null): WeatherSymbol {
  const { code } = weather;
  if (code === 0) return sun && sun.elevation < 0 ? 'moon' : 'sun';
  if (code < 3) return 'partly';
  if (code === 3) return 'cloud';
  if (code < 50) return 'fog';
  if (code >= 95) return 'storm';
  return (code >= 70 && code < 80) || code >= 85 ? 'snow' : 'rain';
}

function weatherAt(hours: readonly WeatherHour[], time: number): WeatherHour | null {
  const index = Math.floor((time - hours[0].time) / HOUR);
  const hour = hours[index];
  // The archive may have gaps. Only use the matching hour.
  if (hour?.time === Math.floor(time / HOUR) * HOUR) return hour;
  return hours.find((item) => time >= item.time && time - item.time < HOUR) ?? null;
}

/** Use the original local position and GPX clock for both the live flight and the export. */
export function tourAtmosphere(
  choice: AtmosphereChoice,
  profile: TimeProfile | null | undefined,
  scale: number,
  center: GeoPoint,
  line: DrapedLine,
): TourAtmosphere {
  const weather = choice.archiveWeather === false ? [] : choice.weather ?? [];
  const preview = choice.previewTimeline;
  function sample(along: number): AtmosphereSample | null {
    let time: number | null | undefined;
    if (profile) {
      const metres = along / scale;
      const first = profile.along[0];
      const last = profile.along.at(-1)!;
      // The stored profile rounds to metres. Allow its rounding at the ends, but keep real gaps.
      time = timeAtAlong(profile, metres >= first - 0.5 && metres <= last + 0.5 ? Math.min(last, Math.max(first, metres)) : metres);
    } else if (preview) {
      const share = Math.max(0, Math.min(1, along / line.length));
      time = preview.start + (preview.end - preview.start) * share;
    } else time = choice.previewTime;
    if (time == null) return choice.sunny ? { time: null, sun: null, weather: null, sunny: true } : null;
    const { x, z } = linePoint(line, along);
    const { lat, lon } = fromLocal(center, x, -z);
    return {
      time,
      sun: choice.sunlight ? sunPosition(new Date(time), lat, lon) : null,
      weather: weather.length ? weatherAt(weather, time) : null,
      ...(choice.sunny && { sunny: true }),
    };
  }
  return {
    hasTime: Boolean(profile || preview || choice.previewTime !== undefined),
    recorded: Boolean(profile),
    hasWeather: weather.length > 0,
    sunny: choice.sunny === true,
    sample,
    moments: profile || preview ? MOMENT_NAMES.map((name, i) => {
      const along = i * line.length / 2;
      return { name, along, sample: sample(along) };
    }) : [],
  };
}

interface ArchiveResponse {
  hourly?: {
    time?: unknown[];
    temperature_2m?: unknown[];
    weather_code?: unknown[];
    cloud_cover?: unknown[];
    wind_speed_10m?: unknown[];
    precipitation?: unknown[];
  };
}

const measurement = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;

/** Hours are UTC. Keep only complete observations and accept missing cloud cover. */
export function readArchive(data: ArchiveResponse): WeatherHour[] {
  const hours = data.hourly;
  if (!hours || !Array.isArray(hours.time) || !Array.isArray(hours.temperature_2m) || !Array.isArray(hours.weather_code)) return [];
  return hours.time.flatMap((time, index) => {
    const temperature = hours.temperature_2m?.[index];
    const code = hours.weather_code?.[index];
    const cloud = hours.cloud_cover?.[index];
    if (typeof time !== 'number' || !Number.isFinite(time) || typeof temperature !== 'number' || !Number.isFinite(temperature)
      || typeof code !== 'number' || !Number.isInteger(code) || code < 0 || code > 99) return [];
    const cloudCover = typeof cloud === 'number' && Number.isFinite(cloud) ? Math.min(100, Math.max(0, cloud)) : null;
    const windSpeed = measurement(hours.wind_speed_10m?.[index]);
    const precipitation = measurement(hours.precipitation?.[index]);
    return [{ time: time * 1_000, temperature, code, cloudCover, ...(windSpeed !== undefined && { windSpeed }), ...(precipitation !== undefined && { precipitation }) }];
  });
}

const utcDate = (time: number): string => new Date(time).toISOString().slice(0, 10);

/** Send a regional grid point and whole days for archive weather. */
export function archiveUrl(center: GeoPoint, profile: TimeProfile): URL {
  const url = new URL('https://archive-api.open-meteo.com/v1/archive');
  const end = profile.start + (profile.seconds.at(-1) ?? 0) * 1_000;
  url.search = new URLSearchParams({
    latitude: center.lat.toFixed(1),
    longitude: center.lon.toFixed(1),
    start_date: utcDate(profile.start),
    end_date: utcDate(end),
    hourly: 'temperature_2m,weather_code,cloud_cover,wind_speed_10m,precipitation',
    timeformat: 'unixtime',
    timezone: 'GMT',
  }).toString();
  return url;
}
