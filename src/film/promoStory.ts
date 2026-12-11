/**
 * The promo film (under 30 s, scripts/record_promo.mjs): no voice and no bubbles, only the ghost
 * cursor in four short scenes, each between two marks (Film.mark). The recording tool keeps the
 * scenes and cuts away everything between them: loading, opening, setting up. Not in the film
 * list; only the recording tool starts it.
 *
 * Berge erkennen on the Wank (desk demo), the evening sky over the same ridge, the Baldeneysee in
 * 1952 and 2024, and the example tour Partnachklamm as a 3D flight.
 */
import { DEMO_SPOTS } from '../app/demoSpots';
import { minutesOfDay } from '../sky/skyBar';
import { FilmFailure, labelNamed, labelsByCenter, visible, type Film } from './film';
import { eveningMoments, nightView } from './starStory';
import type { FilmStory } from './story';

const SPOT = DEMO_SPOTS.find((spot) => spot.id === 'wank')!;
const SKY_SLIDER = '#sky-time';
const THEN_NOW = '#then-now-baldeney';
const THEN_NOW_SLIDER = '#then-now-share';
const NO_DATA = 'Die Höhendaten für den Wank kommen gerade nicht an. Prüfe die Internetverbindung und starte den Film noch einmal.';
const NO_FLIGHT = 'Der Tourflug ist nicht geladen. Ohne Netz geht er erst, wenn er einmal geöffnet war.';

/** The scenes in the order the film shows them; the recording tool cuts by these names. */
export const PROMO_SCENES = ['berge', 'sterne', 'damals', 'flug'] as const;
export type PromoScene = (typeof PROMO_SCENES)[number];

const shown = (selector: string) => () => visible(document.querySelector(selector));
const flight = () => document.querySelector<HTMLElement>('.flight');

function thenNowShown(): boolean {
  const status = document.querySelector<HTMLElement>('.then-now-status');
  const images = [...document.querySelectorAll<HTMLImageElement>('.then-now-old, .then-now-new')];
  return Boolean(status?.hidden) && images.length === 2 && images.every((image) => image.complete && image.naturalWidth > 0);
}

/** One scene: a mark before, an empty mark after. */
async function scene(film: Film, name: PromoScene, body: () => Promise<void>): Promise<void> {
  film.mark(name);
  await body();
  film.mark('');
}

async function openDemoPicker(film: Film): Promise<void> {
  const picker = document.querySelector<HTMLDetailsElement>('.demo-picker');
  if (picker && !picker.open) await film.click('.demo-picker summary');
}

async function run(film: Film): Promise<void> {
  const { sky, night, tours } = film.host;
  if (!sky || !night || !tours) throw new FilmFailure('Himmel und Touren gibt es in dieser Ansicht nicht.');
  const before = { enabled: sky.enabled, open: sky.detailsOpen, mode: night.mode };
  film.atEnd((mode) => {
    sky.followNow();
    // Only what changed goes back (each of these is remembered on the device).
    if (mode === 'home') {
      if (sky.enabled !== before.enabled) sky.setEnabled(before.enabled);
      if (sky.detailsOpen !== before.open) sky.setOpen(before.open);
      if (night.mode !== before.mode) night.setMode(before.mode);
    }
    const dialog = document.querySelector<HTMLDialogElement>('dialog.then-now');
    if (dialog?.open) dialog.close();
    // The flight of the example tour closes with the film: the example is gone from then on.
    document.querySelector<HTMLElement>('.fv-close')?.click();
    if (flight()) document.querySelector<HTMLElement>('.flight-back')?.click();
  });

  // Berge erkennen: the picture turns onto the Zugspitze, a tap opens its sheet.
  await openDemoPicker(film);
  await film.click(`[data-demo="${SPOT.id}"]`);
  await film.until(() => labelsByCenter().length > 0, 40_000, NO_DATA);
  await film.turn(SPOT.heading + 24, 600);
  await film.pause(1600);
  await scene(film, 'berge', async () => {
    await film.turn(SPOT.heading, 2400);
    await film.pause(200);
    const peak = labelNamed('Zugspitze', 'Alpspitze') ?? labelsByCenter()[0];
    if (!peak) throw new FilmFailure('Im Bild ist gerade kein Gipfel beschriftet.');
    await film.click(() => peak.isConnected ? peak.querySelector('strong') ?? peak : labelsByCenter()[0] ?? null);
    await film.until(shown('#info-sheet'), 4000, 'Das Info-Blatt ist nicht aufgegangen.');
    await film.pause(2200);
  });
  await film.click('#info-close');

  // The evening over the same ridge: set up at night (where to look), then back to dusk.
  sky.setOpen(false, false);
  if (night.mode === 'off') night.setMode('dusk');
  if (!sky.enabled) await film.click('#sky-open');
  await film.until(() => sky.snapshot() !== null, 6000, 'Der Zeitregler erscheint nicht.');
  const today = sky.snapshot()!;
  const sunset = today.sunEvents.set ?? today.sunEvents.disappear;
  const moments = eveningMoments(sunset ? minutesOfDay(sunset.time) : 17 * 60);
  await film.slide(SKY_SLIDER, moments.night, 600);
  await film.until(() => night.snapshot() !== null, 8000, 'Die Sterne erscheinen nicht.');
  await film.pause(600);
  const view = nightView(night.snapshot()!, (candidate) => {
    const at = night.pointFacing(candidate.azimuth, candidate.elevation);
    return at !== null && at.y > window.innerHeight * 0.22 && at.y < window.innerHeight * 0.7;
  });
  if (view) await film.turn(view.azimuth - 25, 600);
  await film.slide(SKY_SLIDER, moments.dusk, 600);
  await film.pause(1600);
  await scene(film, 'sterne', async () => {
    await film.slide(SKY_SLIDER, moments.night, 2400);
    if (view) await film.turn(view.azimuth, 2400);
    await film.pause(1000);
  });
  sky.followNow();
  document.querySelector<HTMLElement>('#close')?.click();
  await film.until(shown('#landing'), 6000, 'Die Startseite kommt nicht zurück.');

  // Damals und heute: the divider over the Baldeneysee, both ways.
  await openDemoPicker(film);
  await film.click(THEN_NOW);
  await film.until(thenNowShown, 30_000, 'Die Luftbilder kommen gerade nicht an. Prüfe die Internetverbindung und starte den Film noch einmal.');
  await film.pause(1200);
  await scene(film, 'damals', async () => {
    await film.slide(THEN_NOW_SLIDER, 86, 1300);
    await film.pause(200);
    await film.slide(THEN_NOW_SLIDER, 14, 2000);
    await film.pause(200);
    await film.slide(THEN_NOW_SLIDER, 50, 900);
    await film.pause(600);
  });
  await film.click('.then-now-close');
  await film.pause(400);

  // The example tour as a flight: the drone is on its way, the view turns while it flies.
  await tours.loadExample();
  await film.until(shown('#landing-tour-actions'), 8000, 'Die Beispieltour ist nicht angekommen.');
  await film.click('#landing-tour-flight');
  await film.until(() => flight() !== null, 8000, NO_FLIGHT);
  await film.until(() => Boolean(document.querySelector('.flight-play:not([disabled])')), 60_000, NO_FLIGHT);
  await film.until(() => Boolean(document.querySelector('.flight.is-flying')), 30_000, 'Der Flug startet nicht.');
  await film.pause(1500);
  await scene(film, 'flug', async () => {
    await film.pause(1400);
    await film.drag('.flight-canvas', -200, 24, 2400, { fx: 0.62, fy: 0.45 });
    await film.pause(2600);
  });
}

export const PROMO_STORY: FilmStory = {
  id: 'werbung',
  title: 'BergFuchs in 30 Sekunden',
  summary: 'Der Werbefilm, ohne Stimme: nur für das Aufnahmeskript.',
  length: '30 s',
  lines: {},
  sky: true,
  stars: true,
  tours: true,
  endText: 'Jetzt du: Berge erkennen, Sterne finden, Touren fliegen.',
  run,
};
