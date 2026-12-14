import { normalizeHeading, safeCameraPosition, viewDirection, type OrbitState } from './orbit';
import type { PhotoMoment } from './photoTimeline';

interface RouteFrame {
  state: OrbitState;
  along: number | null;
  moment: PhotoMoment | null;
}

const SAMPLE_RATE = 10;

/**
 * The gaze of the drone view: at most `drop` degrees above the line to the tour point, and still at
 * least `least` degrees below the horizontal; between the tilts `from` and `to` it goes back to the
 * line, so the wide views at the start and the end keep their look.
 */
export const DRONE_LOOK = { drop: 12, least: 2, from: 24, to: 38 };

/**
 * The drone view: the camera stays where the flight put it (clear of the ground, with a free view of
 * the tour point) but lifts its gaze, so the horizon lies near the middle of the picture and the way
 * runs through its lower part, as a drone filming a ride from behind.
 */
export function droneLook(state: OrbitState, ground: (x: number, z: number) => number): OrbitState {
  const eye = safeCameraPosition(state, ground);
  const horizontal = Math.hypot(state.target.x - eye.x, state.target.z - eye.z);
  const pitch = (Math.atan2(eye.y - state.target.y, horizontal) * 180) / Math.PI;
  const u = Math.max(0, Math.min(1, (pitch - DRONE_LOOK.from) / (DRONE_LOOK.to - DRONE_LOOK.from)));
  const drop = Math.min(DRONE_LOOK.drop, Math.max(0, pitch - DRONE_LOOK.least)) * (1 - u * u * (3 - 2 * u));
  if (drop <= 0) return state;
  // The same eye and distance: only the point looked at moves up.
  const look = pitch - drop;
  const view = viewDirection(state.heading, look);
  const target = { x: eye.x + view.x * state.distance, y: eye.y + view.y * state.distance, z: eye.z + view.z * state.distance };
  return { ...state, pitch: look, target };
}

/** Lower the eye and lift its gaze while keeping it on the flight path. */
export function horizonView(
  state: OrbitState,
  ground: (x: number, z: number) => number,
  weight: number,
  lookHeading = state.heading,
): OrbitState {
  if (weight <= 0) return state;
  const eye = safeCameraPosition(state, ground);
  const above = eye.y - ground(eye.x, eye.z);
  const y = eye.y - Math.max(0, above - 110) * 0.45 * weight;
  // Account for any terrain clearance already applied to the original camera.
  const horizontal = Math.hypot(state.target.x - eye.x, state.target.z - eye.z);
  const vertical = eye.y - state.target.y;
  const distance = Math.hypot(horizontal, vertical);
  const originalPitch = Math.atan2(vertical, horizontal) * 180 / Math.PI;
  const pitch = originalPitch + (Math.min(originalPitch, 7) - originalPitch) * weight;
  const turn = ((lookHeading - state.heading + 540) % 360) - 180;
  const heading = normalizeHeading(state.heading + turn * weight);
  const view = viewDirection(heading, pitch);
  const target = { x: eye.x + view.x * distance, y: y + view.y * distance, z: eye.z + view.z * distance };
  return { ...state, heading, pitch, distance, target };
}

/** Find a stretch near the desired point where the view is clear of photo overlays. */
function horizonWindow(positions: readonly (number | null)[], desired: number, duration: number) {
  const slots = Math.round(duration * SAMPLE_RATE);
  let best: { start: number; end: number; score: number } | null = null;
  let free = 0;
  for (let k = 0; k < positions.length; k += 1) {
    free = positions[k] === null ? 0 : free + 1;
    // Keep an extra sample at both ends so the move finishes before the next photo fades in.
    if (free < slots + 3) continue;
    const start = k - slots - 1;
    const center = start + Math.floor(slots / 2);
    const distance = Math.abs(positions[center]! - desired) / Math.max(1, desired);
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
  shot?: { along: number; heading?: number },
): (seconds: number) => T {
  const positions = Array.from({ length: Math.floor(routeSeconds * SAMPLE_RATE) }, (_, k) => {
    const frame = frameAt(k / SAMPLE_RATE);
    return frame.moment ? null : frame.along;
  });
  const center = shot?.along ?? length / 2;
  const longer = horizonWindow(positions, center, routeSeconds < 35 ? 3.4 : 4.6);
  const short = horizonWindow(positions, center, 2.4);
  // A shorter look is better if the longer shot would be more than about 3% of the route farther away.
  const window = short && (!longer || short.score + 0.06 < longer.score) ? short : longer;
  if (!window) return frameAt;
  const easeSeconds = Math.min(1.35, (window.end - window.start) / 2.6);
  return (seconds) => {
    const frame = frameAt(seconds);
    if (seconds <= window.start || seconds >= window.end || frame.moment || frame.along === null) return frame;
    const u = Math.min(1, (seconds - window.start) / easeSeconds, (window.end - seconds) / easeSeconds);
    const weight = u * u * (3 - 2 * u);
    return { ...frame, state: horizonView(frame.state, ground, weight, shot?.heading) };
  };
}
