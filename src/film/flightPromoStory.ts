/**
 * The promo film of the tour flight (about 30 s, scripts/record_promo.mjs --film=werbung-tourflug):
 * no voice and no bubbles, only the ghost cursor, in four scenes between marks (Film.mark), like
 * the other promo films. Not in the film list; only the recording tool starts it.
 *
 * The Baldeneysee example as it opens from the start page ("Tour in 3D erleben"): the drone flies
 * over the 3D mesh from Geobasis NRW, stops at the photo of the Kampmannbrücke, turns to the
 * evening sun at the south shore, and the video sheet is set up for a 30-second film with start and
 * finish hidden. No video is made and nothing is saved.
 */
import { visible, type Film } from './film';
import type { FilmStory } from './story';

/** The scenes in the order the film shows them; the recording tool cuts by these names. */
export const FLIGHT_PROMO_SCENES = ['abflug', 'fotos', 'abend', 'film'] as const;
export type FlightPromoScene = (typeof FLIGHT_PROMO_SCENES)[number];

/**
 * Where the scenes begin, as the tour slider counts (0 to 1000 along the tour). The Kampmannbrücke
 * photo was taken at 573 (5.2 of 9.1 km), the evening sun stands over 911 and the camera starts
 * turning to it 850 m before. Each mark comes a little earlier, so the scene shows the way there.
 */
export const FLIGHT_PROMO_AT = { photo: 530, evening: 805 } as const;

const NO_FLIGHT = 'Der Tourflug ist nicht geladen. Ohne Netz geht er erst, wenn er einmal geöffnet war.';

const shown = (selector: string) => () => visible(document.querySelector(selector));
const flight = () => document.querySelector<HTMLElement>('.flight');
const along = () => Number(document.querySelector<HTMLInputElement>('.flight-progress')?.value ?? 0);
const videoReady = () => {
  const button = document.querySelector<HTMLButtonElement>('.flight-video-open');
  return Boolean(button && visible(button) && !button.disabled);
};

/** One scene: a mark before, an empty mark after. */
async function scene(film: Film, name: FlightPromoScene, body: () => Promise<void>): Promise<void> {
  film.mark(name);
  await body();
  film.mark('');
}

async function run(film: Film): Promise<void> {
  film.atEnd(() => {
    // The video sheet and the example flight close with the film.
    document.querySelector<HTMLElement>('.fv-setup .fv-close')?.click();
    if (flight()) document.querySelector<HTMLElement>('.flight-back')?.click();
  });

  // One tap on the start page: the arrival over the whole tour, then the drone sets off.
  await film.until(shown('#flight-baldeney'), 8000, 'Der Einstieg „Tour in 3D erleben“ fehlt.');
  // The film list closes first: the scene starts on the start page alone.
  await film.pause(900);
  await scene(film, 'abflug', async () => {
    await film.click('#flight-baldeney');
    await film.until(() => flight() !== null, 8000, NO_FLIGHT);
    await film.until(() => Boolean(document.querySelector('.flight-play:not([disabled])')), 60_000, NO_FLIGHT);
    await film.until(() => Boolean(document.querySelector('.flight.is-flying')), 30_000, 'Der Flug startet nicht.');
    await film.pause(2600);
  });
  // The cursor rests on the distance under the slider while the drone flies.
  await film.point('.flight-km');

  // The photo where it was taken: the drone brakes, the photo fades in, holds, and fades.
  await film.until(() => along() >= FLIGHT_PROMO_AT.photo, 120_000, 'Der Flug kommt nicht bei der Kampmannbrücke an.');
  await scene(film, 'fotos', () => film.pause(5600));

  // The south shore: the camera rises to the horizon and the evening sun.
  await film.until(() => along() >= FLIGHT_PROMO_AT.evening, 120_000, 'Der Flug kommt nicht ans Südufer.');
  await scene(film, 'abend', () => film.pause(5600));

  // A 30-second film of the flight, with start and finish hidden; the cursor stops on the button.
  await film.until(videoReady, 30_000, 'Der Knopf „Film“ erscheint nicht: Dieser Browser kann hier keine Videos erzeugen.');
  await scene(film, 'film', async () => {
    await film.click('.flight-video-open');
    await film.until(shown('.fv-kind'), 4000, 'Das Videoblatt geht nicht auf.');
    await film.click('label.fv-check:has(> input[data-seconds="30"])');
    await film.click('label.fv-check:has(> .fv-private)');
    await film.point('.fv-make');
    await film.pause(1500);
  });
}

export const FLIGHT_PROMO_STORY: FilmStory = {
  id: 'werbung-tourflug',
  title: 'Deine Tour von oben',
  summary: 'Der Werbefilm des Tourflugs, ohne Stimme: nur für das Aufnahmeskript.',
  length: '30 s',
  lines: {},
  endText: 'Jetzt du: GPX laden und „Eigene Tour in 3D fliegen“ tippen.',
  run,
};
