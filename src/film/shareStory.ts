/**
 * „Teilen per QR-Code“: the example tour from the start page onto another phone. The film opens
 * the QR code of the example (in a store in memory: the device's own tours stay hidden and
 * untouched), points at link, file and what stays private, shows the scanner tile without starting
 * the camera, and the question the other phone asks before it keeps the tour. Own targets travel
 * the same way (said, not shown: the search would show the viewer's own targets).
 */
import { FilmFailure, visible, type Film } from './film';
import { SHARE_LINES } from './lines';
import type { FilmStory } from './story';

const shown = (selector: string) => () => visible(document.querySelector(selector));
const transferOpen = () => document.querySelector<HTMLDialogElement>('#transfer')?.open ?? false;

async function run(film: Film): Promise<void> {
  const tours = film.host.tours;
  if (!tours) throw new FilmFailure('Touren gibt es in dieser Ansicht nicht.');
  film.atEnd(() => {
    const dialog = document.querySelector<HTMLDialogElement>('#transfer');
    if (dialog?.open) dialog.close();
  });

  await tours.loadExample();
  await film.until(shown('#landing-tour-share'), 8000, 'Die Beispieltour ist nicht angekommen.');
  await film.say('hello', '#landing-tour-share');
  await film.click('#landing-tour-share');
  await film.until(() => transferOpen() && Boolean(document.querySelector<HTMLCanvasElement>('#transfer-qr')?.dataset.version), 6000, 'Der QR-Code ist nicht erschienen.');
  await film.say('qr', '#transfer-qr-box');
  await film.say('link', '#transfer-link');
  await film.say('privacy', '#transfer-privacy', { prefer: 'above' });
  await film.click('#transfer-close');
  await film.until(() => !transferOpen(), 4000, 'Das Fenster zum Weitergeben schließt nicht.');

  await film.say('scan', '#landing-tour-scan');
  if (!tours.showReceived()) throw new FilmFailure('Die Beispieltour lässt sich nicht als Link zeigen.');
  await film.until(shown('#transfer-confirm'), 4000, 'Die Frage vor dem Übernehmen ist nicht erschienen.');
  await film.say('confirm', '#transfer-accept', { bubbleAt: '#transfer', prefer: 'above' });
  await film.click('#transfer-reject');
  await film.until(() => !transferOpen(), 4000, 'Das Fenster schließt nicht.');

  await film.say('targets', null);
  await film.say('bye', null);
}

export const SHARE_STORY: FilmStory = {
  id: 'teilen',
  title: 'Teilen per QR-Code',
  summary: 'Eine Tour als QR-Code, Link oder Datei aufs andere Handy, ohne Server dazwischen.',
  length: '50 s',
  lines: SHARE_LINES,
  tours: true,
  endText: 'Jetzt du: eine Tour laden und „Aufs Handy (QR)“ tippen.',
  run,
};
