/**
 * Buildings and bridges of the landscape layers as solid bodies for the tour flight: buildings as
 * blocks with a flat roof (height from OpenStreetMap, else by kind), bridges as decks from one bank
 * to the other. Geometry only (positions, normals, colours); drawn by src/scene3d/landscapeLayer.ts.
 * Local frame: x east, y height, z south (−north).
 */
import { ShapeUtils, Vector2 } from 'three';
import type { LandscapeDetails, LocalLine } from '../flight/landscapeData';

export interface SolidMesh {
  positions: Float32Array;
  normals: Float32Array;
  /** Colour per vertex, 0–1. */
  tints: Float32Array;
  triangles: number;
}

/** Height of the drawn ground at a point (metres east and north of the centre). */
export type GroundAt = (east: number, north: number) => number;

type Rgb = readonly [number, number, number];

/** Walls and roofs by kind of building: house, church, wooden hut or barn, industry and trade. */
const WALLS: readonly Rgb[] = [[228, 220, 206], [240, 238, 232], [150, 114, 82], [204, 202, 196]];
const ROOFS: readonly (readonly Rgb[])[] = [
  [[152, 84, 66], [130, 74, 62], [110, 104, 100], [166, 98, 76], [96, 92, 90]],
  [[90, 94, 102]],
  [[114, 94, 78], [100, 88, 78]],
  [[150, 150, 148], [132, 134, 138]],
];
/** Decks by kind of way: main road, street, track, path, railway. */
const DECKS: readonly Rgb[] = [[172, 168, 160], [172, 168, 160], [156, 136, 108], [144, 110, 78], [124, 120, 114]];

/** Buildings sink this far into the ground, so that none floats on a slope. */
const SINK = 0.6;
/** Deck of a bridge: height above the line between its ends, thickness, least width. */
const DECK_LIFT = 0.6;
const DECK_THICKNESS = 0.9;
const DECK_MIN_WIDTH = 2;
const DECK_STEP = 4;

class Solid {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly tints: number[] = [];

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, tint: Rgb): void {
    this.positions.push(x, y, z);
    this.normals.push(nx, ny, nz);
    this.tints.push(tint[0] / 255, tint[1] / 255, tint[2] / 255);
  }

  /** Two triangles a b c, a c d. */
  quad(a: readonly number[], b: readonly number[], c: readonly number[], d: readonly number[], normal: readonly number[], tint: Rgb): void {
    for (const p of [a, b, c, a, c, d]) this.vertex(p[0], p[1], p[2], normal[0], normal[1], normal[2], tint);
  }

  done(): SolidMesh {
    return {
      positions: new Float32Array(this.positions),
      normals: new Float32Array(this.normals),
      tints: new Float32Array(this.tints),
      triangles: this.positions.length / 9,
    };
  }
}

/** A small, stable number from a place, to vary the roofs. */
function pick(east: number, north: number, count: number): number {
  const h = Math.abs(Math.sin(east * 12.9898 + north * 78.233) * 43758.5453);
  return Math.floor((h - Math.floor(h)) * count);
}

/** Twice the signed area of a ring (east, north): positive when it runs counter-clockwise. */
export function signedArea(ring: LocalLine): number {
  let sum = 0;
  const n = ring.length / 2;
  for (let i = 0; i < n; i += 1) {
    const j = (i + 1) % n;
    sum += ring[i * 2] * ring[j * 2 + 1] - ring[j * 2] * ring[i * 2 + 1];
  }
  return sum;
}

/** Blocks for the buildings: walls from below the ground to the roof, a flat roof. */
export function buildingMesh(buildings: LandscapeDetails['buildings'], ground: GroundAt): SolidMesh {
  const solid = new Solid();
  for (const building of buildings) {
    const ring = building.ring;
    const n = ring.length / 2;
    if (n < 3) continue;
    const area = signedArea(ring);
    if (Math.abs(area) < 2) continue;
    // Counter-clockwise (east, north): the outside is to the right of each edge.
    const ccw = area > 0;
    let low = Infinity;
    let high = -Infinity;
    let sum = 0;
    for (let i = 0; i < n; i += 1) {
      const g = ground(ring[i * 2], ring[i * 2 + 1]);
      low = Math.min(low, g);
      high = Math.max(high, g);
      sum += g;
    }
    if (!Number.isFinite(low)) continue;
    const base = low - SINK;
    const top = Math.max(sum / n + building.height, high + 2);
    const kind = Math.max(0, Math.min(3, Math.round(building.kind)));
    const wall = WALLS[kind];
    const roofs = ROOFS[kind];
    const roof = roofs[pick(ring[0], ring[1], roofs.length)];
    for (let i = 0; i < n; i += 1) {
      const j = (i + 1) % n;
      const e0 = ring[i * 2];
      const n0 = ring[i * 2 + 1];
      const e1 = ring[j * 2];
      const n1 = ring[j * 2 + 1];
      const length = Math.hypot(e1 - e0, n1 - n0);
      if (length < 1e-6) continue;
      // Outward normal in (east, north), then in (x, y, z) with z = −north.
      const outEast = (ccw ? n1 - n0 : n0 - n1) / length;
      const outNorth = (ccw ? e0 - e1 : e1 - e0) / length;
      solid.quad([e0, base, -n0], [e1, base, -n1], [e1, top, -n1], [e0, top, -n0], [outEast, 0, -outNorth], wall);
    }
    const contour: Vector2[] = [];
    for (let i = 0; i < n; i += 1) contour.push(new Vector2(ring[i * 2], ring[i * 2 + 1]));
    for (const [a, b, c] of ShapeUtils.triangulateShape(contour, [])) {
      for (const k of [a, b, c]) solid.vertex(contour[k].x, top, -contour[k].y, 0, 1, 0, roof);
    }
  }
  return solid.done();
}

/**
 * Decks for the bridges: along the line between the heights of its two ends (the banks), never
 * below the ground, a little above it; with sides, so that it shows from below too.
 */
export function bridgeMesh(bridges: LandscapeDetails['bridges'], ground: GroundAt): SolidMesh {
  const solid = new Solid();
  for (const bridge of bridges) {
    const line = bridge.line;
    const count = line.length / 2;
    if (count < 2) continue;
    // Samples along the line, at most DECK_STEP apart.
    const points: [number, number][] = [];
    for (let i = 0; i + 1 < count; i += 1) {
      const e0 = line[i * 2];
      const n0 = line[i * 2 + 1];
      const e1 = line[i * 2 + 2];
      const n1 = line[i * 2 + 3];
      const steps = Math.max(1, Math.ceil(Math.hypot(e1 - e0, n1 - n0) / DECK_STEP));
      for (let s = 0; s < steps; s += 1) points.push([e0 + ((e1 - e0) * s) / steps, n0 + ((n1 - n0) * s) / steps]);
    }
    points.push([line[count * 2 - 2], line[count * 2 - 1]]);
    const along = [0];
    for (let i = 1; i < points.length; i += 1) along.push(along[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
    const total = along[along.length - 1];
    if (total < 2) continue;
    const h0 = ground(points[0][0], points[0][1]);
    const h1 = ground(points[points.length - 1][0], points[points.length - 1][1]);
    const half = Math.max(bridge.width, DECK_MIN_WIDTH) / 2;
    const tint = DECKS[Math.max(0, Math.min(4, Math.round(bridge.kind)))];
    const side: Rgb = [tint[0] * 0.78, tint[1] * 0.78, tint[2] * 0.78];
    // Left and right edge of the deck at each sample (x, y, z), top and bottom.
    const edges = points.map(([e, n], i) => {
      const a = points[Math.max(0, i - 1)];
      const b = points[Math.min(points.length - 1, i + 1)];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      // To the left of the direction of travel, in (east, north).
      const le = -(b[1] - a[1]) / length;
      const ln = (b[0] - a[0]) / length;
      const y = Math.max(h0 + ((h1 - h0) * along[i]) / total + DECK_LIFT, ground(e, n) + DECK_LIFT);
      return { left: [e + le * half, y, -(n + ln * half)], right: [e - le * half, y, -(n - ln * half)], le, ln };
    });
    for (let i = 0; i + 1 < edges.length; i += 1) {
      const a = edges[i];
      const b = edges[i + 1];
      solid.quad(a.left, a.right, b.right, b.left, [0, 1, 0], tint);
      const down = (p: readonly number[]) => [p[0], p[1] - DECK_THICKNESS, p[2]];
      solid.quad(down(a.left), a.left, b.left, down(b.left), [a.le, 0, -a.ln], side);
      solid.quad(a.right, down(a.right), down(b.right), b.right, [-a.le, 0, a.ln], side);
      solid.quad(down(a.right), down(a.left), down(b.left), down(b.right), [0, -1, 0], side);
    }
  }
  return solid.done();
}
