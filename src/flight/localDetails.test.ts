import { describe, expect, it } from 'vitest';
import { mercator } from './landscapeData';
import { detailCells, parseDetailIndex } from './localDetails';
import { fromLocal } from './localFrame';

const frame = { lat: 50.96, lon: 14.07 };

describe('tour flight details around a selected spot', () => {
  it('starts in the selected tile and leaves out tiles in the corners of the square', () => {
    const centre = { east: 1_000, north: 500 };
    const cells = detailCells(frame, centre, 13);
    const point = fromLocal(frame, centre.east, centre.north);
    const here = mercator(point.lat, point.lon, 13);
    expect(cells[0]).toEqual([Math.floor(here.x), Math.floor(here.y)]);
    const corner = fromLocal(frame, centre.east + 9_999, centre.north + 9_999);
    const outside = mercator(corner.lat, corner.lon, 13);
    expect(cells).not.toContainEqual([Math.floor(outside.x), Math.floor(outside.y)]);
    expect(new Set(cells.map((cell) => cell.join('/'))).size).toBe(cells.length);
  });

  it('only accepts the expected version and a valid tile index', () => {
    const index = { format: 'bergfuchs-local-details-v1', zoom: 13, cells: { '2800': [[4400, 4402]] } };
    expect(parseDetailIndex(index)?.cells).toEqual(new Set(['4400/2800', '4401/2800', '4402/2800']));
    expect(parseDetailIndex({ ...index, zoom: 10 })).toBeNull();
    expect(parseDetailIndex({ ...index, cells: {} })).toBeNull();
  });
});
