/**
 * The camera of the 3D landscape, looking at a point on the ground: compass heading, how steeply
 * it looks down, and how far it is from that point. Pure maths, no three.js; the view asks it for
 * the camera position and keeps the camera above the ground.
 */

const RAD = Math.PI / 180;

export interface OrbitState {
  /** The point looked at, in scene coordinates (x east, z = −north); y is its ground height. */
  target: { x: number; y: number; z: number };
  /** Compass direction the camera looks in, degrees (0 north, 90 east). */
  heading: number;
  /** Degrees below the horizontal. */
  pitch: number;
  /** Straight-line distance from the camera to the target (m). */
  distance: number;
}

export const ORBIT_LIMITS = { minPitch: 4, maxPitch: 85, minDistance: 300, maxDistance: 60_000, clearance: 60 };

/** Unit vector the camera looks along. */
export function viewDirection(heading: number, pitch: number): { x: number; y: number; z: number } {
  const h = heading * RAD;
  const p = pitch * RAD;
  return { x: Math.sin(h) * Math.cos(p), y: -Math.sin(p), z: -Math.cos(h) * Math.cos(p) };
}

/** Camera position: from the target back along the view direction. */
export function cameraPosition(state: OrbitState): { x: number; y: number; z: number } {
  const d = viewDirection(state.heading, state.pitch);
  return { x: state.target.x - d.x * state.distance, y: state.target.y - d.y * state.distance, z: state.target.z - d.z * state.distance };
}

export function normalizeHeading(heading: number): number {
  return ((heading % 360) + 360) % 360;
}

/** Turns and tilts: dx, dy in degrees. */
export function rotate(state: OrbitState, dHeading: number, dPitch: number): OrbitState {
  return {
    ...state,
    heading: normalizeHeading(state.heading + dHeading),
    pitch: Math.max(ORBIT_LIMITS.minPitch, Math.min(ORBIT_LIMITS.maxPitch, state.pitch + dPitch)),
  };
}

/** Zooms by a factor (< 1 closer). */
export function zoom(state: OrbitState, factor: number): OrbitState {
  return { ...state, distance: Math.max(ORBIT_LIMITS.minDistance, Math.min(ORBIT_LIMITS.maxDistance, state.distance * factor)) };
}

/**
 * Moves the target over the ground: `right` and `forward` in metres relative to the heading.
 * `ground` gives the height under a scene point; `limit` keeps the target inside the landscape.
 */
export function pan(state: OrbitState, right: number, forward: number, ground: (x: number, z: number) => number, limit: number): OrbitState {
  const h = state.heading * RAD;
  const clamp = (value: number) => Math.max(-limit, Math.min(limit, value));
  const x = clamp(state.target.x + Math.cos(h) * right + Math.sin(h) * forward);
  const z = clamp(state.target.z + Math.sin(h) * right - Math.cos(h) * forward);
  return { ...state, target: { x, y: ground(x, z), z } };
}

/**
 * Where the camera may stand: at its orbit position, but at least `clearance` metres above the
 * ground under it (the view then looks down a little more steeply at the same target).
 */
export function safeCameraPosition(state: OrbitState, ground: (x: number, z: number) => number): { x: number; y: number; z: number } {
  const position = cameraPosition(state);
  const floor = ground(position.x, position.z) + ORBIT_LIMITS.clearance;
  return position.y < floor ? { ...position, y: floor } : position;
}

/** Smooth step between two states, for the arrival and the way back to the start view (t from 0 to 1). */
export function blend(a: OrbitState, b: OrbitState, t: number): OrbitState {
  // The ends exactly: the arrival lands on the start view, not a rounding error beside it.
  if (t <= 0) return a;
  if (t >= 1) return { ...b, heading: normalizeHeading(b.heading) };
  const e = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
  const turn = ((b.heading - a.heading + 540) % 360) - 180;
  const mix = (u: number, v: number) => u + (v - u) * e;
  return {
    target: { x: mix(a.target.x, b.target.x), y: mix(a.target.y, b.target.y), z: mix(a.target.z, b.target.z) },
    heading: normalizeHeading(a.heading + turn * e),
    pitch: mix(a.pitch, b.pitch),
    // Distances over orders of magnitude: blended on a log scale, so the approach does not rush at the end.
    distance: Math.exp(mix(Math.log(a.distance), Math.log(b.distance))),
  };
}
