/**
 * „Damals und heute“: the aerial images of 1952 and 2024 at the Baldeneysee. The ghost cursor
 * opens the comparison, drags the divider both ways, zooms in, moves the picture and closes it.
 * The comparison is a full-screen window; the film's layer goes along into it (see Film.syncLayer).
 */
import { type Film } from './film';
import { THEN_NOW_LINES } from './lines';
import type { FilmStory } from './story';

const BUTTON = '#then-now-baldeney';
const SLIDER = '#then-now-share';

function imagesShown(): boolean {
  const status = document.querySelector<HTMLElement>('.then-now-status');
  const images = [...document.querySelectorAll<HTMLImageElement>('.then-now-old, .then-now-new')];
  return Boolean(status?.hidden) && images.length === 2 && images.every((image) => image.complete && image.naturalWidth > 0);
}

function closeComparison(): void {
  const dialog = document.querySelector<HTMLDialogElement>('dialog.then-now');
  if (dialog?.open) dialog.close();
}

async function run(film: Film): Promise<void> {
  film.atEnd((mode) => {
    if (mode === 'home') closeComparison();
  });
  const picker = document.querySelector<HTMLDetailsElement>('.demo-picker');
  if (picker && !picker.open) await film.click('.demo-picker summary');
  await film.say('hello', BUTTON);
  await film.click(BUTTON);
  await film.until(imagesShown, 30_000, 'Die Luftbilder kommen gerade nicht an. Prüfe die Internetverbindung und starte den Film noch einmal.');
  await film.pause(900);

  await film.say('slider', SLIDER, {
    prefer: 'above',
    during: async () => {
      await film.slide(SLIDER, 88, 1800);
      await film.pause(400);
      await film.slide(SLIDER, 12, 2800);
      await film.pause(400);
      await film.slide(SLIDER, 50, 1400);
    },
  });
  await film.say('tour', null);
  await film.say('zoom', '.then-now-zoom-in', {
    during: async () => {
      await film.click('.then-now-zoom-in');
      await film.pause(500);
      await film.pan('.then-now-scroll', 140, 90, 1800);
    },
  });
  await film.say('source', '#then-now-credit', { prefer: 'above' });
  await film.click('.then-now-close');
  await film.pause(500);
  await film.say('bye', null);
}

export const THEN_NOW_STORY: FilmStory = {
  id: 'damals',
  title: 'Damals und heute',
  summary: 'Luftbilder von 1952 und 2024 am Baldeneysee, mit Regler und Beispieltour.',
  length: '45 s',
  lines: THEN_NOW_LINES,
  endText: 'Jetzt du: „Baldeneysee damals und heute“ unter „Weitere Beispiele ohne Standort“.',
  run,
};
