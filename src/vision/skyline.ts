/**
 * Image skyline extraction: vertical Sobel edges plus a sky prior, solved per
 * column with dynamic programming (each column is a stage, the path runs
 * left to right). Returns y(x) and a confidence per column; dynamic
 * programming always finds a path, so the confidence is what gates its use.
 */

export interface SkylineOptions {
  /** Maximum vertical jump between neighbouring columns in pixels. */
  maxJump: number;
  /** Cost per pixel of vertical movement between columns. */
  smoothness: number;
  /** Weight of texture above the boundary (sky should be smooth). */
  textureWeight: number;
  /** Edge strength below which a column gets no confidence. */
  minEdge: number;
  /** Floor for edge normalisation in Sobel units (avoids amplifying noise in flat images). */
  minNormalisation: number;
  /**
   * Optional sky probability per pixel (0–1), e.g. from a SkySegmenter.
   * Replaces the texture prior when given.
   */
  skyProbability?: Float32Array;
}

export const DEFAULT_SKYLINE_OPTIONS: SkylineOptions = {
  maxJump: 16,
  smoothness: 0.03,
  textureWeight: 0.8,
  minEdge: 0.2,
  minNormalisation: 60,
};

export interface ImageSkyline {
  width: number;
  height: number;
  /** Boundary row per column (pixel centre coordinates). */
  y: Float32Array;
  /** 0–1 per column. */
  confidence: Float32Array;
  /** Share of columns with confidence ≥ 0.5. */
  coverage: number;
}

function percentile(values: Float32Array, q: number): number {
  let max = 0;
  for (let i = 0; i < values.length; i += 1) if (values[i] > max) max = values[i];
  if (max === 0) return 0;
  const bins = 1024;
  const histogram = new Uint32Array(bins);
  for (let i = 0; i < values.length; i += 1) histogram[Math.min(bins - 1, Math.floor((values[i] / max) * (bins - 1)))] += 1;
  const target = values.length * q;
  let sum = 0;
  for (let b = 0; b < bins; b += 1) {
    sum += histogram[b];
    if (sum >= target) return (b / (bins - 1)) * max;
  }
  return max;
}

function boxBlur3(src: Float32Array, width: number, height: number): Float32Array {
  const out = new Float32Array(src.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      let count = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        const yy = y + dy;
        if (yy < 0 || yy >= height) continue;
        for (let dx = -1; dx <= 1; dx += 1) {
          const xx = x + dx;
          if (xx < 0 || xx >= width) continue;
          sum += src[yy * width + xx];
          count += 1;
        }
      }
      out[y * width + x] = sum / count;
    }
  }
  return out;
}

export function extractSkyline(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number, partial: Partial<SkylineOptions> = {}): ImageSkyline {
  const options = { ...DEFAULT_SKYLINE_OPTIONS, ...partial };
  const n = width * height;
  const lumRaw = new Float32Array(n);
  const blueRaw = new Float32Array(n);
  for (let i = 0, p = 0; i < n; i += 1, p += 4) {
    lumRaw[i] = 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2];
    blueRaw[i] = rgba[p + 2] - (rgba[p] + rgba[p + 1]) / 2;
  }
  const lum = boxBlur3(lumRaw, width, height);
  const blue = boxBlur3(blueRaw, width, height);

  const edge = new Float32Array(n);
  const texture = new Float32Array(n);
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = y * width + x;
      const up = i - width;
      const down = i + width;
      const gyL = lum[up - 1] + 2 * lum[up] + lum[up + 1] - lum[down - 1] - 2 * lum[down] - lum[down + 1];
      const gxL = lum[up + 1] + 2 * lum[i + 1] + lum[down + 1] - lum[up - 1] - 2 * lum[i - 1] - lum[down - 1];
      const gyB = blue[up - 1] + 2 * blue[up] + blue[up + 1] - blue[down - 1] - 2 * blue[down] - blue[down + 1];
      // Positive when the region above is brighter / bluer: sky over terrain.
      edge[i] = Math.max(0, gyL) + 0.7 * Math.max(0, gyB);
      texture[i] = Math.abs(gxL) + Math.abs(gyL);
    }
  }
  const edgeNorm = Math.max(options.minNormalisation, percentile(edge, 0.98));
  const textureNorm = Math.max(options.minNormalisation, percentile(texture, 0.9));

  // Prior above each row: mean texture (or 1 - sky probability) of rows above it.
  const above = new Float32Array(n);
  for (let x = 0; x < width; x += 1) {
    let sum = 0;
    for (let y = 0; y < height; y += 1) {
      const i = y * width + x;
      above[i] = y > 1 ? sum / (y - 1) : 0;
      const value = options.skyProbability ? 1 - options.skyProbability[i] : Math.min(1, texture[i] / textureNorm);
      if (y >= 1) sum += value;
    }
  }

  const unary = new Float32Array(n);
  for (let i = 0; i < n; i += 1) unary[i] = -Math.min(1, edge[i] / edgeNorm) + options.textureWeight * above[i];

  // Dynamic programming, columns as stages.
  const yMin = 2;
  const yMax = height - 3;
  const cost = new Float32Array(n).fill(Infinity);
  const back = new Int16Array(n);
  for (let y = yMin; y <= yMax; y += 1) cost[y * width] = unary[y * width];
  for (let x = 1; x < width; x += 1) {
    for (let y = yMin; y <= yMax; y += 1) {
      let best = Infinity;
      let bestY = y;
      const lo = Math.max(yMin, y - options.maxJump);
      const hi = Math.min(yMax, y + options.maxJump);
      for (let py = lo; py <= hi; py += 1) {
        const c = cost[py * width + x - 1] + options.smoothness * Math.abs(py - y);
        if (c < best) {
          best = c;
          bestY = py;
        }
      }
      cost[y * width + x] = best + unary[y * width + x];
      back[y * width + x] = bestY;
    }
  }
  let endY = yMin;
  for (let y = yMin; y <= yMax; y += 1) if (cost[y * width + width - 1] < cost[endY * width + width - 1]) endY = y;

  const path = new Float32Array(width);
  const confidence = new Float32Array(width);
  let y = endY;
  for (let x = width - 1; x >= 0; x -= 1) {
    path[x] = y;
    const i = y * width + x;
    const e = Math.min(1, edge[i] / edgeNorm);
    const t = above[i];
    const edgeScore = Math.min(1, Math.max(0, (e - options.minEdge) / 0.3));
    const skyScore = Math.min(1, Math.max(0, 1 - (t - 0.12) / 0.3));
    confidence[x] = edgeScore * skyScore;
    if (x > 0) y = back[i];
  }
  let good = 0;
  for (let x = 0; x < width; x += 1) if (confidence[x] >= 0.5) good += 1;
  return { width, height, y: path, confidence, coverage: good / width };
}
