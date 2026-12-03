const RAD = Math.PI / 180;

/** Web-Mercator world coordinates in [0, 1). */
export function lonToWorldX(lon: number): number {
  return (lon + 180) / 360;
}

export function latToWorldY(lat: number): number {
  return (1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2;
}

export function tileKey(z: number, x: number, y: number): string {
  return `${z}/${x}/${y}`;
}

export function metersPerPixel(lat: number, z: number, tileSize = 256): number {
  return (2 * Math.PI * 6_378_137 * Math.cos(lat * RAD)) / (tileSize * 2 ** z);
}
