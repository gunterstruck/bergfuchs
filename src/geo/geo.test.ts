import { describe, expect, it } from 'vitest';
import { normalizeDegrees, signedAngleDifference } from './angles';
import { initialBearing } from './bearing';
import { haversineDistance } from './distance';
import { projectBearingToViewport } from './projection';

describe('Winkel', () => {
  it('normalisiert Werte in den Bereich 0 bis kleiner 360', () => {
    expect(normalizeDegrees(361)).toBe(1);
    expect(normalizeDegrees(-1)).toBe(359);
  });

  it('bildet die kurze Differenz über Norden', () => {
    expect(signedAngleDifference(1, 359)).toBe(2);
    expect(signedAngleDifference(359, 1)).toBe(-2);
  });
});

describe('Geometrie', () => {
  it('berechnet die Entfernung Garmisch–Zugspitze plausibel', () => {
    const distance = haversineDistance(
      { lat: 47.4917, lon: 11.0955 },
      { lat: 47.421215, lon: 10.986297 },
    );
    expect(distance).toBeGreaterThan(10_000);
    expect(distance).toBeLessThan(12_500);
  });

  it('berechnet die vier Hauptrichtungen', () => {
    const origin = { lat: 0, lon: 0 };
    expect(initialBearing(origin, { lat: 1, lon: 0 })).toBeCloseTo(0, 5);
    expect(initialBearing(origin, { lat: 0, lon: 1 })).toBeCloseTo(90, 5);
    expect(initialBearing(origin, { lat: -1, lon: 0 })).toBeCloseTo(180, 5);
    expect(initialBearing(origin, { lat: 0, lon: -1 })).toBeCloseTo(270, 5);
  });
});

describe('horizontale Projektion', () => {
  it('setzt die Blickrichtung in die Bildmitte', () => {
    expect(projectBearingToViewport(180, 180, 60)).toEqual({ visible: true, angleDifference: 0, xPercent: 50 });
  });

  it('ordnet links, rechts und außerhalb korrekt zu', () => {
    expect(projectBearingToViewport(165, 180, 60).xPercent).toBe(25);
    expect(projectBearingToViewport(195, 180, 60).xPercent).toBe(75);
    expect(projectBearingToViewport(220, 180, 60).visible).toBe(false);
  });

  it('funktioniert über 0 Grad hinweg', () => {
    const projection = projectBearingToViewport(2, 358, 60);
    expect(projection.visible).toBe(true);
    expect(projection.angleDifference).toBe(4);
  });
});
