import { signedAngleDifference } from '../geo/angles';

export interface Offset {
  heading: number;
  pitch: number;
  roll: number;
}

export interface OffsetFilterOptions {
  /** Consecutive agreeing measurements needed to (re)lock. */
  agreeCount: number;
  agreeHeading: number;
  agreePitch: number;
  /** Measurements older than this do not count towards agreement (ms). */
  window: number;
  /** While locked, measurements within this distance are blended in. */
  followHeading: number;
  followPitch: number;
  /** Smoothing time constant for blending (ms). */
  timeConstant: number;
  /** Lock expires without accepted measurements after this (ms). */
  lockTimeout: number;
}

export const DEFAULT_OFFSET_FILTER: OffsetFilterOptions = {
  agreeCount: 3,
  agreeHeading: 0.4,
  agreePitch: 0.3,
  window: 4_000,
  followHeading: 1.5,
  followPitch: 1,
  timeConstant: 1_200,
  lockTimeout: 10_000,
};

/**
 * Filters the correction offsets coming from the skyline aligner, not the raw pose:
 * the gyro-driven sensor pose carries motion, the aligner only corrects drift.
 * Temporal gate: a new offset is adopted only after several agreeing matches.
 */
export class OffsetFilter {
  offset: Offset = { heading: 0, pitch: 0, roll: 0 };
  private locked = false;
  private lastAccepted = -Infinity;
  private lastUpdate = -Infinity;
  private recent: { offset: Offset; time: number }[] = [];

  constructor(private readonly options: OffsetFilterOptions = DEFAULT_OFFSET_FILTER) {}

  isLocked(now: number): boolean {
    if (this.locked && now - this.lastAccepted > this.options.lockTimeout) this.locked = false;
    return this.locked;
  }

  reset(): void {
    this.offset = { heading: 0, pitch: 0, roll: 0 };
    this.locked = false;
    this.recent = [];
  }

  /** Feed an accepted aligner result as offset relative to the prior. Returns whether it changed the offset. */
  push(measurement: Offset, now: number): boolean {
    const o = this.options;
    if (this.isLocked(now)
      && Math.abs(signedAngleDifference(measurement.heading, this.offset.heading)) <= o.followHeading
      && Math.abs(measurement.pitch - this.offset.pitch) <= o.followPitch) {
      const k = 1 - Math.exp(-(now - this.lastUpdate) / o.timeConstant);
      const blend = Math.min(1, Math.max(0.15, k));
      this.offset = {
        heading: this.offset.heading + signedAngleDifference(measurement.heading, this.offset.heading) * blend,
        pitch: this.offset.pitch + (measurement.pitch - this.offset.pitch) * blend,
        roll: this.offset.roll + (measurement.roll - this.offset.roll) * blend,
      };
      this.lastAccepted = now;
      this.lastUpdate = now;
      this.recent = [];
      return true;
    }
    this.recent = [...this.recent.filter((r) => now - r.time <= o.window), { offset: measurement, time: now }].slice(-o.agreeCount);
    if (this.recent.length < o.agreeCount) return false;
    const agree = this.recent.every((a) => this.recent.every((b) =>
      Math.abs(signedAngleDifference(a.offset.heading, b.offset.heading)) <= o.agreeHeading
      && Math.abs(a.offset.pitch - b.offset.pitch) <= o.agreePitch));
    if (!agree) return false;
    const n = this.recent.length;
    const ref = this.recent[0].offset.heading;
    this.offset = {
      heading: ref + this.recent.reduce((s, r) => s + signedAngleDifference(r.offset.heading, ref), 0) / n,
      pitch: this.recent.reduce((s, r) => s + r.offset.pitch, 0) / n,
      roll: this.recent.reduce((s, r) => s + r.offset.roll, 0) / n,
    };
    this.locked = true;
    this.lastAccepted = now;
    this.lastUpdate = now;
    this.recent = [];
    return true;
  }
}
