import { cameraBasis, projectWithBasis, type Intrinsics, type Pose } from '../render/projection';
import type { ImageSkyline } from '../vision/skyline';

/** The parts of a HorizonProfile the aligner needs (structured-clone friendly). */
export interface SkylineModel {
  azimuthStart: number;
  azimuthStep: number;
  count: number;
  fullCircle: boolean;
  elevation: Float32Array;
  distance: Float32Array;
}

export interface AlignOptions {
  headingRange: number;
  coarseStep: number;
  fineStep: number;
  pitchRange: number;
  rollRange: number;
  /** Also estimate the field of view (needs skyline spread over the image). */
  solveFov: boolean;
  fovRange: number;
  minConfidence: number;
  minCoverage: number;
  /** best / second-best cost outside the exclusion window must stay below this. */
  maxAmbiguity: number;
  ambiguityExclusion: number;
  /** Robust cost: Huber width and truncation in pixels. */
  huber: number;
  truncate: number;
  /** Image skyline above the DEM skyline (trees, buildings) is weighted down by this factor. */
  foregroundWeight: number;
  /** Mean robust residual (pixels) above which a match is rejected. */
  maxCost: number;
  /** Share of columns with |residual| < 3 px. */
  minInliers: number;
  /** Cost increase required at ±sharpnessOffset degrees heading (a flat cost curve cannot fix heading). */
  minSharpness: number;
  sharpnessOffset: number;
}

export const DEFAULT_ALIGN_OPTIONS: AlignOptions = {
  headingRange: 20,
  coarseStep: 0.2,
  fineStep: 0.02,
  pitchRange: 6,
  rollRange: 5,
  solveFov: false,
  fovRange: 0.1,
  minConfidence: 0.35,
  minCoverage: 0.4,
  maxAmbiguity: 0.75,
  ambiguityExclusion: 1.5,
  huber: 2,
  truncate: 10,
  foregroundWeight: 0.3,
  maxCost: 3,
  minInliers: 0.5,
  minSharpness: 0.08,
  sharpnessOffset: 0.5,
};

export interface AlignResult {
  ok: boolean;
  reason: string;
  pose: Pose;
  /** Focal length used for the frame (changes only with solveFov). */
  focal: number;
  cost: number;
  coverage: number;
  ambiguity: number;
  inliers: number;
  sharpness: number;
}

const RAD = Math.PI / 180;

/** Projected DEM skyline per image column (NaN where the skyline is not in view). */
export function predictSkyline(model: SkylineModel, pose: Pose, intrinsics: Intrinsics, width: number, outY: Float32Array, outDistance: Float32Array): void {
  outY.fill(Number.NaN);
  outDistance.fill(Number.NaN);
  const basis = cameraBasis(pose);
  const halfFov = Math.atan(Math.max(intrinsics.cx, width - intrinsics.cx) / intrinsics.focal) / RAD + Math.abs(pose.roll) + 2;
  const steps = Math.ceil((2 * halfFov) / model.azimuthStep);
  let prevX = Number.NaN;
  let prevY = 0;
  let prevD = 0;
  const firstIndex = Math.round((pose.heading - halfFov - model.azimuthStart) / model.azimuthStep);
  for (let s = 0; s <= steps; s += 1) {
    let index = firstIndex + s;
    if (model.fullCircle) index = ((index % model.count) + model.count) % model.count;
    else if (index < 0 || index >= model.count) {
      prevX = Number.NaN;
      continue;
    }
    const azimuth = model.azimuthStart + index * model.azimuthStep;
    const p = projectWithBasis(basis, intrinsics, azimuth, model.elevation[index]);
    if (!p.inFront) {
      prevX = Number.NaN;
      continue;
    }
    const d = model.distance[index];
    if (!Number.isNaN(prevX) && p.x !== prevX) {
      const x0 = Math.max(0, Math.ceil(Math.min(prevX, p.x)));
      const x1 = Math.min(width - 1, Math.floor(Math.max(prevX, p.x)));
      for (let x = x0; x <= x1; x += 1) {
        const t = (x - prevX) / (p.x - prevX);
        outY[x] = prevY + (p.y - prevY) * t;
        outDistance[x] = Math.max(prevD, d);
      }
    }
    prevX = p.x;
    prevY = p.y;
    prevD = d;
  }
}

interface Workspace {
  predicted: Float32Array;
  distance: Float32Array;
  residual: Float32Array;
  weight: Float32Array;
}

function weightedMedian(values: Float32Array, weights: Float32Array, count: number): number {
  const order = Array.from({ length: count }, (_, i) => i).sort((a, b) => values[a] - values[b]);
  const total = order.reduce((sum, i) => sum + weights[i], 0);
  let acc = 0;
  for (const i of order) {
    acc += weights[i];
    if (acc >= total / 2) return values[i];
  }
  return 0;
}

class Evaluator {
  private readonly ws: Workspace;

  constructor(
    private readonly model: SkylineModel,
    private readonly skyline: ImageSkyline,
    private readonly baseIntrinsics: Intrinsics,
    private readonly options: AlignOptions,
  ) {
    const w = skyline.width;
    this.ws = { predicted: new Float32Array(w), distance: new Float32Array(w), residual: new Float32Array(w), weight: new Float32Array(w) };
  }

  intrinsics(fovScale: number): Intrinsics {
    return { ...this.baseIntrinsics, focal: this.baseIntrinsics.focal / fovScale };
  }

  /** Fills residual/weight arrays; returns the number of valid columns. */
  residuals(pose: Pose, fovScale = 1): number {
    const { predicted, distance, residual, weight } = this.ws;
    predictSkyline(this.model, pose, this.intrinsics(fovScale), this.skyline.width, predicted, distance);
    let count = 0;
    for (let x = 0; x < this.skyline.width; x += 1) {
      const c = this.skyline.confidence[x];
      if (c < this.options.minConfidence || Number.isNaN(predicted[x])) continue;
      residual[count] = this.skyline.y[x] - predicted[x];
      // Far ridges are less sensitive to GPS error and carry the heading.
      weight[count] = c * Math.min(1, Math.max(0.3, distance[x] / 4_000));
      count += 1;
    }
    return count;
  }

  robustCost(count: number, shift = 0): { cost: number; inliers: number } {
    const { residual, weight } = this.ws;
    const { huber, truncate, foregroundWeight } = this.options;
    let sum = 0;
    let wsum = 0;
    let inliers = 0;
    for (let i = 0; i < count; i += 1) {
      const r = residual[i] - shift;
      if (Math.abs(r) < 3) inliers += 1;
      // Negative residual: image skyline higher than terrain (trees, roofs, clouds on the ridge).
      // Down-weighted and truncated early, so occluders add little to every candidate.
      const scale = r < 0 ? foregroundWeight : 1;
      const a = Math.abs(r) * scale;
      const rho = a <= huber ? (a * a) / (2 * huber) : Math.min(a - huber / 2, truncate * scale);
      sum += weight[i] * rho;
      wsum += weight[i];
    }
    return { cost: wsum > 0 ? sum / wsum : Infinity, inliers: count > 0 ? inliers / count : 0 };
  }

  /** Pitch that best explains the vertical offset at this heading (weighted median). */
  medianShift(count: number): number {
    return weightedMedian(this.ws.residual, this.ws.weight, count);
  }

  cost(pose: Pose, fovScale = 1): number {
    const count = this.residuals(pose, fovScale);
    if (count < this.skyline.width * this.options.minCoverage) return Infinity;
    return this.robustCost(count).cost;
  }
}

function nelderMead(f: (x: number[]) => number, start: number[], steps: number[], iterations = 120): number[] {
  const n = start.length;
  let simplex = [start, ...steps.map((s, i) => start.map((v, j) => (i === j ? v + s : v)))];
  let values = simplex.map(f);
  for (let iter = 0; iter < iterations; iter += 1) {
    const order = values.map((_, i) => i).sort((a, b) => values[a] - values[b]);
    simplex = order.map((i) => simplex[i]);
    values = order.map((i) => values[i]);
    if (Math.abs(values[n] - values[0]) < 1e-6) break;
    const centroid = start.map((_, j) => simplex.slice(0, n).reduce((s, p) => s + p[j], 0) / n);
    const along = (t: number) => centroid.map((c, j) => c + t * (simplex[n][j] - c));
    const reflected = along(-1);
    const fr = f(reflected);
    if (fr < values[0]) {
      const expanded = along(-2);
      const fe = f(expanded);
      if (fe < fr) { simplex[n] = expanded; values[n] = fe; } else { simplex[n] = reflected; values[n] = fr; }
    } else if (fr < values[n - 1]) {
      simplex[n] = reflected; values[n] = fr;
    } else {
      const contracted = along(0.5);
      const fc = f(contracted);
      if (fc < values[n]) { simplex[n] = contracted; values[n] = fc; } else {
        simplex = simplex.map((p, i) => (i === 0 ? p : p.map((v, j) => simplex[0][j] + 0.5 * (v - simplex[0][j]))));
        values = simplex.map((p, i) => (i === 0 ? values[0] : f(p)));
      }
    }
  }
  const best = values.indexOf(Math.min(...values));
  return simplex[best];
}

/**
 * Registers the DEM skyline to the image skyline: coarse heading scan with the
 * pitch taken from the median vertical offset, then a robust local refinement
 * of heading, pitch, roll (and optionally FOV). Three gates decide whether the
 * result may be used: coverage, ambiguity and residual quality.
 */
export function alignSkyline(model: SkylineModel, skyline: ImageSkyline, intrinsics: Intrinsics, prior: Pose, partial: Partial<AlignOptions> = {}): AlignResult {
  const options = { ...DEFAULT_ALIGN_OPTIONS, ...partial };
  const evaluator = new Evaluator(model, skyline, intrinsics, options);
  const fail = (reason: string, extra: Partial<AlignResult> = {}): AlignResult => ({
    ok: false, reason, pose: prior, focal: intrinsics.focal, cost: Infinity, coverage: skyline.coverage, ambiguity: 1, inliers: 0, sharpness: 0, ...extra,
  });

  let usable = 0;
  for (let x = 0; x < skyline.width; x += 1) if (skyline.confidence[x] >= options.minConfidence) usable += 1;
  if (usable < skyline.width * options.minCoverage) return fail('zu wenig sichtbare Skyline');

  const maxShift = intrinsics.focal * Math.tan(options.pitchRange * RAD);
  const scan = (from: number, to: number, step: number) => {
    const samples: { heading: number; pitch: number; cost: number }[] = [];
    for (let h = from; h <= to + 1e-9; h += step) {
      const pose = { heading: h, pitch: prior.pitch, roll: prior.roll };
      const count = evaluator.residuals(pose);
      if (count < skyline.width * options.minCoverage) {
        samples.push({ heading: h, pitch: prior.pitch, cost: Infinity });
        continue;
      }
      const shift = Math.max(-maxShift, Math.min(maxShift, evaluator.medianShift(count)));
      const { cost } = evaluator.robustCost(count, shift);
      samples.push({ heading: h, pitch: prior.pitch + Math.atan(shift / intrinsics.focal) / RAD, cost });
    }
    return samples;
  };

  const coarse = scan(prior.heading - options.headingRange, prior.heading + options.headingRange, options.coarseStep);
  const best = coarse.reduce((a, b) => (b.cost < a.cost ? b : a));
  if (!Number.isFinite(best.cost)) return fail('Skyline nicht im Höhenmodell');
  const second = coarse
    .filter((s) => Math.abs(s.heading - best.heading) > options.ambiguityExclusion)
    .reduce((a, b) => Math.min(a, b.cost), Infinity);
  const ambiguity = Number.isFinite(second) && second > 0 ? best.cost / second : 0;

  const fine = scan(best.heading - options.coarseStep, best.heading + options.coarseStep, options.fineStep);
  const fineBest = fine.reduce((a, b) => (b.cost < a.cost ? b : a));

  const start = [fineBest.heading, fineBest.pitch, prior.roll, ...(options.solveFov ? [1] : [])];
  const objective = (v: number[]) => {
    if (Math.abs(v[2] - prior.roll) > options.rollRange) return Infinity;
    if (options.solveFov && Math.abs(v[3] - 1) > options.fovRange) return Infinity;
    return evaluator.cost({ heading: v[0], pitch: v[1], roll: v[2] }, options.solveFov ? v[3] : 1);
  };
  const refined = nelderMead(objective, start, [0.1, 0.1, 0.5, ...(options.solveFov ? [0.02] : [])]);
  const pose = { heading: ((refined[0] % 360) + 360) % 360, pitch: refined[1], roll: refined[2] };
  const fovScale = options.solveFov ? refined[3] : 1;
  const count = evaluator.residuals(pose, fovScale);
  const { cost, inliers } = evaluator.robustCost(count);
  const coverage = count / skyline.width;
  // Sharpness: shift the heading, let pitch follow (median) and see how much worse it gets.
  const shiftedCost = (dh: number) => {
    const shifted = { ...pose, heading: pose.heading + dh };
    const n = evaluator.residuals(shifted, fovScale);
    if (n < skyline.width * options.minCoverage) return Infinity;
    return evaluator.robustCost(n, evaluator.medianShift(n)).cost;
  };
  const sharpness = Math.min(shiftedCost(options.sharpnessOffset), shiftedCost(-options.sharpnessOffset)) - cost;
  const result = { pose, focal: intrinsics.focal / fovScale, cost, coverage, ambiguity, inliers, sharpness };

  if (coverage < options.minCoverage) return fail('zu wenig Überdeckung', result);
  if (ambiguity > options.maxAmbiguity) return fail('mehrdeutig', result);
  if (cost > options.maxCost || inliers < options.minInliers) return fail('passt nicht', result);
  if (sharpness < options.minSharpness) return fail('Skyline zu gleichförmig', result);
  return { ok: true, reason: 'eingerastet', ...result };
}
