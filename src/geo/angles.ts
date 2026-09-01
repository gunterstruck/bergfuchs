export function normalizeDegrees(value: number): number {
  return ((value % 360) + 360) % 360;
}

export function signedAngleDifference(target: number, origin: number): number {
  return ((target - origin + 540) % 360) - 180;
}
