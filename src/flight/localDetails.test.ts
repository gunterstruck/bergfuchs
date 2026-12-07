import { describe, expect, it } from 'vitest';
import { parseDetailIndex } from './localDetails';

describe('OpenStreetMap detail index', () => {
  it('only accepts the expected version and a valid tile index', () => {
    const index = { format: 'bergfuchs-local-details-v1', zoom: 13, cells: { '2800': [[4400, 4402]] } };
    expect(parseDetailIndex(index)?.cells).toEqual(new Set(['4400/2800', '4401/2800', '4402/2800']));
    expect(parseDetailIndex({ ...index, zoom: 10 })).toBeNull();
    expect(parseDetailIndex({ ...index, cells: {} })).toBeNull();
  });
});
