/**
 * The tour flight with photo moments: at the place of each photo the flight brakes, holds while the
 * photo shows, and moves off again. Maps the time of the show (screen or video) to the time of the
 * plain flight (`flightAlong`) and says which photo shows how strongly. Pure maths, no DOM.
 */

/** Seconds of braking (and of moving off again), and of holding at a photo. */
export const PHOTO_MOMENT = { brake: 1.6, hold: 2.8 };

export interface PhotoMoment {
  /** Index of the photo in the list given to `photoTimeline`. */
  index: number;
  /** How present the photo is: 0 not at all, 1 fully. */
  weight: number;
  /** 0 to 1 through the whole moment (braking, holding, moving off), for a slow zoom. */
  progress: number;
}

export interface PhotoTimeline {
  /** Seconds of the whole show: the flight plus the photo moments. */
  readonly duration: number;
  /** Seconds into the plain flight at `time` seconds of the show. */
  clockAt(time: number): number;
  /** The photo showing at `time`, or null. */
  momentAt(time: number): PhotoMoment | null;
  /** The time of the show at which the flight reaches `clock` (at a photo: when the hold begins). */
  timeAt(clock: number): number;
}

interface Stop {
  index: number;
  /** Flight clock of the photo. */
  clock: number;
  /** Show time at which the braking begins. */
  start: number;
}

const smooth = (u: number) => {
  const v = Math.max(0, Math.min(1, u));
  return v * v * (3 - 2 * v);
};

/**
 * `flightSeconds`: duration of the plain flight. `clocks`: flight clock of each photo
 * (`flightTime(plan, along)`). Photos too close to each other are moved apart so each gets its stop;
 * photos at the very start or end are moved in so the braking fits.
 */
export function photoTimeline(flightSeconds: number, clocks: readonly number[], brake = PHOTO_MOMENT.brake, hold = PHOTO_MOMENT.hold): PhotoTimeline {
  // Braking from full speed to standstill in `brake` seconds covers half of that in flight time.
  const half = brake / 2;
  const extra = brake + hold;
  const low = Math.min(half, flightSeconds / 2);
  const high = Math.max(low, flightSeconds - half);
  const sorted = clocks
    .map((clock, index) => ({ index, clock: Math.max(low, Math.min(high, Number.isFinite(clock) ? clock : 0)) }))
    .sort((a, b) => a.clock - b.clock || a.index - b.index);
  // Apart by at least one braking distance, first forwards, then back from the end.
  for (let k = 1; k < sorted.length; k += 1) sorted[k].clock = Math.max(sorted[k].clock, sorted[k - 1].clock + brake);
  for (let k = sorted.length - 1; k >= 0; k -= 1) {
    const next = k + 1 < sorted.length ? sorted[k + 1].clock - brake : high;
    sorted[k].clock = Math.max(low, Math.min(sorted[k].clock, next));
  }
  const stops: Stop[] = sorted.map((stop, k) => ({ ...stop, start: stop.clock - half + k * extra }));
  const length = 2 * brake + hold;
  const duration = flightSeconds + stops.length * extra;

  const stopAt = (time: number): { stop: Stop; s: number; before: number } | null => {
    let before = 0;
    for (const stop of stops) {
      if (time < stop.start) break;
      const s = time - stop.start;
      if (s < length) return { stop, s, before };
      before += 1;
    }
    return null;
  };
  const passed = (time: number): number => stops.filter((stop) => time >= stop.start + length).length;

  return {
    duration,
    clockAt(time) {
      const t = Math.max(0, Math.min(duration, time));
      const inside = stopAt(t);
      if (!inside) return Math.min(flightSeconds, t - passed(t) * extra);
      const { stop, s } = inside;
      if (s < brake) return stop.clock - half + s - (s * s) / (2 * brake);
      if (s < brake + hold) return stop.clock;
      const u = s - brake - hold;
      return stop.clock + (u * u) / (2 * brake);
    },
    momentAt(time) {
      const inside = stopAt(Math.max(0, Math.min(duration, time)));
      if (!inside) return null;
      const { stop, s } = inside;
      let weight: number;
      if (s < brake) weight = smooth((s - brake * 0.3) / (brake * 0.7));
      else if (s < brake + hold) weight = 1;
      else weight = 1 - smooth((s - brake - hold) / (brake * 0.7));
      if (weight <= 0) return null;
      return { index: stop.index, weight, progress: s / length };
    },
    timeAt(clock) {
      const c = Math.max(0, Math.min(flightSeconds, clock));
      let shift = 0;
      for (const stop of stops) {
        if (c >= stop.clock + half) {
          shift += extra;
          continue;
        }
        if (c <= stop.clock - half) break;
        // Inside the braking or the moving off of this stop.
        if (c <= stop.clock) {
          const d = c - (stop.clock - half);
          return stop.start + brake - Math.sqrt(Math.max(0, brake * brake - 2 * brake * d));
        }
        return stop.start + brake + hold + Math.sqrt(2 * brake * (c - stop.clock));
      }
      return c + shift;
    },
  };
}
