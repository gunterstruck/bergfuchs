/**
 * The bright planets from their orbital elements: "Keplerian Elements for Approximate Positions of
 * the Major Planets" (E. M. Standish, JPL Solar System Dynamics), table for 1800–2050. Good to a
 * few arcminutes, plenty for a dot in the camera image. Positions come out as J2000 equatorial
 * unit vectors seen from the earth; stars.ts precesses them to the date like the stars.
 */
import type { Vec3 } from '../render/projection';

const RAD = Math.PI / 180;

export type PlanetId = 'mercury' | 'venus' | 'mars' | 'jupiter' | 'saturn';

interface Elements {
  /** a (AU), e, I (deg), L (deg), long. perihelion (deg), long. ascending node (deg): value and rate per century. */
  a: [number, number];
  e: [number, number];
  i: [number, number];
  l: [number, number];
  peri: [number, number];
  node: [number, number];
}

const ELEMENTS: Record<PlanetId | 'earth', Elements> = {
  mercury: { a: [0.38709927, 0.00000037], e: [0.20563593, 0.00001906], i: [7.00497902, -0.00594749], l: [252.25032350, 149472.67411175], peri: [77.45779628, 0.16047689], node: [48.33076593, -0.12534081] },
  venus: { a: [0.72333566, 0.00000390], e: [0.00677672, -0.00004107], i: [3.39467605, -0.00078890], l: [181.97909950, 58517.81538729], peri: [131.60246718, 0.00268329], node: [76.67984255, -0.27769418] },
  earth: { a: [1.00000261, 0.00000562], e: [0.01671123, -0.00004392], i: [-0.00001531, -0.01294668], l: [100.46457166, 35999.37244981], peri: [102.93768193, 0.32327364], node: [0, 0] },
  mars: { a: [1.52371034, 0.00001847], e: [0.09339410, 0.00007882], i: [1.84969142, -0.00813131], l: [-4.55343205, 19140.30268499], peri: [-23.94362959, 0.44441088], node: [49.55953891, -0.29257343] },
  jupiter: { a: [5.20288700, -0.00011607], e: [0.04838624, -0.00013253], i: [1.30439695, -0.00183714], l: [34.39644051, 3034.74612775], peri: [14.72847983, 0.21252668], node: [100.47390909, 0.20469106] },
  saturn: { a: [9.53667594, -0.00125060], e: [0.05386179, -0.00050991], i: [2.48599187, 0.00193609], l: [49.95424423, 1222.49362201], peri: [92.59887831, -0.41897216], node: [113.66242448, -0.28867794] },
};

export interface PlanetInfo {
  id: PlanetId;
  name: string;
  /** Drawing colour. */
  colour: string;
}

export const PLANETS: readonly PlanetInfo[] = [
  { id: 'venus', name: 'Venus', colour: '#fffbea' },
  { id: 'jupiter', name: 'Jupiter', colour: '#fde9c4' },
  { id: 'mars', name: 'Mars', colour: '#ffb38a' },
  { id: 'saturn', name: 'Saturn', colour: '#f3dfa2' },
  { id: 'mercury', name: 'Merkur', colour: '#e7e2da' },
];

/** Julian centuries since J2000.0 in terrestrial time (ΔT ≈ 69 s). */
export function centuriesTT(date: Date): number {
  return (date.getTime() + 69_000 - Date.UTC(2000, 0, 1, 12)) / (36525 * 86_400_000);
}

/** Heliocentric position in the J2000 ecliptic frame (AU). */
export function heliocentric(id: PlanetId | 'earth', date: Date): Vec3 {
  const el = ELEMENTS[id];
  const t = centuriesTT(date);
  const at = ([value, rate]: [number, number]) => value + rate * t;
  const a = at(el.a);
  const e = at(el.e);
  const i = at(el.i) * RAD;
  const node = at(el.node) * RAD;
  const peri = at(el.peri) * RAD;
  const omega = peri - node;
  let m = (at(el.l) - at(el.peri)) % 360;
  if (m > 180) m -= 360;
  if (m < -180) m += 360;
  const mean = m * RAD;
  // Kepler's equation by Newton's method.
  let ecc = mean + e * Math.sin(mean);
  for (let k = 0; k < 8; k += 1) {
    const delta = (ecc - e * Math.sin(ecc) - mean) / (1 - e * Math.cos(ecc));
    ecc -= delta;
    if (Math.abs(delta) < 1e-12) break;
  }
  const xp = a * (Math.cos(ecc) - e);
  const yp = a * Math.sqrt(1 - e * e) * Math.sin(ecc);
  const cw = Math.cos(omega);
  const sw = Math.sin(omega);
  const cn = Math.cos(node);
  const sn = Math.sin(node);
  const ci = Math.cos(i);
  const si = Math.sin(i);
  return [
    (cw * cn - sw * sn * ci) * xp + (-sw * cn - cw * sn * ci) * yp,
    (cw * sn + sw * cn * ci) * xp + (-sw * sn + cw * cn * ci) * yp,
    sw * si * xp + cw * si * yp,
  ];
}

const OBLIQUITY = 23.43928 * RAD;

/** Ecliptic J2000 to equatorial J2000. */
export function eclipticToEquatorial([x, y, z]: Vec3): Vec3 {
  const c = Math.cos(OBLIQUITY);
  const s = Math.sin(OBLIQUITY);
  return [x, y * c - z * s, y * s + z * c];
}

export interface PlanetState {
  /** Unit vector towards the planet, J2000 equator. */
  direction: Vec3;
  /** Distance from the earth (AU). */
  distance: number;
  /** Visual magnitude. */
  magnitude: number;
}

const length = (v: Vec3) => Math.hypot(v[0], v[1], v[2]);

/**
 * Brightness from distances and phase angle (Explanatory Supplement, 1992). For Saturn `ringTilt` is
 * the sine of the rings' tilt towards the earth: open rings make it up to a magnitude brighter.
 */
export function planetMagnitude(id: PlanetId, sunDistance: number, earthDistance: number, phase: number, ringTilt = 0): number {
  const base = 5 * Math.log10(sunDistance * earthDistance);
  switch (id) {
    case 'mercury': return -0.42 + base + 0.038 * phase - 0.000273 * phase ** 2 + 0.000002 * phase ** 3;
    case 'venus': return -4.4 + base + 0.0009 * phase + 0.000239 * phase ** 2 - 0.00000065 * phase ** 3;
    case 'mars': return -1.52 + base + 0.016 * phase;
    case 'jupiter': return -9.4 + base + 0.005 * phase;
    case 'saturn': return -8.88 + base + 0.044 * phase - 2.6 * Math.abs(ringTilt) + 1.25 * ringTilt ** 2;
  }
}

/** Saturn's north pole (IAU, J2000 equator: RA 40.589°, Dec 83.537°), the axis of its rings. */
const SATURN_POLE: Vec3 = [
  Math.cos(83.537 * RAD) * Math.cos(40.589 * RAD),
  Math.cos(83.537 * RAD) * Math.sin(40.589 * RAD),
  Math.sin(83.537 * RAD),
];

/** Where a planet stands seen from the earth (geocentric, J2000 equator), and how bright it is. */
export function planetState(id: PlanetId, date: Date): PlanetState {
  const planet = heliocentric(id, date);
  const earth = heliocentric('earth', date);
  // Light time: where the planet was when the light left it.
  let geo: Vec3 = [planet[0] - earth[0], planet[1] - earth[1], planet[2] - earth[2]];
  const lightDays = (length(geo) * 149_597_870.7) / 299_792.458 / 86_400;
  const earlier = heliocentric(id, new Date(date.getTime() - lightDays * 86_400_000));
  geo = [earlier[0] - earth[0], earlier[1] - earth[1], earlier[2] - earth[2]];
  const distance = length(geo);
  const sunDistance = length(earlier);
  const earthSun = length(earth);
  const cosPhase = (sunDistance ** 2 + distance ** 2 - earthSun ** 2) / (2 * sunDistance * distance);
  const phase = Math.acos(Math.max(-1, Math.min(1, cosPhase))) / RAD;
  const equatorial = eclipticToEquatorial(geo);
  const direction: Vec3 = [equatorial[0] / distance, equatorial[1] / distance, equatorial[2] / distance];
  const ringTilt = id === 'saturn' ? direction[0] * SATURN_POLE[0] + direction[1] * SATURN_POLE[1] + direction[2] * SATURN_POLE[2] : 0;
  return { direction, distance, magnitude: planetMagnitude(id, sunDistance, distance, phase, ringTilt) };
}
