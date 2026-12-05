import { describe, expect, it } from 'vitest';
import { findTurns, type CourseEvent } from './course';
import { COURSE_LINES } from './courseLines';
import { COURSE_KEY, CourseVoice, eventLine, mostImportant, readCourseSettings, VIBRATION, writeCourseSettings } from './courseVoice';
import { TourGeometry } from './tour';

/** A player that records what it is asked to play and ends when told. */
class FakeAudio {
  src = '';
  preload = '';
  played: string[] = [];
  paused = 0;
  private listeners = new Map<string, (() => void)[]>();
  addEventListener(type: string, listener: () => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  play(): Promise<void> {
    this.played.push(this.src);
    return Promise.resolve();
  }
  pause(): void {
    this.paused += 1;
  }
  end(): void {
    for (const listener of this.listeners.get('ended') ?? []) listener();
  }
}

const clips = Object.fromEntries(Object.values(COURSE_LINES).map((text, i) => [text, `clip${i}.mp3`]));
const clipOf = (text: string) => `/audio/kurs/${clips[text]}`;

function store() {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); }, values };
}

function voice(options: { now?: () => number } = {}) {
  const audio = new FakeAudio();
  const buzzes: number[][] = [];
  const s = store();
  const v = new CourseVoice({
    createAudio: () => audio as unknown as HTMLAudioElement,
    loadClips: async () => clips,
    vibrate: (pattern) => buzzes.push(pattern),
    clock: options.now,
    store: s,
  });
  return { v, audio, buzzes, s };
}

const ell = new TourGeometry([{ lat: 47.49, lon: 11.1, ele: null }, { lat: 47.4945, lon: 11.1, ele: null }, { lat: 47.4945, lon: 11.1066, ele: null }]);
const turn: CourseEvent = { kind: 'turn', turn: findTurns(ell)[0] };

describe('course voice', () => {
  it('picks the sentence for what happened', () => {
    expect(eventLine({ kind: 'off' })).toBe('off');
    expect(eventLine(turn)).toBe('right');
    expect(COURSE_LINES[eventLine(turn)]).toBe('Gleich rechts.');
    expect(mostImportant([turn, { kind: 'arrived' }])?.kind).toBe('arrived');
    expect(mostImportant([turn, { kind: 'back' }])?.kind).toBe('back');
    expect(mostImportant([])).toBeNull();
  });

  it('unlocks the player in the tap, then speaks and vibrates', async () => {
    const { v, audio, buzzes } = voice();
    v.unlock();
    expect(audio.played).toEqual(['/audio/kurs/ready.mp3']);
    await Promise.resolve();
    await new Promise((done) => setTimeout(done, 0));
    v.announce([{ kind: 'off' }]);
    expect(audio.played[1]).toBe(clipOf(COURSE_LINES.off));
    expect(buzzes).toEqual([VIBRATION.off]);
  });

  it('says one thing after the other, and drops what has gone stale', async () => {
    let now = 0;
    const { v, audio } = voice({ now: () => now });
    v.unlock();
    await new Promise((done) => setTimeout(done, 0));
    v.announce([{ kind: 'joined' }]);
    v.announce([turn]);
    expect(audio.played).toHaveLength(2);
    audio.end();
    expect(audio.played[2]).toBe(clipOf('Gleich rechts.'));
    v.announce([{ kind: 'back' }]);
    now = 7_000;
    audio.end();
    expect(audio.played).toHaveLength(3);
  });

  it('keeps quiet and still when switched off, and keeps the choice', async () => {
    const { v, audio, buzzes, s } = voice();
    expect(v.settings).toEqual({ voice: true, vibrate: true });
    v.setVoice(false);
    v.setVibrate(false);
    expect(JSON.parse(s.values.get(COURSE_KEY)!)).toEqual({ voice: false, vibrate: false });
    v.unlock();
    await new Promise((done) => setTimeout(done, 0));
    v.announce([{ kind: 'arrived' }]);
    expect(audio.played).toEqual([]);
    expect(buzzes).toEqual([]);
    expect(readCourseSettings(s)).toEqual({ voice: false, vibrate: false });
  });

  it('reads broken or missing settings as on', () => {
    const s = store();
    s.setItem(COURSE_KEY, '{kaputt');
    expect(readCourseSettings(s)).toEqual({ voice: true, vibrate: true });
    const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
    expect(readCourseSettings(blocked)).toEqual({ voice: true, vibrate: true });
    expect(() => writeCourseSettings({ voice: false, vibrate: true }, blocked)).not.toThrow();
  });
});
