import { describe, expect, it } from 'vitest';
import { demoPalette } from './demoSky';

function brightness(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  return ((n >> 16) & 255) + ((n >> 8) & 255) + (n & 255);
}

describe('demoPalette', () => {
  it('keeps the old day colours by day and without a sun', () => {
    const day = { sky: ['#5b8fc7', '#a9c9e6', '#dfe9f1'], ground: ['#6d7b86', '#4f6152', '#2c3b2c'], ridge: '#26332a' };
    expect(demoPalette(null)).toEqual(day);
    expect(demoPalette(35)).toEqual(day);
    expect(demoPalette(6)).toEqual(day);
  });

  it('gets darker from day through sunset to night', () => {
    const levels = [30, 2, -1, -5, -10, -20].map((elevation) => brightness(demoPalette(elevation).sky[0]));
    for (let i = 1; i < levels.length; i++) expect(levels[i]).toBeLessThanOrEqual(levels[i - 1]);
    expect(brightness(demoPalette(-20).sky[0])).toBeLessThan(60);
    expect(demoPalette(-20)).toEqual(demoPalette(-14));
  });

  it('is warm at the horizon around sunset', () => {
    const horizon = demoPalette(-1).sky[2];
    const n = Number.parseInt(horizon.slice(1), 16);
    expect((n >> 16) & 255).toBeGreaterThan(n & 255);
  });

  it('blends between stops', () => {
    expect(demoPalette(2.5).sky[0]).not.toBe(demoPalette(-1).sky[0]);
    expect(demoPalette(2.5).sky[0]).not.toBe(demoPalette(6).sky[0]);
    expect(demoPalette(Number.NaN)).toEqual(demoPalette(null));
  });
});
