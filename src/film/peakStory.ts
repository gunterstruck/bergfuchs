/**
 * „Berge erkennen“: the picture with names. From the start page into the desk demo on the Wank,
 * the ridge line and the names, turning, a tap on the Zugspitze with the terrain section, and how
 * the line snaps to the real skyline outside.
 */
import { DEMO_SPOTS } from '../app/demoSpots';
import { FilmFailure, labelNamed, labelsByCenter, visible, type Film } from './film';
import { PEAK_LINES } from './lines';
import type { FilmStory } from './story';

const SPOT = DEMO_SPOTS.find((spot) => spot.id === 'wank')!;
const SPOT_BUTTON = `[data-demo="${SPOT.id}"]`;

async function run(film: Film): Promise<void> {
  await film.say('hello', '#start');
  const picker = document.querySelector<HTMLDetailsElement>('.demo-picker');
  if (picker && !picker.open) await film.click('.demo-picker summary');
  await film.say('desk', SPOT_BUTTON);
  await film.click(SPOT_BUTTON);
  await film.until(() => labelsByCenter().length > 0, 40_000, 'Die Höhendaten für den Wank kommen gerade nicht an. Prüfe die Internetverbindung und starte den Film noch einmal.');
  await film.pause(1000);

  await film.say('ridge', () => labelNamed('Zugspitze') ?? labelsByCenter()[0] ?? null);
  await film.say('turn', null, {
    during: async () => {
      await film.turn(SPOT.heading - 28, 2600);
      await film.turn(SPOT.heading, 2600);
    },
  });
  await film.pause(500);

  const peak = labelNamed('Zugspitze', 'Alpspitze') ?? labelsByCenter()[0];
  if (!peak) throw new FilmFailure('Im Bild ist gerade kein Gipfel beschriftet.');
  await film.click(() => peak.isConnected ? peak.querySelector('strong') ?? peak : labelsByCenter()[0] ?? null);
  await film.until(() => visible(document.querySelector('#info-sheet')), 4000, 'Das Info-Blatt ist nicht aufgegangen.');
  await film.say('tap', '#info-facts', { bubbleAt: '#info-sheet', prefer: 'above' });
  await film.say('section', '#info-section', { bubbleAt: '#info-sheet', prefer: 'above' });
  await film.click('#info-close');
  await film.pause(400);

  await film.say('snap', '#mode-chip', { prefer: 'above' });
  await film.say('bye', null);
}

export const PEAK_STORY: FilmStory = {
  id: 'berge',
  title: 'Berge erkennen',
  summary: 'Welcher Berg ist das? Namen im Bild, Höhe, Entfernung und Geländeschnitt.',
  length: '1 min',
  lines: PEAK_LINES,
  endText: 'Jetzt du: draußen mit „Berge erkennen“ oder hier am Schreibtisch vom Wank aus.',
  run,
};
