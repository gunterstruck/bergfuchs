/**
 * The promo film of the landscape on the mug (about 30 s, scripts/record_promo.mjs
 * --film=werbung-tasse-landschaft): like the other promo films without voice and bubbles, only the
 * ghost cursor in four short scenes between marks (Film.mark). Not in the film list; only the
 * recording tool starts it.
 *
 * The example tour Partnachklamm becomes a mug, as in the Tassen-Studio's promo film; then the map
 * under the route changes from the made-up contour lines to the landscape of the tour seen from
 * above, to the golden hour, to moonlight on the night colours, and the flat print is saved. The
 * landscape of the Partnachklamm comes from the app's own server only.
 */
import { FilmFailure, visible, type Film } from './film';
import type { FilmStory } from './story';
import { IN_AREA } from '../terrain/coverageArea';

/** The scenes in the order the film shows them; the recording tool cuts by these names. */
export const LANDSCAPE_PROMO_SCENES = ['landschaft', 'abendlicht', 'mondlicht', 'druckbogen'] as const;
export type LandscapePromoScene = (typeof LANDSCAPE_PROMO_SCENES)[number];

const NO_MUG = 'Die 3D-Tasse ist nicht erschienen. Beim ersten Öffnen braucht das Tassen-Studio Netz.';
const NO_LANDSCAPE = `Die Landschaft ist nicht erschienen. Es gibt sie für Touren ${IN_AREA}; beim ersten Mal braucht sie Netz.`;
const studio = () => document.querySelector<HTMLDialogElement>('dialog.mug-studio');

function mugShown(): boolean {
  const status = document.querySelector<HTMLElement>('.mug-3d-status');
  return Boolean(studio()?.open) && Boolean(status?.hidden);
}

/** The ground is drawn: its button is checked and the studio has said so (or why not). */
function groundShown(ground: string): () => boolean {
  return () => {
    const button = document.querySelector(`[data-ground="${ground}"]`);
    const status = document.querySelector('.mug-status')?.textContent ?? '';
    if (/nicht laden|nicht zeichnen/.test(status)) throw new FilmFailure(NO_LANDSCAPE);
    return button?.getAttribute('aria-checked') === 'true' && status.includes('Karte unter der Route');
  };
}

/** One scene: a mark before, an empty mark after. */
async function scene(film: Film, name: LandscapePromoScene, body: () => Promise<void>): Promise<void> {
  film.mark(name);
  await body();
  film.mark('');
}

/** On the phone the choices lie below the mug: back up to it, so the change shows. */
async function backToMug(film: Film): Promise<void> {
  document.querySelector<HTMLElement>('.mug-main')?.scrollTo({ top: 0, behavior: 'smooth' });
  await film.pause(500);
}

/** Chooses a map under the route and waits until it is on the mug, which turns the route to the front. */
async function chooseGround(film: Film, ground: 'day' | 'golden' | 'moon'): Promise<void> {
  await film.click(`[data-ground="${ground}"]`);
  await film.until(groundShown(ground), 120_000, NO_LANDSCAPE);
  await backToMug(film);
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
  await film.pause(600);
  // Before the first scene: the mug appears with its contour lines (the Tassen-Studio's own promo film shows that).
  await film.click('#landing-tour-mug');
  await film.until(mugShown, 30_000, NO_MUG);
  await film.pause(3200);

  // The landscape of the tour from above: forest, meadows, water and ways, under the route.
  await scene(film, 'landschaft', async () => {
    await chooseGround(film, 'day');
    await film.pause(4200);
  });

  // The same ground in the warm low light of the golden hour.
  await scene(film, 'abendlicht', async () => {
    await chooseGround(film, 'golden');
    await film.pause(4200);
  });

  // Moonlight, then the night colours of the mug around it (the route stays in front).
  await scene(film, 'mondlicht', async () => {
    await chooseGround(film, 'moon');
    await film.pause(1200);
    await film.click('[data-background="nacht"]');
    await backToMug(film);
    await film.pause(2600);
  });

  // The flat print with the sources small under the landscape, and saved as a file.
  await scene(film, 'druckbogen', async () => {
    await film.click('#mug-tab-sheet');
    await film.pause(2000);
    await film.click('.mug-save');
    await film.pause(2600);
  });
}

export const LANDSCAPE_PROMO_STORY: FilmStory = {
  id: 'werbung-tasse-landschaft',
  title: 'Die Landschaft auf der Tasse',
  summary: 'Der Werbefilm der Landschaft auf der Tasse, ohne Stimme: nur für das Aufnahmeskript.',
  length: '30 s',
  lines: {},
  tours: true,
  endText: 'Jetzt du: Tour laden, Licht wählen, Tasse gestalten.',
  run,
};
