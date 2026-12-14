/**
 * The director of the memory film: a 30- or 60-second film of the tour in five acts.
 *
 *   Auftakt (6 s)      over the whole tour while the title shows, then down to the start
 *   Reise              along the way to the high point
 *   Höhepunkt (12 s)   in close to the high point, swinging out to the side and back
 *   Finale             on to the finish
 *   Abspann (6 s)      up again to the wide view, the numbers and the sources show
 *
 * The two rides share 36 seconds by their length; each photo on the way gets a short stop (as in the
 * tour flight, only shorter). Each act begins where the one before ends, so the camera never jumps,
 * and at every picture it stands above the ground with a free view of the point it looks at. Pure maths, no three.js.
 */
import { CLIMB_THRESHOLD } from '../tour/tour';
import { linePoint, type DrapedLine } from './drape';
import { cameraAt, DRONE, FLIGHT, gaussianSmooth, maxFilter, planFlight, rampAlong, rampTime, seesWay, viewDistance, type FlightPlan, type FlightView } from './flightPath';
import { blend, cameraPosition, normalizeHeading, type OrbitState } from './orbit';
import { MAX_PHOTOS, photoTimeline, type PhotoMoment } from './photoTimeline';

type Ground = (x: number, z: number) => number;

export const FILM = {
  seconds: 60,
  fps: 30,
  opening: 6,
  highlight: 12,
  closing: 6,
  /** Seconds the wide view holds at the start before the camera sinks to the start of the way. */
  wideHold: 1.8,
  /** Seconds of the end in which the camera rises from the finish back to the wide view. */
  rise: 5,
  /** Degrees the wide views turn while they show. */
  wideTurn: 20,
  /** A photo on the way: braking and holding, in seconds. */
  photoBrake: 1.2,
  photoHold: 2.8,
  /** Least seconds of moving in a ride that has a way to go. */
  minRide: 2.5,
  /** The highest point is the high point of the film when it stands this much above start or finish. */
  summitRise: 60,
  /** Start and finish closer than this: a round tour. */
  samePlace: 80,
  /** In a ride the way moves at most this share of the camera's distance per second … */
  pace: 0.35,
  /** … and the camera turns with the way as it goes over this many seconds of the ride, and tilts over these. */
  headingSeconds: 2.5,
  pitchSeconds: 1,
  /** Seconds over which the tilt that keeps a hill out of the view comes and goes. */
  liftSeconds: 0.5,
  /** At the high point: degrees the camera swings out to the side and back, distance as a share of the
   * tour flight's, and the seconds it takes to come in close and to go back. */
  swing: 60,
  orbitDistance: 0.75,
  approach: 3,
} as const;

export type MemoryFilmDuration = 30 | 60;

const SHORT_FILM = { seconds: 30, opening: 4, highlight: 8, closing: 4, wideHold: 1.2, rise: 3.4, photoBrake: 0.8, photoHold: 1.8, approach: 2 } as const;
export type HighlightKind = 'summit' | 'turn' | 'middle' | 'view';

export interface Highlight {
  /** A chosen viewpoint, the highest point, the far end, or the middle of the tour. */
  kind: HighlightKind;
  along: number;
  /** Height of the drawn ground there (m). */
  height: number;
}

export type ActName = 'auftakt' | 'reise' | 'hoehepunkt' | 'finale' | 'abspann';

export interface FilmAct {
  name: ActName;
  start: number;
  end: number;
}

export interface FilmFrame {
  state: OrbitState;
  /** Metres along the line for the marker of the current point; null shows none. */
  along: number | null;
  /** The photo showing (index into the photos given to `directFilm`), or null. */
  moment: PhotoMoment | null;
  act: ActName;
  /** Seconds into the act, and its length. */
  actTime: number;
  actDuration: number;
}

export interface FilmScript {
  /** The selected running time less any time reserved for photos after the tour. */
  readonly duration: number;
  readonly highlight: Highlight;
  readonly acts: readonly FilmAct[];
  /** Indices of the photos the film shows (those that fit), in the order they show. */
  readonly photos: readonly number[];
  /** The plan of the rides (for tests and the stats). */
  readonly plan: FlightPlan;
  frameAt(time: number): FilmFrame;
}

export interface FilmInput {
  /** The line the film shows (a piece of the tour when start and finish are hidden). */
  line: DrapedLine;
  ground: Ground;
  /** Width / height of the picture. */
  aspect: number;
  /** The wide view over the tour, for the first and the last act. */
  overview: OrbitState;
  /** Metres along `line` of each photo. */
  photos?: readonly number[];
  seconds?: MemoryFilmDuration;
  /** Seconds reserved for photos from after the recording. */
  afterSeconds?: number;
  /** Metres along the filmed line for a landscape shot at a particular place. */
  viewpoint?: number;
  /** Metres along the filmed line where a tour-time caption needs a short hold. */
  pauseAt?: number;
  /** The drone view: the rides and the high point lower and closer; the wide views stay. */
  view?: FlightView;
}

/** The high point of the film: see `Highlight`. */
export function chooseHighlight(line: DrapedLine): Highlight {
  const n = line.along.length;
  const p = line.positions;
  const height = (i: number) => p[i * 3 + 1];
  let top = 0;
  for (let i = 1; i < n; i += 1) if (height(i) > height(top)) top = i;
  const last = n - 1;
  if (height(top) - Math.min(height(0), height(last)) >= FILM.summitRise) return { kind: 'summit', along: line.along[top], height: height(top) };
  const round = Math.hypot(p[0] - p[last * 3], p[2] - p[last * 3 + 2]) < FILM.samePlace;
  if (round) {
    let far = 0;
    let best = -1;
    for (let i = 0; i < n; i += 1) {
      const d = Math.hypot(p[i * 3] - p[0], p[i * 3 + 2] - p[2]);
      if (d > best) {
        best = d;
        far = i;
      }
    }
    return { kind: 'turn', along: line.along[far], height: height(far) };
  }
  const middle = line.length / 2;
  return { kind: 'middle', along: middle, height: linePoint(line, middle).y };
}

const ease = (u: number) => {
  const v = Math.max(0, Math.min(1, u));
  return v * v * (3 - 2 * v);
};

interface Act {
  name: ActName;
  duration: number;
  state(t: number): OrbitState;
  along(t: number): number | null;
  moment(t: number): PhotoMoment | null;
}

const CHECKPOINT_HOLD = 1.2;

/** A ride along the line from `from` to `to` metres, with stops at the photos on it. */
function ride(name: ActName, plan: FlightPlan, from: number, to: number, duration: number, photos: readonly { index: number; along: number }[], timing: { photoBrake: number; photoHold: number }): Act {
  const { photoBrake, photoHold } = timing;
  const motion = Math.max(0.1, duration - photos.length * (photoBrake + photoHold));
  // Speeds up over about a second, never more than a third of the ride.
  const share = Math.min(0.34, 1.2 / motion);
  const length = to - from;
  const timeline = photoTimeline(motion, photos.map((photo) => rampTime(length, motion, photo.along - from, share)), photoBrake, photoHold);
  const along = (t: number) => from + rampAlong(length, motion, timeline.clockAt(t), share);
  return {
    name,
    duration,
    state: (t) => cameraAt(plan, along(t)),
    along,
    moment(t) {
      const moment = timeline.momentAt(t);
      return moment ? { ...moment, index: photos[moment.index].index } : null;
    },
  };
}

/** Give a checkpoint its own stationary shot within a ride, with the photo stops on either side. */
function rideWithCheckpoint(
  name: ActName, plan: FlightPlan, from: number, to: number, duration: number,
  photos: readonly { index: number; along: number }[], timing: { photoBrake: number; photoHold: number }, checkpoint?: number,
): Act {
  if (checkpoint === undefined || checkpoint <= from || checkpoint >= to) return ride(name, plan, from, to, duration, photos, timing);
  const before = photos.filter(({ along }) => along < checkpoint);
  const after = photos.filter(({ along }) => along >= checkpoint);
  const photoSeconds = timing.photoBrake + timing.photoHold;
  const moving = duration - photos.length * photoSeconds;
  const firstMotion = Math.max(0.1, Math.min(moving - 0.1, moving * (checkpoint - from) / (to - from)));
  const first = ride(name, plan, from, checkpoint, firstMotion + before.length * photoSeconds, before, timing);
  const next = first.duration + CHECKPOINT_HOLD;
  const second = ride(name, plan, checkpoint, to, duration - first.duration, after, timing);
  const view = cameraAt(plan, checkpoint);
  return {
    name,
    duration: duration + CHECKPOINT_HOLD,
    state: (t) => t < first.duration ? first.state(t) : t < next ? view : second.state(t - next),
    along: (t) => t < first.duration ? first.along(t) : t < next ? checkpoint : second.along(t - next),
    moment: (t) => t < first.duration ? first.moment(t) : t < next ? null : second.moment(t - next),
  };
}

/** At most `count` of `items`, spread evenly from the first to the last, in their order. */
export function spread<T>(items: readonly T[], count: number): T[] {
  if (items.length <= count) return [...items];
  if (count <= 1) return count === 1 ? [items[Math.floor((items.length - 1) / 2)]] : [];
  return Array.from({ length: count }, (_, k) => items[Math.round((k * (items.length - 1)) / (count - 1))]);
}

/** The least tilt at which the camera at `distance` sees `target` freely, at every heading of `headings`. */
function tiltFor(target: { x: number; y: number; z: number }, headings: readonly number[], distance: number, ground: Ground, least: number, view?: FlightView): number {
  let pitch = least;
  for (const heading of headings) {
    while (pitch < FLIGHT.maxPitch && !seesWay(target, cameraPosition({ target, heading, pitch, distance }), ground, view)) pitch += 1;
  }
  return pitch;
}

/** Plans the film: acts, camera and photo stops for every moment. */
export function directFilm(input: FilmInput): FilmScript {
  const { line, ground, aspect, overview } = input;
  const timing = input.seconds === 30 ? SHORT_FILM : FILM;
  const { closing, wideHold, rise, approach } = timing;
  const reserved = input.afterSeconds ?? 0;
  const seconds = timing.seconds - reserved;
  const opening = timing.opening - 0.1 * reserved;
  const highlightSeconds = timing.highlight - 0.2 * reserved;
  const length = Math.max(1, line.length);
  const highlight: Highlight = input.viewpoint === undefined ? chooseHighlight(line) : {
    kind: 'view', along: input.viewpoint, height: linePoint(line, input.viewpoint).y,
  };
  const h = Math.max(0, Math.min(length, highlight.along));
  const checkpoint = input.pauseAt !== undefined && input.pauseAt > 0 && input.pauseAt < line.length && Math.abs(input.pauseAt - h) > 1
    ? input.pauseAt : undefined;
  const rideSeconds = seconds - opening - highlightSeconds - closing - (checkpoint === undefined ? 0 : CHECKPOINT_HOLD);
  const len1 = h;
  const len2 = length - h;
  // The photos that fit, each to the ride it lies on.
  const all = (input.photos ?? []).map((along, index) => ({ index, along: Math.max(0, Math.min(length, along)) }));
  const kept = spread(all.sort((a, b) => a.along - b.along || a.index - b.index), MAX_PHOTOS);
  // Give all photos a stop, tightening the stops in a busy 30-second film.
  const regularStop = timing.photoBrake + timing.photoHold;
  const photoSeconds = Math.min(regularStop, (rideSeconds - 2 * FILM.minRide) / Math.max(1, kept.length));
  const photoTiming = { photoBrake: timing.photoBrake * photoSeconds / regularStop, photoHold: timing.photoHold * photoSeconds / regularStop };
  const before = kept.filter((photo) => (photo.along < h || len2 < 1) && len1 >= 1);
  const after = kept.filter((photo) => !before.includes(photo));
  // Time for the rides: the least each needs, the rest by length.
  const need = (len: number, count: number) => (len >= 1 || count ? FILM.minRide : 0) + count * photoSeconds;
  const need1 = need(len1, before.length);
  const need2 = need(len2, after.length);
  const spare = Math.max(0, rideSeconds - need1 - need2);
  const ways = (len1 >= 1 ? len1 : 0) + (len2 >= 1 ? len2 : 0);
  let t1 = need1 + (ways > 0 ? (spare * (len1 >= 1 ? len1 : 0)) / ways : need1 > 0 ? spare : 0);
  if (need2 === 0 && len2 < 1) {
    t1 = rideSeconds;
  }
  if (t1 > 0 && t1 < need1) t1 = need1;
  const t2 = rideSeconds - t1;
  // The camera of the rides: farther back when the way goes fast, turning calmly.
  const speed = Math.max(len1 / Math.max(0.1, t1 - before.length * photoSeconds), len2 / Math.max(0.1, t2 - after.length * photoSeconds));
  const drone = input.view === 'drone';
  const base = viewDistance(length, aspect, input.view);
  const peak = speed * 1.5;
  const distance = Math.max(base, Math.min((drone ? DRONE.reach : 3) * base, peak / (drone ? DRONE.pace : FILM.pace)));
  const pitchSigma = peak * (drone ? DRONE.pitchSeconds : FILM.pitchSeconds);
  const plan = planFlight(line, ground, aspect, { distance, headingSigma: peak * FILM.headingSeconds, pitchSigma, view: input.view });

  // Each act begins where the one before ends: on the way at its start, at the high point, at the finish.
  const first = cameraAt(plan, 0);
  const atHigh = cameraAt(plan, h);
  const last = cameraAt(plan, length);
  const wide = (heading: number, scale: number): OrbitState => ({ ...overview, heading: normalizeHeading(heading), distance: overview.distance * scale });

  // The high point: closer in, the camera swings out to the side and back.
  const point = linePoint(line, h);
  const summit = { x: point.x, y: ground(point.x, point.z) + 2, z: point.z };
  const close = base * FILM.orbitDistance;
  const sweep = Array.from({ length: 13 }, (_, k) => atHigh.heading + (FILM.swing * k) / 12);
  const closePitch = tiltFor(summit, sweep, close, ground, drone ? DRONE.basePitch : Math.max(30, FLIGHT.basePitch), input.view);

  const acts: Act[] = [];
  acts.push({
    name: 'auftakt',
    duration: opening,
    // The wide view turns slowly towards the way, then sinks to its start.
    state: (t) => {
      const view = wide(first.heading - FILM.wideTurn + FILM.wideTurn * ease(t / opening), 1.12 - 0.12 * ease(t / opening));
      return t <= wideHold ? view : blend(view, first, (t - wideHold) / (opening - wideHold));
    },
    along: () => null,
    moment: () => null,
  });
  if (t1 > 0) acts.push(rideWithCheckpoint('reise', plan, 0, h, t1, before, photoTiming, checkpoint));
  acts.push({
    name: 'hoehepunkt',
    duration: highlightSeconds,
    state: (t) => {
      const near = Math.min(ease(t / approach), ease((highlightSeconds - t) / approach));
      const mix = (a: number, b: number) => a + (b - a) * near;
      const out = (1 - Math.cos(2 * Math.PI * ease(t / highlightSeconds))) / 2;
      return {
        target: { x: mix(atHigh.target.x, summit.x), y: mix(atHigh.target.y, summit.y), z: mix(atHigh.target.z, summit.z) },
        heading: normalizeHeading(atHigh.heading + FILM.swing * out),
        pitch: mix(atHigh.pitch, Math.max(atHigh.pitch, closePitch)),
        distance: Math.exp(mix(Math.log(atHigh.distance), Math.log(close))),
      };
    },
    along: () => h,
    moment: () => null,
  });
  if (t2 > 0) acts.push(rideWithCheckpoint('finale', plan, h, length, t2, after, photoTiming, checkpoint));
  acts.push({
    name: 'abspann',
    duration: closing,
    // From the finish back up to the wide view, turning on slowly.
    state: (t) => {
      const view = wide(last.heading + FILM.wideTurn * ease(t / closing), 0.92 + 0.12 * ease(t / closing));
      return t >= rise ? view : blend(last, view, t / rise);
    },
    along: () => null,
    moment: () => null,
  });

  const starts: number[] = [];
  let clock = 0;
  for (const act of acts) {
    starts.push(clock);
    clock += act.duration;
  }
  const shown = [...before, ...after].map((photo) => photo.index);

  const raw = (time: number) => {
    const t = Math.max(0, Math.min(seconds, time));
    let k = acts.length - 1;
    while (k > 0 && t < starts[k]) k -= 1;
    const local = Math.min(acts[k].duration, t - starts[k]);
    return { act: acts[k], local, state: acts[k].state(local) };
  };
  /** Worked out for every picture, then made to come and go smoothly, never less than a picture needs. */
  const count = seconds * FILM.fps + 1;
  const sigma = FILM.liftSeconds * FILM.fps;
  const calm = (needed: Float64Array) => {
    const smooth = gaussianSmooth(maxFilter(needed, Math.ceil(sigma * 2.5)), sigma);
    return Float64Array.from(needed, (value, i) => Math.max(value, smooth[i]));
  };
  // Between two views the point looked at could pass under a hill: it is raised onto the ground.
  const raised = (state: OrbitState, by: number): OrbitState => {
    const floor = ground(state.target.x, state.target.z);
    const y = Math.max(state.target.y + by, floor);
    return y === state.target.y ? state : { ...state, target: { ...state.target, y } };
  };
  const states = Array.from({ length: count }, (_, i) => raw(i / FILM.fps).state);
  const raise = calm(Float64Array.from(states, (state) => Math.max(0, ground(state.target.x, state.target.z) - state.target.y)));
  // Where a hill would stand between the camera and its point, the camera tilts down further.
  const lift = calm(
    Float64Array.from(states, (unraised, i) => {
      const state = raised(unraised, raise[i]);
      let pitch = state.pitch;
      while (pitch < FLIGHT.maxPitch && !seesWay(state.target, cameraPosition({ ...state, pitch }), ground, input.view)) pitch += 0.5;
      return pitch - state.pitch;
    }),
  );
  const at = (values: Float64Array, time: number) => {
    const f = Math.max(0, Math.min(seconds, time)) * FILM.fps;
    const i = Math.min(count - 2, Math.floor(f));
    return values[i] + (values[i + 1] - values[i]) * (f - i);
  };

  return {
    duration: seconds,
    highlight: { ...highlight, along: h },
    acts: acts.map((act, k) => ({ name: act.name, start: starts[k], end: starts[k] + act.duration })),
    photos: shown,
    plan,
    frameAt(time) {
      const { act, local, state } = raw(time);
      const lifted = raised(state, at(raise, time));
      const pitch = Math.min(FLIGHT.maxPitch, lifted.pitch + at(lift, time));
      return { state: { ...lifted, pitch }, along: act.along(local), moment: act.moment(local), act: act.name, actTime: local, actDuration: act.duration };
    },
  };
}

export interface FilmFacts {
  /** Metres of the tour. */
  length: number;
  /** Metres up, and the highest point (m), from the tour's own heights if it has some, else from the landscape. */
  ascent: number;
  highest: number;
}

/**
 * The numbers of the tour for the end of the film. With heights in the tour (GPX), counted as the
 * tour sheet counts them (CLIMB_THRESHOLD), so both say the same; else from the drawn ground.
 */
export function filmFacts(points: readonly { ele?: number | null; breakBefore?: true }[], line: DrapedLine): FilmFacts {
  const own = points.length > 1 && points.every((point) => typeof point.ele === 'number' && Number.isFinite(point.ele));
  const heights = own ? points.map((point) => point.ele as number) : Array.from({ length: line.along.length }, (_, i) => line.positions[i * 3 + 1]);
  let up = 0;
  let reference = heights[0] ?? 0;
  let highest = -Infinity;
  const breaks = new Set(own ? points.flatMap((point, i) => point.breakBefore ? [i] : []) : line.breaks);
  for (const [i, height] of heights.entries()) {
    highest = Math.max(highest, height);
    if (breaks.has(i)) reference = height;
    if (height - reference >= CLIMB_THRESHOLD) {
      up += height - reference;
      reference = height;
    } else if (reference - height >= CLIMB_THRESHOLD) reference = height;
  }
  return { length: line.length, ascent: up, highest: Number.isFinite(highest) ? highest : 0 };
}
