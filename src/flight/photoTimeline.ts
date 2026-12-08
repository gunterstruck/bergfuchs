/**
 * The tour flight with photo moments: at the place of each photo the flight brakes, holds while the
 * photo shows, and moves off again. Maps the time of the show (screen or video) to the time of the
 * plain flight (`flightAlong`) and says which photo shows how strongly. Pure maths, no DOM.
 */

/** Seconds of braking (and of moving off again), and of holding at a photo. */
export const PHOTO_MOMENT = { brake: 1.6, hold: 2.8 };
export const MAX_PHOTOS = 5;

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
 * photos at the start or end fade while the camera stands at the endpoint.
 */
export function photoTimeline(flightSeconds: number, clocks: readonly number[], brake = PHOTO_MOMENT.brake, hold = PHOTO_MOMENT.hold): PhotoTimeline {
  const extra = brake + hold;
  const ordered = clocks
    .map((clock, index) => {
      const time = Math.max(0, Math.min(flightSeconds, Number.isFinite(clock) ? clock : 0));
      return { index, clock: time < 1e-6 ? 0 : flightSeconds - time < 1e-6 ? flightSeconds : time };
    })
    .sort((a, b) => a.clock - b.clock || a.index - b.index);
  const first = ordered.filter(({ clock }) => clock === 0);
  const last = ordered.filter(({ clock }) => clock > 0 && clock === flightSeconds);
  const moving = ordered.filter(({ clock }) => clock > 0 && clock < flightSeconds);
  // Leave room between all braking intervals, even when several photos share a very short ride.
  const easeTime = moving.length ? Math.min(brake, flightSeconds / moving.length) : brake;
  const half = easeTime / 2;
  const high = flightSeconds - half;
  for (const stop of moving) stop.clock = Math.max(half, Math.min(high, stop.clock));
  // Apart by at least one braking distance, first forwards, then back from the end.
  for (let k = 1; k < moving.length; k += 1) moving[k].clock = Math.max(moving[k].clock, moving[k - 1].clock + easeTime);
  for (let k = moving.length - 1; k >= 0; k -= 1) {
    const next = k + 1 < moving.length ? moving[k + 1].clock - easeTime : high;
    moving[k].clock = Math.max(half, Math.min(moving[k].clock, next));
  }
  const stops: Stop[] = moving.map((stop, k) => ({ ...stop, start: stop.clock - half + k * extra }));
  const length = easeTime + extra;
  const firstSpan = first.length * extra;
  const lastStart = firstSpan + flightSeconds + stops.length * extra;
  const duration = lastStart + last.length * extra;

  const stopAt = (time: number): { stop: Stop; s: number } | null => {
    for (const stop of stops) {
      if (time < stop.start) break;
      const s = time - stop.start;
      if (s < length) return { stop, s };
    }
    return null;
  };
  const passed = (time: number): number => stops.filter((stop) => time >= stop.start + length).length;

  const fade = brake / 2;
  const endpointMoment = (photos: typeof first, time: number): PhotoMoment | null => {
    const slot = Math.floor(time / extra);
    const photo = photos[slot];
    if (!photo) return null;
    const local = time - slot * extra;
    const weight = smooth(Math.min(local, extra - local) / fade);
    return weight > 0 ? { index: photo.index, weight, progress: local / extra } : null;
  };

  return {
    duration,
    clockAt(time) {
      if (time <= firstSpan) return 0;
      if (time >= lastStart) return flightSeconds;
      const t = time - firstSpan;
      const inside = stopAt(t);
      if (!inside) return Math.min(flightSeconds, t - passed(t) * extra);
      const { stop, s } = inside;
      if (s < easeTime) return stop.clock - half + s - (s * s) / (2 * easeTime);
      if (s < extra) return stop.clock;
      const u = s - extra;
      return stop.clock + (u * u) / (2 * easeTime);
    },
    momentAt(time) {
      const t = Math.max(0, Math.min(duration, time));
      if (t === duration) return null;
      if (t < firstSpan) return endpointMoment(first, t);
      if (t >= lastStart) return endpointMoment(last, t - lastStart);
      const inside = stopAt(t - firstSpan);
      if (!inside) return null;
      const { stop, s } = inside;
      let weight: number;
      if (s < easeTime) weight = smooth((s - easeTime * 0.3) / (easeTime * 0.7));
      else if (s < extra) weight = 1;
      else weight = 1 - smooth((s - extra) / (easeTime * 0.7));
      if (weight <= 0) return null;
      return { index: stop.index, weight, progress: s / length };
    },
    timeAt(clock) {
      const c = Math.max(0, Math.min(flightSeconds, clock));
      if (c === 0 && first.length) return fade + hold / 2;
      if (c === flightSeconds && last.length) return lastStart + fade + hold / 2;
      let shift = firstSpan;
      for (const stop of stops) {
        if (c >= stop.clock + half) {
          shift += extra;
          continue;
        }
        if (c <= stop.clock - half) break;
        // Inside the braking or the moving off of this stop.
        if (c <= stop.clock) {
          const d = c - (stop.clock - half);
          return firstSpan + stop.start + easeTime - Math.sqrt(Math.max(0, easeTime * easeTime - 2 * easeTime * d));
        }
        return firstSpan + stop.start + extra + Math.sqrt(2 * easeTime * (c - stop.clock));
      }
      return c + shift;
    },
  };
}
