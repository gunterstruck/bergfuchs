import type { HorizonProfile } from '../terrain/horizonProfile';
import { demoPalette } from './demoSky';
import { cameraBasis, projectWithBasis, viewFov, type Intrinsics, type Pose } from './projection';

export type LineMode = 'locked' | 'approximate';

export interface OverlayStyle {
  color: string;
  /** Opacity of the skyline (0–1). Inner ridges use ridgeAlpha. */
  alpha: number;
  ridgeAlpha: number;
  width: number;
  haloColor: string;
  haloAlpha: number;
  haloWidth: number;
  dash: number[];
}

export const DEFAULT_OVERLAY_STYLE: OverlayStyle = {
  color: '#ffffff',
  alpha: 0.25,
  ridgeAlpha: 0.16,
  width: 1.5,
  haloColor: '#000000',
  haloAlpha: 0.14,
  haloWidth: 4,
  dash: [7, 6],
};

type Point = [number, number];

function signedDiff(a: number, b: number): number {
  return ((a - b + 540) % 360) - 180;
}

/** Screen polyline segments of the skyline for the current pose. */
export function skylineSegments(horizon: HorizonProfile, pose: Pose, intrinsics: Intrinsics, width: number, height: number): Point[][] {
  const basis = cameraBasis(pose);
  const halfSpan = viewFov(intrinsics, width, height).diagonal / 2 + 2;
  const segments: Point[][] = [];
  let current: Point[] = [];
  const steps = Math.ceil((2 * halfSpan) / horizon.azimuthStep);
  const startAzimuth = pose.heading - halfSpan;
  const margin = Math.max(width, height);
  for (let i = 0; i <= steps; i += 1) {
    const azimuth = startAzimuth + i * horizon.azimuthStep;
    const offset = azimuth - horizon.azimuthStart;
    let index = Math.round(offset / horizon.azimuthStep);
    if (horizon.fullCircle) index = ((index % horizon.count) + horizon.count) % horizon.count;
    if (index < 0 || index >= horizon.count) {
      if (current.length > 1) segments.push(current);
      current = [];
      continue;
    }
    const exactAzimuth = horizon.azimuthStart + index * horizon.azimuthStep;
    const point = projectWithBasis(basis, intrinsics, exactAzimuth, horizon.elevation[index]);
    if (!point.inFront || point.x < -margin || point.x > width + margin) {
      if (current.length > 1) segments.push(current);
      current = [];
      continue;
    }
    current.push([point.x, point.y]);
  }
  if (current.length > 1) segments.push(current);
  return segments;
}

/** Screen polylines of the inner ridges in view. */
export function ridgeSegments(horizon: HorizonProfile, pose: Pose, intrinsics: Intrinsics, width: number, height: number): Point[][] {
  const basis = cameraBasis(pose);
  const halfSpan = viewFov(intrinsics, width, height).diagonal / 2 + 2;
  const segments: Point[][] = [];
  for (const ridge of horizon.ridges) {
    let current: Point[] = [];
    for (let i = 0; i < ridge.length; i += 3) {
      if (Math.abs(signedDiff(ridge[i], pose.heading)) > halfSpan) {
        if (current.length > 1) segments.push(current);
        current = [];
        continue;
      }
      const point = projectWithBasis(basis, intrinsics, ridge[i], ridge[i + 1]);
      if (!point.inFront) continue;
      current.push([point.x, point.y]);
    }
    if (current.length > 1) segments.push(current);
  }
  return segments;
}

function strokeSegments(ctx: CanvasRenderingContext2D, segments: Point[][]): void {
  ctx.beginPath();
  for (const segment of segments) {
    ctx.moveTo(segment[0][0], segment[0][1]);
    for (let i = 1; i < segment.length; i += 1) ctx.lineTo(segment[i][0], segment[i][1]);
  }
  ctx.stroke();
}

/** Draws skyline and inner ridges as very transparent lines with a faint dark halo. */
export function drawRidgeOverlay(
  ctx: CanvasRenderingContext2D,
  horizon: HorizonProfile,
  pose: Pose,
  intrinsics: Intrinsics,
  width: number,
  height: number,
  mode: LineMode,
  style: OverlayStyle = DEFAULT_OVERLAY_STYLE,
): void {
  const sky = skylineSegments(horizon, pose, intrinsics, width, height);
  const ridges = ridgeSegments(horizon, pose, intrinsics, width, height);
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.setLineDash(mode === 'approximate' ? style.dash : []);
  for (const [segments, alpha] of [[ridges, style.ridgeAlpha], [sky, style.alpha]] as const) {
    ctx.strokeStyle = style.haloColor;
    ctx.globalAlpha = style.haloAlpha * (alpha / style.alpha);
    ctx.lineWidth = style.haloWidth;
    strokeSegments(ctx, segments);
    ctx.strokeStyle = style.color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = style.width;
    strokeSegments(ctx, segments);
  }
  ctx.restore();
}

/**
 * Desk demo: paints a plain landscape below the DEM skyline so the overlay can be judged without a camera.
 * With `sunElevation` (sun and moon switched on) the colours follow the chosen time, dark at night.
 */
export function drawDemoLandscape(
  ctx: CanvasRenderingContext2D,
  horizon: HorizonProfile,
  pose: Pose,
  intrinsics: Intrinsics,
  width: number,
  height: number,
  sunElevation: number | null = null,
): void {
  const colours = demoPalette(sunElevation);
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, colours.sky[0]);
  sky.addColorStop(0.55, colours.sky[1]);
  sky.addColorStop(1, colours.sky[2]);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  const segments = skylineSegments(horizon, pose, intrinsics, width, height);
  const ground = ctx.createLinearGradient(0, height * 0.3, 0, height);
  ground.addColorStop(0, colours.ground[0]);
  ground.addColorStop(0.35, colours.ground[1]);
  ground.addColorStop(1, colours.ground[2]);
  ctx.fillStyle = ground;
  for (const segment of segments) {
    ctx.beginPath();
    ctx.moveTo(segment[0][0], height + 10);
    for (const [x, y] of segment) ctx.lineTo(x, y);
    ctx.lineTo(segment[segment.length - 1][0], height + 10);
    ctx.closePath();
    ctx.fill();
  }
  ctx.save();
  ctx.strokeStyle = colours.ridge;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 2;
  strokeSegments(ctx, ridgeSegments(horizon, pose, intrinsics, width, height));
  ctx.restore();
}
