import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BALDENEY_DEMO } from '../flight/baldeneyDemo';
import { parseGpx } from '../tour/gpx';
import { TourGeometry } from '../tour/tour';
import { FILM_CHOICE_MARKUP } from './chooser';
import { FLIGHT_PROMO_AT, FLIGHT_PROMO_SCENES, FLIGHT_PROMO_STORY } from './flightPromoStory';
import { LANDSCAPE_PROMO_SCENES, LANDSCAPE_PROMO_STORY } from './mugLandscapePromoStory';
import { MUG_PROMO_SCENES, MUG_PROMO_STORY } from './mugPromoStory';
import { PROMO_SCENES, PROMO_STORY } from './promoStory';
import { FILM_STORIES, HIDDEN_STORIES, storyById } from './stories';
import { eveningMoments, namedStarNear, nightView } from './starStory';
import { sliderMinutes, sunMoments } from './sunStory';

const source = (file: string): string => readFileSync(new URL(file, import.meta.url), 'utf8');
const sources: Record<string, string> = {
  tour: source('./tourStory.ts'),
  berge: source('./peakStory.ts'),
  sonne: source('./sunStory.ts'),
  sterne: source('./starStory.ts'),
  damals: source('./thenNowStory.ts'),
  gpx: source('./gpxStory.ts'),
  kurs: source('./courseStory.ts'),
  teilen: source('./shareStory.ts'),
  tourflug: source('./flightStory.ts'),
  werbung: source('./promoStory.ts'),
  'werbung-tasse': source('./mugPromoStory.ts'),
  'werbung-tourflug': source('./flightPromoStory.ts'),
  'werbung-tasse-landschaft': source('./mugLandscapePromoStory.ts'),
};

describe('film list', () => {
  it('has unique ids and something to show in the list', () => {
    const ids = FILM_STORIES.map((story) => story.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const story of FILM_STORIES) {
      expect(story.title.length).toBeGreaterThan(3);
      expect(story.summary.length).toBeLessThanOrEqual(90);
      expect(story.length).toMatch(/^\d+ (s|min)$/);
      expect(storyById(story.id)).toBe(story);
    }
    expect(storyById('gibt-es-nicht')).toBeUndefined();
  });

  it('shows tours only in films that borrow the tour store for their example', () => {
    for (const story of [...FILM_STORIES, ...HIDDEN_STORIES]) {
      const usesTours = /host\.tours|tours\.loadExample/.test(sources[story.id]);
      expect(Boolean(story.tours), `${story.id}: tours und Beispieltour passen nicht zusammen`).toBe(usesTours);
    }
  });

  it('speaks every sentence of a film, and only its own', () => {
    for (const story of FILM_STORIES) {
      const source = sources[story.id];
      expect(source, `Quelltext für ${story.id} fehlt im Test`).toBeTruthy();
      const spoken = [...source.matchAll(/film\.say\('(\w+)'/g)].map((match) => match[1]);
      expect(new Set(spoken).size, `${story.id}: ein Satz kommt zweimal`).toBe(spoken.length);
      expect([...spoken].sort()).toEqual(Object.keys(story.lines).sort());
    }
  });
});

describe('promo film', () => {
  it('is not in the list, but the recording tool finds its hidden button', () => {
    expect(FILM_STORIES).not.toContain(PROMO_STORY);
    expect(storyById('werbung')).toBe(PROMO_STORY);
    const ids = [...FILM_STORIES, ...HIDDEN_STORIES].map((story) => story.id);
    expect(new Set(ids).size).toBe(ids.length);
    const list = FILM_CHOICE_MARKUP.slice(FILM_CHOICE_MARKUP.indexOf('film-choice-list'), FILM_CHOICE_MARKUP.indexOf('</ul>'));
    expect(list).not.toContain('data-film="werbung"');
    expect(FILM_CHOICE_MARKUP).toMatch(/<div hidden><button type="button" tabindex="-1" data-film="werbung">/);
  });

  it('speaks nothing and marks each scene once, in order, with an end mark after each', () => {
    const code = sources.werbung;
    expect(Object.keys(PROMO_STORY.lines)).toEqual([]);
    expect(code).not.toMatch(/film\.say\(/);
    const scenes = [...code.matchAll(/scene\(film, '(\w+)'/g)].map((match) => match[1]);
    expect(scenes).toEqual([...PROMO_SCENES]);
    // The end mark comes from the helper, right after the scene's body.
    expect(code).toMatch(/film\.mark\(name\);\s*await body\(\);\s*film\.mark\(''\);/);
  });
});

describe('promo film of the Tassen-Studio', () => {
  it('is hidden like the first promo film and has a button for the recording tool', () => {
    expect(FILM_STORIES).not.toContain(MUG_PROMO_STORY);
    expect(storyById('werbung-tasse')).toBe(MUG_PROMO_STORY);
    const list = FILM_CHOICE_MARKUP.slice(FILM_CHOICE_MARKUP.indexOf('film-choice-list'), FILM_CHOICE_MARKUP.indexOf('</ul>'));
    expect(list).not.toContain('data-film="werbung-tasse"');
    expect(FILM_CHOICE_MARKUP).toContain('<button type="button" tabindex="-1" data-film="werbung-tasse">');
  });

  it('speaks nothing, marks its four scenes in order and never opens the shop', () => {
    const code = sources['werbung-tasse'];
    expect(Object.keys(MUG_PROMO_STORY.lines)).toEqual([]);
    expect(code).not.toMatch(/film\.say\(/);
    const scenes = [...code.matchAll(/scene\(film, '(\w+)'/g)].map((match) => match[1]);
    expect(scenes).toEqual([...MUG_PROMO_SCENES]);
    expect(code).toMatch(/film\.mark\(name\);\s*await body\(\);\s*film\.mark\(''\);/);
    // The cursor only points at the shop link: a click would open the shop in a new window.
    expect(code).toContain("film.point('.mug-shop')");
    expect(code).not.toMatch(/film\.click\('\.mug-shop'\)/);
  });
});

describe('promo film of the landscape on the mug', () => {
  it('is hidden like the other promo films and has a button for the recording tool', () => {
    expect(FILM_STORIES).not.toContain(LANDSCAPE_PROMO_STORY);
    expect(storyById('werbung-tasse-landschaft')).toBe(LANDSCAPE_PROMO_STORY);
    const list = FILM_CHOICE_MARKUP.slice(FILM_CHOICE_MARKUP.indexOf('film-choice-list'), FILM_CHOICE_MARKUP.indexOf('</ul>'));
    expect(list).not.toContain('data-film="werbung-tasse-landschaft"');
    expect(FILM_CHOICE_MARKUP).toContain('<button type="button" tabindex="-1" data-film="werbung-tasse-landschaft">');
  });

  it('speaks nothing, marks its four scenes in order and shows each light of the landscape', () => {
    const code = sources['werbung-tasse-landschaft'];
    expect(Object.keys(LANDSCAPE_PROMO_STORY.lines)).toEqual([]);
    expect(code).not.toMatch(/film\.say\(/);
    const scenes = [...code.matchAll(/scene\(film, '(\w+)'/g)].map((match) => match[1]);
    expect(scenes).toEqual([...LANDSCAPE_PROMO_SCENES]);
    expect(code).toMatch(/film\.mark\(name\);\s*await body\(\);\s*film\.mark\(''\);/);
    const grounds = [...code.matchAll(/chooseGround\(film, '(\w+)'\)/g)].map((match) => match[1]);
    expect(grounds).toEqual(['day', 'golden', 'moon']);
    // The example tour only: the landscape of the Partnachklamm comes from the own server.
    expect(code).toContain('tours.loadExample()');
    expect(code).not.toContain('.mug-shop');
  });
});

describe('promo film of the tour flight', () => {
  it('is hidden like the other promo films and has a button for the recording tool', () => {
    expect(FILM_STORIES).not.toContain(FLIGHT_PROMO_STORY);
    expect(storyById('werbung-tourflug')).toBe(FLIGHT_PROMO_STORY);
    const list = FILM_CHOICE_MARKUP.slice(FILM_CHOICE_MARKUP.indexOf('film-choice-list'), FILM_CHOICE_MARKUP.indexOf('</ul>'));
    expect(list).not.toContain('data-film="werbung-tourflug"');
    expect(FILM_CHOICE_MARKUP).toContain('<button type="button" tabindex="-1" data-film="werbung-tourflug">');
  });

  it('speaks nothing, marks its four scenes in order and makes no video', () => {
    const code = sources['werbung-tourflug'];
    expect(Object.keys(FLIGHT_PROMO_STORY.lines)).toEqual([]);
    expect(code).not.toMatch(/film\.say\(/);
    const scenes = [...code.matchAll(/scene\(film, '(\w+)'/g)].map((match) => match[1]);
    expect(scenes).toEqual([...FLIGHT_PROMO_SCENES]);
    expect(code).toMatch(/film\.mark\(name\);\s*await body\(\);\s*film\.mark\(''\);/);
    // The cursor stops on „Video erzeugen“: a click would start a video of a minute or more.
    expect(code).toContain("film.point('.fv-make')");
    expect(code).not.toMatch(/film\.click\('\.fv-make'\)/);
  });

  it('marks the photo and the evening sun a little before the demo tour reaches them', () => {
    const gpx = parseGpx(readFileSync(new URL('../../public/data/demo/baldeneysee/abendrunde.gpx', import.meta.url), 'utf8'));
    const tour = new TourGeometry(gpx.points.map(({ lat, lon }) => ({ lat, lon, ele: null })));
    const share = (lat: number, lon: number) => (1000 * tour.locate(lat, lon)!.along) / tour.length;
    const bridge = BALDENEY_DEMO.photos.find((photo) => photo.title === 'Kampmannbrücke')!.position;
    const photo = share(bridge.lat, bridge.lon);
    expect(FLIGHT_PROMO_AT.photo).toBeLessThan(photo - 20);
    expect(FLIGHT_PROMO_AT.photo).toBeGreaterThan(photo - 80);
    // The camera starts turning to the sun 850 m before the place of the sunset.
    const turn = share(BALDENEY_DEMO.sunset.position.lat, BALDENEY_DEMO.sunset.position.lon) - (1000 * 850) / tour.length;
    expect(FLIGHT_PROMO_AT.evening).toBeLessThan(turn);
    expect(FLIGHT_PROMO_AT.evening).toBeGreaterThan(turn - 50);
  });
});

describe('sun film', () => {
  it('keeps slider values on the 5-minute steps of the slider', () => {
    expect(sliderMinutes(14 * 60 + 51)).toBe(14 * 60 + 50);
    expect(sliderMinutes(14 * 60 + 53)).toBe(14 * 60 + 55);
    expect(sliderMinutes(-40)).toBe(0);
    expect(sliderMinutes(24 * 60 + 30)).toBe(1435);
  });

  it('starts 90 minutes early, stops just before the sun is gone and comes back for the times', () => {
    expect(sunMoments(14 * 60 + 51)).toEqual({ from: 13 * 60 + 20, before: 14 * 60 + 45, after: 15 * 60, times: 14 * 60 + 20 });
    const moments = sunMoments(20 * 60);
    expect(moments.from).toBeLessThan(moments.times);
    expect(moments.times).toBeLessThan(moments.before);
    expect(moments.before).toBeLessThan(moments.after);
  });
});

describe('star film', () => {
  it('goes to dusk after sunset and to night three hours later, not past midnight', () => {
    expect(eveningMoments(16 * 60 + 24)).toEqual({ dusk: 16 * 60 + 45, night: 19 * 60 + 25 });
    expect(eveningMoments(21 * 60 + 15)).toEqual({ dusk: 21 * 60 + 35, night: 23 * 60 + 55 });
  });

  const point = (azimuth: number, elevation: number, hidden = false) => ({ azimuth, elevation, hidden, v: [0, 0, 0] as [number, number, number] });
  const constellation = (name: string, azimuth: number, elevation: number, hidden = false) => ({ name, ...point(azimuth, elevation, hidden) });

  it('looks at a well-known figure that stands clear of the ridge and fits the picture', () => {
    const sky = {
      asterisms: [{ name: 'Großer Wagen', lines: false, chains: [], label: point(20, 25) }],
      constellations: [constellation('Orion', 100, 18), constellation('Leier', 300, 20)],
      planets: [],
    };
    expect(nightView(sky)).toEqual({ name: 'Orion', azimuth: 100, elevation: 18 });
    // Orion behind the ridge or too high: the Wagen.
    expect(nightView({ ...sky, constellations: [constellation('Orion', 100, 18, true)] })?.name).toBe('Großer Wagen');
    expect(nightView({ ...sky, constellations: [constellation('Orion', 100, 60)] })?.name).toBe('Großer Wagen');
    // The picture decides: where the ridge stands high, Orion does not fit at its azimuth.
    expect(nightView(sky, (view) => view.azimuth !== 100)?.name).toBe('Großer Wagen');
  });

  it('points at the brightest named star near the figure that is in the picture', () => {
    const toRad = Math.PI / 180;
    const vector = (azimuth: number, elevation: number) => [Math.cos(elevation * toRad) * Math.sin(azimuth * toRad), Math.cos(elevation * toRad) * Math.cos(azimuth * toRad), Math.sin(elevation * toRad)];
    // Beteigeuze and Rigel near the view, Sirius far off, an unnamed bright star, Rigel behind the ridge in the second case.
    const at = [vector(95, 22), vector(100, 12), vector(160, 15), vector(96, 18)];
    const sky = {
      catalog: { mag: new Float32Array([0.45, 0.15, -1.46, -0.5]), names: new Map([[0, 'Beteigeuze'], [1, 'Rigel'], [2, 'Sirius']]) } as never,
      stars: new Float32Array(at.flat()),
      hidden: new Uint8Array([0, 0, 0, 0]),
    };
    const view = { azimuth: 92, elevation: 18 };
    const rigel = namedStarNear(sky, view);
    expect(rigel?.name).toBe('Rigel');
    expect(rigel?.azimuth).toBeCloseTo(100, 4);
    expect(rigel?.elevation).toBeCloseTo(12, 4);
    expect(namedStarNear({ ...sky, hidden: new Uint8Array([0, 1, 0, 0]) }, view)?.name).toBe('Beteigeuze');
    expect(namedStarNear(sky, view, (star) => star.elevation > 15)?.name).toBe('Beteigeuze');
    expect(namedStarNear(sky, { azimuth: 300, elevation: 20 })).toBeNull();
  });

  it('falls back to the brightest planet, then to any constellation', () => {
    const planet = (name: string, magnitude: number, elevation: number) => ({ id: name, name, magnitude, ...point(150, elevation) });
    const none = { asterisms: [], constellations: [constellation('Pegasus', 250, 22)], planets: [planet('Saturn', 0.9, 20), planet('Jupiter', -2.4, 25)] };
    expect(nightView(none as never)?.name).toBe('Jupiter');
    expect(nightView({ asterisms: [], constellations: [constellation('Pegasus', 250, 22)], planets: [] })?.name).toBe('Pegasus');
    expect(nightView({ asterisms: [], constellations: [], planets: [] })).toBeNull();
  });
});
