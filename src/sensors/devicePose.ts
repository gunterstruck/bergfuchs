import { poseFromBasis, type Pose, type Vec3 } from '../render/projection';

const RAD = Math.PI / 180;

/**
 * Camera pose of the rear camera from W3C device orientation angles.
 * alpha/beta/gamma follow the spec (R = Rz(alpha)·Rx(beta)·Ry(gamma), device → East-North-Up),
 * screenAngle is screen.orientation.angle. alpha must be referenced to north for a meaningful heading.
 */
export function poseFromDeviceOrientation(alpha: number, beta: number, gamma: number, screenAngle = 0): Pose {
  const cA = Math.cos(alpha * RAD), sA = Math.sin(alpha * RAD);
  const cB = Math.cos(beta * RAD), sB = Math.sin(beta * RAD);
  const cG = Math.cos(gamma * RAD), sG = Math.sin(gamma * RAD);
  const colX: Vec3 = [cA * cG - sA * sB * sG, cG * sA + cA * sB * sG, -cB * sG];
  const colY: Vec3 = [-cB * sA, cA * cB, sB];
  const colZ: Vec3 = [cA * sG + cG * sA * sB, sA * sG - cA * cG * sB, cB * cG];
  const cS = Math.cos(screenAngle * RAD), sS = Math.sin(screenAngle * RAD);
  const right: Vec3 = [cS * colX[0] - sS * colY[0], cS * colX[1] - sS * colY[1], cS * colX[2] - sS * colY[2]];
  const up: Vec3 = [sS * colX[0] + cS * colY[0], sS * colX[1] + cS * colY[1], sS * colX[2] + cS * colY[2]];
  const forward: Vec3 = [-colZ[0], -colZ[1], -colZ[2]];
  return poseFromBasis(forward, right, up);
}

/**
 * Direction for a map shown in viewing direction: the horizontal part of camera axis plus screen
 * top. Held like a camera that is the viewing direction, lying flat the direction of the top edge,
 * and in between both agree; unlike the camera azimuth it stays well defined when the phone lies
 * flat (degrees from north, referenced like alpha).
 */
export function mapHeadingFromDeviceOrientation(alpha: number, beta: number, gamma: number, screenAngle = 0): number {
  const cA = Math.cos(alpha * RAD), sA = Math.sin(alpha * RAD);
  const cB = Math.cos(beta * RAD), sB = Math.sin(beta * RAD);
  const cG = Math.cos(gamma * RAD), sG = Math.sin(gamma * RAD);
  const colX: Vec3 = [cA * cG - sA * sB * sG, cG * sA + cA * sB * sG, -cB * sG];
  const colY: Vec3 = [-cB * sA, cA * cB, sB];
  const colZ: Vec3 = [cA * sG + cG * sA * sB, sA * sG - cA * cG * sB, cB * cG];
  const cS = Math.cos(screenAngle * RAD), sS = Math.sin(screenAngle * RAD);
  const up: Vec3 = [sS * colX[0] + cS * colY[0], sS * colX[1] + cS * colY[1], sS * colX[2] + cS * colY[2]];
  const forward: Vec3 = [-colZ[0], -colZ[1], -colZ[2]];
  let x = forward[0] + up[0];
  let y = forward[1] + up[1];
  if (Math.hypot(x, y) < 0.25) {
    // Screen facing down at an odd angle: take whichever axis still points sideways.
    [x, y] = Math.hypot(forward[0], forward[1]) > Math.hypot(up[0], up[1]) ? [forward[0], forward[1]] : [up[0], up[1]];
  }
  return ((Math.atan2(x, y) / RAD) % 360 + 360) % 360;
}

/**
 * iOS fallback without a gyroscope: alpha from webkitCompassHeading alone (alpha = 360 - compass).
 * Only right while the top of the device points forward (portrait, beta < 90); see iosAbsoluteAlpha.
 */
export function alphaFromCompassHeading(compassHeading: number): number {
  return (360 - compassHeading) % 360;
}

const azimuthOf = (v: Vec3) => ((Math.atan2(v[0], v[1]) / RAD) % 360 + 360) % 360;
const angleBetween = (a: number, b: number) => ((((a - b) % 360) + 540) % 360) - 180;

/**
 * iOS: turns the relative alpha into a north-referenced one, using webkitCompassHeading.
 *
 * WebKit reports CLHeading.magneticHeading with Core Location's default reference, the top of
 * the device in portrait (headingOrientation is never set). Two cases are unambiguous:
 * - The top is roughly horizontal (landscape, or a phone held flat): the heading is the azimuth
 *   of the top edge. In landscape that is 90° beside the camera, and the simple alpha = 360 -
 *   heading is even 180° off as soon as the camera points above the horizon, because WebKit's
 *   Euler angles then switch to beta ≈ 180°.
 * - The top points up (portrait, held like a camera): the heading follows the camera direction.
 * In between, both readings agree when the phone is only tilted; if they do not, the one closer
 * to the previous offset wins, or the sample is skipped.
 *
 * Returns the alpha to use instead of the relative one, and the offset (absolute minus relative
 * azimuth, degrees); null if the sample is ambiguous.
 */
export function iosAbsoluteAlpha(alpha: number, beta: number, gamma: number, compassHeading: number, previousOffset: number | null = null): { alpha: number; offset: number } | null {
  const cA = Math.cos(alpha * RAD), sA = Math.sin(alpha * RAD);
  const cB = Math.cos(beta * RAD), sB = Math.sin(beta * RAD);
  const cG = Math.cos(gamma * RAD), sG = Math.sin(gamma * RAD);
  const top: Vec3 = [-cB * sA, cA * cB, sB];
  const camera: Vec3 = [-(cA * sG + cG * sA * sB), -(sA * sG - cA * cG * sB), -cB * cG];
  const topHorizontal = Math.hypot(top[0], top[1]);
  const byTop = angleBetween(compassHeading, azimuthOf(top));
  const byCamera = angleBetween(compassHeading, azimuthOf(camera));
  let offset: number | null;
  if (topHorizontal >= 0.7) offset = byTop;
  else if (topHorizontal < 0.3 || Math.abs(angleBetween(byTop, byCamera)) <= 15) offset = byCamera;
  else if (previousOffset !== null) {
    offset = Math.abs(angleBetween(byTop, previousOffset)) < Math.abs(angleBetween(byCamera, previousOffset)) ? byTop : byCamera;
  } else offset = null;
  return offset === null ? null : { alpha: (((alpha - offset) % 360) + 360) % 360, offset };
}
