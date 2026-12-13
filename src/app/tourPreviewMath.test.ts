import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { APP_MARKUP } from './markup';
import { shareAppLink } from './shareFile';
import { formatFilmDuration, tourSvgPath, tourSvgProjection } from './tourPreviewMath';
import { bufferedAheadSeconds, hasEnoughBuffer, type VideoBufferLike } from './videoPlayback';

describe('tour preview math', () => {
  it('projects a route and round-trips coordinates with unproject', () => {
    const points = [
      { lat: 51.4, lon: 7.0 },
      { lat: 51.41, lon: 7.02 },
      { lat: 51.42, lon: 7.01, breakBefore: true as const },
      { lat: 51.43, lon: 7.03 },
    ];
    const proj = tourSvgProjection(points, 300, 160, 16);
    expect(proj.path).toBe(tourSvgPath(points, 300, 160, 16));
    expect(proj.path.startsWith('M')).toBe(true);
    expect(proj.path.match(/M/g)?.length).toBe(2);
    const center = proj.unproject(150, 80);
    expect(center.lat).toBeCloseTo(51.415, 2);
    expect(center.lon).toBeCloseTo(7.015, 2);
  });

  it('handles empty and single-point routes safely', () => {
    expect(tourSvgPath([])).toBe('');
    const single = tourSvgProjection([{ lat: 47.5, lon: 11.1 }], 300, 160, 16);
    expect(single.path).toBe('M150.0 80.0 L150.0 80.0');
    expect(single.unproject(150, 80).lat).toBeCloseTo(47.5, 4);
  });

  it('formats film durations as m:ss', () => {
    expect(formatFilmDuration(30)).toBe('0:30');
    expect(formatFilmDuration(65)).toBe('1:05');
    expect(formatFilmDuration(0)).toBe('0:00');
  });
});

describe('buffered video playback', () => {
  const ranges = (pairs: Array<[number, number]>) => ({
    length: pairs.length,
    start: (i: number) => pairs[i][0],
    end: (i: number) => pairs[i][1],
  });

  it('measures buffered seconds ahead of currentTime', () => {
    const video: VideoBufferLike = { currentTime: 2, duration: 30, readyState: 3, buffered: ranges([[0, 5.2]]) };
    expect(bufferedAheadSeconds(video)).toBeCloseTo(3.2, 2);
    expect(hasEnoughBuffer(video, 2.5)).toBe(true);
    expect(hasEnoughBuffer(video, 4)).toBe(false);
  });

  it('treats HAVE_ENOUGH_DATA as ready and readyState < 2 as not ready', () => {
    expect(hasEnoughBuffer({ currentTime: 0, duration: 30, readyState: 4, buffered: ranges([]) })).toBe(true);
    expect(hasEnoughBuffer({ currentTime: 0, duration: 30, readyState: 1, buffered: ranges([[0, 10]]) })).toBe(false);
  });
});

describe('app link sharing and landing tour previews', () => {
  it('uses navigator.share when available and handles AbortError as cancelled', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    expect(await shareAppLink('https://bergfuchs.example', 'BergFuchs', 'Text', { share } as unknown as Navigator)).toBe('shared');
    expect(share).toHaveBeenCalledWith({ title: 'BergFuchs', text: 'Text', url: 'https://bergfuchs.example' });

    const abort = vi.fn().mockRejectedValue(new DOMException('Cancelled', 'AbortError'));
    expect(await shareAppLink('https://bergfuchs.example', 'BergFuchs', 'Text', { share: abort } as unknown as Navigator)).toBe('cancelled');
  });

  it('falls back to clipboard when Web Share is unavailable', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    expect(await shareAppLink('https://bergfuchs.example', 'BergFuchs', 'Text', { clipboard: { writeText } } as unknown as Navigator)).toBe('copied');
    expect(writeText).toHaveBeenCalledWith('https://bergfuchs.example');
  });

  it('includes the header share button and live tour card preview elements in APP_MARKUP', () => {
    for (const id of [
      'app-share',
      'landing-toast',
      'landing-tour-map',
      'landing-tour-map-bg',
      'landing-tour-film',
      'landing-tour-film-loop',
      'landing-tour-film-share',
      'landing-tour-mug-stage',
      'landing-tour-mug-saved',
      'example-film-status',
      'example-film-share',
    ]) {
      expect(APP_MARKUP).toContain(`id="${id}"`);
    }
  });

  it('allows blob: URLs for images and media in Vercel CSP', () => {
    const vercel = JSON.parse(readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8')) as {
      headers: Array<{ headers: Array<{ key: string; value: string }> }>;
    };
    const csp = vercel.headers.flatMap((rule) => rule.headers).find((h) => h.key === 'Content-Security-Policy')?.value ?? '';
    expect(csp).toMatch(/img-src[^;]*blob:/);
    expect(csp).toMatch(/media-src[^;]*blob:/);
  });
});
