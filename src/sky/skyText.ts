/**
 * Sentences for the sky bar: when sun and moon come out over the ridge or disappear behind it, and
 * where. Times in the device's time zone.
 */
import type { HorizonProfile } from '../terrain/horizonProfile';
import { compassName, formatDistance, formatNumber } from '../ui/describe';
import { moonPhase } from './moon';
import {
  clearance, bodyState, crossingPlace, horizonCrossings, nextCrossing, FLAT_HORIZON,
  type DayEvents, type HorizonAt, type RidgeSummit, type SkyBody, type SkyCrossing, type SkyObserver,
} from './skyEvents';

const CLOCK = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });

/** „16:42“ */
export function clock(date: Date): string {
  return CLOCK.format(date);
}

function dayNumber(date: Date): number {
  return Math.round(new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() / 86_400_000);
}

/** „um 16:42“, „morgen um 08:12“, „heute Nacht um 01:12“ is not needed: the next day is „morgen“. */
export function when(date: Date, reference: Date): string {
  const days = dayNumber(date) - dayNumber(reference);
  const prefix = days === 1 ? 'morgen ' : days === -1 ? 'gestern ' : days > 1 ? `in ${days} Tagen ` : '';
  return `${prefix}um ${clock(date)}`;
}

export interface SkyContext {
  observer: SkyObserver;
  /** The computed horizon (null: a flat one). */
  profile: HorizonProfile | null;
  horizonAt: HorizonAt;
  /** Visible summits, to name the ridge. */
  summits: readonly RidgeSummit[];
}

const SUBJECT: Record<SkyBody, string> = { sun: 'Die Sonne', moon: 'Der Mond' };

/** Below this height of the terrain line (degrees), or this close to the calendar time, it is a plain rise or set. */
const FLAT_ELEVATION = 0.4;
const FLAT_MINUTES = 4;

/** Is the crossing about where a flat horizon would put it (open land, a summit's wide view)? */
export function isPlainCrossing(body: SkyBody, crossing: SkyCrossing, context: SkyContext): boolean {
  if (context.horizonAt(crossing.azimuth) < FLAT_ELEVATION) return true;
  const around = 3 * 3_600_000;
  const flat = horizonCrossings(body, context.observer, FLAT_HORIZON, new Date(crossing.time.getTime() - around), new Date(crossing.time.getTime() + around), 4)
    .filter((other) => other.rising === crossing.rising);
  return flat.some((other) => Math.abs(other.time.getTime() - crossing.time.getTime()) < FLAT_MINUTES * 60_000);
}

/** „hinter dem Grat bei Kramerspitz (7,2 km)“ or „hinter dem Grat im Südwesten (12 km)“. */
export function ridgeText(azimuth: number, context: SkyContext): string {
  const place = crossingPlace(azimuth, context.profile, context.summits);
  const where = place.summit ? `bei ${place.summit.name}` : `im ${compassName(azimuth)}`;
  const distance = Number.isFinite(place.distance) ? ` (${formatDistance(place.distance)})` : '';
  return `hinter dem Grat ${where}${distance}`;
}

/** One sentence for a crossing: „Die Sonne verschwindet um 16:42 hinter dem Grat bei Kramerspitz (7,2 km).“ */
export function crossingSentence(body: SkyBody, crossing: SkyCrossing, context: SkyContext, reference: Date): string {
  const time = when(crossing.time, reference);
  if (isPlainCrossing(body, crossing, context)) return `${SUBJECT[body]} geht ${time} ${crossing.rising ? 'auf' : 'unter'}.`;
  return crossing.rising
    ? `${SUBJECT[body]} kommt ${time} ${ridgeText(crossing.azimuth, context)} hervor.`
    : `${SUBJECT[body]} verschwindet ${time} ${ridgeText(crossing.azimuth, context)}.`;
}

/** What happens next with the body, seen from the reference time. */
export function bodySentence(body: SkyBody, reference: Date, context: SkyContext): string {
  const next = nextCrossing(body, context.observer, context.horizonAt, reference);
  if (next) return crossingSentence(body, next, context, reference);
  const above = clearance(bodyState(body, reference, context.observer), context.horizonAt) >= 0;
  return above ? `${SUBJECT[body]} bleibt über dem Grat.` : `${SUBJECT[body]} bleibt hinter den Bergen.`;
}

/** „Über dem Grat 08:12–16:42 · im Flachland 07:51–16:19“ for the sun's day. */
export function sunDayText(events: DayEvents): string {
  const span = (from: SkyCrossing | null, to: SkyCrossing | null) => (from && to ? `${clock(from.time)}–${clock(to.time)}` : '');
  const terrain = span(events.appear, events.disappear);
  const flat = span(events.rise, events.set);
  if (!terrain) return events.minutesVisible > 0 ? 'Heute den ganzen Tag über dem Grat.' : 'Heute bleibt sie hinter den Bergen.';
  if (!flat || terrain === flat) return `Heute ${terrain}.`;
  return `Über dem Grat ${terrain} · im Flachland ${flat}`;
}

/** „Zunehmender Mond · 63 % beleuchtet“ */
export function moonText(date: Date): string {
  const phase = moonPhase(date);
  return `${phase.name} · ${formatNumber(phase.illumination * 100)} % beleuchtet`;
}
