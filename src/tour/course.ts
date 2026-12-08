/**
 * Staying on course along the active tour: which way the tour goes on from here, whether you have
 * left it, where its line bends clearly, whether you follow it the wrong way round, and the finish.
 *
 * A GPX file holds only the line, no junctions. So the hints come where the line itself bends, not
 * at every fork: where the tour goes straight on past a junction, nothing is said.
 * Pure logic without DOM; voice and vibration live in courseVoice.ts.
 */
import { initialBearing } from '../geo/bearing';
import { signedAngleDifference } from '../geo/angles';
import { TourGeometry, type TourPosition } from './tour';

const RAD = Math.PI / 180;
const METERS_PER_DEGREE = 111_320;

/** Off the tour: farther than this from its line (m), or one and a half times the GPS accuracy if that is more. */
export const OFF_TOUR = 40;
/** Back on the tour: this close to the line (m), or as close as the GPS accuracy allows (at most 35 m). */
export const BACK_ON = 25;
/** How long a change must last before it counts (ms): a GPS jump is no departure. */
export const LEAVE_AFTER = 4_000;
export const RETURN_AFTER = 2_000;
/** The finish counts within this distance (m), the same as in the tour bar. */
export const ARRIVE = 40;
/** At least this much of the tour (m) must lie behind you on this visit before the arrival is announced. */
export const ARRIVE_AFTER = 100;
/** Gone back this far along the tour (m) from the farthest point: the wrong way round. */
export const WRONG_WAY = 50;
/** Moved on at least this far (m) within PROGRESS_WINDOW: going forward. */
const FORWARD = 10;
const PROGRESS_WINDOW = 20_000;
/** A bend of at least this angle (degrees) gets a hint. */
export const TURN_MIN = 45;
/** Length of the line before and after a bend that the angle is measured over (m). */
export const TURN_WINDOW = 30;
const TURN_STEP = 5;
/** Ends this close together (m) around a turn of 150° or more: the tour comes back the same way. */
const U_TURN_GAP = 8;

export type TurnKind = 'slight-left' | 'left' | 'sharp-left' | 'slight-right' | 'right' | 'sharp-right' | 'u-turn';

export interface Turn {
  /** Metres from the start of the tour. */
  along: number;
  /** Change of direction in degrees: positive to the right, negative to the left. */
  angle: number;
  kind: TurnKind;
}

/** How the bar says it: „In 40 m halb links“. */
export const TURN_WORDS: Record<TurnKind, string> = {
  'slight-left': 'halb links',
  left: 'links',
  'sharp-left': 'scharf links',
  'slight-right': 'halb rechts',
  right: 'rechts',
  'sharp-right': 'scharf rechts',
  'u-turn': 'umkehren',
};

export function turnKind(angle: number, sameWayBack: boolean): TurnKind {
  const amount = Math.abs(angle);
  if (amount >= 150 && sameWayBack) return 'u-turn';
  const side = angle > 0 ? 'right' : 'left';
  if (amount >= 120) return `sharp-${side}`;
  if (amount >= 70) return side;
  return `slight-${side}`;
}

/**
 * The clear bends of the tour line. Every 5 m along the line, the direction of the 30 m before is
 * compared with the direction of the 30 m after; where that change peaks at 45° or more, there is a
 * turn. Curves within the window count as one turn, wiggles of a few metres do not count at all.
 */
export function findTurns(tour: TourGeometry, window = TURN_WINDOW, minAngle = TURN_MIN): Turn[] {
  if (tour.sections.length > 1) {
    return tour.sections.flatMap(({ first, last }) =>
      findTurns(new TourGeometry(tour.points.slice(first, last + 1)), window, minAngle)
        .map((turn) => ({ ...turn, along: tour.along[first] + turn.along })));
  }
  const n = Math.floor(tour.length / TURN_STEP) + 1;
  const k = Math.round(window / TURN_STEP);
  if (n < 2 * k + 1) return [];
  const origin = tour.points[0];
  const cos0 = Math.cos(origin.lat * RAD);
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    const p = tour.at(i * TURN_STEP);
    x[i] = (p.lon - origin.lon) * METERS_PER_DEGREE * cos0;
    y[i] = (p.lat - origin.lat) * METERS_PER_DEGREE;
  }
  const angle = new Float64Array(n);
  for (let i = k; i < n - k; i += 1) {
    const before = Math.atan2(x[i] - x[i - k], y[i] - y[i - k]) / RAD;
    const after = Math.atan2(x[i + k] - x[i], y[i + k] - y[i]) / RAD;
    angle[i] = signedAngleDifference(after, before);
  }
  const turns: Turn[] = [];
  for (let i = k; i < n - k; i += 1) {
    const amount = Math.abs(angle[i]);
    if (amount < minAngle) continue;
    // A peak: larger than the angles just before, at least as large as those just after (the first of a plateau).
    let peak = true;
    for (let j = Math.max(k, i - k); j <= Math.min(n - k - 1, i + k) && peak; j += 1) {
      if (j < i ? Math.abs(angle[j]) >= amount : j > i && Math.abs(angle[j]) > amount) peak = false;
    }
    if (!peak) continue;
    // A plateau (the way back on the same line keeps the angle for a few steps): the turn is in its middle.
    let end = i;
    while (end + 1 < n - k && Math.abs(Math.abs(angle[end + 1]) - amount) <= 2) end += 1;
    const c = Math.round((i + end) / 2);
    // How much the way turns in all: the legs beyond the window tell for a curve drawn out over it.
    let total = angle[i];
    const a = Math.max(0, c - 2 * k);
    const b = Math.min(n - 1, c + 2 * k);
    if (c - k - a >= k / 2 && b - c - k >= k / 2) {
      const before = Math.atan2(x[c - k] - x[a], y[c - k] - y[a]) / RAD;
      const after = Math.atan2(x[b] - x[c + k], y[b] - y[c + k]) / RAD;
      let far = signedAngleDifference(after, before);
      // Straight back: ±180° are the same, the side comes from the bend itself.
      if (Math.abs(far) > 179) far = 180 * Math.sign(total);
      if (Math.sign(far) === Math.sign(total) && Math.abs(far) > Math.abs(total)) total = far;
    }
    const gap = Math.hypot(x[c + k] - x[c - k], y[c + k] - y[c - k]);
    turns.push({ along: c * TURN_STEP, angle: total, kind: turnKind(total, gap < U_TURN_GAP) });
  }
  return turns;
}

export type CourseState = 'approach' | 'on' | 'off' | 'wrong-way' | 'arrived';

export type CourseEvent =
  | { kind: 'joined' | 'off' | 'back' | 'wrong-way' | 'arrived' }
  | { kind: 'turn'; turn: Turn };

export interface CourseView {
  /** approach: not on the tour yet on this visit; on; off: left it; wrong-way; arrived. */
  state: CourseState;
  /** Which way to go from here (degrees from north), null without a position or at the finish. */
  bearing: number | null;
  /** The next bend within reach, and how far ahead it is (m). */
  turn: { turn: Turn; distance: number } | null;
  /** Distance from the line (m), null without a position. */
  offset: number | null;
}

/** How far ahead a bend is announced (m): about eight seconds before, at least 25 m, at most 100 m. */
export function announceDistance(speed: number | null): number {
  if (speed === null || !Number.isFinite(speed) || speed <= 0) return 35;
  return Math.max(25, Math.min(100, speed * 8));
}

/** Where the arrow aims while on the tour (m ahead): 25 m on foot, farther when riding. */
function lookahead(speed: number | null): number {
  return speed === null ? 25 : Math.max(25, Math.min(60, speed * 5));
}

/**
 * The state of following one tour. step() is called on every frame with the latest position on the
 * tour; it returns what happened just now (once per happening), and `view` says how things stand.
 */
export class Course {
  readonly turns: Turn[];
  view: CourseView = { state: 'approach', bearing: null, turn: null, offset: null };
  private state: CourseState = 'approach';
  /** A change of state that waits for LEAVE_AFTER or RETURN_AFTER, and since when. */
  private pending: { to: 'off' | 'on'; since: number } | null = null;
  /** Recent positions along the tour while on it: speed and direction. */
  private history: { along: number; time: number }[] = [];
  /** The farthest point along the tour reached since joining (or since going forward again). */
  private peak = 0;
  /** Metres of the tour covered on this visit. */
  private covered = 0;
  /** Index of the last turn announced or passed. */
  private announced = -1;

  constructor(private readonly tour: TourGeometry, turns?: Turn[]) {
    this.turns = turns ?? findTurns(tour);
  }

  /**
   * `fresh` marks a new GPS fix (between fixes the position stays the same); `accuracy` is the GPS
   * accuracy in metres; `now` in milliseconds.
   */
  step(here: { lat: number; lon: number } | null, position: TourPosition | null, accuracy: number, now: number, fresh: boolean): CourseEvent[] {
    if (!here || !position) {
      this.pending = null;
      this.view = { state: this.state, bearing: null, turn: null, offset: null };
      return [];
    }
    const events: CourseEvent[] = [];
    const gps = Number.isFinite(accuracy) ? accuracy : 0;
    const leaveAt = Math.max(OFF_TOUR, 1.5 * gps);
    const backAt = Math.min(OFF_TOUR - 5, Math.max(BACK_ON, gps));
    const along = position.along;
    const onLine = position.offset <= backAt;

    if (this.state === 'approach') {
      if (onLine) {
        this.join(along, now);
        events.push({ kind: 'joined' });
      }
    } else if (this.state === 'off') {
      if (!onLine) this.pending = null;
      else if (this.pending?.to !== 'on') this.pending = { to: 'on', since: now };
      else if (now - this.pending.since >= RETURN_AFTER) {
        this.join(along, now);
        events.push({ kind: 'back' });
      }
    } else if (position.offset > leaveAt && this.state !== 'arrived') {
      // After the finish, walking away (to the car, the hut) is no departure.
      if (this.pending?.to !== 'off') this.pending = { to: 'off', since: now };
      else if (now - this.pending.since >= LEAVE_AFTER) {
        this.pending = null;
        this.state = 'off';
        this.history = [];
        events.push({ kind: 'off' });
      }
    } else {
      this.pending = null;
    }

    const following = this.state === 'on' || this.state === 'wrong-way' || this.state === 'arrived';
    if (following && fresh && !events.length) this.track(along, now);
    const speed = following ? this.speed() : null;

    if (following && !events.length && this.pending === null) {
      const length = this.tour.length;
      const forward = this.progress() >= FORWARD;
      if (this.state !== 'arrived' && !position.sectionEnd && along >= length - ARRIVE && this.covered >= Math.min(ARRIVE_AFTER, length / 2)) {
        this.state = 'arrived';
        events.push({ kind: 'arrived' });
      } else if (this.state === 'arrived' && (position.sectionEnd || along < length - ARRIVE - 60)) {
        this.state = 'on';
      } else if (this.state === 'on' && this.peak - along >= WRONG_WAY && !forward) {
        this.state = 'wrong-way';
        events.push({ kind: 'wrong-way' });
      } else if (this.state === 'wrong-way' && forward) {
        this.state = 'on';
        this.peak = along;
        this.skipTurns(along);
      }
    }

    // The next bend: shown from a little before it is announced, announced once.
    let turn: CourseView['turn'] = null;
    if (this.state === 'on') {
      const reach = announceDistance(speed);
      const index = this.turns.findIndex((t) => t.along >= along - 5);
      const next = index >= 0 ? this.turns[index] : null;
      if (next && next.along < (position.sectionEnd?.along ?? this.tour.length - ARRIVE)) {
        const distance = Math.max(0, next.along - along);
        if (distance <= reach + 20) turn = { turn: next, distance };
        if (distance <= reach && index > this.announced) {
          this.announced = index;
          if (!events.length) events.push({ kind: 'turn', turn: next });
        }
      }
    }

    // The arrow: along the tour while on it, back to the line (a little ahead) while not.
    let bearing: number | null = null;
    if (this.state !== 'arrived') {
      const ahead = this.state === 'approach' || this.state === 'off' ? 20 : lookahead(speed);
      const stop = position.sectionEnd;
      const target = stop && along + ahead >= stop.along ? stop.point : this.tour.at(along + ahead);
      const dx = (target.lon - here.lon) * METERS_PER_DEGREE * Math.cos(here.lat * RAD);
      const dy = (target.lat - here.lat) * METERS_PER_DEGREE;
      if (Math.hypot(dx, dy) >= 3) bearing = initialBearing(here, target);
    }
    this.view = { state: this.state, bearing, turn, offset: position.offset };
    return events;
  }

  /** On the tour from here: what lies behind counts as passed. */
  private join(along: number, now: number): void {
    this.state = 'on';
    this.pending = null;
    this.peak = along;
    this.history = [{ along, time: now }];
    this.skipTurns(along);
  }

  /** From a new place on the tour: bends behind and right at your feet count as announced, those ahead not yet. */
  private skipTurns(along: number): void {
    let last = -1;
    this.turns.forEach((t, i) => {
      if (t.along < along + 10) last = i;
    });
    this.announced = last;
  }

  private track(along: number, now: number): void {
    const last = this.history[this.history.length - 1];
    if (last) {
      const step = along - last.along;
      const seconds = Math.max(0, (now - last.time) / 1_000);
      if (Math.abs(step) > 30 + 15 * seconds) {
        // A jump along the tour (another passage, a shortcut): start counting afresh from here.
        this.history = [{ along, time: now }];
        this.peak = along;
        this.skipTurns(along);
        return;
      }
      if (step > 0) this.covered += step;
    }
    this.history.push({ along, time: now });
    while (this.history.length > 2 && now - this.history[0].time > PROGRESS_WINDOW) this.history.shift();
    this.peak = Math.max(this.peak, along);
  }

  /** Metres moved along the tour within the last 20 seconds (negative: backwards). */
  private progress(): number {
    const first = this.history[0];
    const last = this.history[this.history.length - 1];
    return first && last ? last.along - first.along : 0;
  }

  /** Speed along the tour (m/s) over the recent positions, null while unknown or standing. */
  private speed(): number | null {
    const first = this.history[0];
    const last = this.history[this.history.length - 1];
    if (!first || !last || last.time - first.time < 3_000) return null;
    const speed = (last.along - first.along) / ((last.time - first.time) / 1_000);
    return speed > 0.3 ? speed : null;
  }
}
