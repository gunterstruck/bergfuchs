/** Camera orientation in degrees: heading clockwise from north, pitch up positive, roll clockwise positive. */
export interface Pose {
  heading: number;
  pitch: number;
  roll: number;
}

/** Pinhole intrinsics in pixels of the drawing surface. */
export interface Intrinsics {
  focal: number;
  cx: number;
  cy: number;
}

export type Vec3 = [number, number, number];

export interface CameraBasis {
  forward: Vec3;
  right: Vec3;
  up: Vec3;
}

const RAD = Math.PI / 180;

/** Unit vector in East-North-Up for azimuth/elevation in degrees. */
export function directionVector(azimuth: number, elevation: number): Vec3 {
  const a = azimuth * RAD;
  const e = elevation * RAD;
  return [Math.cos(e) * Math.sin(a), Math.cos(e) * Math.cos(a), Math.sin(e)];
}

const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function cameraBasis(pose: Pose): CameraBasis {
  const h = pose.heading * RAD;
  const rho = pose.roll * RAD;
  const forward = directionVector(pose.heading, pose.pitch);
  const right0: Vec3 = [Math.cos(h), -Math.sin(h), 0];
  const up0 = cross(right0, forward);
  const c = Math.cos(rho);
  const s = Math.sin(rho);
  return {
    forward,
    right: [c * right0[0] - s * up0[0], c * right0[1] - s * up0[1], c * right0[2] - s * up0[2]],
    up: [c * up0[0] + s * right0[0], c * up0[1] + s * right0[1], c * up0[2] + s * right0[2]],
  };
}

/** Pose from camera basis vectors (inverse of cameraBasis). */
export function poseFromBasis(forward: Vec3, right: Vec3, up: Vec3): Pose {
  const heading = Math.atan2(forward[0], forward[1]) / RAD;
  return {
    heading: ((heading % 360) + 360) % 360,
    pitch: Math.asin(Math.max(-1, Math.min(1, forward[2]))) / RAD,
    roll: Math.atan2(-right[2], up[2]) / RAD,
  };
}

export interface ProjectedPoint {
  x: number;
  y: number;
  /** False if the direction is behind the camera. */
  inFront: boolean;
}

export function projectWithBasis(basis: CameraBasis, intrinsics: Intrinsics, azimuth: number, elevation: number): ProjectedPoint {
  return projectVector(basis, intrinsics, directionVector(azimuth, elevation));
}

/** Like projectWithBasis, for a direction already given as an East-North-Up unit vector. */
export function projectVector(basis: CameraBasis, intrinsics: Intrinsics, v: Vec3): ProjectedPoint {
  const z = dot(v, basis.forward);
  const safeZ = z > 1e-6 ? z : 1e-6;
  return {
    x: intrinsics.cx + (intrinsics.focal * dot(v, basis.right)) / safeZ,
    y: intrinsics.cy - (intrinsics.focal * dot(v, basis.up)) / safeZ,
    inFront: z > 1e-6,
  };
}

export function project(pose: Pose, intrinsics: Intrinsics, azimuth: number, elevation: number): ProjectedPoint {
  return projectWithBasis(cameraBasis(pose), intrinsics, azimuth, elevation);
}

/** Direction (azimuth/elevation in degrees) seen at a pixel. */
export function unproject(pose: Pose, intrinsics: Intrinsics, x: number, y: number): { azimuth: number; elevation: number } {
  const { forward, right, up } = cameraBasis(pose);
  const a = (x - intrinsics.cx) / intrinsics.focal;
  const b = -(y - intrinsics.cy) / intrinsics.focal;
  const v: Vec3 = [forward[0] + a * right[0] + b * up[0], forward[1] + a * right[1] + b * up[1], forward[2] + a * right[2] + b * up[2]];
  const length = Math.hypot(v[0], v[1], v[2]);
  const azimuth = Math.atan2(v[0], v[1]) / RAD;
  return { azimuth: ((azimuth % 360) + 360) % 360, elevation: Math.asin(v[2] / length) / RAD };
}

/** Focal length in pixels from the field of view across the long side of the frame. */
export function focalFromLongSideFov(longSidePx: number, fovDegrees: number): number {
  return longSidePx / 2 / Math.tan((fovDegrees * RAD) / 2);
}

/**
 * Intrinsics for a camera frame (sourceWidth × sourceHeight) shown with
 * object-fit: cover in a view of viewWidth × viewHeight.
 */
export function coverIntrinsics(
  viewWidth: number,
  viewHeight: number,
  sourceWidth: number,
  sourceHeight: number,
  fovLongSide: number,
): Intrinsics {
  const scale = Math.max(viewWidth / sourceWidth, viewHeight / sourceHeight);
  return {
    focal: focalFromLongSideFov(Math.max(sourceWidth, sourceHeight), fovLongSide) * scale,
    cx: viewWidth / 2,
    cy: viewHeight / 2,
  };
}

/** Horizontal and vertical field of view of the visible view in degrees. */
export function viewFov(intrinsics: Intrinsics, viewWidth: number, viewHeight: number): { horizontal: number; vertical: number; diagonal: number } {
  const f = intrinsics.focal;
  return {
    horizontal: (2 * Math.atan(viewWidth / 2 / f)) / RAD,
    vertical: (2 * Math.atan(viewHeight / 2 / f)) / RAD,
    diagonal: (2 * Math.atan(Math.hypot(viewWidth, viewHeight) / 2 / f)) / RAD,
  };
}
