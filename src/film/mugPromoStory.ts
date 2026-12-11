/**
 * The promo film of the Tassen-Studio (about 30 s, scripts/record_promo.mjs --film=werbung-tasse):
 * like the BergFuchs promo film without voice and bubbles, only the ghost cursor in four short
 * scenes between marks (Film.mark). Not in the film list; only the recording tool starts it.
 *
 * The example tour Partnachklamm becomes a mug: the mug appears in 3D, gets the night colours and a
 * title, turns into the enamel mug, and the print is saved; the cursor rests on the shop link
 * without opening it.
 */
import { FilmFailure, visible, type Film } from './film';
import type { FilmStory } from './story';

/** The scenes in the order the film shows them; the recording tool cuts by these names. */
export const MUG_PROMO_SCENES = ['auftritt', 'gestalten', 'emaille', 'druck'] as const;
export type MugPromoScene = (typeof MUG_PROMO_SCENES)[number];

/** What the film types as the title of the mug. */
export const MUG_PROMO_TITLE = 'Unser Klammtag';

const NO_MUG = 'Die 3D-Tasse ist nicht erschienen. Beim ersten Öffnen braucht das Tassen-Studio Netz.';
const studio = () => document.querySelector<HTMLDialogElement>('dialog.mug-studio');

function mugShown(): boolean {
  const status = document.querySelector<HTMLElement>('.mug-3d-status');
  return Boolean(studio()?.open) && Boolean(status?.hidden);
}

/** One scene: a mark before, an empty mark after. */
async function scene(film: Film, name: MugPromoScene, body: () => Promise<void>): Promise<void> {
  film.mark(name);
  await body();
  film.mark('');
}

/** On the phone the choices lie below the mug: back up to it, so the change shows. */
async function backToMug(film: Film): Promise<void> {
  document.querySelector<HTMLElement>('.mug-main')?.scrollTo({ top: 0, behavior: 'smooth' });
  await film.pause(500);
}

async function run(film: Film): Promise<void> {
  const { tours } = film.host;
  if (!tours) throw new FilmFailure('Touren gibt es in dieser Ansicht nicht.');
  film.atEnd(() => {
    const dialog = studio();
    if (dialog?.open) dialog.close();
  });

  await tours.loadExample();
  await film.until(() => visible(document.querySelector('#landing-tour-actions')), 8000, 'Die Beispieltour ist nicht angekommen.');
  await film.pause(900);

  // From the tour card to the mug: it rises, turns, and the light prints the tour onto it.
  await scene(film, 'auftritt', async () => {
    await film.click('#landing-tour-mug');
    await film.until(mugShown, 30_000, NO_MUG);
    await film.pause(3600);
  });

  // The night colours and a title of one's own, straight onto the mug.
  await scene(film, 'gestalten', async () => {
    await film.drag('.mug-canvas', 150, 0, 900, { fx: 0.5, fy: 0.55 });
    await film.click('[data-background="nacht"]');
    await backToMug(film);
    await film.type('#mug-title', MUG_PROMO_TITLE);
    await film.pause(700);
  });

  // The other format: the enamel mug appears in its turn.
  await scene(film, 'emaille', async () => {
    await film.click('label.mug-format:has(input[value="emaille"])');
    await film.pause(3600);
  });

  // The flat print as it is saved, the file, and the way to the shop.
  await scene(film, 'druck', async () => {
    await film.click('#mug-tab-sheet');
    await film.pause(900);
    await film.click('.mug-save');
    await film.pause(500);
    await film.point('.mug-shop');
    await film.pause(1400);
  });
}

export const MUG_PROMO_STORY: FilmStory = {
  id: 'werbung-tasse',
  title: 'Die Tour als Tasse',
  summary: 'Der Werbefilm des Tassen-Studios, ohne Stimme: nur für das Aufnahmeskript.',
  length: '30 s',
  lines: {},
  tours: true,
  endText: 'Jetzt du: Tour laden, Tasse gestalten.',
  run,
};
