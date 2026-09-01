export function elevationAngle(heightDifferenceMeters: number, horizontalDistanceMeters: number): number {
  if (horizontalDistanceMeters <= 0) return heightDifferenceMeters >= 0 ? 90 : -90;
  return (Math.atan(heightDifferenceMeters / horizontalDistanceMeters) * 180) / Math.PI;
}
