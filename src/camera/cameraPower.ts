/**
 * When the camera may sleep, to save battery and keep the phone cool.
 * Pure logic with an explicit clock, so it is testable without a browser:
 * - map: the phone has lain flat for a moment, the relief map needs no camera image
 * - background: BergFuchs is not visible (other app, locked screen)
 * - still: the phone has not moved for a long time in the camera view; the last image stays
 * - scan: the QR scanner of BergFuchs uses the back camera
 */
export type CameraPauseReason = 'map' | 'background' | 'still' | 'scan';

export interface CameraPowerOptions {
  /** How long the map must be shown before the camera goes off; short tilts do not switch. */
  mapDelayMs: number;
  /** How long the phone must lie still in the camera view before the image freezes. */
  stillMs: number;
  /** Turning by more than this (degrees, any axis) counts as movement. */
  stillDegrees: number;
}

export const CAMERA_POWER_DEFAULTS: CameraPowerOptions = { mapDelayMs: 2_500, stillMs: 120_000, stillDegrees: 1.5 };

export interface PowerPose {
  heading: number;
  pitch: number;
  roll: number;
}

function angleDifference(a: number, b: number): number {
  return Math.abs(((((a - b) % 360) + 540) % 360) - 180);
}

export class CameraPower {
  private mapSince: number | null = null;
  private lastMove = 0;
  private anchor: PowerPose | null = null;

  constructor(private readonly options: CameraPowerOptions = CAMERA_POWER_DEFAULTS) {}

  /** Starts counting afresh, e.g. when the camera view opens. */
  reset(now: number): void {
    this.mapSince = null;
    this.lastMove = now;
    this.anchor = null;
  }

  /** A tap or key press counts as movement. */
  noteActivity(now: number): void {
    this.lastMove = now;
  }

  /** Feeds the device pose; a turn beyond stillDegrees from the last resting pose counts as movement. */
  notePose(now: number, pose: PowerPose | null): void {
    if (!pose) return;
    if (!this.anchor) {
      this.anchor = { ...pose };
      return;
    }
    const moved = Math.max(
      angleDifference(pose.heading, this.anchor.heading),
      Math.abs(pose.pitch - this.anchor.pitch),
      Math.abs(pose.roll - this.anchor.roll),
    );
    if (moved > this.options.stillDegrees) {
      this.anchor = { ...pose };
      this.lastMove = now;
    }
  }

  /**
   * Why the camera should be off right now, or null if it should run. `mapAtOnce`: the map stays
   * for sure (bike mode), so the camera goes off without waiting.
   */
  pauseReason(now: number, view: 'camera' | 'map', hidden: boolean, mapAtOnce = false): CameraPauseReason | null {
    if (view === 'map') this.mapSince ??= now;
    else this.mapSince = null;
    if (hidden) return 'background';
    if (this.mapSince !== null && (mapAtOnce || now - this.mapSince >= this.options.mapDelayMs)) return 'map';
    if (view === 'camera' && now - this.lastMove >= this.options.stillMs) return 'still';
    return null;
  }
}
