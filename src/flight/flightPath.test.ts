import { describe, expect, it } from 'vitest';
import { drapeTour, ribbon, sliceLine, type DrapedLine } from './drape';
import { fromLocal } from './localFrame';
import { cameraAt, clearView, FLIGHT, flightAlong, flightDistance, flightDuration, flightTime, planFlight, portraitScale } from './flightPath';
import { cameraPosition } from './orbit';

const center = { lat: 47.47, lon: 11.1 };
/** A tour from local points (east, north in m). */
const tourOf = (points: [number, number][]) => points.map(([east, north]) => fromLocal(center, east, north));

/** Height in scene terms (x east, z = −north) and in drape terms (x east, north). */
function landscape(height: (x: number, north: number) => number) {
  return { ground: (x: number, z: number) => height(x, -z), surface: height };
}

describe('tour flight path', () => {
  it('cuts between recorded sections even in a trimmed film and omits the gap from the ribbon', () => {
    const { ground, surface } = landscape(() => 300);
    const points = tourOf([[0, 0], [100, 0], [4_000, 0], [4_100, 0]]);
    const line = drapeTour([points[0], points[1], { ...points[2], breakBefore: true }, points[3]], center, 10, surface);
    expect(line.length).toBeCloseTo(200, 3);
    const piece = sliceLine(line, 30, 180);
    const gap = piece.breaks![0];
    expect(piece.along[gap]).toBeCloseTo(70, 3);
    expect(piece.along[gap]).toBe(piece.along[gap - 1]);
    const band = ribbon(piece);
    for (let i = 0; i < band.index.length; i += 3) {
      const triangle = band.index.subarray(i, i + 3);
      expect(Math.min(...triangle) < gap * 2 && Math.max(...triangle) >= gap * 2).toBe(false);
    }
    const plan = planFlight(piece, ground);
    expect(cameraAt(plan, 69).target.x).toBeLessThan(110);
    expect(cameraAt(plan, 71).target.x).toBeGreaterThan(3_990);
  });

  it('follows a straight tour from behind and above, steadily', () => {
    const { ground, surface } = landscape(() => 500);
    const line = drapeTour(tourOf([[0, 0], [6_000, 0]]), center, 10, surface);
    const plan = planFlight(line, ground);
    expect(plan.length).toBeCloseTo(6_000, 0);
    for (const state of plan.states) {
      expect(state.heading).toBeCloseTo(90, 6);
      expect(state.pitch).toBeCloseTo(FLIGHT.basePitch, 6);
      expect(state.distance).toBeCloseTo(flightDistance(6_000), 6);
    }
    const middle = cameraAt(plan, 3_000);
    const camera = cameraPosition(middle);
    // Behind (west of) the target and above it.
    expect(middle.target.x).toBeCloseTo(3_000, 0);
    expect(camera.x).toBeLessThan(middle.target.x - 500);
    expect(camera.y).toBeGreaterThan(500 + 250);
  });

  it('never flies through a mountain and always sees the tour point', () => {
    // A massif of 1,800 m right behind a tour that runs along its foot and then climbs over a ridge.
    const height = (x: number, north: number) => 600
      + 1_800 * Math.exp(-(((x - 2_000) / 900) ** 2 + ((north + 900) / 700) ** 2))
      + 900 * Math.exp(-(((x - 4_200) / 400) ** 2));
    const { ground, surface } = landscape(height);
    const line = drapeTour(tourOf([[0, 0], [2_000, 0], [3_000, 600], [5_000, 600], [6_500, -400]]), center, 10, surface);
    const plan = planFlight(line, ground);
    for (let along = 0; along <= plan.length; along += plan.length / 2_000) {
      const state = cameraAt(plan, along);
      const camera = cameraPosition(state);
      expect(camera.y - ground(camera.x, camera.z)).toBeGreaterThan(FLIGHT.clearance * 0.5);
    }
    for (const state of plan.states) {
      expect(clearView(state.target, cameraPosition(state), ground)).toBe(true);
    }
    // Over the ridge it looks down more steeply than on the plain.
    expect(Math.max(...plan.states.map((state) => state.pitch))).toBeGreaterThan(FLIGHT.basePitch + 6);
    // On a phone held upright the camera stays farther back, and still clear of the mountain.
    const upright = planFlight(line, ground, 0.46);
    expect(upright.states[0].distance).toBeCloseTo(plan.states[0].distance * portraitScale(0.46), 6);
    for (const state of upright.states) {
      expect(clearView(state.target, cameraPosition(state), ground)).toBe(true);
    }
  });

  it('keeps its distance on wide screens and steps back at most 1.8 times on narrow ones', () => {
    expect(portraitScale(1.6)).toBe(1);
    expect(portraitScale(1)).toBe(1);
    expect(portraitScale(0.46)).toBeCloseTo(1 / Math.sqrt(0.46), 9);
    expect(portraitScale(0.1)).toBe(1.8);
  });

  it('turns calmly on zig-zags up a slope', () => {
    const { ground, surface } = landscape((_, north) => 700 + north * 0.4);
    const zigzag: [number, number][] = [];
    for (let k = 0; k <= 20; k += 1) zigzag.push([k % 2 === 0 ? 0 : 250, k * 60]);
    const line: DrapedLine = drapeTour(tourOf(zigzag), center, 10, surface);
    const plan = planFlight(line, ground);
    const turns = plan.states.slice(1).map((state, i) => Math.abs(((state.heading - plan.states[i].heading + 540) % 360) - 180));
    expect(Math.max(...turns)).toBeLessThan(6);
    // Overall it climbs north (with a lean to the east, where the zig-zags start).
    const middle = plan.states[Math.floor(plan.states.length / 2)].heading;
    expect(Math.min(middle, 360 - middle)).toBeLessThan(60);
  });

  it('starts and stops gently and takes about half a minute for a short hike', () => {
    const { ground, surface } = landscape(() => 300);
    const plan = planFlight(drapeTour(tourOf([[0, 0], [0, 6_400]]), center, 10, surface), ground);
    expect(plan.duration).toBeCloseTo(flightDuration(6_400), 9);
    expect(plan.duration).toBeGreaterThan(25);
    expect(plan.duration).toBeLessThan(40);
    expect(flightAlong(plan, 0)).toBe(0);
    expect(flightAlong(plan, plan.duration)).toBeCloseTo(plan.length, 6);
    let last = -1;
    for (let t = 0; t <= plan.duration; t += 0.25) {
      const along = flightAlong(plan, t);
      expect(along).toBeGreaterThanOrEqual(last);
      expect(flightTime(plan, along)).toBeCloseTo(t, 6);
      last = along;
    }
    // Slower in the first second than in the middle.
    expect(flightAlong(plan, 1)).toBeLessThan(flightAlong(plan, plan.duration / 2 + 0.5) - flightAlong(plan, plan.duration / 2 - 0.5));
    expect(flightDuration(200_000)).toBe(80);
  });
});
