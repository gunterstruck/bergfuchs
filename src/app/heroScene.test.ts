import { describe, expect, it, vi } from 'vitest';
import { sunTimes } from '../sky/sun';
import { HERO_SCENE_MARKUP, greeting, lookUpPlaceIfAllowed, moonInfo, nextFigure, sceneSeason, scenePhase, sunInfo } from './heroScene';
import { APP_MARKUP } from './markup';

/** Middle of Germany, what the scene uses while the location is unknown. */
const centre = { lat: 51.16, lon: 10.45 };
/** Garmisch-Partenkirchen, below the Zugspitze. */
const garmisch = { lat: 47.49, lon: 11.1 };

describe('start scene', () => {
  it('shows the peak name in the first frame and keeps the illustration decorative', () => {
    expect(APP_MARKUP).toContain('id="hero-scene"');
    expect(HERO_SCENE_MARKUP).toContain('aria-hidden="true"');
    expect(HERO_SCENE_MARKUP).toContain('▲ Zugspitze');
    expect(HERO_SCENE_MARKUP).toContain('2962 m');
    expect(HERO_SCENE_MARKUP).toContain('id="hero-info"');
  });

  it('offers the live summit view and the Baldeneysee flight as direct entries', () => {
    const entries = APP_MARKUP.slice(APP_MARKUP.indexOf('class="hero-entries"'), APP_MARKUP.indexOf('class="landing-tour"'));
    expect(entries).toContain('id="start" type="button"><strong>Berge erkennen</strong>');
    expect(entries).toContain('id="flight-baldeney" type="button"><strong>Tour in 3D erleben</strong>');
    expect(entries).toContain('/images/einstieg-baldeneysee.webp');
    expect(entries).toContain('/images/einstieg-kampmannbruecke.webp');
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

  it('greets by the local hour', () => {
    const at = (hour: number, minute = 0) => greeting(new Date(2026, 11, 5, hour, minute));
    expect(at(4, 59)).toBe('Hallo, Nachteule');
    expect(at(5)).toBe('Guten Morgen');
    expect(at(9, 59)).toBe('Guten Morgen');
    expect(at(10)).toBe('Guten Tag');
    expect(at(16, 59)).toBe('Guten Tag');
    expect(at(17)).toBe('Guten Abend');
    expect(at(21, 59)).toBe('Guten Abend');
    expect(at(22)).toBe('Hallo, Nachteule');
  });

  it('names the next sunrise or sunset at the place', () => {
    const clock = (date: Date | null) => date!.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    const today = sunTimes(new Date('2026-12-05T12:00:00Z'), garmisch.lat, garmisch.lon);
    const tomorrow = sunTimes(new Date('2026-12-06T12:00:00Z'), garmisch.lat, garmisch.lon);
    expect(sunInfo(new Date('2026-12-05T05:00:00Z'), garmisch.lat, garmisch.lon)).toBe(`Sonnenaufgang ${clock(today.sunrise)}`);
    expect(sunInfo(new Date('2026-12-05T11:00:00Z'), garmisch.lat, garmisch.lon)).toBe(`Sonnenuntergang ${clock(today.sunset)}`);
    expect(sunInfo(new Date('2026-12-05T20:00:00Z'), garmisch.lat, garmisch.lon)).toBe(`Sonnenaufgang morgen ${clock(tomorrow.sunrise)}`);
  });

  it('shows the moon phase with name and lit share', () => {
    expect(moonInfo(new Date('2025-03-14T06:59:00Z'))).toBe('🌕 Vollmond · 100 %');
    expect(moonInfo(new Date('2026-12-05T11:30:00Z'))).toMatch(/^🌘 Abnehmende Sichel · 1\d %$/);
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
