import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { APP_MARKUP } from '../app/markup';
import { splitAt, tourScreenPoints } from '../render/tourLayer';
import type { MapFrame } from '../render/mapView';
import { drawTourProfile } from './profile';
import { findTurns, type CourseView } from './course';
import { TourGeometry, type TourPoint } from './tour';
import { landingFacts, SHARE_CACHE, tourBarText, tourSummary, tourWhereText } from './tourUi';

/** 2.2 km north from Garmisch, climbing 200 m and dropping 50 m at the end (counted with hysteresis: 199 and 49). */
const points: TourPoint[] = Array.from({ length: 201 }, (_, i) => ({ lat: 47.49 + i * 0.0001, lon: 11.1, ele: i <= 160 ? 700 + i * 1.25 : 900 - (i - 160) * 1.25 }));
const tour = new TourGeometry(points);
const east = (metres: number) => metres / (111_320 * Math.cos(47.49 * Math.PI / 180));

describe('tour texts', () => {
  it('sums up a tour', () => {
    expect(tourSummary(tour)).toBe('2,2 km · ↑ 199 m · ↓ 49 m');
    expect(tourSummary(new TourGeometry(points.map((p) => ({ ...p, ele: null }))))).toBe('2,2 km');
  });

  it('says what is left while you are on the tour', () => {
    const here = { lat: 47.49 + 0.01, lon: 11.1 + east(20) };
    const position = tour.locate(here.lat, here.lon);
    expect(tourBarText(tour, position, here)).toBe('noch 1,1 km · ↑ 75 m · ↓ 49 m');
    expect(tourWhereText(tour, position, here)).toBe('Du bist bei Kilometer 1,1. Noch 1,1 km, 75 m bergauf und 49 m bergab.');
    const end = points[points.length - 1];
    expect(tourBarText(tour, tour.locate(end.lat, end.lon), end)).toBe('Am Ziel · Tour geschafft');
  });

  it('says how far off the tour you are, or where its start lies', () => {
    const near = { lat: 47.49 + 0.01, lon: 11.1 + east(400) };
    expect(tourBarText(tour, tour.locate(near.lat, near.lon), near)).toBe('400 m neben der Tour');
    expect(tourWhereText(tour, tour.locate(near.lat, near.lon), near)).toBe('Die Tour verläuft 400 m von dir entfernt im Westen.');
    const essen = { lat: 51.41, lon: 7.03 };
    expect(tourBarText(tour, tour.locate(essen.lat, essen.lon), essen)).toBe('Tourstart 526 km · SO');
    expect(tourBarText(tour, null, null)).toBe(tourSummary(tour));
  });
});

describe('tour texts while following the tour', () => {
  const here = { lat: 47.49 + 0.01, lon: 11.1 + east(20) };
  const position = tour.locate(here.lat, here.lon)!;
  const view = (state: CourseView['state'], turn: CourseView['turn'] = null): CourseView => ({ state, bearing: 0, turn, offset: position.offset });

  it('names the bend ahead before what is left', () => {
    const ell = new TourGeometry([{ lat: 47.49, lon: 11.1, ele: null }, { lat: 47.4945, lon: 11.1, ele: null }, { lat: 47.4945, lon: 11.1066, ele: null }]);
    const turn = findTurns(ell)[0];
    expect(tourBarText(tour, position, here, view('on', { turn, distance: 42 }))).toBe('In 40 m rechts · noch 1,1 km');
    expect(tourBarText(tour, position, here, view('on', { turn, distance: 8 }))).toBe('Jetzt rechts · noch 1,1 km');
    expect(tourBarText(tour, position, here, view('on'))).toBe('noch 1,1 km · ↑ 75 m · ↓ 49 m');
  });

  it('warns beside the tour and the wrong way round, and says when you are there', () => {
    expect(tourBarText(tour, position, here, view('off'))).toBe('20 m neben der Tour');
    expect(tourBarText(tour, position, here, view('wrong-way'))).toBe('Falsche Richtung · noch 1,1 km');
    expect(tourBarText(tour, position, here, view('arrived'))).toBe('Am Ziel · Tour geschafft');
    // Before joining the tour, the bar says where it is, as without a course.
    expect(tourBarText(tour, position, here, view('approach'))).toBe(tourBarText(tour, position, here));
  });

  it('has the switches for voice and vibration in the tour sheet', () => {
    for (const id of ['course-voice', 'course-vibrate', 'tour-arrow']) expect(APP_MARKUP).toContain(`id="${id}"`);
  });
});

describe('tour drawings', () => {
  it('draws the profile with the part behind you and where you are', () => {
    const svg = drawTourProfile(tour, 1_000);
    expect(svg).toContain('class="tour-profile-done"');
    expect(svg).toContain('class="tour-profile-ahead"');
    expect(svg).toContain('class="tour-profile-you"');
    expect(drawTourProfile(tour, null)).not.toContain('tour-profile-you');
    expect(drawTourProfile(new TourGeometry(points.map((p) => ({ ...p, ele: null }))), 0)).toBe('');
  });

  it('puts the tour on the map and splits it where you are', () => {
    const frame: MapFrame = { width: 400, height: 800, originX: 200, originY: 500, heading: 0, mpp: 10, center: { lat: 47.49, lon: 11.1 }, top: 80, bottom: 740 };
    const screen = tourScreenPoints(frame, { points: tour.points, along: tour.along, done: null, nearest: null });
    // North is up: the tour runs from the user straight up the screen, 1.1 px per point → thinned out.
    expect(screen[0]).toMatchObject({ x: 200, y: 500 });
    expect(screen[screen.length - 1].y).toBeCloseTo(500 - tour.length / 10, 0);
    expect(screen.length).toBeLessThan(points.length);
    const { behind, ahead } = splitAt(screen, 1_000);
    expect(behind[behind.length - 1]).toEqual(ahead[0]);
    expect(ahead[0].y).toBeCloseTo(400, 0);
    expect(splitAt(screen, null).behind).toHaveLength(0);
  });
});

describe('tour entry points', () => {
  it('has a button in the header, a bar, a sheet and a loader on the start page', () => {
    for (const id of ['tour-open', 'tour-bar', 'tour-sheet', 'tour-file', 'landing-tour-load', 'tour-profile']) expect(APP_MARKUP).toContain(`id="${id}"`);
  });

  it('turns the GPX card into the tour in place: one card, both states, every former action kept', () => {
    const card = APP_MARKUP.slice(APP_MARKUP.indexOf('id="landing-gpx"'), APP_MARKUP.indexOf('</section>', APP_MARKUP.indexOf('id="landing-gpx"')));
    for (const id of ['landing-gpx-empty', 'landing-tour-load', 'landing-tour-actions', 'landing-tour-name', 'landing-tour-switch', 'landing-tour-facts',
      'landing-tour-flight', 'landing-tour-view', 'ride-guided', 'landing-tour-offline', 'landing-tour-share', 'landing-tour-note', 'landing-tour-status']) {
      expect(card).toContain(`id="${id}"`);
    }
    for (const words of ['Eigene GPX-Tour laden', 'GPX-Datei laden', 'Eigene Tour in 3D fliegen', 'Wechseln', 'Karte &amp; Profil', 'Höhen &amp; Panorama',
      'Mit Führung fahren', 'Audio &amp; Guide', 'Offline sichern', 'Für unterwegs', 'Aufs&nbsp;Handy (QR)', 'QR-Code anzeigen']) expect(card).toContain(words);
    // Each id only once on the page: the handlers find the one card.
    for (const id of ['landing-tour-flight', 'landing-tour-view', 'landing-tour-offline', 'landing-tour-share', 'ride-guided', 'landing-tour-navi', 'landing-tour-mug']) {
      expect(APP_MARKUP.split(`id="${id}"`)).toHaveLength(2);
    }
  });

  it('leads from the loaded tour to the Tassen-Studio', () => {
    const card = APP_MARKUP.slice(APP_MARKUP.indexOf('id="landing-tour-actions"'), APP_MARKUP.indexOf('</section>', APP_MARKUP.indexOf('id="landing-gpx"')));
    expect(card).toContain('id="landing-tour-mug"');
    expect(card).toContain('Tour als Tasse');
    // Under the four tiles, above the navigation link.
    expect(card.indexOf('id="landing-tour-mug"')).toBeGreaterThan(card.indexOf('id="landing-tour-share"'));
    expect(card.indexOf('id="landing-tour-mug"')).toBeLessThan(card.indexOf('id="landing-tour-navi"'));
  });

  it('offers the way to the start with a navigation app on the card and in the sheet', () => {
    const card = APP_MARKUP.slice(APP_MARKUP.indexOf('id="landing-gpx"'), APP_MARKUP.indexOf('</section>', APP_MARKUP.indexOf('id="landing-gpx"')));
    expect(card).toContain('id="landing-tour-navi"');
    expect(card).toContain('Mit Navi-App zum Start');
    const sheet = APP_MARKUP.slice(APP_MARKUP.indexOf('id="tour-sheet"'));
    expect(sheet).toContain('id="tour-navi"');
    expect(APP_MARKUP.split('id="tour-navi"')).toHaveLength(2);
  });

  it('shows the figures of the tour as chips, and says so when the file has no heights', () => {
    const chips = landingFacts(tour).replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, '|');
    expect(chips).toContain('2,2 km');
    expect(chips).toContain('199 m');
    expect(chips).toContain('49 m');
    const flat = landingFacts(new TourGeometry(points.map((p) => ({ ...p, ele: null }))));
    expect(flat).toContain('ohne Höhenangaben');
    expect(flat).not.toContain(' m</');
  });

  it('keeps magenta for the track line: no pink in the start page cards', () => {
    // (The tour bar in the camera view keeps the colour of the line; it is not on the start page.)
    for (const file of ['src/app/landingCards.css', 'src/app/farbwelten.css']) {
      const css = readFileSync(file, 'utf8').toLowerCase();
      for (const pink of ['#ff4d8d', '#d61f69', '#f9a8c9', '#fff1f6', '#9d174d', '#bc5578', '#dc8ba2']) expect(css, `${file} ${pink}`).not.toContain(pink);
    }
  });

  it('receives files shared on Android through the service worker, never through a server', () => {
    const config = readFileSync('vite.config.ts', 'utf8');
    const worker = readFileSync('public/share-target-sw.js', 'utf8');
    expect(config).toContain("action: '/teilen'");
    expect(config).toContain("importScripts: ['share-target-sw.js']");
    expect(worker).toContain("url.pathname !== '/teilen'");
    expect(worker).toContain(`caches.open('${SHARE_CACHE}')`);
    expect(worker).not.toMatch(/fetch\(/);
  });
});
