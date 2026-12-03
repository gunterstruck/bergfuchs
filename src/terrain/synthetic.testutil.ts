import type { HeightSampler } from './demSampler';

/** Analytic test terrain around (47, 11): flat 500 m plus Gaussian mountains in local metres. */
export function syntheticTerrain(
  mountains: { east: number; north: number; height: number; sigma: number }[],
  base = 500,
  origin = { lat: 47, lon: 11 },
): HeightSampler {
  const mPerLat = 111_195;
  const mPerLon = mPerLat * Math.cos((origin.lat * Math.PI) / 180);
  return {
    heightAt(lat, lon) {
      const east = (lon - origin.lon) * mPerLon;
      const north = (lat - origin.lat) * mPerLat;
      let h = base;
      for (const m of mountains) {
        const r2 = (east - m.east) ** 2 + (north - m.north) ** 2;
        h += m.height * Math.exp(-r2 / (2 * m.sigma ** 2));
      }
      return h;
    },
  };
}
