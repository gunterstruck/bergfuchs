/**
 * What lies under the route on the mug: the invented contour lines as before, or the landscape of
 * the tour seen from straight above (src/scene3d/mugLandscape.ts) in one of three lights. The pure
 * parts are here: the choices, the light of each, the part of the ground a picture shows and the
 * colour grade of moonlight. No three.js, no DOM.
 */

export type MugGround = 'lines' | 'day' | 'golden' | 'moon';
export type MugLightMood = Exclude<MugGround, 'lines'>;

export const MUG_GROUNDS: Record<MugGround, { label: string; swatch: string }> = {
  lines: { label: 'Höhenlinien', swatch: '#f4efe4' },
  day: { label: 'Landschaft', swatch: '#6f8a52' },
  golden: { label: 'Goldene Stunde', swatch: '#e2a04a' },
  moon: { label: 'Mondlicht', swatch: '#243a5e' },
};

/**
 * The light of each mood, seen from straight above. It comes from the north-west as on maps, so
 * that ridges look raised and valleys sunk (light from the south turns relief inside out from
 * above). `mode` is the light of the tour flight it builds on (src/scene3d/landscape.ts).
 */
export const MOOD_LIGHT: Record<MugLightMood, { mode: 'tour' | 'golden'; azimuth: number; altitude: number }> = {
  day: { mode: 'tour', azimuth: 315, altitude: 42 },
  golden: { mode: 'golden', azimuth: 292, altitude: 11 },
  // Moonlight: drawn in plain light, then graded (gradeMoonlight); the light comes in low.
  moon: { mode: 'tour', azimuth: 300, altitude: 24 },
};

export interface LocalRect {
  west: number;
  east: number;
  south: number;
  north: number;
}

/**
 * The ground a picture shows, in metres of the local frame (east, north), from the positions of its
 * four corners: the box around them. With the mug's north-up map the corners already form a box;
 * the local frame bends east–west a little with the latitude, which this evens out.
 */
export function viewRect(corners: readonly { east: number; north: number }[]): LocalRect {
  const left = (corners[0].east + corners[3].east) / 2;
  const right = (corners[1].east + corners[2].east) / 2;
  const top = (corners[0].north + corners[1].north) / 2;
  const bottom = (corners[2].north + corners[3].north) / 2;
  return { west: Math.min(left, right), east: Math.max(left, right), south: Math.min(top, bottom), north: Math.max(top, bottom) };
}

const NIGHT = [16, 29, 52];
const SILVER = [196, 212, 234];

/**
 * Moonlight for print: the brightness of each pixel between deep night blue and silver, with a
 * touch of its own colour left, so forest, meadow and water stay apart. Works in place on RGBA.
 */
export function gradeMoonlight(data: Uint8ClampedArray): void {
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const light = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    const t = Math.min(1, Math.pow(light, 0.85) * 1.12);
    for (let c = 0; c < 3; c++) {
      const base = NIGHT[c] + (SILVER[c] - NIGHT[c]) * t;
      data[i + c] = Math.round(base * 0.86 + data[i + c] * 0.14 * (0.55 + 0.45 * t));
    }
  }
}

/** The credit line for a landscape under the route: heights, and the map layers where there were some. */
export function groundCredit(heights: string, landscape: string | null): string {
  return landscape ? `${heights} · ${landscape}` : heights;
}
