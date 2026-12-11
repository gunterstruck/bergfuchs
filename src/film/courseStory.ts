/**
 * „Auf Kurs bleiben“: walking the example tour Partnachklamm in the desk demo Garmisch. The film
 * stands at the start, switches to the map, walks along (the arrow and the hint before a bend in
 * the tour bar), steps 65 m aside until BergFuchs warns, walks back, and shows the voice and
 * vibration switches and the hand-over to a navigation app (the dialog only, no app is opened).
 *
 * The walk is the demo's standpoint moving in small steps; the device's tours stay hidden and
 * untouched (the film borrows an empty store for the example).
 */
import { DEMO_SPOTS } from '../app/demoSpots';
import { initialBearing } from '../geo/bearing';
import { destination } from '../terrain/geodesy';
import type { TourGeometry } from '../tour/tour';
import { FilmFailure, labelsByCenter, visible, type Film, type FilmTourHost } from './film';
import { COURSE_LINES } from './lines';
import type { FilmStory } from './story';

const SPOT = DEMO_SPOTS.find((spot) => spot.id === 'garmisch')!;
const NO_DATA = 'Die Höhendaten für Garmisch kommen gerade nicht an. Prüfe die Internetverbindung und starte den Film noch einmal.';
/** One step of the walk (m) and how often (ms): brisk, so the film shows a few bends in seconds. */
const STEP = 2.5;
const STEP_MS = 200;
/** How far the film steps aside (m): beyond the 40 m at which BergFuchs warns. */
const ASIDE = 65;
/** Where the walk steps aside (m from the start): a straight stretch after the first bends. */
const ASIDE_AT = 330;

const shown = (selector: string) => () => visible(document.querySelector(selector));
const warned = () => document.querySelector('#tour-chip')?.classList.contains('warn') ?? false;

/** Walks along the tour from `from` to `to` (m), the view turning with the way. */
async function walk(film: Film, tours: FilmTourHost, tour: TourGeometry, from: number, to: number, step = STEP): Promise<void> {
  const steps = Math.max(1, Math.round(Math.abs(to - from) / step));
  for (let i = 1; i <= steps; i++) {
    const along = from + ((to - from) * i) / steps;
    const here = tour.at(along);
    tours.place({ lat: here.lat, lon: here.lon });
    if (i % 8 === 0) void film.turn(wayAt(tour, along), STEP_MS * 6);
    await film.pause(STEP_MS);
  }
}

/** The direction of the tour at `along` (degrees from north), over the next 40 m. */
function wayAt(tour: TourGeometry, along: number): number {
  return initialBearing(tour.at(along), tour.at(Math.min(tour.length, along + 40)));
}

/** Moves the standpoint in a straight line between two points, in walking steps. */
async function stroll(film: Film, tours: FilmTourHost, from: { lat: number; lon: number }, to: { lat: number; lon: number }, metres: number): Promise<void> {
  const steps = Math.max(1, Math.round(metres / STEP));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    tours.place({ lat: from.lat + (to.lat - from.lat) * t, lon: from.lon + (to.lon - from.lon) * t });
    await film.pause(STEP_MS);
  }
}

async function run(film: Film): Promise<void> {
  const tours = film.host.tours;
  if (!tours) throw new FilmFailure('Touren gibt es in dieser Ansicht nicht.');
  film.atEnd(() => tours.place(null));

  await tours.loadExample();
  await film.say('hello', '#landing-tour-name');
  const picker = document.querySelector<HTMLDetailsElement>('.demo-picker');
  if (picker && !picker.open) await film.click('.demo-picker summary');
  await film.click(`[data-demo="${SPOT.id}"]`);
  await film.until(() => labelsByCenter().length > 0, 40_000, NO_DATA);
  const tour = tours.geometry();
  if (!tour) throw new FilmFailure('Die Beispieltour fehlt.');
  const start = tour.at(0);
  tours.place({ lat: start.lat, lon: start.lon });
  await film.turn(wayAt(tour, 0), 1600);

  await film.click('#map-toggle');
  await film.until(shown('#map-canvas'), 4000, 'Die Karte ist nicht aufgegangen.');
  await film.say('map', null, {
    during: async () => {
      film.moveCursor(window.innerWidth / 2, window.innerHeight * 0.6);
      await film.wheel(-140, 8);
    },
  });

  // Along the first bends: the arrow leads, the bar says the next one in time.
  await film.say('walk', '#tour-chip', { during: () => walk(film, tours, tour, 0, 60) });
  await film.say('turn', '#tour-chip', { during: () => walk(film, tours, tour, 60, 150) });
  await walk(film, tours, tour, 150, ASIDE_AT, 2 * STEP);

  // A step aside, until BergFuchs warns and the arrow points back.
  const onLine = tour.at(ASIDE_AT);
  const aside = destination(onLine.lat, onLine.lon, wayAt(tour, ASIDE_AT) + 90, ASIDE);
  await film.say('off', '#tour-chip', {
    during: async () => {
      await stroll(film, tours, onLine, aside, ASIDE);
      await film.until(warned, 9000, 'Der Hinweis neben der Tour kommt nicht.');
      await film.pause(1500);
    },
  });
  await stroll(film, tours, aside, onLine, ASIDE);
  await film.until(() => !warned(), 9000, 'BergFuchs merkt die Rückkehr zur Tour nicht.');
  await walk(film, tours, tour, ASIDE_AT, ASIDE_AT + 40);

  await film.click('#tour-chip');
  await film.until(shown('#tour-sheet'), 4000, 'Das Tourblatt ist nicht aufgegangen.');
  await film.say('voice', '#course-voice', { bubbleAt: '#tour-sheet', prefer: 'above' });
  await film.click('#tour-navi');
  await film.until(shown('.navi-box'), 4000, 'Die Auswahl der Navi-Apps ist nicht aufgegangen.');
  await film.say('navi', '#navi-links');
  await film.click('.navi-close');
  await film.until(() => !shown('.navi-box')(), 4000, 'Die Auswahl der Navi-Apps schließt nicht.');
  await film.click('#tour-close');
  await film.say('bye', null);
}

export const COURSE_STORY: FilmStory = {
  id: 'kurs',
  title: 'Auf Kurs bleiben',
  summary: 'Pfeil und Kurvenhinweis auf der Tour, Warnung daneben, Ansagen und Navi-App zum Start.',
  length: '1 min',
  lines: COURSE_LINES,
  tours: true,
  endText: 'Jetzt du: eine Tour laden und draußen „Berge erkennen“ öffnen. Die Leiste oben führt dich.',
  run,
};
