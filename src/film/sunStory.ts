/**
 * „Sonne und Mond“: when the sun goes behind the ridge. In the desk demo Garmisch the ghost
 * cursor switches sun and moon on, turns towards the place where the sun disappears today and
 * drags the time slider until it is gone, then opens the times and goes back to now.
 *
 * Everything follows today's sky: the film computes where and when the sun disappears on the
 * day it is watched, so it works in December (13:57) as well as in June.
 */
import { DEMO_SPOTS } from '../app/demoSpots';
import { minutesOfDay } from '../sky/skyBar';
import { FilmFailure, labelsByCenter, type Film } from './film';
import { SUN_LINES } from './lines';
import type { FilmStory } from './story';

const SPOT = DEMO_SPOTS.find((spot) => spot.id === 'garmisch')!;
const SLIDER = '#sky-time';
const LAST_MINUTE = 1435;

/** Slider value for a time of day: 5-minute steps inside the slider's range. Exported for tests. */
export function sliderMinutes(minutes: number): number {
  return Math.max(0, Math.min(LAST_MINUTE, Math.round(minutes / 5) * 5));
}

/**
 * The moments the film shows, in minutes of the day: the slider starts 90 minutes before the sun
 * disappears behind the terrain, stops just before, lets it go and comes back for the times.
 * Without terrain events (never above the ridge today) the flat sunset stands in. Exported for tests.
 */
export function sunMoments(gone: number): { from: number; before: number; after: number; times: number } {
  return {
    from: sliderMinutes(gone - 90),
    before: sliderMinutes(gone - 5),
    after: sliderMinutes(gone + 10),
    times: sliderMinutes(gone - 30),
  };
}

async function run(film: Film): Promise<void> {
  const sky = film.host.sky;
  if (!sky) throw new FilmFailure('Sonne und Mond gibt es in dieser Ansicht nicht.');
  const before = { enabled: sky.enabled, open: sky.detailsOpen };
  // The film starts with the narrow row and puts back the viewer's own choice afterwards.
  sky.setOpen(false, false);
  film.atEnd((mode) => {
    sky.followNow();
    if (mode === 'home') {
      sky.setEnabled(before.enabled);
      sky.setOpen(before.open);
    }
  });

  await film.say('hello', null, {
    during: async () => {
      const picker = document.querySelector<HTMLDetailsElement>('.demo-picker');
      if (picker && !picker.open) await film.click('.demo-picker summary');
      await film.click(`[data-demo="${SPOT.id}"]`);
    },
  });
  await film.until(() => labelsByCenter().length > 0, 40_000, 'Die Höhendaten für Garmisch kommen gerade nicht an. Prüfe die Internetverbindung und starte den Film noch einmal.');
  await film.pause(700);

  await film.say('on', '#sky-open');
  if (!sky.enabled) await film.click('#sky-open');
  await film.until(() => sky.snapshot() !== null, 6000, 'Sonne und Mond erscheinen nicht.');

  const today = sky.snapshot()!;
  const gone = today.sunEvents.disappear ?? today.sunEvents.set;
  if (!gone) throw new FilmFailure('Heute geht die Sonne hier nicht unter.');
  const moments = sunMoments(minutesOfDay(gone.time));
  // Face the place where it disappears, a little to the right so its path runs across the picture.
  await film.turn(gone.azimuth + 4, 2200);

  // Sentences about the bar stand above it: the bar and its slider stay in view.
  const overBar = { bubbleAt: '#sky-bar', prefer: 'above' as const };
  await film.say('slider', SLIDER, {
    ...overBar,
    during: async () => {
      await film.slide(SLIDER, moments.from, 700);
      await film.pause(300);
      await film.slide(SLIDER, moments.before, 4600);
    },
  });
  await film.pause(300);
  await film.say('ridge', () => film.spotAt(sky.sunPoint()), {
    during: async () => {
      await film.pause(1500);
      await film.slide(SLIDER, moments.after, 2600);
    },
  });

  // Back to half an hour before: the first sentence then names the peak where it disappears.
  await film.pause(400);
  await film.slide(SLIDER, moments.times, 900);
  // Open first: the bubble then stands above the taller bar, not on its sentences.
  await film.click('#sky-more');
  await film.pause(300);
  await film.say('times', '#sky-more', overBar);
  await film.say('moon', '#sky-moon', overBar);
  await film.say('now', '#sky-now', {
    ...overBar,
    during: async () => {
      await film.pause(1400);
      await film.click('#sky-now');
    },
  });
  await film.say('bye', null);
}

export const SUN_STORY: FilmStory = {
  id: 'sonne',
  title: 'Sonne und Mond',
  summary: 'Wann verschwindet die Sonne hinter dem Grat? Mit dem Zeitregler.',
  length: '50 s',
  lines: SUN_LINES,
  sky: true,
  endText: 'Jetzt du: ☀ in der Kamera oder hier am Schreibtisch, dann den Regler ziehen.',
  run,
};
