/**
 * The night sky: bright stars, constellation lines and the planets, turned to the place and the
 * moment. The catalogue (public/data/sky.json, built by scripts/build_stars.py) holds J2000
 * positions; they are precessed to the date (IAU 1976) and turned into the local horizon with the
 * sidereal time. Proper motion, nutation and aberration stay out (well below a tenth of a degree).
 */
import type { Vec3 } from '../render/projection';
import { siderealTime } from './moon';
import { planetState, PLANETS, type PlanetId } from './planets';
import { refraction } from './sun';

const RAD = Math.PI / 180;

export interface Constellation {
  id: string;
  name: string;
  /** Label position, J2000 (RA, Dec in degrees). */
  label: [number, number];
  /** Polylines as flat [ra, dec, ra, dec, …] in degrees. */
  lines: number[][];
}

export interface Asterism {
  name: string;
  /** Chains of star indices. */
  chains: number[][];
  /** Drawn as a dashed figure (true) or only named (false; the constellation lines show it). */
  lines: boolean;
}

export interface SkyCatalog {
  ra: Float32Array;
  dec: Float32Array;
  mag: Float32Array;
  bv: Float32Array;
  names: Map<number, string>;
  constellations: Constellation[];
  asterisms: Asterism[];
  attribution: string[];
}

interface CatalogJson {
  format: string;
  attribution: string[];
  stars: { ra: number[]; dec: number[]; mag: number[]; bv: number[] };
  names: [number, string][];
  constellations: Constellation[];
  asterisms: Asterism[];
}

export function parseCatalog(json: CatalogJson): SkyCatalog {
  if (json.format !== 'bergfuchs-sky-v1') throw new Error('Unbekanntes Format der Sterndaten.');
  return {
    ra: Float32Array.from(json.stars.ra),
    dec: Float32Array.from(json.stars.dec),
    mag: Float32Array.from(json.stars.mag),
    bv: Float32Array.from(json.stars.bv),
    names: new Map(json.names),
    constellations: json.constellations,
    asterisms: json.asterisms,
    attribution: json.attribution,
  };
}

let catalogPromise: Promise<SkyCatalog> | null = null;

/** Loads the catalogue once, from the own origin (the service worker keeps it for offline use). */
export function loadCatalog(url = '/data/sky.json'): Promise<SkyCatalog> {
  catalogPromise ??= fetch(url)
    .then((response) => {
      if (!response.ok) throw new Error(`Sterndaten: HTTP ${response.status}`);
      return response.json() as Promise<CatalogJson>;
    })
    .then(parseCatalog)
    .catch((error: unknown) => {
      catalogPromise = null;
      throw error;
    });
  return catalogPromise;
}

export type Matrix3 = [number, number, number, number, number, number, number, number, number];

export function multiply(m: Matrix3, [x, y, z]: Vec3): Vec3 {
  return [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];
}

function product(a: Matrix3, b: Matrix3): Matrix3 {
  const out = new Array<number>(9) as Matrix3;
  for (let i = 0; i < 3; i += 1) {
    for (let j = 0; j < 3; j += 1) out[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
  }
  return out;
}

/** Precession from J2000 to the mean equator of the date (IAU 1976, Meeus ch. 21). */
export function precessionMatrix(date: Date): Matrix3 {
  const t = (date.getTime() + 69_000 - Date.UTC(2000, 0, 1, 12)) / (36525 * 86_400_000);
  const arc = (seconds: number) => (seconds / 3600) * RAD;
  const zeta = arc(2306.2181 * t + 0.30188 * t * t + 0.017998 * t ** 3);
  const z = arc(2306.2181 * t + 1.09468 * t * t + 0.018203 * t ** 3);
  const theta = arc(2004.3109 * t - 0.42665 * t * t - 0.041833 * t ** 3);
  const [cz, sz, cZ, sZ, ct, st] = [Math.cos(zeta), Math.sin(zeta), Math.cos(z), Math.sin(z), Math.cos(theta), Math.sin(theta)];
  return [
    cz * ct * cZ - sz * sZ, -sz * ct * cZ - cz * sZ, -st * cZ,
    cz * ct * sZ + sz * cZ, -sz * ct * sZ + cz * cZ, -st * sZ,
    cz * st, -sz * st, ct,
  ];
}

/** From the equator of the date to east-north-up at the place (local sidereal time). */
export function horizonMatrix(date: Date, lat: number, lon: number): Matrix3 {
  const theta = (siderealTime(date) + lon) * RAD;
  const phi = lat * RAD;
  const [c, s, cp, sp] = [Math.cos(theta), Math.sin(theta), Math.cos(phi), Math.sin(phi)];
  return [
    -s, c, 0,
    -sp * c, -sp * s, cp,
    cp * c, cp * s, sp,
  ];
}

/** J2000 equatorial to east-north-up at the place and moment. */
export function skyMatrix(date: Date, lat: number, lon: number): Matrix3 {
  return product(horizonMatrix(date, lat, lon), precessionMatrix(date));
}

export function equatorialVector(ra: number, dec: number): Vec3 {
  const a = ra * RAD;
  const d = dec * RAD;
  return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
}

/** Azimuth and apparent elevation (with refraction) of an east-north-up vector. */
export function horizontal([east, north, up]: Vec3): { azimuth: number; elevation: number } {
  const elevation = Math.asin(Math.max(-1, Math.min(1, up))) / RAD;
  const azimuth = ((Math.atan2(east, north) / RAD) % 360 + 360) % 360;
  return { azimuth, elevation: elevation + refraction(elevation) };
}

/** Where every star stands at the place: azimuth and apparent elevation (degrees). */
export interface StarField {
  azimuth: Float32Array;
  elevation: Float32Array;
}

export function starField(catalog: SkyCatalog, matrix: Matrix3): StarField {
  const n = catalog.ra.length;
  const azimuth = new Float32Array(n);
  const elevation = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const at = horizontal(multiply(matrix, equatorialVector(catalog.ra[i], catalog.dec[i])));
    azimuth[i] = at.azimuth;
    elevation[i] = at.elevation;
  }
  return { azimuth, elevation };
}

/** The constellation lines at the place: per polyline, flat [azimuth, elevation, …]. */
export function constellationField(catalog: SkyCatalog, matrix: Matrix3): { lines: Float32Array[]; labels: { name: string; azimuth: number; elevation: number }[] } {
  const lines: Float32Array[] = [];
  const labels: { name: string; azimuth: number; elevation: number }[] = [];
  for (const constellation of catalog.constellations) {
    for (const line of constellation.lines) {
      const out = new Float32Array(line.length);
      for (let k = 0; k < line.length; k += 2) {
        const at = horizontal(multiply(matrix, equatorialVector(line[k], line[k + 1])));
        out[k] = at.azimuth;
        out[k + 1] = at.elevation;
      }
      lines.push(out);
    }
    const label = horizontal(multiply(matrix, equatorialVector(constellation.label[0], constellation.label[1])));
    labels.push({ name: constellation.name, ...label });
  }
  return { lines, labels };
}

export interface PlanetView {
  id: PlanetId;
  name: string;
  colour: string;
  azimuth: number;
  elevation: number;
  magnitude: number;
}

export function planetField(date: Date, matrix: Matrix3): PlanetView[] {
  return PLANETS.map((planet) => {
    const state = planetState(planet.id, date);
    return { ...planet, ...horizontal(multiply(matrix, state.direction)), magnitude: state.magnitude };
  });
}

/** The faintest magnitude worth drawing for a sun elevation: none by day, more as the sky darkens. */
export function limitingMagnitude(sunElevation: number): number {
  if (sunElevation >= -1) return -Infinity;
  // −1° → about −1 mag (only Venus), −6° → 2, −12° and darker → 5.
  return Math.min(5, -1 + ((-1 - sunElevation) / 11) * 6);
}

export type StarMode = 'off' | 'dusk' | 'always';

export interface StarStyle {
  show: boolean;
  /** Faintest magnitude drawn. */
  magnitude: number;
  /** The camera image is light: draw with a dark rim. */
  day: boolean;
}

/** By day ("Immer") only stars down to this magnitude: the figures, not the whole sky. */
export const DAY_MAGNITUDE = 3.5;

/**
 * How the stars are drawn: not at all, from dusk on (fading in as the sky darkens), or always, by day
 * only the brighter ones. `sunAtTime` is the sun at the moment shown (the time slider), `sunNow` the
 * real one: it decides whether the camera image is light and the stars need a dark rim.
 */
export function starStyle(mode: StarMode, sunAtTime: number, sunNow = sunAtTime): StarStyle {
  const day = sunNow > -4;
  if (mode === 'off') return { show: false, magnitude: -Infinity, day };
  const night = limitingMagnitude(sunAtTime);
  if (mode === 'dusk') return { show: night > -Infinity, magnitude: night, day };
  return { show: true, magnitude: Math.max(night, DAY_MAGNITUDE), day };
}

/** Colour of a star from its B−V index: blue-white, white, yellow, orange. */
export function starColour(bv: number): string {
  const stops: [number, [number, number, number]][] = [[-0.3, [170, 191, 255]], [0, [214, 225, 255]], [0.4, [255, 250, 240]], [0.8, [255, 232, 196]], [1.4, [255, 196, 140]], [2, [255, 170, 110]]];
  const value = Math.max(-0.3, Math.min(2, bv));
  let i = 0;
  while (i < stops.length - 2 && value > stops[i + 1][0]) i += 1;
  const [b0, c0] = stops[i];
  const [b1, c1] = stops[i + 1];
  const t = (value - b0) / (b1 - b0);
  const c = c0.map((v, k) => Math.round(v + (c1[k] - v) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

/** Dot radius in CSS pixels for a magnitude. */
export function starRadius(magnitude: number): number {
  return Math.max(0.7, 2.7 - 0.4 * magnitude);
}
