import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { heliocentric, planetState } from './planets';
import {
  constellationField, equatorialVector, horizontal, limitingMagnitude, multiply, parseCatalog, planetField,
  precessionMatrix, skyMatrix, starColour, starField, starStyle, type SkyCatalog,
} from './stars';
import { sunPosition } from './sun';

const RAD = Math.PI / 180;

function raDec([x, y, z]: [number, number, number]): { ra: number; dec: number } {
  return { ra: ((Math.atan2(y, x) / RAD) % 360 + 360) % 360, dec: Math.asin(z) / RAD };
}

function angle(a: [number, number, number], b: [number, number, number]): number {
  return Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) / RAD;
}

/** Terrestrial time given as UTC (the code adds ΔT ≈ 69 s itself). */
const fromTT = (iso: string) => new Date(new Date(iso).getTime() - 69_000);

const catalog: SkyCatalog = parseCatalog(JSON.parse(readFileSync(new URL('../../public/data/sky.json', import.meta.url), 'utf8')));

describe('stars: precession and the local sky', () => {
  it('precesses θ Persei like Meeus, example 21.b (without its proper motion)', () => {
    // J2000: 2h44m11.986s +49°13′42.48″; at 2028 Nov 13.19 TD: 2h46m11.331s +49°20′54.54″,
    // of which proper motion is +0.988 s and −2.58″.
    const j2000 = equatorialVector((2 + 44 / 60 + 11.986 / 3600) * 15, 49 + 13 / 60 + 42.48 / 3600);
    const date = fromTT('2028-11-13T04:33:36Z');
    const { ra, dec } = raDec(multiply(precessionMatrix(date), j2000));
    expect(ra).toBeCloseTo((2 + 46 / 60 + (11.331 - 0.988) / 3600) * 15, 3);
    expect(dec).toBeCloseTo(49 + 20 / 60 + (54.54 + 2.58) / 3600, 3);
  });

  it('puts the pole star at the height of the latitude, in the north', () => {
    const polaris = [...catalog.names].find(([, name]) => name === 'Polarstern')?.[0] ?? -1;
    expect(polaris).toBeGreaterThan(0);
    for (const iso of ['2026-01-10T20:00:00Z', '2026-07-10T02:00:00Z']) {
      const field = starField(catalog, skyMatrix(new Date(iso), 47.49, 11.1));
      expect(Math.abs(field.elevation[polaris] - 47.49)).toBeLessThan(0.8);
      expect(Math.min(field.azimuth[polaris], 360 - field.azimuth[polaris])).toBeLessThan(1.1);
    }
  });

  it('lets Sirius culminate in the south at 90° − latitude + declination', () => {
    const sirius = 0;
    expect(catalog.names.get(sirius)).toBe('Sirius');
    // Search the night of 15 January 2026 in Garmisch for the highest point.
    let best = { elevation: -90, azimuth: 0 };
    for (let minutes = 0; minutes < 12 * 60; minutes += 1) {
      const field = starField({ ...catalog, ra: catalog.ra.subarray(0, 1), dec: catalog.dec.subarray(0, 1) }, skyMatrix(new Date(Date.UTC(2026, 0, 15, 18, minutes)), 47.49, 11.1));
      if (field.elevation[0] > best.elevation) best = { elevation: field.elevation[0], azimuth: field.azimuth[0] };
    }
    // Declination of the date ≈ −16.744°, refraction at 25° ≈ 0.035°.
    expect(best.elevation).toBeCloseTo(90 - 47.49 - 16.744 + 0.035, 1);
    expect(Math.abs(best.azimuth - 180)).toBeLessThan(0.3);
  });

  it('agrees with the sun model on where east and up are', () => {
    // The sun from the planet elements (−earth) turned with the same matrices as the stars.
    const date = new Date('2026-03-20T10:00:00Z');
    const earth = heliocentric('earth', date);
    const eps = 23.43928 * RAD;
    const sun: [number, number, number] = [-earth[0], -earth[1] * Math.cos(eps) + earth[2] * Math.sin(eps), -earth[1] * Math.sin(eps) - earth[2] * Math.cos(eps)];
    const length = Math.hypot(...sun);
    const at = horizontal(multiply(skyMatrix(date, 47.49, 11.1), [sun[0] / length, sun[1] / length, sun[2] / length]));
    const reference = sunPosition(date, 47.49, 11.1);
    expect(at.azimuth).toBeCloseTo(reference.azimuth, 0);
    expect(at.elevation - 0.02).toBeCloseTo(reference.elevation, 0);
  });

  it('turns the constellation lines and labels along', () => {
    const { lines, labels } = constellationField(catalog, skyMatrix(new Date('2026-01-15T22:00:00Z'), 47.49, 11.1));
    expect(lines.length).toBe(catalog.constellations.reduce((sum, c) => sum + c.lines.length, 0));
    const orion = labels.find((label) => label.name === 'Orion');
    expect(orion?.elevation).toBeGreaterThan(15);
    expect(orion?.azimuth).toBeGreaterThan(150);
    expect(orion?.azimuth).toBeLessThan(230);
  });
});

describe('stars: catalogue', () => {
  it('holds the bright stars sorted by brightness, with German names', () => {
    expect(catalog.ra.length).toBeGreaterThan(1000);
    for (let i = 1; i < catalog.mag.length; i += 1) expect(catalog.mag[i]).toBeGreaterThanOrEqual(catalog.mag[i - 1]);
    const names = new Set(catalog.names.values());
    for (const name of ['Sirius', 'Wega', 'Atair', 'Deneb', 'Beteigeuze', 'Arktur', 'Kapella', 'Polarstern', 'Mizar']) expect(names).toContain(name);
    expect(catalog.constellations.map((c) => c.name)).toContain('Großer Bär');
    expect(catalog.attribution.join(' ')).toMatch(/CC BY-SA 4\.0/);
    expect(catalog.attribution.join(' ')).toMatch(/BSD-3-Clause/);
  });

  it('ties the asterisms to real stars', () => {
    const wagon = catalog.asterisms.find((a) => a.name === 'Großer Wagen');
    const indices = wagon?.chains.flat() ?? [];
    expect(indices.length).toBeGreaterThan(6);
    const named = indices.map((i) => catalog.names.get(i)).filter(Boolean);
    expect(named).toEqual(expect.arrayContaining(['Dubhe', 'Merak', 'Phekda', 'Megrez', 'Alioth', 'Mizar', 'Alkaid']));
    const triangle = catalog.asterisms.find((a) => a.name === 'Sommerdreieck')?.chains[0].map((i) => catalog.names.get(i));
    expect(triangle).toEqual(['Wega', 'Deneb', 'Atair', 'Wega']);
  });

  it('refuses data in another format', () => {
    expect(() => parseCatalog({ format: 'x' } as never)).toThrow(/Format/);
  });
});

describe('planets', () => {
  it('finds Venus where Meeus does (example 33.a, 1992 Dec 20)', () => {
    // Apparent 21h04m41.454s −18°53′16.84″; precessed here to the date, without nutation and aberration.
    const date = fromTT('1992-12-20T00:00:00Z');
    const { ra, dec } = raDec(multiply(precessionMatrix(date), planetState('venus', date).direction));
    expect(Math.abs(ra - 316.1727)).toBeLessThan(0.05);
    expect(Math.abs(dec - -18.888)).toBeLessThan(0.05);
  });

  it('shows the great conjunction of Jupiter and Saturn on 21 December 2020', () => {
    const date = new Date('2020-12-21T18:00:00Z');
    expect(angle(planetState('jupiter', date).direction, planetState('saturn', date).direction)).toBeLessThan(0.3);
  });

  function sunDirection(date: Date): [number, number, number] {
    const earth = heliocentric('earth', date);
    const eps = 23.43928 * RAD;
    const v: [number, number, number] = [-earth[0], -earth[1] * Math.cos(eps) + earth[2] * Math.sin(eps), -earth[1] * Math.sin(eps) - earth[2] * Math.cos(eps)];
    const length = Math.hypot(...v);
    return [v[0] / length, v[1] / length, v[2] / length];
  }

  it('puts Mars opposite the sun at its opposition on 13 October 2020', () => {
    const date = new Date('2020-10-13T23:00:00Z');
    expect(angle(planetState('mars', date).direction, sunDirection(date))).toBeGreaterThan(175);
    expect(planetState('mars', date).magnitude).toBeCloseTo(-2.6, 0);
  });

  it('gives Venus its greatest elongation of 46° on 24 March 2020, at about −4.5 mag', () => {
    const date = new Date('2020-03-24T12:00:00Z');
    const venus = planetState('venus', date);
    expect(Math.abs(angle(venus.direction, sunDirection(date)) - 46.1)).toBeLessThan(0.5);
    expect(Math.abs(venus.magnitude - -4.4)).toBeLessThan(0.3);
  });

  it('gives Jupiter about −2.7 mag at its opposition in July 2020', () => {
    expect(Math.abs(planetState('jupiter', new Date('2020-07-14T08:00:00Z')).magnitude - -2.75)).toBeLessThan(0.2);
  });

  it('makes Saturn brighter with open rings (0.1 mag in July 2020) than edge-on (0.9 mag in March 2025)', () => {
    expect(Math.abs(planetState('saturn', new Date('2020-07-20T08:00:00Z')).magnitude - 0.1)).toBeLessThan(0.25);
    // Rings edge-on on 23 March 2025, Saturn near the sun (conjunction 12 March).
    expect(planetState('saturn', new Date('2025-03-23T12:00:00Z')).magnitude).toBeGreaterThan(0.8);
  });

  it('places all five planets in the local sky', () => {
    const date = new Date('2026-12-05T17:00:00Z');
    const planets = planetField(date, skyMatrix(date, 47.49, 11.1));
    expect(planets.map((p) => p.name)).toEqual(['Venus', 'Jupiter', 'Mars', 'Saturn', 'Merkur']);
    for (const planet of planets) {
      expect(planet.azimuth).toBeGreaterThanOrEqual(0);
      expect(planet.azimuth).toBeLessThan(360);
      expect(Math.abs(planet.elevation)).toBeLessThanOrEqual(91);
    }
  });
});

describe('stars: how they are shown', () => {
  it('shows none by day, a few at dusk and all at night', () => {
    expect(limitingMagnitude(10)).toBe(-Infinity);
    expect(limitingMagnitude(-6)).toBeCloseTo(1.73, 1);
    expect(limitingMagnitude(-18)).toBe(5);
  });

  it('follows the switch: off, from dusk, always', () => {
    expect(starStyle('off', -30).show).toBe(false);
    expect(starStyle('dusk', 20).show).toBe(false);
    expect(starStyle('dusk', -20)).toMatchObject({ show: true, magnitude: 5, day: false });
    expect(starStyle('always', 20)).toMatchObject({ show: true, magnitude: 3.5, day: true });
    expect(starStyle('always', -20)).toMatchObject({ show: true, magnitude: 5, day: false });
  });

  it('draws a dark rim when the slider shows the night but the camera sees the day', () => {
    // "Wo steht um 22 Uhr der Große Wagen?" asked at noon.
    expect(starStyle('dusk', -25, 30)).toMatchObject({ show: true, magnitude: 5, day: true });
  });

  it('colours stars from blue-white to orange', () => {
    expect(starColour(-0.3)).toBe('rgb(170,191,255)');
    expect(starColour(1.85)).toMatch(/^rgb\(255,1[78]\d,1[12]\d\)$/);
  });
});
