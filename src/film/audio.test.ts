import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FilmMusic, MUSIC_CREDIT_HTML, MUSIC_VOLUME } from './audio';
import { FILM_CREDITS_HTML } from './film';

/** A stand-in for an <audio> element: keeps what is set, records what is called. */
function fakeAudio(play: () => Promise<void> = () => Promise.resolve()) {
  return {
    loop: false,
    preload: '',
    src: '',
    volume: 1,
    currentTime: 0,
    play: vi.fn(play),
    pause: vi.fn(),
    load: vi.fn(),
    addEventListener: vi.fn(),
    removeAttribute: vi.fn(),
  };
}

describe('music player', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'performance', 'Date'] });
    vi.stubGlobal('window', globalThis);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('fades in to the volume it was given (louder in the tour flight than in the film)', async () => {
    const audio = fakeAudio();
    const music = new FilmMusic(undefined, () => audio as unknown as HTMLAudioElement, 0.35);
    music.start();
    await Promise.resolve();
    await Promise.resolve();
    vi.advanceTimersByTime(1_000);
    expect(audio.loop).toBe(true);
    expect(audio.volume).toBeCloseTo(0.35, 6);
    expect(music.audible).toBe(true);
    const film = new FilmMusic(undefined, () => fakeAudio() as unknown as HTMLAudioElement);
    expect(MUSIC_VOLUME).toBeLessThan(0.35);
    film.dispose();
  });

  it('says when the browser blocks it, and plays after a tap on ♫', async () => {
    let allow = false;
    const audio = fakeAudio(() => (allow ? Promise.resolve() : Promise.reject(new Error('NotAllowedError'))));
    const changes = vi.fn();
    const music = new FilmMusic(changes, () => audio as unknown as HTMLAudioElement, 0.35);
    music.start();
    await vi.waitFor(() => expect(music.error).toContain('blockiert'));
    expect(music.audible).toBe(false);
    allow = true;
    music.setEnabled(true);
    await vi.waitFor(() => expect(music.audible).toBe(true));
    expect(audio.play).toHaveBeenCalledTimes(2);
    expect(changes).toHaveBeenCalled();
  });

  it('fades out at the end and lets go of the file when the view closes', async () => {
    const audio = fakeAudio();
    const music = new FilmMusic(undefined, () => audio as unknown as HTMLAudioElement, 0.35);
    music.start();
    await Promise.resolve();
    await Promise.resolve();
    vi.advanceTimersByTime(1_000);
    music.stop(6_000);
    vi.advanceTimersByTime(3_000);
    expect(audio.volume).toBeGreaterThan(0.01);
    expect(audio.volume).toBeLessThan(0.35);
    vi.advanceTimersByTime(3_100);
    expect(audio.volume).toBe(0);
    expect(audio.pause).toHaveBeenCalled();
    music.dispose();
    expect(audio.removeAttribute).toHaveBeenCalledWith('src');
    expect(audio.load).toHaveBeenCalled();
  });

  it('credits the music the same way in the film and in the tour flight', () => {
    expect(MUSIC_CREDIT_HTML).toContain('Tropical Island House 2024');
    expect(MUSIC_CREDIT_HTML).toContain('Sascha Ende');
    expect(MUSIC_CREDIT_HTML).toContain('CC BY 4.0');
    expect(FILM_CREDITS_HTML.startsWith(MUSIC_CREDIT_HTML)).toBe(true);
  });
});
