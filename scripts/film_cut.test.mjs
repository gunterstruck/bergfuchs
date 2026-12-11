import { describe, expect, it } from 'vitest';
import { concatList, duckExpression, frameAt, partAt, promoTimeline, sceneWindows, speechCues, srtTime, subtitles } from './film_cut.mjs';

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

describe('promo cut helpers', () => {
  it('finds each scene between its mark and the next empty mark', () => {
    const marks = [{ name: 'berge', at: 1000 }, { name: '', at: 7000 }, { name: 'flug', at: 9000 }, { name: '', at: 16000 }];
    expect(sceneWindows(marks, ['berge', 'flug'])).toEqual({ berge: { start: 1000, end: 7000 }, flug: { start: 9000, end: 16000 } });
    expect(sceneWindows([{ name: 'berge', at: 5 }], ['berge'])).toEqual({ berge: { start: 5, end: Infinity } });
    expect(() => sceneWindows(marks, ['sterne'])).toThrow('sterne');
  });

  it('picks the last frame taken at or before a time', () => {
    const frames = [{ at: 100 }, { at: 140 }, { at: 200 }, { at: 260 }];
    expect(frameAt(frames, 50)).toBe(0);
    expect(frameAt(frames, 100)).toBe(0);
    expect(frameAt(frames, 199)).toBe(1);
    expect(frameAt(frames, 200)).toBe(2);
    expect(frameAt(frames, 10_000)).toBe(3);
    expect(() => frameAt([], 0)).toThrow();
  });

  it('lays out opening card, scenes and closing card one after another', () => {
    const timeline = promoTimeline(2.5, [{ name: 'a', seconds: 5 }, { name: 'b', seconds: 4 }], 4);
    expect(timeline.total).toBe(15.5);
    expect(timeline.parts.map((part) => [part.kind, part.name, part.start, part.end])).toEqual([
      ['intro', 'intro', 0, 2.5], ['scene', 'a', 2.5, 7.5], ['scene', 'b', 7.5, 11.5], ['outro', 'outro', 11.5, 15.5],
    ]);
    expect(partAt(timeline, 0).kind).toBe('intro');
    expect(partAt(timeline, 7.49).name).toBe('a');
    expect(partAt(timeline, 7.5).name).toBe('b');
    expect(partAt(timeline, 99).kind).toBe('outro');
  });
});
