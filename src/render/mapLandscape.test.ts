import { describe, expect, it } from 'vitest';
import { fromLocal } from '../terrain/reliefMap';
import { latToWorldY, lonToWorldX } from '../terrain/tileMath';
import { mapTileWindow, waterStyle } from './mapLandscape';
import type { MapFrame } from './mapView';

const bikeFrame: MapFrame = {
  width: 300, height: 630, originX: 150, originY: 320, heading: 0, mpp: 6.7,
  center: { lat: 51.404, lon: 7.044 }, top: 110, bottom: 450,
};

describe('landscape map tiles', () => {
  it('covers the viewport corners as the rider changes heading', () => {
    for (const heading of [0, 45, 90, 180, 270]) {
      const jump = heading * Math.PI / 180;
      const { zoom, left, right, top, bottom } = mapTileWindow({ ...bikeFrame, heading });
      const n = 2 ** zoom;
      const corners = [[0, 0], [bikeFrame.width, 0], [0, bikeFrame.height], [bikeFrame.width, bikeFrame.height]];
      for (const [x, y] of corners) {
        const distance = Math.hypot(x - bikeFrame.originX, y - bikeFrame.originY) * bikeFrame.mpp;
        const bearing = jump + Math.atan2(x - bikeFrame.originX, bikeFrame.originY - y);
        const point = fromLocal(bikeFrame.center, Math.sin(bearing) * distance, Math.cos(bearing) * distance);
        expect(Math.floor(lonToWorldX(point.lon) * n)).toBeGreaterThanOrEqual(left);
        expect(Math.floor(lonToWorldX(point.lon) * n)).toBeLessThanOrEqual(right);
        expect(Math.floor(latToWorldY(point.lat) * n)).toBeGreaterThanOrEqual(top);
        expect(Math.floor(latToWorldY(point.lat) * n)).toBeLessThanOrEqual(bottom);
      }
    }
  });

  it('requests path-level detail on the bike and bounds the tile window on large screens', () => {
    expect(mapTileWindow(bikeFrame).zoom).toBe(14);
    expect(mapTileWindow({ ...bikeFrame, mpp: 1 }).zoom).toBe(14);
    expect(mapTileWindow({ ...bikeFrame, mpp: 130 }).zoom).toBeLessThan(12);
    const { left, right, top, bottom } = mapTileWindow({ ...bikeFrame, width: 3_840, height: 2_160, heading: 45 });
    expect((right - left + 1) * (bottom - top + 1)).toBeLessThanOrEqual(64);
  });

  it('paints glaciers from the water layer as ice, not as water', () => {
    expect(waterStyle('glacier')).toBe('glacier');
    expect(waterStyle('water')).toBe('water');
    expect(waterStyle('river')).toBe('water');
    expect(waterStyle(undefined)).toBe('water');
  });
});
