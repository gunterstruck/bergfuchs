import { describe, expect, it } from 'vitest';
import { layoutLabels, type LabelCandidate } from './labels';

const label = (id: string, x: number, priority: number): LabelCandidate => ({ id, x, y: 400, priority, title: `Berg ${id}`, subtitle: '500 m · 4,0 km', kind: 'peak' });
const screen = { width: 400, height: 800, maxRows: 1 };

describe('layoutLabels', () => {
  it('lets the more important of two overlapping labels win', () => {
    const placed = layoutLabels([label('a', 200, 1000), label('b', 210, 1010)], screen);
    expect(placed.map((p) => p.id)).toEqual(['b']);
  });

  it('keeps a label that was shown last frame against a slightly more important newcomer', () => {
    const placed = layoutLabels([label('a', 200, 1000), label('b', 210, 1010)], { ...screen, previous: new Map([['a', 0]]) });
    expect(placed.map((p) => p.id)).toEqual(['a']);
  });

  it('gives way to a clearly more important label', () => {
    const placed = layoutLabels([label('a', 200, 1000), label('b', 210, 1400)], { ...screen, previous: new Map([['a', 0]]) });
    expect(placed.map((p) => p.id)).toEqual(['b']);
  });

  it('keeps a label in its old row although a lower one is free', () => {
    const placed = layoutLabels([label('a', 200, 1000)], { width: 400, height: 800, previous: new Map([['a', 2]]) });
    expect(placed[0].row).toBe(2);
  });

  it('falls back to a row that fits when the old row would leave the screen', () => {
    const near = { ...label('a', 200, 1000), y: 150 };
    const placed = layoutLabels([near], { width: 400, height: 800, previous: new Map([['a', 3]]) });
    expect(placed).toHaveLength(1);
    expect(placed[0].boxBottom - 42 + 4).toBeGreaterThanOrEqual(70);
  });
});
