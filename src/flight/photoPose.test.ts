import { describe, expect, it } from 'vitest';
import { cameraPosition, viewDirection, type OrbitState } from './orbit';
import { photoPose } from './photoPose';

const state: OrbitState = { target: { x: 100, y: 800, z: -200 }, heading: 40, pitch: 30, distance: 900 };
const fov = 50;
const tanV = Math.tan((25 * Math.PI) / 180);

/** Share of the picture's width and height the card covers from the camera of `pose`. */
function cover(pose: ReturnType<typeof photoPose>, aspect: number): { w: number; h: number } {
  const eye = cameraPosition(pose.state);
  const c = pose.card.center;
  const d = Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z);
  return { w: (pose.card.width * pose.card.scale) / (2 * d * tanV * aspect), h: (pose.card.height * pose.card.scale) / (2 * d * tanV) };
}

describe('photoPose', () => {
  it('leaves the flight alone without a photo', () => {
    const pose = photoPose(state, 0, 0, 0.5625, fov, 4 / 3);
    expect(pose.state).toEqual(state);
    expect(pose.card.opacity).toBe(0);
  });

  it('puts the card square in the line of sight, between the camera and the tour', () => {
    const pose = photoPose(state, 0.5, 0.2, 0.5625, fov, 4 / 3);
    const eye = cameraPosition(state);
    const dir = viewDirection(state.heading, state.pitch);
    const c = pose.card.center;
    const along = (c.x - eye.x) * dir.x + (c.y - eye.y) * dir.y + (c.z - eye.z) * dir.z;
    expect(along).toBeCloseTo(state.distance * 0.6);
    expect(Math.hypot(c.x - eye.x - dir.x * along, c.y - eye.y - dir.y * along, c.z - eye.z - dir.z * along)).toBeLessThan(1e-6);
    expect(pose.card.facing).toEqual(eye);
  });

  it('flies in along the line of sight until the photo fills the picture', () => {
    for (const [aspect, photoAspect] of [
      [0.5625, 4 / 3],
      [0.5625, 3 / 4],
      [1.6, 4 / 3],
      [1.6, 9 / 16],
    ]) {
      const far = photoPose(state, 0.02, 0, aspect, fov, photoAspect);
      const full = photoPose(state, 1, 0, aspect, fov, photoAspect);
      expect(far.state.heading).toBe(state.heading);
      expect(full.state.pitch).toBe(state.pitch);
      expect(full.state.distance).toBeLessThan(far.state.distance);
      const seen = cover(full, aspect);
      // One side reaches 90 % of the picture, neither goes beyond.
      expect(Math.max(seen.w, seen.h)).toBeCloseTo(0.9, 5);
      // The camera stays in front of the card.
      expect(state.distance - full.state.distance).toBeLessThan(state.distance * 0.6);
    }
  });

  it('creeps on slowly while the photo is held', () => {
    const a = photoPose(state, 1, 0.3, 0.5625, fov, 4 / 3);
    const b = photoPose(state, 1, 0.7, 0.5625, fov, 4 / 3);
    expect(b.state.distance).toBeLessThan(a.state.distance);
    expect(a.state.distance - b.state.distance).toBeLessThan(state.distance * 0.05);
  });
});
