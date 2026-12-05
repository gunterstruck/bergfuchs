import { describe, expect, it } from 'vitest';
import { blend, cameraPosition, ORBIT_LIMITS, pan, rotate, safeCameraPosition, viewDirection, zoom, type OrbitState } from './orbit';

const start: OrbitState = { target: { x: 0, y: 700, z: 0 }, heading: 0, pitch: 30, distance: 2_000 };

describe('orbit camera of the 3D landscape', () => {
  it('looks north along −z and east along +x', () => {
    const north = viewDirection(0, 0);
    expect(north.z).toBeCloseTo(-1, 9);
    expect(viewDirection(90, 0).x).toBeCloseTo(1, 9);
    expect(viewDirection(0, 90).y).toBeCloseTo(-1, 9);
  });

  it('stands behind and above the target', () => {
    const position = cameraPosition(start);
    expect(position.z).toBeCloseTo(2_000 * Math.cos(Math.PI / 6), 6);
    expect(position.y).toBeCloseTo(700 + 1_000, 6);
    expect(position.x).toBeCloseTo(0, 6);
  });

  it('turns round, keeps the tilt and the distance within limits', () => {
    expect(rotate(start, -30, 0).heading).toBe(330);
    expect(rotate(start, 0, 90).pitch).toBe(ORBIT_LIMITS.maxPitch);
    expect(rotate(start, 0, -90).pitch).toBe(ORBIT_LIMITS.minPitch);
    expect(zoom(start, 0.001).distance).toBe(ORBIT_LIMITS.minDistance);
    expect(zoom(start, 1_000).distance).toBe(ORBIT_LIMITS.maxDistance);
    expect(zoom(start, 0.5).distance).toBe(1_000);
  });

  it('moves the target over the ground relative to the heading', () => {
    const ground = (x: number) => 500 + x / 10;
    const east = pan({ ...start, heading: 0 }, 100, 0, ground, 10_000);
    expect(east.target.x).toBeCloseTo(100, 9);
    expect(east.target.y).toBeCloseTo(510, 9);
    const ahead = pan({ ...start, heading: 90 }, 0, 100, ground, 10_000);
    expect(ahead.target.x).toBeCloseTo(100, 9);
    expect(ahead.target.z).toBeCloseTo(0, 9);
    expect(pan(start, 50_000, 0, ground, 10_000).target.x).toBe(10_000);
  });

  it('never puts the camera into a mountain', () => {
    const mountain = () => 2_500;
    const position = safeCameraPosition(start, mountain);
    expect(position.y).toBe(2_500 + ORBIT_LIMITS.clearance);
    expect(safeCameraPosition(start, () => 0).y).toBeCloseTo(1_700, 6);
  });

  it('blends smoothly, the short way round', () => {
    const a = { ...start, heading: 350, distance: 40_000 };
    const b = { ...start, heading: 20, distance: 4_000 };
    expect(blend(a, b, 0)).toEqual(a);
    expect(blend(a, b, 1).heading).toBeCloseTo(20, 9);
    expect(blend(a, b, 1).distance).toBeCloseTo(4_000, 6);
    expect(blend(a, b, 0.5).heading).toBeCloseTo(5, 9);
    expect(blend(a, b, 0.5).distance).toBeCloseTo(Math.sqrt(40_000 * 4_000), 6);
  });
});
