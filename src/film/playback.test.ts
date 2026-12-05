import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FilmAbort, FilmPlayback } from './playback';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('FilmPlayback', () => {
  it('waits running film time: a pause holds the clock', async () => {
    const playback = new FilmPlayback();
    let done = false;
    void playback.wait(1000).then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(400);
    playback.pause();
    await vi.advanceTimersByTimeAsync(5000);
    expect(done).toBe(false);
    playback.resume();
    await vi.advanceTimersByTimeAsync(700);
    expect(done).toBe(true);
  });

  it('ends every wait at once when the film is aborted, also while paused', async () => {
    const playback = new FilmPlayback();
    playback.pause();
    const waiting = playback.wait(10_000);
    const caught = waiting.catch((error) => error);
    playback.abort();
    await vi.advanceTimersByTimeAsync(200);
    expect(await caught).toBeInstanceOf(FilmAbort);
    expect(() => playback.guard()).toThrow(FilmAbort);
  });

  it('shortens motion with reduced motion, but not reading time', async () => {
    const playback = new FilmPlayback();
    playback.speed = 0.25;
    let moved = false;
    let read = false;
    void playback.wait(1000).then(() => { moved = true; });
    void playback.wait(1000, { exact: true }).then(() => { read = true; });
    await vi.advanceTimersByTimeAsync(300);
    expect(moved).toBe(true);
    expect(read).toBe(false);
    await vi.advanceTimersByTimeAsync(800);
    expect(read).toBe(true);
  });

  it('plays a clip to its end and pauses the voice with the film', async () => {
    const playback = new FilmPlayback();
    const audio = new EventTarget() as EventTarget & { paused: boolean; ended: boolean; duration: number; play: () => Promise<void>; pause: () => void };
    audio.paused = true;
    audio.ended = false;
    audio.duration = 3;
    audio.play = vi.fn(async () => { audio.paused = false; });
    audio.pause = vi.fn(() => { audio.paused = true; });
    const speaking: boolean[] = [];
    const result = playback.playClip(audio as unknown as HTMLAudioElement, { onSpeaking: (value) => speaking.push(value) });
    await vi.advanceTimersByTimeAsync(300);
    playback.pause();
    await vi.advanceTimersByTimeAsync(300);
    expect(audio.pause).toHaveBeenCalled();
    playback.resume();
    await vi.advanceTimersByTimeAsync(300);
    expect(audio.play).toHaveBeenCalledTimes(2);
    audio.ended = true;
    audio.dispatchEvent(new Event('ended'));
    expect(await result).toBe(true);
    expect(speaking).toEqual([true, false, true, false]);
  });

  it('gives up on a clip that never starts, so the bubble takes over', async () => {
    const playback = new FilmPlayback();
    const audio = Object.assign(new EventTarget(), { paused: true, ended: false, duration: NaN, play: () => new Promise<void>(() => undefined), pause: vi.fn() });
    const result = playback.playClip(audio as unknown as HTMLAudioElement);
    await vi.advanceTimersByTimeAsync(6000);
    expect(await result).toBe(false);
  });
});
