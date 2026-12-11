/**
 * „Tourflug und Erinnerungsfilm“: the example tour Partnachklamm (in a store in memory, the
 * device's own tours stay hidden and untouched) as a flight over the 3D landscape. The film turns
 * the view while the drone flies, opens the photos and the video sheet without picking photos or
 * making a video, and shows where a flight is kept as a memory, without saving one. The flight
 * stays quiet: the film's own music and voice play.
 */
import { FilmFailure, visible, type Film } from './film';
import { FLIGHT_LINES } from './lines';
import type { FilmStory } from './story';

const NO_FLIGHT = 'Der Tourflug ist nicht geladen. Ohne Netz geht er erst, wenn er einmal geöffnet war.';

const shown = (selector: string) => () => visible(document.querySelector(selector));
const flight = () => document.querySelector<HTMLElement>('.flight');
const ready = () => Boolean(document.querySelector('.flight-play:not([disabled])'));
const flying = () => Boolean(document.querySelector('.flight.is-flying'));

async function run(film: Film): Promise<void> {
  const tours = film.host.tours;
  if (!tours) throw new FilmFailure('Touren gibt es in dieser Ansicht nicht.');
  film.atEnd(() => {
    // The flight of the example tour closes with the film: the example is gone from then on.
    document.querySelector<HTMLElement>('.fv-close')?.click();
    if (flight()) document.querySelector<HTMLElement>('.flight-back')?.click();
  });

  await tours.loadExample();
  await film.until(shown('#landing-tour-actions'), 8000, 'Die Beispieltour ist nicht angekommen.');
  await film.say('hello', '#landing-tour-flight');
  await film.click('#landing-tour-flight');
  await film.until(() => flight() !== null, 8000, NO_FLIGHT);
  await film.until(ready, 60_000, NO_FLIGHT);
  await film.say('example', '.flight-title h1');
  // After the arrival over the whole tour the drone sets off by itself.
  await film.until(flying, 20_000, 'Der Flug startet nicht.');
  await film.say('land', null);
  await film.say('turn', '.flight-canvas', { during: () => film.drag('.flight-canvas', -240, 30, 2600, { fx: 0.62, fy: 0.45 }) });

  await film.click('.flight-photos-open');
  await film.until(shown('.flight-photos'), 4000, 'Die Fotos gehen nicht auf.');
  await film.say('photos', '.flight-photos .fp-auto', { bubbleAt: '.flight-photos', prefer: 'above' });
  await film.click('.flight-photos .fp-x');

  // Only where the browser has an H.264 encoder for video (else there is no Film button).
  if (shown('.flight-video-open')()) {
    await film.click('.flight-video-open');
    await film.until(shown('.fv-kind'), 4000, 'Das Videoblatt geht nicht auf.');
    await film.say('video', '.fv-kind');
    await film.say('private', '.fv-private', { prefer: 'above' });
    await film.click('.fv-setup .fv-close');
  }

  await film.click('.flight-more summary');
  await film.until(shown('.flight-memory'), 3000, 'Das Menü „Mehr“ geht nicht auf.');
  await film.say('memory', '.flight-memory');
  await film.click('.flight-more summary');
  await film.click('.flight-back');
  await film.until(() => flight() === null, 6000, 'Der Tourflug schließt nicht.');
  await film.say('bye', '#memories-open');
}

export const FLIGHT_STORY: FilmStory = {
  id: 'tourflug',
  title: 'Tourflug und Erinnerungsfilm',
  summary: 'Die Tour als Flug in 3D, mit Fotos, als Video und als Erinnerung.',
  length: '75 s',
  lines: FLIGHT_LINES,
  tours: true,
  endText: 'Jetzt du: eine Tour laden und „Eigene Tour in 3D fliegen“ tippen.',
  run,
};
