import { describe, expect, it, vi } from 'vitest';
import { HERO_SCENE_MARKUP, lookUpPlaceIfAllowed, nextFigure, sceneSeason, scenePhase } from './heroScene';
import { APP_MARKUP } from './markup';

/** Middle of Germany, what the scene uses while the location is unknown. */
const centre = { lat: 51.16, lon: 10.45 };

describe('start scene', () => {
  it('keeps the summit name in the illustration and centres the real panorama on Kramerspitz', () => {
    expect(APP_MARKUP).toContain('id="hero-scene"');
    expect(HERO_SCENE_MARKUP).toContain('aria-hidden="true"');
    expect(HERO_SCENE_MARKUP).toContain('<p class="hero-peak-tag" aria-hidden="true">Zugspitze</p>');
    expect(HERO_SCENE_MARKUP).toContain('class="hs-ridge"');
    expect(HERO_SCENE_MARKUP).not.toMatch(/hero-(greeting|sun|moon|info)/);
    // The highest point of the photographed ridge is close to the crop's horizontal centre.
    const [, x, , width] = HERO_SCENE_MARKUP.match(/class="hs-panorama" viewBox="(\d+) (\d+) (\d+) /)!;
    expect(Math.abs(Number(x) + Number(width) / 2 - 816)).toBeLessThan(12);
  });

  it('offers the live summit view and a choice of own or example tours', () => {
    const entries = APP_MARKUP.slice(APP_MARKUP.indexOf('class="hero-entries"'), APP_MARKUP.indexOf('class="landing-tour"'));
    expect(entries).toContain('id="start" type="button"><strong>Berge erkennen</strong>');
    expect(entries).toContain('id="flight-entry-open" type="button" aria-haspopup="dialog" aria-controls="flight-entry"><strong>Tour in 3D erleben</strong>');
    expect(entries).toContain('/images/einstieg-baldeneysee.webp');
    expect(entries).toContain('/images/einstieg-kampmannbruecke.webp');
    expect(entries).toContain('data-src="/video/einstieg-baldeneysee-flug.mp4" muted playsinline preload="none"');
    expect(entries).toContain('aria-controls="hero-entries"');
    expect(entries.match(/class="hero-entry-arrow"/g)).toHaveLength(2);
    const dialog = APP_MARKUP.slice(APP_MARKUP.indexOf('id="flight-entry"'), APP_MARKUP.indexOf('id="example-film"'));
    expect(dialog).toContain('Eigene GPX-Datei wählen');
    expect(dialog).toContain('Gespeicherte Tour');
    expect(dialog).toContain('Beispiel am Baldeneysee fliegen');
    expect(APP_MARKUP.slice(APP_MARKUP.indexOf('class="demo-picker"'))).toContain('id="flight-demo">Partnachklamm in 3D');
  });

  it('lets the beam towards the peak start at the glowing phone', () => {
    const number = (pattern: RegExp) => (HERO_SCENE_MARKUP.match(pattern) ?? []).slice(1).map(Number);
    const [beamX, beamY] = number(/class="hs-beam" points="([\d.]+),([\d.]+) /);
    const [glowX, glowY] = number(/class="hs-screen-glow" cx="([\d.]+)" cy="([\d.]+)"/);
    const [x, y, width, height] = number(/class="hs-screen" x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/);
    expect([glowX, glowY]).toEqual([beamX, beamY]);
    expect(x + width / 2).toBeCloseTo(beamX, 1);
    expect(y + height / 2).toBeCloseTo(beamY, 1);
  });

  it('has clothes for every season and a head lamp for the night', () => {
    for (const part of ['hs-cap', 'hs-beanie', 'hs-scarf', 'hs-lamp', 'hs-fox']) expect(HERO_SCENE_MARKUP).toContain(`class="${part}"`);
  });

  it('has two figures that walk in alike: the man in the jacket and the woman in the long coat', () => {
    // Both draw their legs inside the groups that step during the walk-in.
    const between = (from: string, to: string) => HERO_SCENE_MARKUP.slice(HERO_SCENE_MARKUP.indexOf(from), HERO_SCENE_MARKUP.indexOf(to));
    const legs = [between('class="hs-leg hs-leg-front"', 'class="hs-leg hs-leg-back"'), between('class="hs-leg hs-leg-back"', 'class="hs-neck"')];
    for (const leg of legs) {
      expect(leg).toContain('<g class="hs-w">');
      expect(leg).toContain('<g class="hs-m">');
    }
    for (const part of ['hs-coat', 'hs-hair-long', 'hs-trousers', 'hs-arm-far-w']) expect(HERO_SCENE_MARKUP).toContain(`class="${part}`);
    expect(HERO_SCENE_MARKUP).toContain('data-figure="m"');
  });

  it('lets the figures take turns from visit to visit, remembering only the last one', () => {
    const store = new Map<string, string>();
    const storage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value) };
    const first = nextFigure(storage, () => 0.2);
    expect(first).toBe('m');
    expect(nextFigure(storage, () => 0.2)).toBe('w');
    expect(nextFigure(storage, () => 0.2)).toBe('m');
    expect(nextFigure(storage, () => 0.9)).toBe('w');
    expect([...store.entries()]).toEqual([['bergfuchs.figur.v1', 'w']]);
    // Without storage (or if it throws) chance decides.
    expect(nextFigure(null, () => 0.7)).toBe('w');
    const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => undefined };
    expect(nextFigure(broken, () => 0.1)).toBe('m');
  });

  it('picks the sky by the height of the sun', () => {
    // 5 December 2026: sunrise about 08:10 and sunset about 16:20 local time in the middle of Germany.
    expect(scenePhase(new Date('2026-12-05T11:30:00Z'), centre.lat, centre.lon)).toBe('day');
    expect(scenePhase(new Date('2026-12-05T07:05:00Z'), centre.lat, centre.lon)).toBe('dawn');
    expect(scenePhase(new Date('2026-12-05T15:35:00Z'), centre.lat, centre.lon)).toBe('dusk');
    expect(scenePhase(new Date('2026-12-05T20:30:00Z'), centre.lat, centre.lon)).toBe('night');
    expect(scenePhase(new Date('2026-12-05T04:00:00Z'), centre.lat, centre.lon)).toBe('night');
  });

  it('dresses for the season', () => {
    expect(sceneSeason(new Date(2026, 11, 1))).toBe('winter');
    expect(sceneSeason(new Date(2026, 1, 28))).toBe('winter');
    expect(sceneSeason(new Date(2026, 2, 1))).toBe('mild');
    expect(sceneSeason(new Date(2026, 5, 1))).toBe('summer');
    expect(sceneSeason(new Date(2026, 7, 31))).toBe('summer');
    expect(sceneSeason(new Date(2026, 8, 1))).toBe('mild');
  });
});

describe('start scene and the location', () => {
  const fakeNavigator = (state: PermissionState | 'missing') => {
    const getCurrentPosition = vi.fn((ok: PositionCallback) => ok({ coords: { latitude: 47.49, longitude: 11.1 } } as GeolocationPosition));
    const nav = {
      geolocation: { getCurrentPosition } as unknown as Geolocation,
      permissions: state === 'missing' ? undefined : { query: vi.fn(async () => ({ state }) as PermissionStatus) },
    };
    return { nav, getCurrentPosition };
  };

  it('never asks: without an existing permission it does not touch the location', async () => {
    for (const state of ['prompt', 'denied', 'missing'] as const) {
      const { nav, getCurrentPosition } = fakeNavigator(state);
      const onPlace = vi.fn();
      await lookUpPlaceIfAllowed(onPlace, nav);
      expect(getCurrentPosition).not.toHaveBeenCalled();
      expect(onPlace).not.toHaveBeenCalled();
    }
  });

  it('uses a location the browser already allows, coarse and cached', async () => {
    const { nav, getCurrentPosition } = fakeNavigator('granted');
    const onPlace = vi.fn();
    await lookUpPlaceIfAllowed(onPlace, nav);
    expect(onPlace).toHaveBeenCalledWith({ lat: 47.49, lon: 11.1 });
    expect(getCurrentPosition.mock.calls[0][2]).toMatchObject({ enableHighAccuracy: false, maximumAge: 3_600_000 });
  });
});
