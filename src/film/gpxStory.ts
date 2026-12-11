/**
 * „Tour laden und ansehen“: a GPX tour from the start page to the camera picture. The film loads
 * the example tour Partnachklamm (into a store in memory: the device's own tours stay hidden and
 * untouched), shows the card, the view with map, height profile and panorama, then stands on
 * the tour in the desk demo Garmisch, where it lies in the camera picture, and opens the tour
 * sheet with saving for use without network.
 */
import { DEMO_SPOTS } from '../app/demoSpots';
import { FilmFailure, labelsByCenter, visible, type Film } from './film';
import { GPX_LINES } from './lines';
import type { FilmStory } from './story';

const SPOT = DEMO_SPOTS.find((spot) => spot.id === 'garmisch')!;
/**
 * Where the film stands for the camera picture: at the top of the example tour above the gorge,
 * looking north, the way back lies on the slope opposite, partly hidden by the terrain in front.
 */
const CAMERA_ALONG = 3250;
const CAMERA_HEADING = 340;
const NO_DATA = 'Die Höhendaten für Garmisch kommen gerade nicht an. Prüfe die Internetverbindung und starte den Film noch einmal.';

const shown = (selector: string) => () => visible(document.querySelector(selector));
/** The horizon for the current standpoint is drawn (the status no longer says „Berechne Horizont“). */
const horizonReady = () => labelsByCenter().length > 0 && !document.querySelector('#status')?.textContent?.startsWith('Berechne');

async function run(film: Film): Promise<void> {
  const tours = film.host.tours;
  if (!tours) throw new FilmFailure('Touren gibt es in dieser Ansicht nicht.');
  film.atEnd(() => {
    tours.place(null);
    // The view of the example tour closes with the film: the example is gone from then on.
    if (shown('#desk')()) document.querySelector<HTMLElement>('#desk-close')?.click();
  });

  await film.say('hello', '#landing-tour-load');
  await tours.loadExample();
  await film.until(shown('#landing-tour-actions'), 8000, 'Die Beispieltour ist nicht angekommen.');
  await film.say('example', '#landing-tour-name');
  await film.say('card', '#landing-tour-facts');

  await film.click('#landing-tour-view');
  await film.until(shown('#desk'), 6000, 'Die Ansicht der Tour ist nicht aufgegangen.');
  await film.until(() => !document.querySelector('#desk-profile-box')?.classList.contains('empty'), 20_000, 'Das Höhenprofil kommt nicht.');
  await film.pause(1200);
  await film.say('desk', '#desk-profile-box');
  // Above the gorge at km 3.7: the Wetterstein range with names in the panorama.
  await film.clickAt('#desk-profile-box', 0.62, 0.55, { fromFx: 0.25, ms: 2200 });
  await film.pause(600);
  await film.until(() => !document.querySelector('#desk-pano-status')?.textContent?.trim(), 20_000, 'Das Panorama kommt nicht.');
  await film.say('pano', '#desk-pano', { prefer: 'above' });
  await film.pause(800);
  await film.click('#desk-close');
  await film.until(() => !shown('#desk')(), 4000, 'Die Ansicht der Tour schließt nicht.');

  const geometry = tours.geometry();
  if (!geometry) throw new FilmFailure('Die Beispieltour fehlt.');
  const stand = geometry.at(Math.min(CAMERA_ALONG, geometry.length));
  const picker = document.querySelector<HTMLDetailsElement>('.demo-picker');
  if (picker && !picker.open) await film.click('.demo-picker summary');
  await film.click(`[data-demo="${SPOT.id}"]`);
  await film.until(() => labelsByCenter().length > 0, 40_000, NO_DATA);
  tours.place({ lat: stand.lat, lon: stand.lon });
  await film.pause(600);
  await film.turn(CAMERA_HEADING, 2400);
  // The horizon is computed afresh for the new standpoint.
  await film.pause(400);
  await film.until(horizonReady, 40_000, NO_DATA);
  await film.pause(1200);
  await film.say('camera', null);

  await film.say('sheet', '#tour-chip');
  await film.click('#tour-chip');
  await film.until(shown('#tour-sheet'), 4000, 'Das Tourblatt ist nicht aufgegangen.');
  await film.say('offline', '#tour-offline', { bubbleAt: '#tour-sheet', prefer: 'above' });
  await film.click('#tour-close');
  await film.say('bye', null);
}

export const GPX_STORY: FilmStory = {
  id: 'gpx',
  title: 'Tour laden und ansehen',
  summary: 'GPX-Datei laden, Profil und Panorama ansehen, die Tour im Kamerabild finden.',
  length: '1 min',
  lines: GPX_LINES,
  tours: true,
  endText: 'Jetzt du: „GPX-Datei laden“ auf der Startseite. Die Datei bleibt auf deinem Gerät.',
  run,
};
