import { describe, expect, it } from 'vitest';
import { concatList, duckExpression, speechCues, srtTime, subtitles } from './film_cut.mjs';

describe('film cut helpers', () => {
  it('writes SRT times and blocks', () => {
    expect(srtTime(0)).toBe('00:00:00,000');
    expect(srtTime(62.3456)).toBe('00:01:02,346');
    expect(srtTime(3725.5)).toBe('01:02:05,500');
    expect(subtitles([{ start: 1, seconds: 2.5, text: 'Hallo!' }, { start: 4, seconds: 1, text: 'Tschüss' }]))
      .toBe('1\n00:00:01,000 --> 00:00:03,500\nHallo!\n\n2\n00:00:04,000 --> 00:00:05,000\nTschüss\n');
  });

  it('lowers the music under each sentence with soft ramps', () => {
    expect(duckExpression([], 0.18, 0.35)).toBe('0.18');
    const one = duckExpression([{ start: 2, seconds: 3 }], 0.18, 0.35);
    expect(one).toBe('0.18*(1-0.65*clip(min((t-1.6)/0.4\\,(5.4-t)/0.4)\\,0\\,1))');
    // Evaluate the expression the way ffmpeg would, at a few times.
    const at = (expr, t) => Function('t', 'clip', 'min', 'max', `return ${expr.replaceAll('\\,', ',')};`)(
      t, (x, a, b) => Math.min(b, Math.max(a, x)), Math.min, Math.max);
    const two = duckExpression([{ start: 2, seconds: 3 }, { start: 8, seconds: 1 }], 0.18, 0.35);
    expect(at(two, 0)).toBeCloseTo(0.18);
    expect(at(two, 1.8)).toBeCloseTo(0.18 * (1 - 0.65 * 0.5));
    expect(at(two, 3)).toBeCloseTo(0.18 * 0.35);
    expect(at(two, 6.5)).toBeCloseTo(0.18);
    expect(at(two, 8.5)).toBeCloseTo(0.18 * 0.35);
  });

  it('lets every frame stand until the next one', () => {
    const list = concatList([{ file: '/a/0.jpg', time: 0 }, { file: "/a/it's.jpg", time: 0.5 }], 2);
    expect(list).toBe("ffconcat version 1.0\nfile '/a/0.jpg'\nduration 0.5000\nfile '/a/it'\\''s.jpg'\nduration 1.5000\nfile '/a/it'\\''s.jpg'\n");
  });

  it('turns played clips into cues relative to the first frame, each start once', () => {
    const clips = new Map([['abc.mp3', { file: '/x/abc.mp3', text: 'Satz', seconds: 2 }]]);
    const plays = [
      { src: 'http://localhost/audio/thorsten/ready.mp3', at: 900 },
      { src: 'http://localhost/audio/thorsten/abc.mp3', at: 3500 },
      { src: 'http://localhost/audio/thorsten/abc.mp3', at: 3502 },
      { src: 'http://localhost/audio/tropical-island-house-2024.mp3', at: 1000 },
    ];
    expect(speechCues(plays, clips, 1000)).toEqual([{ file: '/x/abc.mp3', text: 'Satz', seconds: 2, start: 2.5 }]);
  });
});
