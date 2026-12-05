/**
 * Sun and moon against the real terrain: when they come out over the ridge and when they disappear
 * behind it, which summit stands there, and their path across the day. The terrain line is the
 * horizon the worker computed (with earth curvature and terrestrial refraction); sun and moon are
 * compared by their upper limb, as seen (with refraction). Pure functions.
 */
import { skylineAt, skylineDistanceAt, type HorizonProfile } from '../terrain/horizonProfile';
import { apparentMoonPosition, moonRadius } from './moon';
import { apparentSunPosition, SUN_RADIUS, type SkyPosition } from './sun';

export type SkyBody = 'sun' | 'moon';

export interface SkyObserver {
  lat: number;
  lon: number;
  /** Eye height above sea level in m. */
  height: number;
}

export interface BodyState extends SkyPosition {
  /** Half the apparent diameter in degrees. */
  radius: number;
}

/** Where sun or moon stands as seen (refraction included) and how large it is. */
export function bodyState(body: SkyBody, date: Date, observer: SkyObserver): BodyState {
  if (body === 'sun') return { ...apparentSunPosition(date, observer.lat, observer.lon), radius: SUN_RADIUS };
  const moon = apparentMoonPosition(date, observer.lat, observer.lon, observer.height);
  return { azimuth: moon.azimuth, elevation: moon.elevation, radius: moonRadius(moon.distance) };
}

/** Elevation of the terrain line (degrees) in a direction. */
export type HorizonAt = (azimuth: number) => number;

/** The terrain line of a computed horizon; without one (or outside it) the flat horizon at 0°. */
export function terrainHorizon(profile: HorizonProfile | null): HorizonAt {
  if (!profile) return () => 0;
  return (azimuth) => {
    const elevation = skylineAt(profile, azimuth);
    return Number.isNaN(elevation) ? 0 : elevation;
  };
}

/** The flat horizon, as in a calendar's sunrise and sunset. */
export const FLAT_HORIZON: HorizonAt = () => 0;

/** How far (degrees) the upper limb stands above the terrain line; negative while hidden. */
export function clearance(state: BodyState, horizonAt: HorizonAt): number {
  return state.elevation + state.radius - horizonAt(state.azimuth);
}

export interface SkyCrossing {
  time: Date;
  /** Direction where it happens. */
  azimuth: number;
  /** True where the body comes out over the terrain, false where it disappears. */
  rising: boolean;
}

const MINUTE = 60_000;

/**
 * Every moment between `from` and `to` where the body comes out over the terrain line or disappears
 * behind it: sampled every `stepMinutes`, then narrowed down to a few seconds. A summit narrower than
 * the step that the sun passes behind can be missed; two minutes are half a sun's width.
 */
export function horizonCrossings(body: SkyBody, observer: SkyObserver, horizonAt: HorizonAt, from: Date, to: Date, stepMinutes = 2): SkyCrossing[] {
  const step = stepMinutes * MINUTE;
  const valueAt = (time: number) => clearance(bodyState(body, new Date(time), observer), horizonAt);
  const out: SkyCrossing[] = [];
  let t0 = from.getTime();
  let v0 = valueAt(t0);
  for (let t1 = t0 + step; t0 < to.getTime(); t1 += step) {
    const end = Math.min(t1, to.getTime());
    const v1 = valueAt(end);
    if ((v0 < 0) !== (v1 < 0)) {
      let lo = t0;
      let hi = end;
      while (hi - lo > 5_000) {
        const mid = (lo + hi) / 2;
        if ((valueAt(mid) < 0) === (v0 < 0)) lo = mid;
        else hi = mid;
      }
      const time = new Date(Math.round((lo + hi) / 2));
      out.push({ time, azimuth: bodyState(body, time, observer).azimuth, rising: v0 < 0 });
    }
    t0 = end;
    v0 = v1;
  }
  return out;
}

/** Midnight at the start of the local day of a moment (the device's time zone). */
export function localDayStart(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export interface DayEvents {
  /** First time the body comes out over the terrain today, last time it disappears behind it. */
  appear: SkyCrossing | null;
  disappear: SkyCrossing | null;
  /** Rise and set over a flat horizon, as in the calendar. */
  rise: SkyCrossing | null;
  set: SkyCrossing | null;
  /** Minutes above the terrain on this day. */
  minutesVisible: number;
}

/** The body's day at this place: over the terrain and over a flat horizon (local calendar day). */
export function dayEvents(body: SkyBody, observer: SkyObserver, horizonAt: HorizonAt, date: Date): DayEvents {
  const start = localDayStart(date);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
  const terrain = horizonCrossings(body, observer, horizonAt, start, end);
  const flat = horizonCrossings(body, observer, FLAT_HORIZON, start, end);
  let minutesVisible = 0;
  let since = clearance(bodyState(body, start, observer), horizonAt) >= 0 ? start.getTime() : null;
  for (const crossing of terrain) {
    if (crossing.rising) since = crossing.time.getTime();
    else if (since !== null) {
      minutesVisible += (crossing.time.getTime() - since) / MINUTE;
      since = null;
    }
  }
  if (since !== null) minutesVisible += (end.getTime() - since) / MINUTE;
  return {
    appear: terrain.find((crossing) => crossing.rising) ?? null,
    disappear: [...terrain].reverse().find((crossing) => !crossing.rising) ?? null,
    rise: flat.find((crossing) => crossing.rising) ?? null,
    set: [...flat].reverse().find((crossing) => !crossing.rising) ?? null,
    minutesVisible: Math.round(minutesVisible),
  };
}

/** The next time after `from` (within `hours`) the body comes out or disappears. */
export function nextCrossing(body: SkyBody, observer: SkyObserver, horizonAt: HorizonAt, from: Date, hours = 30): SkyCrossing | null {
  return horizonCrossings(body, observer, horizonAt, from, new Date(from.getTime() + hours * 3_600_000))[0] ?? null;
}

/** A summit near the line of the horizon (from the visible summits of the horizon worker). */
export interface RidgeSummit {
  name: string;
  bearing: number;
  distance: number;
}

export interface CrossingPlace {
  /** The summit on the ridge there, if one stands close by. */
  summit: RidgeSummit | null;
  /** Distance to the ridge in m (NaN without terrain). */
  distance: number;
  /** Height of the terrain line there in degrees. */
  elevation: number;
}

/**
 * What stands where the body crosses the terrain line: the ridge's distance and the summit on it,
 * if one is within 2° to the side (or a little more for a near ridge) and about as far away.
 */
export function crossingPlace(azimuth: number, profile: HorizonProfile | null, summits: readonly RidgeSummit[]): CrossingPlace {
  if (!profile) return { summit: null, distance: Number.NaN, elevation: 0 };
  const distance = skylineDistanceAt(profile, azimuth);
  const elevation = skylineAt(profile, azimuth);
  let best: RidgeSummit | null = null;
  let bestScore = Infinity;
  const window = Math.max(2, Math.min(5, 60_000 / Math.max(distance, 1)));
  for (const summit of summits) {
    const side = Math.abs(((summit.bearing - azimuth + 540) % 360) - 180);
    const ratio = Math.abs(summit.distance - distance) / Math.max(summit.distance, distance);
    if (side > window || ratio > 0.35) continue;
    const score = side / window + ratio / 0.35;
    if (score < bestScore) {
      bestScore = score;
      best = summit;
    }
  }
  return { summit: best, distance, elevation: Number.isNaN(elevation) ? 0 : elevation };
}

export interface PathPoint extends SkyPosition {
  time: Date;
  /** Above the terrain line (upper limb). */
  visible: boolean;
  /** The local hour if this point is on a full hour. */
  hour: number | null;
}

/** The body's path across the local day, every `stepMinutes`, where it is above −2° (dawn to dusk). */
export function dayPath(body: SkyBody, observer: SkyObserver, horizonAt: HorizonAt, date: Date, stepMinutes = 10): PathPoint[] {
  const start = localDayStart(date);
  const points: PathPoint[] = [];
  for (let minutes = 0; minutes <= 24 * 60; minutes += stepMinutes) {
    const time = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 0, minutes);
    const state = bodyState(body, time, observer);
    if (state.elevation < -2) continue;
    points.push({
      time,
      azimuth: state.azimuth,
      elevation: state.elevation,
      visible: clearance(state, horizonAt) >= 0,
      hour: time.getMinutes() === 0 && minutes < 24 * 60 ? time.getHours() : null,
    });
  }
  return points;
}
