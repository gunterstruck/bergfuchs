import type { HeightSampler } from './demSampler';
import { latToWorldY, lonToWorldX } from './tileMath';

const RAD = Math.PI / 180;
const METERS_PER_DEGREE = 111_320;

/** Metres east and north of a centre point (flat earth around the centre, fine for a few dozen km). */
export function toLocal(center: { lat: number; lon: number }, lat: number, lon: number): { east: number; north: number } {
  return {
    east: (lon - center.lon) * METERS_PER_DEGREE * Math.cos(center.lat * RAD),
    north: (lat - center.lat) * METERS_PER_DEGREE,
  };
}

export function fromLocal(center: { lat: number; lon: number }, east: number, north: number): { lat: number; lon: number } {
  return {
    lat: center.lat + north / METERS_PER_DEGREE,
    lon: center.lon + east / (METERS_PER_DEGREE * Math.cos(center.lat * RAD)),
  };
}

export interface ReliefRequest {
  center: { lat: number; lon: number };
  /** Half the side of the square image (m). */
  halfSide: number;
  /** Side of the image (px). */
  size: number;
  /**
   * Direction the light comes from (degrees, geographic). The map is shown in viewing direction, so
   * the caller sets it to the upper left of the screen: relief lit from below looks inverted.
   */
  lightAzimuth: number;
}

export interface ReliefImage extends ReliefRequest {
  /** RGBA, north up, row by row from the north-west corner. */
  pixels: Uint8ClampedArray;
  /** Height range the colours span (m). */
  low: number;
  high: number;
  /** Distance between contour lines (m); every fifth is drawn stronger. */
  contourInterval: number;
}

/** Colours from the lowest to the highest terrain in view: green lowland, olive, sand, pale rock. */
const RAMP: [number, number, number, number][] = [
  [0, 60, 97, 80],
  [0.35, 106, 132, 92],
  [0.68, 168, 160, 116],
  [1, 232, 224, 202],
];
const NO_DATA: [number, number, number] = [14, 26, 23];
const INTERVALS = [5, 10, 20, 25, 50, 100, 200, 250, 500];
/** The colours span at least this height difference, so a flat area does not look like mountains. */
const MIN_SPAN = 150;

function ramp(t: number, out: number[]): void {
  let i = 1;
  while (i < RAMP.length - 1 && t > RAMP[i][0]) i += 1;
  const [t0, r0, g0, b0] = RAMP[i - 1];
  const [t1, r1, g1, b1] = RAMP[i];
  const f = Math.max(0, Math.min(1, (t - t0) / (t1 - t0)));
  out[0] = r0 + (r1 - r0) * f;
  out[1] = g0 + (g1 - g0) * f;
  out[2] = b0 + (b1 - b0) * f;
}

/**
 * A light 3×3 blur (1-2-1 in both directions), in place. Without it, image pixels coarser than the
 * terrain grid pick up its metre steps as stripes in the shading and ragged contour lines.
 */
function smooth(heights: Float32Array, stride: number): void {
  const rows = heights.length / stride;
  const copy = Float32Array.from(heights);
  const pass = (from: Float32Array, to: Float32Array, step: number, along: number) => {
    for (let a = 0; a < (step === 1 ? rows : stride); a += 1) {
      for (let b = 1; b < along - 1; b += 1) {
        const i = step === 1 ? a * stride + b : b * stride + a;
        const left = from[i - step];
        const centre = from[i];
        const right = from[i + step];
        if (Number.isNaN(left) || Number.isNaN(centre) || Number.isNaN(right)) continue;
        to[i] = (left + 2 * centre + right) / 4;
      }
    }
  };
  pass(heights, copy, 1, stride); // rows: heights → copy
  heights.set(copy);
  pass(copy, heights, stride, rows); // columns: copy → heights
}

/** Contour interval for a height span: about ten lines across the colour range. */
export function contourIntervalFor(span: number): number {
  return INTERVALS.find((interval) => span / interval <= 12) ?? 1_000;
}

/**
 * Shaded relief around a point: colour by height (relative to the terrain in view), hill shading
 * and contour lines. The sampler picks the terrain level that suits the pixel size.
 */
export function renderRelief(sampler: HeightSampler, request: ReliefRequest): ReliefImage {
  const { center, halfSide, size, lightAzimuth } = request;
  const mpp = (2 * halfSide) / size;
  const stride = size + 2;
  // Heights with a border of one pixel, for the slopes at the edge.
  const heights = new Float32Array(stride * stride);
  // Distance hint for the sampler: it allows pixels of max(30 m, 0.4 % of the distance).
  const levelHint = mpp / 0.004;
  const lats = Float64Array.from({ length: stride }, (_, row) => fromLocal(center, 0, halfSide - (row - 0.5) * mpp).lat);
  const lons = Float64Array.from({ length: stride }, (_, col) => fromLocal(center, -halfSide + (col - 0.5) * mpp, 0).lon);
  if (sampler.heightAtWorld) {
    const xs = lons.map(lonToWorldX);
    for (let row = 0; row < stride; row += 1) {
      const wy = latToWorldY(lats[row]);
      for (let col = 0; col < stride; col += 1) heights[row * stride + col] = sampler.heightAtWorld(xs[col], wy, levelHint);
    }
  } else {
    for (let row = 0; row < stride; row += 1) {
      for (let col = 0; col < stride; col += 1) heights[row * stride + col] = sampler.heightAt(lats[row], lons[col], levelHint);
    }
  }

  smooth(heights, stride);

  // Colour range from the 2nd to the 98th percentile of a sample, at least MIN_SPAN high.
  const sample: number[] = [];
  for (let i = 0; i < heights.length; i += 7) if (!Number.isNaN(heights[i])) sample.push(heights[i]);
  sample.sort((a, b) => a - b);
  let low = sample.length ? sample[Math.floor(sample.length * 0.02)] : 0;
  let high = sample.length ? sample[Math.floor(sample.length * 0.98)] : MIN_SPAN;
  if (high - low < MIN_SPAN) {
    const middle = (high + low) / 2;
    low = middle - MIN_SPAN / 2;
    high = middle + MIN_SPAN / 2;
  }
  const contourInterval = contourIntervalFor(high - low);

  // Hill shading: light from lightAzimuth, 45° high; steeper exaggeration for coarse pixels.
  const zFactor = 1.6 + mpp / 40;
  const altitude = 45 * RAD;
  const lx = Math.sin(lightAzimuth * RAD) * Math.cos(altitude);
  const ly = Math.cos(lightAzimuth * RAD) * Math.cos(altitude);
  const lz = Math.sin(altitude);

  const pixels = new Uint8ClampedArray(size * size * 4);
  const colour = [0, 0, 0];
  const band = (h: number) => Math.floor(h / contourInterval);
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      const i = (row + 1) * stride + col + 1;
      const h = heights[i];
      const o = (row * size + col) * 4;
      pixels[o + 3] = 255;
      if (Number.isNaN(h)) {
        [pixels[o], pixels[o + 1], pixels[o + 2]] = NO_DATA;
        continue;
      }
      const at = (j: number) => (Number.isNaN(heights[j]) ? h : heights[j]);
      const dzdx = ((at(i + 1) - at(i - 1)) / (2 * mpp)) * zFactor;
      const dzdy = ((at(i - stride) - at(i + stride)) / (2 * mpp)) * zFactor;
      const shade = Math.max(0, (-dzdx * lx - dzdy * ly + lz) / Math.sqrt(dzdx * dzdx + dzdy * dzdy + 1)) / lz;
      let light = 0.42 + 0.58 * Math.min(1.5, shade);
      const b = band(h);
      if (b !== band(at(i + 1)) || b !== band(at(i + stride))) {
        const top = Math.max(h, at(i + 1), at(i + stride));
        light *= Math.floor(top / contourInterval) % 5 === 0 ? 0.64 : 0.82;
      }
      ramp((h - low) / (high - low), colour);
      pixels[o] = colour[0] * light;
      pixels[o + 1] = colour[1] * light;
      pixels[o + 2] = colour[2] * light;
    }
  }
  return { ...request, pixels, low, high, contourInterval };
}
