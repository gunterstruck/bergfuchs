/**
 * Speed and direction of travel from GPS, for the bike mode: on the handlebar the compass suffers
 * from the frame, the motor and the tilt, while the course from GPS is steady once you ride.
 */
import { initialBearing } from '../geo/bearing';
import { haversineDistance } from '../geo/distance';

export interface CourseFix {
  lat: number;
  lon: number;
  /** Milliseconds (any clock, the same for `now`). */
  time: number;
  accuracy: number;
  /** m/s from the device, null if it gives none. */
  speed: number | null;
  /** Degrees from north from the device, null (or NaN) if it gives none. */
  heading: number | null;
}

export interface CourseOptions {
  /** Below this speed (m/s) the course is not trusted: standing, pushing, slow corners. */
  minSpeed: number;
  /** Fixes older than this (ms) are forgotten. */
  window: number;
  /** A fix older than this (ms) means no current speed or course. */
  stale: number;
  /** Positions must be this far apart (m) to give a course of their own. */
  minTravel: number;
}

export const COURSE_DEFAULTS: CourseOptions = { minSpeed: 2.5, window: 12_000, stale: 5_000, minTravel: 15 };

export class CourseTracker {
  private fixes: CourseFix[] = [];

  constructor(private readonly options: CourseOptions = COURSE_DEFAULTS) {}

  reset(): void {
    this.fixes = [];
  }

  push(fix: CourseFix): void {
    // Rough fixes (a jump of the position) would make up a course.
    if (fix.accuracy > 50) return;
    this.fixes.push(fix);
    while (this.fixes.length && fix.time - this.fixes[0].time > this.options.window) this.fixes.shift();
  }

  private latest(now: number): CourseFix | null {
    const last = this.fixes[this.fixes.length - 1];
    return last && now - last.time <= this.options.stale ? last : null;
  }

  /** Speed in m/s, null if unknown. */
  speed(now: number): number | null {
    const last = this.latest(now);
    if (!last) return null;
    if (last.speed !== null && Number.isFinite(last.speed)) return Math.max(0, last.speed);
    const first = this.fixes[0];
    const span = (last.time - first.time) / 1_000;
    return span >= 3 ? haversineDistance(first, last) / span : null;
  }

  /** Direction of travel in degrees, null while standing, riding slowly or without fresh fixes. */
  course(now: number): number | null {
    const last = this.latest(now);
    const speed = this.speed(now);
    if (!last || speed === null || speed < this.options.minSpeed) return null;
    if (last.heading !== null && Number.isFinite(last.heading)) return last.heading;
    for (let i = this.fixes.length - 2; i >= 0; i -= 1) {
      if (haversineDistance(this.fixes[i], last) >= this.options.minTravel) return initialBearing(this.fixes[i], last);
    }
    return null;
  }
}
