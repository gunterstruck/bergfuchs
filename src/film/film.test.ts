import { describe, expect, it } from 'vitest';
import { bubblePosition } from './film';

const screen = { width: 390, height: 844 };
const bubble = { width: 300, height: 60 };

describe('bubblePosition', () => {
  it('stands below its anchor, inside the screen', () => {
    expect(bubblePosition({ left: 340, top: 100, right: 380, bottom: 140 }, bubble, screen)).toEqual({ x: 78, y: 152 });
  });

  it('goes above when there is no room below, or when asked to', () => {
    expect(bubblePosition({ left: 20, top: 780, right: 120, bottom: 830 }, bubble, screen)).toEqual({ x: 12, y: 708 });
    expect(bubblePosition({ left: 0, top: 300, right: 390, bottom: 844 }, bubble, screen, 'above')).toEqual({ x: 45, y: 228 });
  });

  it('uses the top of the screen for the whole map or no anchor', () => {
    expect(bubblePosition({ left: 0, top: 0, right: 390, bottom: 844 }, bubble, screen).y).toBe(70);
    expect(bubblePosition(null, bubble, screen)).toEqual({ x: 45, y: 101.28 });
  });
});
