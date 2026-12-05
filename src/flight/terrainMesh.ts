/**
 * The landscape of the tour flight as one seamless grid: evenly fine (about the 26 m of the height
 * pack) over the area that matters, then cells growing with the distance out to the far ranges.
 * Pure functions on typed arrays, no three.js: the worker builds the mesh, the view only uploads it.
 */

export interface GridLayout {
  /** Half size (m) of the evenly fine part east–west and north–south. */
  halfEast: number;
  halfNorth: number;
  /** Cell size (m) of the fine part. */
  spacing: number;
  /** Half size (m) of the whole grid. */
  outer: number;
  /** Beyond the fine part each cell is this much (per metre of distance) larger than the last. */
  growth: number;
}

/** A landscape around a centre at about the 26 m of the finest terrain level, out to 45 km. */
export const DEFAULT_LAYOUT: GridLayout = { halfEast: 6_000, halfNorth: 6_000, spacing: 30, outer: 45_000, growth: 0.025 };

/**
 * Grid line positions from −outer to +outer, symmetric about 0: `spacing` apart within ±half,
 * beyond that each step is spacing + growth · (distance beyond half).
 */
export function gridLines(half: number, spacing: number, outer: number, growth: number): Float64Array {
  const positive: number[] = [];
  let x = 0;
  while (x + spacing <= Math.min(half, outer) + 1e-6) {
    x += spacing;
    positive.push(x);
  }
  while (x < outer - 1e-6) {
    const step = spacing + growth * Math.max(0, x - half);
    // No sliver at the edge: the last cell takes what is left.
    x = outer - x < 1.5 * step ? outer : x + step;
    positive.push(x);
  }
  const lines = new Float64Array(positive.length * 2 + 1);
  positive.forEach((value, i) => {
    lines[positive.length - 1 - i] = -value;
    lines[positive.length + 1 + i] = value;
  });
  return lines;
}

/** Size of the cells around each grid line: half the distance between its neighbours. */
export function cellSizes(lines: Float64Array): Float64Array {
  const n = lines.length;
  return Float64Array.from(lines, (_, i) => (lines[Math.min(n - 1, i + 1)] - lines[Math.max(0, i - 1)]) / (i === 0 || i === n - 1 ? 1 : 2));
}

export interface TerrainChunk {
  /** First index and number of indices in `indices`. */
  start: number;
  count: number;
  /** Bounding sphere of the chunk (scene coordinates). */
  center: [number, number, number];
  radius: number;
}

export interface TerrainMesh {
  /** x = east, y = height, z = −north (m), one vertex per grid node. */
  positions: Float32Array;
  normals: Float32Array;
  /** Triangles, counter-clockwise seen from above, grouped by chunk. */
  indices: Uint32Array;
  chunks: TerrainChunk[];
  minHeight: number;
  maxHeight: number;
}

/**
 * Builds the mesh of a height grid. `east` and `north` are the grid lines (ascending), `heights`
 * has one value per node, row by row from south to north. Chunks of `chunkCells` × `chunkCells`
 * cells let the renderer skip what is out of view.
 */
export function buildTerrainMesh(east: Float64Array, north: Float64Array, heights: Float32Array, chunkCells = 64): TerrainMesh {
  const nx = east.length;
  const nz = north.length;
  if (heights.length !== nx * nz) throw new Error('Höhengitter und Gitterlinien passen nicht zusammen.');
  const positions = new Float32Array(nx * nz * 3);
  const normals = new Float32Array(nx * nz * 3);
  let minHeight = Infinity;
  let maxHeight = -Infinity;
  for (let j = 0; j < nz; j += 1) {
    const jm = Math.max(0, j - 1);
    const jp = Math.min(nz - 1, j + 1);
    for (let i = 0; i < nx; i += 1) {
      const k = j * nx + i;
      const h = heights[k];
      if (h < minHeight) minHeight = h;
      if (h > maxHeight) maxHeight = h;
      positions[k * 3] = east[i];
      positions[k * 3 + 1] = h;
      positions[k * 3 + 2] = -north[j];
      const im = Math.max(0, i - 1);
      const ip = Math.min(nx - 1, i + 1);
      const dhdx = (heights[j * nx + ip] - heights[j * nx + im]) / (east[ip] - east[im]);
      const dhdn = (heights[jp * nx + i] - heights[jm * nx + i]) / (north[jp] - north[jm]);
      // Surface y = h(x, −z): the normal leans away from the slope, towards the south where it rises northwards.
      const length = Math.hypot(dhdx, 1, dhdn);
      normals[k * 3] = -dhdx / length;
      normals[k * 3 + 1] = 1 / length;
      normals[k * 3 + 2] = dhdn / length;
    }
  }
  const indices = new Uint32Array((nx - 1) * (nz - 1) * 6);
  const chunks: TerrainChunk[] = [];
  let at = 0;
  for (let cj = 0; cj < nz - 1; cj += chunkCells) {
    for (let ci = 0; ci < nx - 1; ci += chunkCells) {
      const start = at;
      const lo = [Infinity, Infinity, Infinity];
      const hi = [-Infinity, -Infinity, -Infinity];
      const jEnd = Math.min(nz - 1, cj + chunkCells);
      const iEnd = Math.min(nx - 1, ci + chunkCells);
      for (let j = cj; j < jEnd; j += 1) {
        for (let i = ci; i < iEnd; i += 1) {
          const a = j * nx + i;
          const b = a + 1;
          const c = a + nx;
          const d = c + 1;
          indices[at++] = a;
          indices[at++] = b;
          indices[at++] = c;
          indices[at++] = b;
          indices[at++] = d;
          indices[at++] = c;
        }
      }
      for (let j = cj; j <= jEnd; j += 1) {
        for (let i = ci; i <= iEnd; i += 1) {
          const k = (j * nx + i) * 3;
          for (let axis = 0; axis < 3; axis += 1) {
            if (positions[k + axis] < lo[axis]) lo[axis] = positions[k + axis];
            if (positions[k + axis] > hi[axis]) hi[axis] = positions[k + axis];
          }
        }
      }
      const center: [number, number, number] = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
      chunks.push({ start, count: at - start, center, radius: Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 });
    }
  }
  return { positions, normals, indices, chunks, minHeight, maxHeight };
}

/** Index of the grid cell that contains `value` (clamped to the grid). */
function cellIndex(lines: Float64Array, value: number): number {
  let lo = 0;
  let hi = lines.length - 2;
  if (value <= lines[0]) return 0;
  if (value >= lines[lines.length - 1]) return hi;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (lines[mid] <= value) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/**
 * Ground height under a point of the scene, on the drawn surface itself: each cell is split into the
 * same two triangles as in the mesh (south-west and north-east of its diagonal), so a line laid on
 * this height lies exactly on the landscape, neither sunk in nor floating.
 */
export function groundHeight(east: Float64Array, north: Float64Array, heights: Float32Array, x: number, n: number): number {
  const nx = east.length;
  const i = cellIndex(east, x);
  const j = cellIndex(north, n);
  const fx = Math.max(0, Math.min(1, (x - east[i]) / (east[i + 1] - east[i])));
  const fz = Math.max(0, Math.min(1, (n - north[j]) / (north[j + 1] - north[j])));
  const a = heights[j * nx + i];
  const b = heights[j * nx + i + 1];
  const c = heights[(j + 1) * nx + i];
  const d = heights[(j + 1) * nx + i + 1];
  // Triangles (a, b, c) and (b, d, c): the diagonal runs from b (south-east) to c (north-west).
  return fx + fz <= 1 ? a + (b - a) * fx + (c - a) * fz : d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
}
