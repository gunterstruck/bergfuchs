import { normalizeDegrees, signedAngleDifference } from '../geo/angles';
import type { Pose } from '../render/projection';

/**
 * Combines a smooth relative heading (gyroscope: Android `deviceorientation`, iOS alpha) with a noisy
 * absolute one (compass). The camera follows the gyroscope immediately; the compass only moves the
 * offset between both, slowly. Magnetometer noise of a few degrees therefore no longer shakes the
 * overlay, while the heading still ends up where the compass says.
 */
export class HeadingFusion {
  /** Absolute minus relative heading. */
  private currentOffset: number | null = null;
  private lastRelative: { heading: number; time: number } | null = null;
  private lastAbsoluteTime: number | null = null;
  private disagreeSince: number | null = null;

  constructor(
    /** Time constant for small corrections (ms). */
    private readonly timeConstant = 2_000,
    /** Errors above this (degrees) are first treated as interference; only if they persist does the offset jump. */
    private readonly jumpLimit = 15,
    private readonly jumpAfter = 700,
  ) {}

  get ready(): boolean {
    return this.currentOffset !== null;
  }

  /** Absolute minus relative heading (degrees), null until the compass has spoken. */
  get offset(): number | null {
    return this.currentOffset;
  }

  /** Feeds a relative heading and returns the fused geographic heading (null until the compass has spoken). */
  relative(heading: number, time: number): number | null {
    this.lastRelative = { heading, time };
    return this.currentOffset === null ? null : normalizeDegrees(heading + this.currentOffset);
  }

  /** Feeds an absolute heading measured at `time`; it is paired with the latest relative heading. */
  absolute(heading: number, time: number): void {
    const relative = this.lastRelative;
    if (!relative || Math.abs(time - relative.time) > 250) return;
    const measured = signedAngleDifference(heading, relative.heading);
    if (this.currentOffset === null) {
      this.currentOffset = measured;
      this.lastAbsoluteTime = time;
      return;
    }
    const error = signedAngleDifference(measured, this.currentOffset);
    const dt = Math.min(500, Math.max(0, time - (this.lastAbsoluteTime ?? time)));
    this.lastAbsoluteTime = time;
    if (Math.abs(error) > this.jumpLimit) {
      this.disagreeSince ??= time;
      if (time - this.disagreeSince >= this.jumpAfter) {
        this.currentOffset = measured;
        this.disagreeSince = null;
      }
      return;
    }
    this.disagreeSince = null;
    // Larger disagreements (a recalibrated compass, the first GPS declination) are followed faster.
    const tau = Math.abs(error) > 4 ? this.timeConstant / 3 : this.timeConstant;
    this.currentOffset = normalizeDegrees(this.currentOffset + error * (1 - Math.exp(-dt / tau)));
  }

  reset(): void {
    this.currentOffset = null;
    this.lastRelative = null;
    this.lastAbsoluteTime = null;
    this.disagreeSince = null;
  }
}

/**
 * One Euro filter (Casiez, Roussel, Vogel 2012): strong smoothing while the value rests, little lag
 * while it moves fast, because the cutoff frequency rises with the speed of change.
 */
export class OneEuroFilter {
  private value: number | null = null;
  private derivative = 0;
  private lastTime: number | null = null;

  constructor(
    /** Cutoff at rest (Hz). */
    private readonly minCutoff: number,
    /** Added cutoff per unit/s of speed. */
    private readonly beta: number,
    private readonly derivativeCutoff = 1,
    /** Wrap-around range for angles (360), or 0 for plain values. */
    private readonly period = 0,
  ) {}

  filter(input: number, time: number): number {
    if (this.value === null || this.lastTime === null) {
      this.value = input;
      this.lastTime = time;
      return input;
    }
    const dt = Math.max(1e-3, (time - this.lastTime) / 1000);
    this.lastTime = time;
    const delta = this.period ? signedAngleDifference(input, this.value) : input - this.value;
    const rawDerivative = delta / dt;
    this.derivative += (rawDerivative - this.derivative) * alpha(this.derivativeCutoff, dt);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.derivative);
    const next = this.value + delta * alpha(cutoff, dt);
    this.value = this.period ? normalizeDegrees(next) : next;
    return this.value;
  }

  reset(): void {
    this.value = null;
    this.lastTime = null;
    this.derivative = 0;
  }
}

function alpha(cutoff: number, dt: number): number {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
}

/**
 * Final smoothing of the camera pose. With the gyroscope the input is already smooth, so the filter
 * only removes the remaining tremor; with the compass alone it has to work much harder.
 */
export class PoseSmoother {
  private mode: 'gyro' | 'compass' | null = null;
  private heading!: OneEuroFilter;
  private pitch!: OneEuroFilter;
  private roll!: OneEuroFilter;

  smooth(pose: Pose, gyro: boolean, time: number): Pose {
    const mode = gyro ? 'gyro' : 'compass';
    if (mode !== this.mode) {
      this.mode = mode;
      // Cutoff at rest (Hz), beta (Hz per degree/second), derivative cutoff (Hz). Compass only:
      // ±2° noise drops to ±0.3°, at 30°/s the view trails by about 1°.
      const [minCutoff, beta, derivativeCutoff] = gyro ? [1.2, 0.25, 1] : [0.3, 0.05, 0.7];
      this.heading = new OneEuroFilter(minCutoff, beta, derivativeCutoff, 360);
      this.pitch = new OneEuroFilter(minCutoff, beta, derivativeCutoff);
      this.roll = new OneEuroFilter(minCutoff, beta, derivativeCutoff);
    }
    return {
      heading: this.heading.filter(pose.heading, time),
      pitch: this.pitch.filter(pose.pitch, time),
      roll: this.roll.filter(pose.roll, time),
    };
  }

  reset(): void {
    this.mode = null;
  }
}
