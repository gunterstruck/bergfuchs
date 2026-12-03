import { describe, expect, it } from 'vitest';
import { project } from '../render/projection';
import { AlignmentStore, applyGesture, applyOffset, defaultAlignment, dragDelta, pinchDelta } from './manualAlign';
import { layoutLabels } from '../render/labels';

const intrinsics = { focal: 800, cx: 200, cy: 400 };

describe('manuelle Ausrichtung', () => {
  it('Ziehen verschiebt die Linie mit dem Finger', () => {
    const sensor = { heading: 100, pitch: 0, roll: 0 };
    const before = project(sensor, intrinsics, 100, 2);
    const aligned = applyGesture(defaultAlignment(), dragDelta(40, 25, intrinsics.focal));
    const after = project(applyOffset(sensor, aligned), intrinsics, 100, 2);
    expect(after.x - before.x).toBeCloseTo(40, 0);
    expect(after.y - before.y).toBeCloseTo(25, 0);
  });

  it('Auseinanderziehen verkleinert das Sichtfeld, begrenzt auf 35–95°', () => {
    expect(applyGesture(defaultAlignment(), pinchDelta(1.2, 0)).fov).toBeLessThan(64);
    expect(applyGesture({ ...defaultAlignment(), fov: 36 }, pinchDelta(3, 0)).fov).toBe(35);
  });

  it('speichert getrennt nach Bildschirmausrichtung', () => {
    const memory = new Map<string, string>();
    const store = new AlignmentStore({ getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => void memory.set(k, v) });
    store.save('portrait', { heading: 3, pitch: -1, roll: 0.5, fov: 58 });
    expect(store.load('portrait').heading).toBe(3);
    expect(store.load('landscape')).toEqual(defaultAlignment());
  });
});

describe('Label-Layout', () => {
  it('stapelt überlappende Labels in Reihen und priorisiert', () => {
    const base = { kind: 'peak' as const, subtitle: '2000 m · 5 km' };
    const placed = layoutLabels([
      { ...base, id: 'a', x: 200, y: 500, priority: 10, title: 'Alpha' },
      { ...base, id: 'b', x: 210, y: 500, priority: 20, title: 'Beta' },
      { ...base, id: 'c', x: 900, y: 500, priority: 5, title: 'Außerhalb' },
    ], { width: 400, height: 800 });
    expect(placed.map((p) => p.id)).toEqual(['b', 'a']);
    expect(placed[1].boxBottom).toBeLessThan(placed[0].boxBottom);
  });
});
