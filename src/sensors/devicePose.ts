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

/** iOS: webkitCompassHeading replaces the relative alpha (alpha = 360 - compass). */
export function alphaFromCompassHeading(compassHeading: number): number {
  return (360 - compassHeading) % 360;
}
