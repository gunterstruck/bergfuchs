import { describe, expect, it } from 'vitest';
import type { HorizonProfile } from '../terrain/horizonProfile';
import {
  angleDiff, azimuthAt, bestHeading, ridgeBridges, columnLayers, compassSteps, distanceShade, drawOverview, drawPanorama, fitHorizonY, layerColour,
  layoutPanoramaLabels, overviewX, panoramaHitAt, panoramaX, panoramaY, SKYLINE_TOP, skylineRange, skylineSample,
  type PanoramaPoi, type PanoramaView,
} from './panorama';

/** Full circle in 1° steps: 1° high and 20 km away everywhere, a 6° summit 8 km away in the east. */
function horizon(): HorizonProfile {
  const elevation = new Float32Array(360).fill(1);
  const distance = new Float32Array(360).fill(20_000);
  for (let a = 80; a <= 100; a += 1) {
    elevation[a] = 6 - Math.abs(a - 90) * 0.25;
    distance[a] = 8_000;
  }
  // An inner ridge in front of the skyline in the south, 3 km away, 0.5° high.
  const ridge: number[] = [];
  for (let a = 170; a <= 190; a += 1) ridge.push(a, 0.5, 3_000);
  return {
    lat: 47.5, lon: 11, azimuthStart: 0, azimuthStep: 1, count: 360, fullCircle: true,
    elevation, distance, ridges: [Float32Array.from(ridge)], groundHeight: 1_000, observerHeight: 1_001.6,
  };
}

const view: PanoramaView = { width: 1_000, height: 320, heading: 90, scale: 10, horizonY: 200 };
const poi = (id: string, bearing: number, elevation: number, extra: Partial<PanoramaPoi> = {}): PanoramaPoi => ({
  id, name: `Gipfel ${id}`, kind: 'peak', ele: 1_500, bearing, elevation, distance: 8_000, ...extra,
});

describe('Panorama: Projektion', () => {
  it('legt die Blickrichtung in die Mitte, Osten rechts von Norden, gleiche Pixel je Grad quer und hoch', () => {
    expect(panoramaX(view, 90)).toBe(500);
    expect(panoramaX(view, 100)).toBe(600);
    expect(panoramaX(view, 80)).toBe(400);
    expect(panoramaY(view, 0)).toBe(200);
    expect(panoramaY(view, 3)).toBe(170);
    expect(azimuthAt(view, 600)).toBeCloseTo(100, 9);
    // Über Norden hinweg.
    const north = { ...view, heading: 5 };
    expect(panoramaX(north, 355)).toBe(400);
    expect(azimuthAt(north, 400)).toBeCloseTo(355, 9);
    expect(angleDiff(10, 350)).toBe(20);
    expect(angleDiff(350, 10)).toBe(-20);
  });

  it('liest die Horizontlinie zwischen den Strahlen und über Norden', () => {
    const h = horizon();
    expect(skylineSample(h, 90).elevation).toBeCloseTo(6, 6);
    expect(skylineSample(h, 89.5).elevation).toBeCloseTo(5.875, 6);
    expect(skylineSample(h, 359.5).elevation).toBeCloseTo(1, 6);
    expect(skylineSample(h, 90).distance).toBe(8_000);
    expect(skylineRange(h, 90, 60)).toEqual({ min: 1, max: 6 });
    expect(skylineRange(h, 270, 60)).toEqual({ min: 1, max: 1 });
  });

  it('setzt die höchste Linie im Bild direkt unter die Beschriftung', () => {
    const h = horizon();
    expect(fitHorizonY(h, 1_000, 90, 10)).toBeCloseTo(SKYLINE_TOP + 60, 6);
    expect(fitHorizonY(h, 1_000, 270, 10)).toBeCloseTo(SKYLINE_TOP + 10, 6);
  });

  it('schaut zuerst dorthin, wo die wichtigsten Gipfel stehen', () => {
    const pois = [poi('a', 200, 1, { ele: 2_900, relief: 800, links: 40 }), poi('b', 210, 1, { ele: 2_600, relief: 600 }), poi('c', 20, 1, { kind: 'hill', ele: 500 })];
    const heading = bestHeading(pois, 90);
    expect(Math.abs(angleDiff(heading, 205))).toBeLessThanOrEqual(15);
    expect(bestHeading([], 90, 123)).toBe(123);
  });
});

describe('Panorama: Schichten', () => {
  it('wird mit der Entfernung heller und blauer', () => {
    expect(distanceShade(500)).toBe(0);
    expect(distanceShade(150_000)).toBeCloseTo(1, 9);
    expect(distanceShade(12_000)).toBeGreaterThan(0.4);
    const near = layerColour(1_000);
    const far = layerColour(150_000);
    expect(far[0] + far[1] + far[2]).toBeGreaterThan(near[0] + near[1] + near[2] + 200);
    expect(far[2]).toBeGreaterThan(far[0]);
  });

  it('ordnet je Spalte die fernste Linie zuerst, die nähere Kuppe davor', () => {
    const columns = columnLayers(horizon(), { ...view, heading: 180 });
    expect(columns).toHaveLength(1_000);
    const middle = columns[500];
    expect(middle).toHaveLength(2);
    expect(middle[0].distance).toBe(20_000);
    expect(middle[1].distance).toBe(3_000);
    expect(middle[1].y).toBeCloseTo(200 - 5, 6);
    // Außerhalb der Kuppe nur die Horizontlinie.
    expect(columns[50]).toHaveLength(1);
  });

  it('lässt keinen hellen Streifen, wo eine Kuppe kurz aussetzt', () => {
    const h = horizon();
    const line = (from: number, to: number, elevation: number, distance: number) => {
      const out: number[] = [];
      for (let a = from; a <= to + 1e-9; a += 0.1) out.push(a, elevation, distance);
      return Float32Array.from(out);
    };
    // Bei 179,0° bis 179,5° fehlt die Kuppe; bei 185° beginnt eine viel fernere Linie, bei 194° eine nach großer Lücke.
    h.ridges = [line(170, 179, 0.5, 3_000), line(179.5, 183, 0.55, 3_100), line(183.5, 186, 0.5, 9_000), line(190, 192, 0.5, 3_000)];
    const bridges = ridgeBridges(h);
    expect(bridges).toHaveLength(1);
    expect(bridges[0][0]).toBeCloseTo(179, 4);
    expect(bridges[0][3]).toBeCloseTo(179.5, 4);
    expect(ridgeBridges(h)).toBe(bridges);
    const columns = columnLayers(h, { ...view, heading: 180 });
    // 179,0° bis 179,5° liegt bei x 490 bis 495.
    for (let x = 480; x <= 520; x += 1) expect(columns[x].length, `Spalte ${x}`).toBe(2);
  });

  it('setzt eine Kuppe dort an, wo sie aus der Horizontlinie auftaucht', () => {
    const h = horizon();
    // Die Horizontlinie liegt überall bei 1° und 20 km; die Kuppe davor bei 0,9° und 18 km von 181° bis 185°.
    h.ridges = [Float32Array.of(181, 0.9, 18_000, 182, 0.92, 18_000, 183, 0.95, 18_000, 184, 0.92, 18_000, 185, 0.9, 18_000)];
    const bridges = ridgeBridges(h).map((bridge) => [...bridge].map((v) => Math.round(v * 100) / 100));
    expect(bridges).toEqual([[180, 1, 20_000, 181, 0.9, 18_000], [185, 0.9, 18_000, 186, 1, 20_000]]);
  });

  it('verbindet Kuppen auch über Norden hinweg', () => {
    const h = horizon();
    h.ridges = [Float32Array.of(359.6, 0.5, 3_000, 359.7, 0.5, 3_000, 359.8, 0.5, 3_000), Float32Array.of(0.3, 0.5, 3_000, 0.4, 0.5, 3_000)];
    const [bridge] = ridgeBridges(h);
    expect(bridge[0]).toBeCloseTo(359.8, 4);
    expect(bridge[3]).toBeCloseTo(360.3, 4);
  });
});

describe('Panorama: Beschriftung', () => {
  const measure = (title: string) => title.length * 7;

  it('legt Beschriftungen ohne Überlappung über die Gipfel', () => {
    const pois = Array.from({ length: 30 }, (_, i) => poi(String(i), 60 + i * 2, 2 + (i % 4), { ele: 1_000 + i * 37 }));
    const labels = layoutPanoramaLabels(pois, view, measure);
    expect(labels.length).toBeGreaterThan(8);
    for (const a of labels) {
      expect(a.box.y1).toBeLessThan(a.y);
      expect(a.box.x0).toBeGreaterThanOrEqual(4);
      expect(a.box.x1).toBeLessThanOrEqual(996);
      for (const b of labels) {
        if (a === b) continue;
        const overlap = a.box.x0 < b.box.x1 && b.box.x0 < a.box.x1 && a.box.y0 < b.box.y1 && b.box.y0 < a.box.y1;
        expect(overlap).toBe(false);
        // Keine Hinweislinie durch eine tiefer stehende Beschriftung.
        if (b.row > a.row) expect(a.x > b.box.x0 - 3 && a.x < b.box.x1 + 3).toBe(false);
      }
    }
  });

  it('beschriftet die wichtigsten zuerst und nichts außerhalb des Bildes', () => {
    const pois = [poi('weit', 300, 2), poi('klein', 92, 2, { kind: 'hill', ele: 400 }), poi('gross', 91, 3, { ele: 2_900, relief: 900 })];
    const labels = layoutPanoramaLabels(pois, view, measure, 1);
    expect(labels.map((label) => label.poi.id)).toEqual(['gross']);
    expect(labels[0].title).toContain('Gipfel gross');
    expect(labels[0].subtitle).toBe('2.900 m · 8,0 km');
  });

  it('trifft Beschriftungen beim Klicken', () => {
    const hits = [{ id: 'a', x0: 0, y0: 0, x1: 50, y1: 30 }, { id: 'b', x0: 40, y0: 0, x1: 90, y1: 30 }];
    expect(panoramaHitAt(hits, 45, 10)).toBe('b');
    expect(panoramaHitAt(hits, 10, 10)).toBe('a');
    expect(panoramaHitAt(hits, 10, 40)).toBeNull();
  });
});

describe('Panorama: Kompass und Rundblick', () => {
  it('teilt die Kompassleiste je nach Maßstab', () => {
    expect(compassSteps(10)).toEqual({ tick: 1, label: 10 });
    expect(compassSteps(3)).toEqual({ tick: 5, label: 30 });
    expect(compassSteps(30)).toEqual({ tick: 1, label: 5 });
  });

  it('legt Norden an den linken Rand des Rundblicks', () => {
    expect(overviewX(720, 0)).toBe(0);
    expect(overviewX(720, 90)).toBe(180);
    expect(overviewX(720, -90)).toBe(540);
  });

  it('zeichnet ohne Fehler auf eine Leinwand', () => {
    const calls: string[] = [];
    const ctx = new Proxy({}, {
      get: (_, key) => {
        if (key === 'measureText') return (text: string) => ({ width: text.length * 7 });
        if (key === 'createLinearGradient') return () => ({ addColorStop: () => undefined });
        return (...args: unknown[]) => { calls.push(String(key)); return args; };
      },
      set: () => true,
    }) as unknown as CanvasRenderingContext2D;
    const pois = [poi('a', 90, 6), poi('b', 180, 0.6, { own: true })];
    const hits = drawPanorama(ctx, view, { horizon: horizon(), pois, fontFamily: 'sans-serif', tour: { bearing: [80, 85, 90], elevation: [-2, -1, 0], visible: [1, 0, 0], start: [1, 0, 0] } });
    expect(hits.map((hit) => hit.id)).toEqual(['a']);
    expect(calls.filter((call) => call === 'fillRect').length).toBeGreaterThan(1_000);
    drawOverview(ctx, horizon(), 600, 48, 90, 100, 'sans-serif');
    expect(calls).toContain('strokeRect');
  });
});
