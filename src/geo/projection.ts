import { signedAngleDifference } from './angles';

export interface HorizontalProjection {
  visible: boolean;
  angleDifference: number;
  xPercent: number;
}

export function projectBearingToViewport(
  peakBearing: number,
  heading: number,
  horizontalFov: number,
): HorizontalProjection {
  if (horizontalFov <= 0 || horizontalFov > 180) throw new RangeError('FOV must be between 0 and 180 degrees.');
  const angleDifference = signedAngleDifference(peakBearing, heading);
  const halfFov = horizontalFov / 2;
  return {
    visible: Math.abs(angleDifference) <= halfFov,
    angleDifference,
    xPercent: 50 + (angleDifference / halfFov) * 50,
  };
}
