import { safeCameraPosition, viewDirection, type OrbitState } from './orbit';
import type { PhotoMoment } from './photoTimeline';

interface RouteFrame {
  state: OrbitState;
  along: number | null;
  moment: PhotoMoment | null;
}

const SAMPLE_RATE = 10;

/** Find a stretch around half the filmed route where the view is clear of photo overlays. */
function horizonWindow(positions: readonly (number | null)[], middle: number, duration: number) {
  const slots = Math.round(duration * SAMPLE_RATE);
  let best: { start: number; end: number; score: number } | null = null;
  let free = 0;
  for (let k = 0; k < positions.length; k += 1) {
    free = positions[k] === null ? 0 : free + 1;
    // Keep an extra sample at both ends so the move finishes before the next photo fades in.
    if (free < slots + 3) continue;
    const start = k - slots - 1;
    const center = start + Math.floor(slots / 2);
    const distance = Math.abs(positions[center]! - middle) / Math.max(1, middle);
    const offCenter = Math.abs(center / positions.length - 0.5);
    const score = distance + 0.03 * offCenter;
    if (best && score >= best.score) continue;
    best = { start: start / SAMPLE_RATE, end: (start + slots) / SAMPLE_RATE, score };
  }
  return best;
}

/** A brief, lower view towards the horizon. Keep the route position and the timing of every shot. */
export function withFilmHorizon<T extends RouteFrame>(
  frameAt: (seconds: number) => T,
  routeSeconds: number,
  length: number,
  ground: (x: number, z: number) => number,
): (seconds: number) => T {
  const positions = Array.from({ length: Math.floor(routeSeconds * SAMPLE_RATE) }, (_, k) => {
    const frame = frameAt(k / SAMPLE_RATE);
    return frame.moment ? null : frame.along;
  });
  const longer = horizonWindow(positions, length / 2, routeSeconds < 35 ? 3.4 : 4.6);
  const short = horizonWindow(positions, length / 2, 2.4);
  // A shorter look is better if the longer shot would be more than about 3% of the route farther away.
  const window = short && (!longer || short.score + 0.06 < longer.score) ? short : longer;
  if (!window) return frameAt;
  const easeSeconds = Math.min(1.35, (window.end - window.start) / 2.6);
  return (seconds) => {
    const frame = frameAt(seconds);
    if (seconds <= window.start || seconds >= window.end || frame.moment || frame.along === null) return frame;
    const u = Math.min(1, (seconds - window.start) / easeSeconds, (window.end - seconds) / easeSeconds);
    const weight = u * u * (3 - 2 * u);
    const state = frame.state;
    const eye = safeCameraPosition(state, ground);
    const above = eye.y - ground(eye.x, eye.z);
    const lower = Math.max(0, above - 110);
    const y = eye.y - lower * 0.45 * weight;
    // Account for any terrain clearance already applied to the original camera.
    const horizontal = Math.hypot(state.target.x - eye.x, state.target.z - eye.z);
    const vertical = eye.y - state.target.y;
    const distance = Math.hypot(horizontal, vertical);
    const originalPitch = Math.atan2(vertical, horizontal) * 180 / Math.PI;
    const pitch = originalPitch + (Math.min(originalPitch, 7) - originalPitch) * weight;
    const view = viewDirection(state.heading, pitch);
    // Keep the eye on its flight path. Only the height and where it looks change.
    const target = {
      x: eye.x + view.x * distance,
      y: y + view.y * distance,
      z: eye.z + view.z * distance,
    };
    return { ...frame, state: { ...state, pitch, distance, target } };
  };
}
