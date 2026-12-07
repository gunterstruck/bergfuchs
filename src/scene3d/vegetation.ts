import { BufferAttribute, type BufferGeometry, Color, ConeGeometry, CylinderGeometry, Group, IcosahedronGeometry, InstancedMesh, Object3D } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { linePoint, type DrapedLine } from '../flight/drape';
import { FOREST_CLASS } from '../flight/landscapeData';
import { solidMaterial } from './landscape';
import type { GroundAt } from './landscapeMesh';

const SHRUB_CLASS = 20;
const PATCH = 800;
const REACH = 1_800;
const CLEAR_PATH = 16;
const MAX_PLANTS = 22_000;

type Point = { x: number; z: number };
type Patch = { x: number; z: number; route: Point[] };
type Plant = { x: number; y: number; z: number; size: number; turn: number; tint: number; kind: number };

export interface VegetationLayer {
  group: Group;
  trees: number;
  shrubs: number;
  dispose(): void;
}

function noise(x: number, z: number, seed: number): number {
  const bits = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(seed, 1274126177);
  const mixed = Math.imul(bits ^ (bits >>> 13), 1274126177);
  return ((mixed ^ (mixed >>> 16)) >>> 0) / 4_294_967_296;
}

function patchesAlong(line: DrapedLine): Patch[] {
  const patches = new Map<string, Patch>();
  const pieces = Math.max(1, Math.min(600, Math.ceil(line.length / 360)));
  for (let i = 0; i <= pieces; i += 1) {
    const point = linePoint(line, (i / pieces) * line.length);
    for (let z = Math.floor((point.z - REACH) / PATCH); z <= Math.floor((point.z + REACH) / PATCH); z += 1) {
      for (let x = Math.floor((point.x - REACH) / PATCH); x <= Math.floor((point.x + REACH) / PATCH); x += 1) {
        const key = `${x}/${z}`;
        let patch = patches.get(key);
        if (!patch) {
          patch = { x, z, route: [] };
          patches.set(key, patch);
        }
        patch.route.push(point);
      }
    }
  }
  return [...patches.values()];
}

function pathCells(line: DrapedLine): Set<string> {
  const occupied = new Set<string>();
  const pieces = Math.max(1, Math.min(40_000, Math.ceil(line.length / (CLEAR_PATH / 2))));
  for (let i = 0; i <= pieces; i += 1) {
    const point = linePoint(line, (i / pieces) * line.length);
    const x = Math.floor(point.x / CLEAR_PATH);
    const z = Math.floor(point.z / CLEAR_PATH);
    // Keep an opening through the trees along the GPX route.
    for (let dz = -1; dz <= 1; dz += 1) {
      for (let dx = -1; dx <= 1; dx += 1) occupied.add(`${x + dx}/${z + dz}`);
    }
  }
  return occupied;
}

function tinted(geometry: BufferGeometry, r: number, g: number, b: number): BufferGeometry {
  const mesh = geometry.index ? geometry.toNonIndexed() : geometry;
  if (mesh !== geometry) geometry.dispose();
  const colors = new Float32Array(mesh.getAttribute('position').count * 3);
  for (let i = 0; i < colors.length; i += 3) {
    colors[i] = r;
    colors[i + 1] = g;
    colors[i + 2] = b;
  }
  mesh.setAttribute('tint', new BufferAttribute(colors, 3));
  return mesh;
}

function plantGeometry(kind: number): BufferGeometry {
  const pieces: BufferGeometry[] = [];
  if (kind === 2) {
    pieces.push(tinted(new IcosahedronGeometry(1, 0).scale(2.6, 1.65, 2.3).translate(0, 1.2, 0), 0.38, 0.49, 0.23));
  } else {
    pieces.push(tinted(new CylinderGeometry(0.35, 0.52, 7, 5, 1, true).translate(0, 3, 0), 0.28, 0.2, 0.13));
    if (kind === 0) {
      pieces.push(tinted(new IcosahedronGeometry(1, 0).scale(6, 7.5, 5.3).translate(0, 11, 0), 0.26, 0.43, 0.2));
    } else {
      pieces.push(tinted(new ConeGeometry(5.2, 14, 6).translate(0, 9.5, 0), 0.20, 0.35, 0.21));
      pieces.push(tinted(new ConeGeometry(3.4, 11, 6).translate(0, 15, 0), 0.23, 0.39, 0.23));
    }
  }
  const combined = mergeGeometries(pieces)!;
  pieces.forEach((piece) => piece.dispose());
  return combined;
}

/** Model vegetation in the forest and shrub classes around the route. Positions are repeatable. */
export async function buildVegetation(
  line: DrapedLine,
  coverAt: (east: number, north: number) => number,
  ground: GroundAt,
  signal: AbortSignal,
): Promise<VegetationLayer> {
  signal.throwIfAborted();
  const patches = patchesAlong(line);
  const clear = pathCells(line);
  const side = Math.max(1, Math.floor(Math.min(PATCH / 26, Math.sqrt(30_000 / patches.length))));
  const spacing = PATCH / side;
  const placements: Plant[][] = [];
  let total = 0;
  for (const [index, patch] of patches.entries()) {
    if (index % 12 === 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      signal.throwIfAborted();
    }
    const plants: Plant[] = [];
    for (let row = 0; row < side; row += 1) {
      for (let col = 0; col < side; col += 1) {
        const columnKey = patch.x * side + col;
        const rowKey = patch.z * side + row;
        const x = patch.x * PATCH + (col + 0.18 + 0.64 * noise(columnKey, rowKey, 1)) * spacing;
        const z = patch.z * PATCH + (row + 0.18 + 0.64 * noise(columnKey, rowKey, 2)) * spacing;
        const cover = coverAt(x, -z);
        if (cover !== FOREST_CLASS && cover !== SHRUB_CLASS) continue;
        if (clear.has(`${Math.floor(x / CLEAR_PATH)}/${Math.floor(z / CLEAR_PATH)}`)) continue;
        let distance = REACH;
        for (const point of patch.route) distance = Math.min(distance, Math.hypot(point.x - x, point.z - z));
        if (distance >= REACH || noise(columnKey, rowKey, 3) > Math.min(1, (REACH - distance) / 380)) continue;
        const y = ground(x, -z);
        if (!Number.isFinite(y)) continue;
        const kind = cover === SHRUB_CLASS ? 2 : noise(columnKey, rowKey, 4) < (y > 900 ? 0.68 : 0.34) ? 1 : 0;
        plants.push({ x, y, z, kind, size: 0.68 + 0.63 * noise(columnKey, rowKey, 5), turn: 6.28 * noise(columnKey, rowKey, 6), tint: 0.77 + 0.37 * noise(columnKey, rowKey, 7) });
      }
    }
    total += plants.length;
    placements.push(plants);
  }

  const group = new Group();
  group.name = 'landscape-vegetation';
  const geometry = [plantGeometry(0), plantGeometry(1), plantGeometry(2)];
  const material = solidMaterial(0.11);
  const transform = new Object3D();
  const color = new Color();
  const step = Math.max(1, total / MAX_PLANTS);
  let index = 0;
  let trees = 0;
  let shrubs = 0;
  for (const plants of placements) {
    const batches: Plant[][] = [[], [], []];
    for (const plant of plants) {
      const kept = Math.floor(index / step) > Math.floor((index - 1) / step);
      index += 1;
      if (kept) batches[plant.kind].push(plant);
    }
    for (const [kind, batch] of batches.entries()) {
      if (!batch.length) continue;
      const mesh = new InstancedMesh(geometry[kind], material, batch.length);
      batch.forEach((plant, i) => {
        transform.position.set(plant.x, plant.y - 0.65, plant.z);
        transform.rotation.y = plant.turn;
        transform.scale.setScalar(plant.size);
        transform.updateMatrix();
        mesh.setMatrixAt(i, transform.matrix);
        mesh.setColorAt(i, color.setRGB(plant.tint, plant.tint, plant.tint));
      });
      mesh.computeBoundingSphere();
      if (mesh.boundingSphere) mesh.boundingSphere.radius += 140;
      group.add(mesh);
      if (kind === 2) shrubs += batch.length;
      else trees += batch.length;
    }
  }
  return {
    group, trees, shrubs,
    dispose() {
      group.removeFromParent();
      for (const child of group.children) (child as InstancedMesh).dispose();
      group.clear();
      geometry.forEach((piece) => piece.dispose());
      material.dispose();
    },
  };
}
