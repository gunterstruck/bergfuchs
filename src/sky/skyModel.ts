/**
 * Everything the screen shows of sun and moon at one moment and place: where they stand, whether
 * the terrain hides them, their path across the day and the sentences of the sky bar. The costly
 * parts (paths, the day's events, the sentences) are computed once a minute and for each new
 * horizon; the positions every few seconds.
 */
import type { HorizonProfile } from '../terrain/horizonProfile';
import { moonPhase, type MoonPhase } from './moon';
import {
  bodyState, clearance, dayEvents, dayPath, localDayStart, terrainHorizon,
  type DayEvents, type HorizonAt, type PathPoint, type RidgeSummit, type SkyBody, type SkyObserver,
} from './skyEvents';
import { bodySentence, moonText, sunDayText, type SkyContext } from './skyText';

export interface BodyView {
  body: SkyBody;
  azimuth: number;
  /** Apparent elevation of the centre (refraction included), degrees. */
  elevation: number;
  /** Half the apparent diameter, degrees. */
  radius: number;
  /** The upper limb stands above the terrain line. */
  visible: boolean;
  /** Above a flat horizon (it is day for the sun, the moon is up somewhere). */
  up: boolean;
}

export interface SkySnapshot {
  time: Date;
  sun: BodyView;
  moon: BodyView;
  phase: MoonPhase;
  sunPath: PathPoint[];
  moonPath: PathPoint[];
  sunEvents: DayEvents;
  /** „Die Sonne verschwindet um 16:42 hinter dem Grat bei Kramerspitz (7,2 km).“ */
  sunText: string;
  /** „Über dem Grat 08:12–16:42 · im Flachland 07:51–16:19“ */
  sunDayText: string;
  moonText: string;
  /** „Zunehmender Mond · 63 % beleuchtet“ */
  phaseText: string;
}

export interface SkyPlace {
  observer: SkyObserver;
  profile: HorizonProfile | null;
  summits: readonly RidgeSummit[];
}

function bodyView(body: SkyBody, time: Date, observer: SkyObserver, horizonAt: HorizonAt): BodyView {
  const state = bodyState(body, time, observer);
  return {
    body,
    azimuth: state.azimuth,
    elevation: state.elevation,
    radius: state.radius,
    visible: clearance(state, horizonAt) >= 0,
    up: state.elevation + state.radius >= 0,
  };
}

interface Slow {
  key: string;
  sunPath: PathPoint[];
  moonPath: PathPoint[];
  sunEvents: DayEvents;
  sunText: string;
  sunDayText: string;
  moonText: string;
  phase: MoonPhase;
  phaseText: string;
}

/** Positions follow every 5 s (the sun moves a twentieth of its width); texts and paths every minute. */
const FAST_MS = 5_000;
const SLOW_MS = 60_000;

/** Caches the snapshot for the place: ask as often as you like. */
export class SkyModel {
  private profile: HorizonProfile | null = null;
  private horizonAt: HorizonAt = terrainHorizon(null);
  private slow: Slow | null = null;
  private day: { key: string; sunPath: PathPoint[]; moonPath: PathPoint[]; sunEvents: DayEvents } | null = null;
  private fast: { key: string; snapshot: SkySnapshot } | null = null;

  snapshot(place: SkyPlace, time: Date): SkySnapshot {
    if (place.profile !== this.profile) {
      this.profile = place.profile;
      this.horizonAt = terrainHorizon(place.profile);
      this.slow = null;
      this.fast = null;
      this.day = null;
    }
    const { observer } = place;
    // About 100 m: the sky does not change, the horizon is the one passed.
    const where = `${observer.lat.toFixed(3)},${observer.lon.toFixed(3)},${Math.round(observer.height / 50)},${place.summits.length}`;
    const slowKey = `${where}|${Math.floor(time.getTime() / SLOW_MS)}`;
    if (this.slow?.key !== slowKey) this.slow = this.computeSlow(place, new Date(Math.floor(time.getTime() / SLOW_MS) * SLOW_MS), slowKey);
    const fastKey = `${slowKey}|${Math.floor(time.getTime() / FAST_MS)}`;
    if (this.fast?.key !== fastKey) {
      const at = new Date(Math.floor(time.getTime() / FAST_MS) * FAST_MS);
      const slow = this.slow;
      this.fast = {
        key: fastKey,
        snapshot: {
          time: at,
          sun: bodyView('sun', at, observer, this.horizonAt),
          moon: bodyView('moon', at, observer, this.horizonAt),
          phase: slow.phase,
          sunPath: slow.sunPath,
          moonPath: slow.moonPath,
          sunEvents: slow.sunEvents,
          sunText: slow.sunText,
          sunDayText: slow.sunDayText,
          moonText: slow.moonText,
          phaseText: slow.phaseText,
        },
      };
    }
    return this.fast.snapshot;
  }

  private computeSlow(place: SkyPlace, time: Date, key: string): Slow {
    const { observer } = place;
    const context: SkyContext = { observer, profile: place.profile, horizonAt: this.horizonAt, summits: place.summits };
    // Paths and the day's events only change with the day (and the place).
    const dayKey = `${key.split('|')[0]}|${localDayStart(time).getTime()}`;
    if (this.day?.key !== dayKey) {
      this.day = {
        key: dayKey,
        sunPath: dayPath('sun', observer, this.horizonAt, time),
        moonPath: dayPath('moon', observer, this.horizonAt, time),
        sunEvents: dayEvents('sun', observer, this.horizonAt, time),
      };
    }
    const { sunPath, moonPath, sunEvents } = this.day;
    return {
      key,
      sunPath,
      moonPath,
      sunEvents,
      sunText: bodySentence('sun', time, context),
      sunDayText: sunDayText(sunEvents),
      moonText: bodySentence('moon', time, context),
      phase: moonPhase(time),
      phaseText: moonText(time),
    };
  }
}

/** The summits that can name a ridge: peaks and hills, not towers or buildings. */
export function ridgeSummits(pois: readonly { name: string; kind?: string; bearing: number; distance: number }[]): RidgeSummit[] {
  return pois
    .filter((poi) => poi.kind === undefined || poi.kind === 'peak' || poi.kind === 'hill')
    .map(({ name, bearing, distance }) => ({ name, bearing, distance }));
}
