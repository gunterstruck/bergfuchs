import { describe, expect, it } from 'vitest';
import { mercator } from '../flight/landscapeData';
import { fromLocal } from '../flight/localFrame';
import { clipCredits } from './flightClip';
import { coverTransform, landscapeCredit, type LandscapeLayer } from './landscapeLayer';
import { bridgeMesh, buildingMesh, signedArea, type SolidMesh } from './landscapeMesh';

const ring = (...points: number[]) => Float64Array.from(points);
const square = ring(0, 0, 10, 0, 10, 10, 0, 10);

/** The triangles of a mesh, each with its three corners and the normal of its first corner. */
function triangles(mesh: SolidMesh) {
  const out: { corners: number[][]; normal: number[] }[] = [];
  for (let t = 0; t < mesh.triangles; t += 1) {
    const corners = [0, 1, 2].map((k) => Array.from(mesh.positions.subarray((t * 3 + k) * 3, (t * 3 + k) * 3 + 3)));
    out.push({ corners, normal: Array.from(mesh.normals.subarray(t * 9, t * 9 + 3)) });
  }
  return out;
}

describe('buildings', () => {
  it('knows which way a ring runs', () => {
    expect(signedArea(square)).toBe(200);
    expect(signedArea(ring(0, 0, 0, 10, 10, 10, 10, 0))).toBe(-200);
  });

  it('stands a block on flat ground: walls into the ground, flat roof at its height', () => {
    for (const footprint of [square, ring(0, 0, 0, 10, 10, 10, 10, 0)]) {
      const mesh = buildingMesh([{ height: 8, kind: 0, ring: footprint }], () => 500);
      // Four walls of two triangles, a roof of two.
      expect(mesh.triangles).toBe(10);
      const all = triangles(mesh);
      const ys = all.flatMap((t) => t.corners.map((c) => c[1]));
      expect(Math.min(...ys)).toBeCloseTo(499.4, 4);
      expect(Math.max(...ys)).toBeCloseTo(508, 4);
      for (const { corners, normal } of all) {
        if (normal[1] === 1) {
          // Roof: flat, up.
          for (const c of corners) expect(c[1]).toBeCloseTo(508, 4);
          continue;
        }
        // Walls face away from the middle of the house (east 5, north 5; z is −north).
        const east = corners.reduce((s, c) => s + c[0], 0) / 3 - 5;
        const north = -corners.reduce((s, c) => s + c[2], 0) / 3 - 5;
        expect(east * normal[0] + north * -normal[2]).toBeGreaterThan(0);
        expect(Math.hypot(normal[0], normal[1], normal[2])).toBeCloseTo(1, 6);
      }
      for (const tint of mesh.tints) {
        expect(tint).toBeGreaterThanOrEqual(0);
        expect(tint).toBeLessThanOrEqual(1);
      }
    }
  });

  it('keeps the roof above the high side on a slope', () => {
    // 20 m up over the 10 m of the house: a block of 3 m would end below the high side.
    const mesh = buildingMesh([{ height: 3, kind: 2, ring: square }], (east) => 100 + east * 2);
    const ys = Array.from(mesh.positions.filter((_, i) => i % 3 === 1));
    expect(Math.min(...ys)).toBeCloseTo(99.4, 4);
    expect(Math.max(...ys)).toBeCloseTo(122, 4);
  });

  it('leaves out tiny and broken footprints', () => {
    expect(buildingMesh([{ height: 5, kind: 0, ring: ring(0, 0, 1, 0, 1, 1) }], () => 0).triangles).toBe(0);
    expect(buildingMesh([{ height: 5, kind: 0, ring: ring(0, 0, 5, 0) }], () => 0).triangles).toBe(0);
  });
});

describe('bridges', () => {
  // A gorge 30 m wide and 20 m deep, the bridge 40 m long from bank to bank.
  const gorge = (east: number) => (Math.abs(east) < 15 ? 0 : 20);

  it('lays the deck from bank to bank, above the gorge', () => {
    const mesh = bridgeMesh([{ kind: 3, width: 1.2, line: ring(-20, 0, 20, 0) }], gorge);
    expect(mesh.triangles).toBeGreaterThan(0);
    const tops = triangles(mesh).filter((t) => t.normal[1] === 1);
    expect(tops.length).toBeGreaterThan(0);
    for (const { corners } of tops) {
      for (const c of corners) {
        expect(c[1]).toBeCloseTo(20.6, 4);
        // At least 2 m wide.
        expect(Math.abs(c[2])).toBeCloseTo(1, 4);
      }
    }
    // The underside is a deck's thickness lower.
    const bottoms = triangles(mesh).filter((t) => t.normal[1] === -1);
    for (const { corners } of bottoms) for (const c of corners) expect(c[1]).toBeCloseTo(19.7, 4);
  });

  it('rises from the lower bank to the higher one, never into the ground', () => {
    const banks = (east: number) => (east < -15 ? 10 : east > 15 ? 30 : 0);
    const tops = triangles(bridgeMesh([{ kind: 0, width: 8, line: ring(-20, 0, 20, 0) }], banks)).filter((t) => t.normal[1] === 1);
    for (const { corners } of tops) {
      for (const [east, y] of corners) {
        const lerp = 10 + ((30 - 10) * (east + 20)) / 40;
        // On the line between the banks, or on the ground where that would run into it.
        expect(y).toBeCloseTo(Math.max(lerp, banks(east)) + 0.6, 4);
      }
    }
    const ys = tops.flatMap((t) => t.corners.map((c) => c[1]));
    expect(Math.min(...ys)).toBeCloseTo(10.6, 4);
    expect(Math.max(...ys)).toBeCloseTo(30.6, 4);
  });

  it('leaves out bridges too short to draw', () => {
    expect(bridgeMesh([{ kind: 1, width: 4, line: ring(0, 0, 1, 0) }], () => 0).triangles).toBe(0);
  });
});

describe('land cover on the ground', () => {
  it('places the mosaic of tiles on the texture to a fraction of a pixel, block by block', () => {
    const center = { lat: 47.47, lon: 11.12 };
    const rect = { west: -12_000, east: 12_000, south: -10_000, north: 10_000 };
    const width = 1_536;
    const height = 1_280;
    const zoom = 13;
    const nw = fromLocal(center, rect.west, rect.north);
    const corner = mercator(nw.lat, nw.lon, zoom);
    const mosaic = { x0: Math.floor(corner.x), y0: Math.floor(corner.y) };
    /** The largest miss in texture pixels within a block, with the transform of that block. */
    const worstIn = (block: [number, number, number, number]) => {
      const [a, b, c, d, e, f] = coverTransform(width, height, rect, center, mosaic, zoom, block);
      let worst = 0;
      for (let i = 0; i <= 4; i += 1) {
        for (let j = 0; j <= 4; j += 1) {
          const u = block[0] + ((block[2] - block[0]) * i) / 4;
          const v = block[1] + ((block[3] - block[1]) * j) / 4;
          const geo = fromLocal(center, rect.west + ((rect.east - rect.west) * u) / width, rect.north - ((rect.north - rect.south) * v) / height);
          const m = mercator(geo.lat, geo.lon, zoom);
          const x = (m.x - mosaic.x0) * 256;
          const y = (m.y - mosaic.y0) * 256;
          worst = Math.max(worst, Math.hypot(a * x + c * y + e - u, b * x + d * y + f - v));
        }
      }
      return worst;
    };
    // One map for all of 24 km × 20 km misses at the corners by more than a pixel (some 15 m here) …
    expect(worstIn([0, 0, width, height])).toBeGreaterThan(1);
    // … blocks of 384 pixels, as drawn, stay well under a pixel.
    for (let u = 0; u < width; u += 384) {
      for (let v = 0; v < height; v += 384) expect(worstIn([u, v, Math.min(width, u + 384), Math.min(height, v + 384)])).toBeLessThan(0.15);
    }
  });
});

describe('credits of the landscape layers', () => {
  const layer = (detailed: boolean, visible = true) => ({ detailed, visible }) as LandscapeLayer;
  const osmTour = 'Weg: © OpenStreetMap-Mitwirkende (ODbL)';

  it('names OpenStreetMap once when the tour comes from it too', () => {
    expect(landscapeCredit(layer(true), 'text', osmTour)).toEqual({
      credit: 'Landbedeckung: © ESA WorldCover 2021 (CC BY 4.0) · Karte und Weg: © OpenStreetMap-Mitwirkende (ODbL)',
      tour: undefined,
    });
    expect(landscapeCredit(layer(true), 'text', 'Weg: eigene Aufzeichnung')).toEqual({
      credit: 'Landbedeckung: © ESA WorldCover 2021 (CC BY 4.0) · Karte: © OpenStreetMap-Mitwirkende (ODbL)',
      tour: 'Weg: eigene Aufzeichnung',
    });
    expect(landscapeCredit(layer(false), 'text', osmTour)).toEqual({ credit: 'Landbedeckung: © ESA WorldCover 2021 (CC BY 4.0)', tour: osmTour });
    expect(landscapeCredit(layer(true), 'html', osmTour).credit).toContain('href="https://www.openstreetmap.org/copyright"');
  });

  it('puts the sources into the end of a video only when the landscape is shown', () => {
    expect(clipCredits(null, osmTour, layer(true))[0]).toBe(
      'Höhen: © Mapterhorn u. a. · Landbedeckung: © ESA WorldCover 2021 (CC BY 4.0) · Karte und Weg: © OpenStreetMap-Mitwirkende (ODbL)',
    );
    expect(clipCredits(null, osmTour, layer(true, false))[0]).toBe(`Höhen: © Mapterhorn u. a. · ${osmTour}`);
    expect(clipCredits(null, osmTour, null)[0]).toBe(`Höhen: © Mapterhorn u. a. · ${osmTour}`);
  });
});
