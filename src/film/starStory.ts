/**
 * „Sterne in der Nacht“: in the desk demo Garmisch the ghost cursor switches on the time slider and
 * pushes it into the evening. The painted sky gets dark, stars and constellations come up, the
 * picture turns to a well-known constellation, the bar names the planets, the red night light
 * shows for a moment, then „Jetzt“.
 *
 * Like the sun film it follows the day it is watched: the evening is three hours after today's
 * sunset, and the constellation is one that stands above the ridge then.
 */
import { DEMO_SPOTS } from '../app/demoSpots';
import type { NightSky } from '../sky/nightSky';
import { minutesOfDay } from '../sky/skyBar';
import { FilmFailure, labelsByCenter, type Film } from './film';
import { STAR_LINES } from './lines';
import type { FilmStory } from './story';
import { sliderMinutes } from './sunStory';

const SPOT = DEMO_SPOTS.find((spot) => spot.id === 'garmisch')!;
const SLIDER = '#sky-time';

/** Constellations and figures people know, in the order the film prefers them. */
const FAMOUS = ['Orion', 'Großer Wagen', 'Kassiopeia', 'Sommerdreieck', 'Wintersechseck', 'Schwan', 'Leier', 'Löwe', 'Skorpion', 'Zwillinge', 'Stier'];

/** Slider times of the evening: dusk 20 minutes after sunset, night three hours after it. Exported for tests. */
export function eveningMoments(sunset: number): { dusk: number; night: number } {
  return { dusk: sliderMinutes(sunset + 20), night: sliderMinutes(Math.min(sunset + 180, 23 * 60 + 55)) };
}

export interface NightView {
  name: string;
  azimuth: number;
  elevation: number;
}

/**
 * Where the film looks at night: a well-known constellation or figure that stands clear of the
 * ridge and fits the picture once turned to it, else the brightest planet, else any constellation
 * that fits. `inPicture` says whether a direction fits; by default up to 32° high. Exported for tests.
 */
export function nightView(
  sky: Pick<NightSky, 'constellations' | 'asterisms' | 'planets'>,
  inPicture: (view: NightView) => boolean = (view) => view.elevation <= 32,
): NightView | null {
  const fits = (view: NightView & { hidden: boolean }): boolean => !view.hidden && view.elevation >= 6 && inPicture(view);
  const labels: NightView[] = [
    ...sky.asterisms.map((figure) => ({ name: figure.name, azimuth: figure.label.azimuth, elevation: figure.label.elevation, hidden: figure.label.hidden })),
    ...sky.constellations.map(({ name, azimuth, elevation, hidden }) => ({ name, azimuth, elevation, hidden })),
  ].filter(fits).map(({ name, azimuth, elevation }) => ({ name, azimuth, elevation }));
  for (const name of FAMOUS) {
    const hit = labels.find((label) => label.name === name);
    if (hit) return hit;
  }
  const planet = sky.planets
    .map(({ name, azimuth, elevation, hidden, magnitude }) => ({ name, azimuth, elevation, hidden, magnitude }))
    .filter(fits)
    .sort((a, b) => a.magnitude - b.magnitude)[0];
  if (planet) return { name: planet.name, azimuth: planet.azimuth, elevation: planet.elevation };
  return [...labels].sort((a, b) => Math.abs(a.elevation - 18) - Math.abs(b.elevation - 18))[0] ?? null;
}

/**
 * The brightest named star within `radius` degrees of the view that `inPicture` accepts: what the
 * cursor shows while the voice says that the bright stars carry names. Exported for tests.
 */
export function namedStarNear(
  sky: Pick<NightSky, 'catalog' | 'stars' | 'hidden'>,
  view: { azimuth: number; elevation: number },
  inPicture: (star: NightView) => boolean = () => true,
  radius = 25,
): NightView | null {
  const toRad = Math.PI / 180;
  const centre = [
    Math.cos(view.elevation * toRad) * Math.sin(view.azimuth * toRad),
    Math.cos(view.elevation * toRad) * Math.cos(view.azimuth * toRad),
    Math.sin(view.elevation * toRad),
  ];
  const near = Math.cos(radius * toRad);
  let best: NightView | null = null;
  let bestMag = Infinity;
  for (const [index, name] of sky.catalog.names) {
    if (sky.hidden[index] || sky.catalog.mag[index] >= bestMag) continue;
    const [x, y, z] = [sky.stars[index * 3], sky.stars[index * 3 + 1], sky.stars[index * 3 + 2]];
    if (x * centre[0] + y * centre[1] + z * centre[2] < near) continue;
    const star = { name, azimuth: ((Math.atan2(x, y) / toRad) + 360) % 360, elevation: Math.asin(Math.max(-1, Math.min(1, z))) / toRad };
    if (!inPicture(star)) continue;
    best = star;
    bestMag = sky.catalog.mag[index];
  }
  return best;
}

/** The moon or the brightest planet above the ridge: what one aligns with at night. */
function alignTarget(sky: NightSky): { azimuth: number; elevation: number } | null {
  if (!sky.moon.hidden && sky.moon.elevation > 2) return sky.moon;
  return sky.planets.filter((planet) => !planet.hidden && planet.elevation > 2).sort((a, b) => a.magnitude - b.magnitude)[0] ?? null;
}

async function run(film: Film): Promise<void> {
  const { sky, night } = film.host;
  if (!sky || !night) throw new FilmFailure('Sterne gibt es in dieser Ansicht nicht.');
  const before = { enabled: sky.enabled, open: sky.detailsOpen, mode: night.mode, light: night.nightLight };
  sky.setOpen(false, false);
  if (night.mode === 'off') night.setMode('dusk');
  film.atEnd((mode) => {
    sky.followNow();
    night.setNightLight(before.light);
    if (mode === 'home') {
      sky.setEnabled(before.enabled);
      sky.setOpen(before.open);
      night.setMode(before.mode);
    }
  });

  await film.say('hello', null, {
    during: async () => {
      const picker = document.querySelector<HTMLDetailsElement>('.demo-picker');
      if (picker && !picker.open) await film.click('.demo-picker summary');
      await film.click(`[data-demo="${SPOT.id}"]`);
    },
  });
  await film.until(() => labelsByCenter().length > 0, 40_000, 'Die Höhendaten für Garmisch kommen gerade nicht an. Prüfe die Internetverbindung und starte den Film noch einmal.');
  await film.pause(600);

  await film.say('on', '#sky-open');
  if (!sky.enabled) await film.click('#sky-open');
  await film.until(() => sky.snapshot() !== null, 6000, 'Der Zeitregler erscheint nicht.');
  const today = sky.snapshot()!;
  const sunset = today.sunEvents.set ?? today.sunEvents.disappear;
  const moments = eveningMoments(sunset ? minutesOfDay(sunset.time) : 17 * 60);

  const overBar = { bubbleAt: '#sky-bar', prefer: 'above' as const };
  await film.say('evening', SLIDER, {
    ...overBar,
    during: async () => {
      await film.slide(SLIDER, moments.dusk, 2600);
      await film.pause(900);
      await film.slide(SLIDER, moments.night, 2600);
    },
  });
  await film.until(() => night.snapshot() !== null, 8000, 'Die Sterne erscheinen nicht.');
  // The demo's pitch follows the ridge, so whether a figure fits depends on where the picture looks.
  const stars = night.snapshot()!;
  const view = nightView(stars, (candidate) => {
    const at = night.pointFacing(candidate.azimuth, candidate.elevation);
    return at !== null && at.y > window.innerHeight * 0.22 && at.y < window.innerHeight * 0.7;
  });
  if (view) await film.turn(view.azimuth, 2800);
  await film.pause(400);
  // A named star of the figure, else the figure itself.
  const inPicture = (star: NightView): boolean => {
    const at = night.point(star.azimuth, star.elevation);
    return at !== null && at.y > window.innerHeight * 0.18 && at.y < window.innerHeight * 0.75;
  };
  const named = view ? namedStarNear(night.snapshot() ?? stars, view, inPicture) ?? view : null;
  await film.say('names', () => named ? film.spotAt(night.point(named.azimuth, named.elevation)) : null);

  await film.click('#sky-more');
  await film.pause(300);
  await film.say('planets', '#sky-stars', overBar);
  await film.say('light', '#debug-toggle', {
    during: async () => {
      await film.pause(900);
      night.setNightLight(true);
      await film.pause(2600);
      night.setNightLight(before.light);
    },
  });
  await film.say('align', () => {
    const sight = night.snapshot();
    const target = sight ? alignTarget(sight) : null;
    return target ? film.spotAt(night.point(target.azimuth, target.elevation)) : null;
  });
  await film.say('bye', '#sky-now', {
    ...overBar,
    during: async () => {
      await film.pause(1200);
      await film.click('#sky-now');
    },
  });
}

export const STAR_STORY: FilmStory = {
  id: 'sterne',
  title: 'Sterne in der Nacht',
  summary: 'Welcher Stern ist das? Abendhimmel mit Sternbildern, Planeten und Nachtlicht.',
  length: '55 s',
  lines: STAR_LINES,
  sky: true,
  stars: true,
  endText: 'Jetzt du: ☀ einschalten und den Regler in den Abend schieben, hier oder draußen.',
  run,
};
