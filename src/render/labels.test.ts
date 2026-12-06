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

  it('never runs a leader line through another label', () => {
    // b would stack above a, its line down to the point would cross a's label: only a gets its name.
    const placed = layoutLabels([label('a', 200, 1000), label('b', 205, 900)], { width: 400, height: 800 });
    expect(placed.map((p) => p.id)).toEqual(['a']);
  });

  it('never puts a label over the line of another', () => {
    // a keeps its high row from the last frame, its line runs far down; b's label would sit across
    // that line in the lower rows, and in the higher ones b's own line would cross a's label.
    const placed = layoutLabels([{ ...label('a', 200, 1000), y: 600 }, { ...label('b', 230, 900), y: 500 }], { width: 400, height: 800, previous: new Map([['a', 3]]) });
    expect(placed.map((p) => p.id)).toEqual(['a']);
  });

  it('still stacks labels whose lines pass beside the others', () => {
    const placed = layoutLabels([label('a', 150, 1000), label('b', 240, 900)], { width: 400, height: 800 });
    expect(placed.map((p) => p.id)).toEqual(['a', 'b']);
    const [a, b] = placed;
    const aLeft = a.boxCenter - a.boxWidth / 2;
    const aRight = a.boxCenter + a.boxWidth / 2;
    // b's line runs outside a's label, or b sits in the same row beside it.
    expect(b.x < aLeft - 5 || b.x > aRight + 5 || b.row === a.row).toBe(true);
  });

  it('keeps the labelled point clear of the label below it', () => {
    // a's point lies 2 px above b's label: its dot would touch b's label, so a gets no name.
    const placed = layoutLabels([{ ...label('b', 200, 1000), y: 500 }, { ...label('a', 200, 900), y: 438 }], { width: 400, height: 800 });
    expect(placed.map((p) => p.id)).toEqual(['b']);
  });

  it('falls back to a row that fits when the old row would leave the screen', () => {
    const near = { ...label('a', 200, 1000), y: 150 };
    const placed = layoutLabels([near], { width: 400, height: 800, previous: new Map([['a', 3]]) });
    expect(placed).toHaveLength(1);
    expect(placed[0].boxBottom - 42 + 4).toBeGreaterThanOrEqual(70);
  });
});
