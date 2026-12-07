import { InstancedMesh, Matrix4, Vector3 } from 'three';
import { expect, it } from 'vitest';
import type { DrapedLine } from '../flight/drape';
import { buildVegetation } from './vegetation';

const line: DrapedLine = {
  positions: new Float32Array([0, 0, 0, 400, 0, 0]),
  along: new Float32Array([0, 400]),
  length: 400,
};

it('models forest and shrubs on the terrain and leaves the route open', async () => {
  const cover = (east: number, north: number) => east < 0 ? 80 : north >= 0 ? 10 : 20;
  const vegetation = await buildVegetation(line, cover, () => 60, new AbortController().signal);
  try {
    expect(vegetation.trees).toBeGreaterThan(0);
    expect(vegetation.shrubs).toBeGreaterThan(0);
    const position = new Vector3();
    const matrix = new Matrix4();
    let count = 0;
    for (const child of vegetation.group.children) {
      expect(child).toBeInstanceOf(InstancedMesh);
      const mesh = child as InstancedMesh;
      count += mesh.count;
      for (let i = 0; i < mesh.count; i += 1) {
        mesh.getMatrixAt(i, matrix);
        position.setFromMatrixPosition(matrix);
        expect(position.x).toBeGreaterThanOrEqual(0);
        expect(position.y).toBeCloseTo(59.35);
        if (position.x < 400) expect(Math.abs(position.z)).toBeGreaterThan(15);
      }
    }
    expect(count).toBe(vegetation.trees + vegetation.shrubs);
  } finally {
    vegetation.dispose();
  }
});
