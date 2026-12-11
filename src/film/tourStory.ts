/**
 * „BergFuchs in zwei Minuten“: the big round through the desk demo in Garmisch. Peaks in the
 * picture, turning, the info sheet with the terrain section, search, own targets, the target
 * arrow, the relief map and privacy.
 */
import { DEMO_SPOTS } from '../app/demoSpots';
import { FilmFailure, labelNamed, labelsByCenter, resolveAnchor, visible, type Film } from './film';
import { LINES } from './lines';
import type { FilmStory } from './story';

const SPOT = DEMO_SPOTS.find((spot) => spot.id === 'garmisch')!;
/** Bearing from Garmisch Ortsmitte to the Wank summit. */
const WANK_BEARING = 63;

async function run(film: Film): Promise<void> {
  await film.say('hello', '.hero h1');
  await film.say('start', '#start');
  const picker = document.querySelector<HTMLDetailsElement>('.demo-picker');
  if (picker && !picker.open) await film.click('.demo-picker summary');
  const spotButton = `[data-demo="${SPOT.id}"]`;
  await film.say('desk', spotButton);
  await film.click(spotButton);
  await film.until(() => labelsByCenter().length > 0, 40_000, 'Die Höhendaten für Garmisch kommen gerade nicht an. Prüfe die Internetverbindung und starte den Film noch einmal.');
  await film.pause(1200);

  await film.say('labels', () => labelsByCenter()[0] ?? null);
  await film.say('turn', null, {
    during: async () => {
      await film.turn(SPOT.heading + 30, 2600);
      await film.turn(SPOT.heading, 2600);
    },
  });
  await film.pause(600);

  const peak = labelNamed('Zugspitze', 'Alpspitze', 'Kramerspitz') ?? labelsByCenter()[0];
  if (!peak) throw new FilmFailure('Im Bild ist gerade kein Gipfel beschriftet.');
  await film.click(() => peak.isConnected ? peak.querySelector('strong') ?? peak : labelsByCenter()[0] ?? null);
  await film.until(() => visible(document.querySelector('#info-sheet')), 4000, 'Das Info-Blatt ist nicht aufgegangen.');
  // Bubbles above the sheet, over the picture: the sheet itself stays readable.
  await film.say('tap', '#info-facts', { bubbleAt: '#info-sheet', prefer: 'above' });
  await film.say('section', '#info-section', { bubbleAt: '#info-sheet', prefer: 'above' });
  await film.click('#info-close');

  await film.click('#search-open');
  (document.activeElement as HTMLElement | null)?.blur?.();
  await film.say('search', '#search-input');
  await film.type('#search-input', 'Wank');
  const wank = (): HTMLElement | null => [...document.querySelectorAll<HTMLElement>('#search-results button')]
    .find((button) => button.querySelector('strong')?.textContent?.startsWith('Wank')) ?? null;
  await film.until(() => visible(wank()), 6000, 'Die Suche hat den Wank nicht gefunden.');
  await film.say('dictate', wank);
  await film.say('own', '#own-add');
  await film.click(wank);
  await film.until(() => visible(document.querySelector('#target-bar')), 4000, 'Die Zielführung ist nicht angesprungen.');
  await film.pause(500);
  await film.say('arrow', () => resolveAnchor('#target-arrow') ?? resolveAnchor('#target-chip'));
  await film.turn(WANK_BEARING, 4200);
  await film.until(() => visible(labelNamed('Wank')), 6000, 'Der Wank erscheint nicht im Bild.');
  await film.pause(500);
  await film.say('found', () => labelNamed('Wank'));

  await film.click('#map-toggle');
  await film.until(() => visible(document.querySelector('#map-canvas')), 4000, 'Die Karte ist nicht aufgegangen.');
  await film.pause(1500);
  await film.say('map', null);
  await film.say('zoom', null, {
    during: async () => {
      film.moveCursor(window.innerWidth / 2, window.innerHeight * 0.55);
      await film.wheel(140, 7);
      await film.pause(700);
      await film.wheel(-140, 4);
    },
  });
  await film.pause(800);
  await film.click('#map-toggle');
  await film.pause(600);
  await film.click('#target-clear');
  await film.say('privacy', null);
  await film.say('bye', null);
}

export const TOUR_STORY: FilmStory = {
  id: 'tour',
  title: 'BergFuchs in zwei Minuten',
  summary: 'Gipfel im Bild, Suche, Zielpfeil und Reliefkarte: die große Runde.',
  length: '2 min',
  lines: LINES,
  run,
};
