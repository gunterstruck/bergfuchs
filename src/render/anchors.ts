import { project, type Intrinsics, type Pose } from './projection';

export interface Anchor {
  /** Direction of the known object (e.g. a summit). */
  azimuth: number;
  elevation: number;
  /** Where the user says it really is on screen. */
  x: number;
  y: number;
}

/** Anchor recorded at some moment: the sensor pose and intrinsics at that time. */
export interface TimedAnchor extends Anchor {
  base: Pose;
  intrinsics: Intrinsics;
}

const addPose = (a: Pose, b: Pose): Pose => ({ heading: a.heading + b.heading, pitch: a.pitch + b.pitch, roll: a.roll + b.roll });

/**
 * Solves the offset that, added to each anchor's base pose, makes the anchors
 * project onto their screen positions (anchors may come from different moments).
 */
export function solveOffsetFromAnchors(start: Pose, anchors: TimedAnchor[], iterations = 8): Pose {
  if (anchors.length === 0) return start;
  const keys: (keyof Pose)[] = anchors.length >= 2 ? ['heading', 'pitch', 'roll'] : ['heading', 'pitch'];
  let offset = { ...start };
  const residuals = (candidate: Pose) => anchors.flatMap((anchor) => {
    const p = project(addPose(anchor.base, candidate), anchor.intrinsics, anchor.azimuth, anchor.elevation);
    return [p.x - anchor.x, p.y - anchor.y];
  });
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    const r = residuals(offset);
    const eps = 1e-3;
    const jacobian = keys.map((key) => residuals({ ...offset, [key]: offset[key] + eps }).map((value, i) => (value - r[i]) / eps));
    const n = keys.length;
    const a = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => jacobian[i].reduce((sum, v, k) => sum + v * jacobian[j][k], 0) + (i === j ? 1e-9 : 0)));
    const b = Array.from({ length: n }, (_, i) => -jacobian[i].reduce((sum, v, k) => sum + v * r[k], 0));
    const delta = solveLinear(a, b);
    if (!delta) break;
    keys.forEach((key, i) => { offset = { ...offset, [key]: offset[key] + delta[i] }; });
    if (Math.max(...delta.map(Math.abs)) < 1e-6) break;
  }
  return offset;
}

/**
 * Solves the pose so that anchors project onto their screen positions.
 * One anchor fixes heading and pitch, two or more additionally roll.
 * Gauss-Newton with a numeric Jacobian; a handful of iterations suffice.
 */
export function solvePoseFromAnchors(start: Pose, intrinsics: Intrinsics, anchors: Anchor[], iterations = 8): Pose {
  if (anchors.length === 0) return start;
  const solveRoll = anchors.length >= 2;
  const keys: (keyof Pose)[] = solveRoll ? ['heading', 'pitch', 'roll'] : ['heading', 'pitch'];
  let pose = { ...start };
  const residuals = (candidate: Pose) => anchors.flatMap((anchor) => {
    const p = project(candidate, intrinsics, anchor.azimuth, anchor.elevation);
    return [p.x - anchor.x, p.y - anchor.y];
  });
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    const r = residuals(pose);
    const eps = 1e-3;
    const jacobian = keys.map((key) => {
      const shifted = { ...pose, [key]: pose[key] + eps };
      return residuals(shifted).map((value, i) => (value - r[i]) / eps);
    });
    // Normal equations (J^T J) delta = -J^T r, solved with Gaussian elimination.
    const n = keys.length;
    const a = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => jacobian[i].reduce((sum, v, k) => sum + v * jacobian[j][k], 0) + (i === j ? 1e-9 : 0)));
    const b = Array.from({ length: n }, (_, i) => -jacobian[i].reduce((sum, v, k) => sum + v * r[k], 0));
    const delta = solveLinear(a, b);
    if (!delta) break;
    keys.forEach((key, i) => { pose = { ...pose, [key]: pose[key] + delta[i] }; });
    if (Math.max(...delta.map(Math.abs)) < 1e-6) break;
  }
  return { ...pose, heading: ((pose.heading % 360) + 360) % 360 };
}

export function solveLinear(matrix: number[][], vector: number[]): number[] | null {
  const n = vector.length;
  const m = matrix.map((row, i) => [...row, vector[i]]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) if (Math.abs(m[row][col]) > Math.abs(m[pivot][col])) pivot = row;
    if (Math.abs(m[pivot][col]) < 1e-12) return null;
    [m[col], m[pivot]] = [m[pivot], m[col]];
    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = m[row][col] / m[col][col];
      for (let k = col; k <= n; k += 1) m[row][k] -= factor * m[col][k];
    }
  }
  return m.map((row, i) => row[n] / row[i]);
}
