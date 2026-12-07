import { describe, expect, it } from 'vitest';
import { readNrwMesh } from './nrwMeshData';

describe('Geobasis NRW I3S geometry', () => {
  const values = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 0, 1, 0, 1, 1];
  const bytes = new Uint8Array(8 + values.length * 4);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 3, true);
  values.forEach((value, i) => view.setFloat32(8 + i * 4, value, true));

  it('reads the separate position and texture coordinate arrays', () => {
    const { position, uv } = readNrwMesh(bytes, 3);
    expect([...position]).toEqual(values.slice(0, 9));
    expect([...uv]).toEqual(values.slice(9));
  });

  it('rejects data that disagree with the index or are truncated', () => {
    expect(() => readNrwMesh(bytes, 6)).toThrow();
    expect(() => readNrwMesh(bytes.subarray(0, -4), 3)).toThrow();
  });
});
