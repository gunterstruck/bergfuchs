/**
 * The night sky at one place and moment, ready to draw: every star, line and planet as an
 * east-north-up unit vector (refraction included) and whether the terrain hides it. Recomputed every
 * two seconds (a star moves a hundredth of a degree in that time) and for each new horizon.
 */
import { directionVector, type Vec3 } from '../render/projection';
import type { HorizonProfile } from '../terrain/horizonProfile';
import { apparentMoonPosition, moonPhase, moonRadius } from './moon';
import { terrainHorizon, type HorizonAt, type SkyObserver } from './skyEvents';
import {
  equatorialVector, horizontal, multiply, planetField, skyMatrix, type Matrix3, type PlanetView, type SkyCatalog,
} from './stars';
import { apparentSunPosition } from './sun';

export interface SkyPoint {
  azimuth: number;
  elevation: number;
  /** East-north-up unit vector. */
  v: Vec3;
  /** Below the terrain line. */
  hidden: boolean;
}

export interface NightPlanet extends PlanetView, SkyPoint {}

export interface NightSky {
  time: Date;
  catalog: SkyCatalog;
  /** Per star: x, y, z (east, north, up). */
  stars: Float32Array;
  /** Per star: 1 where the terrain hides it. */
  hidden: Uint8Array;
  /** Constellation lines: per polyline x, y, z per point, and which points the terrain hides. */
  lines: { points: Float32Array; hidden: Uint8Array }[];
  constellations: (SkyPoint & { name: string })[];
  asterisms: { name: string; lines: boolean; chains: number[][]; label: SkyPoint }[];
  planets: NightPlanet[];
  sun: { azimuth: number; elevation: number };
  moon: SkyPoint & { radius: number; phase: number };
}

export interface NightPlace {
  observer: SkyObserver;
  profile: HorizonProfile | null;
}

function point(matrix: Matrix3, ra: number, dec: number, horizonAt: HorizonAt): SkyPoint {
  const at = horizontal(multiply(matrix, equatorialVector(ra, dec)));
  return { ...at, v: directionVector(at.azimuth, at.elevation), hidden: at.elevation < horizonAt(at.azimuth) };
}

function fromVector(v: Vec3, horizonAt: HorizonAt): SkyPoint {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  const at = horizontal([v[0] / length, v[1] / length, v[2] / length]);
  return { ...at, v: directionVector(at.azimuth, at.elevation), hidden: at.elevation < horizonAt(at.azimuth) };
}

export function computeNightSky(catalog: SkyCatalog, place: NightPlace, time: Date, horizonAt: HorizonAt = terrainHorizon(place.profile)): NightSky {
  const { lat, lon, height } = place.observer;
  const matrix = skyMatrix(time, lat, lon);
  const n = catalog.ra.length;
  const stars = new Float32Array(n * 3);
  const hidden = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) {
    const p = point(matrix, catalog.ra[i], catalog.dec[i], horizonAt);
    stars.set(p.v, i * 3);
    hidden[i] = p.hidden ? 1 : 0;
  }
  const lines = catalog.constellations.flatMap((constellation) => constellation.lines.map((line) => {
    const points = new Float32Array((line.length / 2) * 3);
    const below = new Uint8Array(line.length / 2);
    for (let k = 0; k < line.length; k += 2) {
      const p = point(matrix, line[k], line[k + 1], horizonAt);
      points.set(p.v, (k / 2) * 3);
      below[k / 2] = p.hidden ? 1 : 0;
    }
    return { points, hidden: below };
  }));
  const constellations = catalog.constellations.map((c) => ({ name: c.name, ...point(matrix, c.label[0], c.label[1], horizonAt) }));
  const asterisms = catalog.asterisms.map((asterism) => {
    // The name sits in the middle of the figure.
    const members = [...new Set(asterism.chains.flat())];
    const sum: Vec3 = [0, 0, 0];
    for (const i of members) for (let k = 0; k < 3; k += 1) sum[k] += stars[i * 3 + k];
    return { name: asterism.name, lines: asterism.lines, chains: asterism.chains, label: fromVector(sum, horizonAt) };
  });
  const planets = planetField(time, matrix).map((planet) => ({
    ...planet,
    v: directionVector(planet.azimuth, planet.elevation),
    hidden: planet.elevation < horizonAt(planet.azimuth),
  }));
  const sun = apparentSunPosition(time, lat, lon);
  const moon = apparentMoonPosition(time, lat, lon, height);
  const radius = moonRadius(moon.distance);
  return {
    time,
    catalog,
    stars,
    hidden,
    lines,
    constellations,
    asterisms,
    planets,
    sun: { azimuth: sun.azimuth, elevation: sun.elevation },
    moon: {
      azimuth: moon.azimuth,
      elevation: moon.elevation,
      v: directionVector(moon.azimuth, moon.elevation),
      hidden: moon.elevation + radius < horizonAt(moon.azimuth),
      radius,
      phase: moonPhase(time).phase,
    },
  };
}

const STEP_MS = 2_000;

/** Caches the night sky for the place; ask as often as you like. */
export class NightSkyModel {
  private profile: HorizonProfile | null = null;
  private horizonAt: HorizonAt = terrainHorizon(null);
  private cached: { key: string; catalog: SkyCatalog; sky: NightSky } | null = null;

  snapshot(catalog: SkyCatalog, place: NightPlace, time: Date): NightSky {
    if (place.profile !== this.profile) {
      this.profile = place.profile;
      this.horizonAt = terrainHorizon(place.profile);
      this.cached = null;
    }
    const { lat, lon, height } = place.observer;
    const step = Math.floor(time.getTime() / STEP_MS);
    const key = `${lat.toFixed(3)},${lon.toFixed(3)},${Math.round(height / 50)}|${step}`;
    if (this.cached?.key !== key || this.cached.catalog !== catalog) {
      this.cached = { key, catalog, sky: computeNightSky(catalog, place, new Date(step * STEP_MS), this.horizonAt) };
    }
    return this.cached.sky;
  }
}

const COMPASS = ['Norden', 'Nordosten', 'Osten', 'Südosten', 'Süden', 'Südwesten', 'Westen', 'Nordwesten'];

/** „im Südwesten“ for an azimuth. */
export function compassWord(azimuth: number): string {
  return COMPASS[Math.round((((azimuth % 360) + 360) % 360) / 45) % 8];
}

/**
 * The planets in sight for the sky bar, brightest first: „Venus im Südwesten, 12° hoch · Jupiter im
 * Osten, 35° hoch“. Null when none stands above the terrain line and is bright enough to be drawn.
 */
export function planetSentence(sky: NightSky, magnitude: number): string | null {
  const shown = sky.planets
    .filter((planet) => !planet.hidden && planet.elevation > 0 && planet.magnitude <= magnitude)
    .sort((a, b) => a.magnitude - b.magnitude)
    .map((planet) => `${planet.name} im ${compassWord(planet.azimuth)}, ${Math.round(planet.elevation)}° hoch`);
  return shown.length ? shown.join(' · ') : null;
}

/** Something in the sky to align with at night: the moon, a planet or a bright named star. */
export interface SkyAnchorObject {
  /** „moon“, a planet id or „star:<index>“. */
  id: string;
  /** For the hint: „den Mond“, „Jupiter“, „Wega“. */
  label: string;
  azimuth: number;
  elevation: number;
}

/** Where an anchor object stands in this sky; null if it is not up (or unknown). */
export function skyObject(sky: NightSky, id: string): SkyAnchorObject | null {
  if (id === 'moon') return sky.moon.hidden ? null : { id, label: 'den Mond', azimuth: sky.moon.azimuth, elevation: sky.moon.elevation };
  if (id.startsWith('star:')) {
    const i = Number(id.slice(5));
    const name = sky.catalog.names.get(i);
    if (!name || sky.hidden[i]) return null;
    const v: Vec3 = [sky.stars[i * 3], sky.stars[i * 3 + 1], sky.stars[i * 3 + 2]];
    const elevation = Math.asin(Math.max(-1, Math.min(1, v[2]))) * 180 / Math.PI;
    const azimuth = ((Math.atan2(v[0], v[1]) * 180 / Math.PI) % 360 + 360) % 360;
    return { id, label: name, azimuth, elevation };
  }
  const planet = sky.planets.find((p) => p.id === id);
  return planet && !planet.hidden ? { id, label: planet.name, azimuth: planet.azimuth, elevation: planet.elevation } : null;
}
