import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { TourPoint } from '../tour/tour';
import {
  contourSegments, creditSpace, defaultDesign, fileSlug, fitTitle, fitTrack, formatCoordinate, formatDuration, headingHeight, hillField, insideSafe,
  dateHint, mugFacts, mugFileName, mugLayout, niceScale, profileBelow, routeBox, routeFit, routeScale, seededRandom, TITLE_SIZES, type TitleFit,
} from './mugArt';
import { gradeMoonlight, groundCredit, MOOD_LIGHT, MUG_GROUNDS, viewRect } from './mugGround';
import { MUG_FORMATS, mmToPx, pixelLabel, printSize, SHOPS, shopLink, sizeLabel, wrapShare, type Shop } from './mugFormats';
import {
  bandAngles,
  clampPan,
  clampZoom,
  ENTRANCE,
  entranceAt,
  HANDLE_ANGLE,
  heroTurn,
  idleTurn,
  panLimit,
  pinchZoom,
  printAngle,
  ROUTE_CENTRE_U,
  routeTurn,
  ZOOM_RANGE,
  zoomFocus,
  zoomStep,
} from './mugMotion';
import { crc32, dpiToPpm, pngDpi, pngWithDpi } from './png';

/** A climb north from Garmisch and back: `n` points about 11 m apart. */
function climb(n = 41): TourPoint[] {
  return Array.from({ length: n }, (_, i) => {
    const half = (n - 1) / 2;
    const up = i <= half ? i : n - 1 - i;
    return { lat: 47.49 + up * 0.0001, lon: 11.1 + i * 0.00005, ele: 700 + up * 10 };
  });
}

describe('mug formats', () => {
  it('derives the pixels from millimetres at 300 DPI', () => {
    expect(mmToPx(25.4)).toBe(300);
    // CEWE's „Bedruckbare Fläche“: Panorama-Fototasse 19 × 8 cm, the one-sided mug 9,6 × 8 cm.
    expect(printSize(MUG_FORMATS.panorama)).toEqual({ width: 2244, height: 945 });
    expect(printSize(MUG_FORMATS.emaille)).toEqual({ width: 1134, height: 945 });
    expect(pixelLabel(MUG_FORMATS.panorama)).toBe('2244 × 945 px');
    expect(sizeLabel(MUG_FORMATS.panorama)).toBe('19 × 8 cm');
    expect(sizeLabel(MUG_FORMATS.emaille)).toBe('9,6 × 8 cm');
    // The same shape as CEWE's area, so its editor has nothing to cut off.
    const { width, height } = printSize(MUG_FORMATS.panorama);
    expect(width / height).toBeCloseTo(190 / 80, 2);
  });

  it('wraps the panorama most of the way round and the enamel mug on one side', () => {
    expect(wrapShare(MUG_FORMATS.panorama)).toBeGreaterThan(0.75);
    expect(wrapShare(MUG_FORMATS.panorama)).toBeLessThan(1);
    expect(wrapShare(MUG_FORMATS.emaille)).toBeLessThan(0.4);
  });

  it('keeps every zone inside the safe margin', () => {
    for (const format of ['panorama', 'emaille'] as const) {
      const layout = mugLayout(format);
      expect(layout.safe).toBeGreaterThanOrEqual(40);
      for (const box of [layout.route, layout.heading, layout.profile, layout.footer, layout.side]) {
        expect(insideSafe(box, layout), `${format} ${JSON.stringify(box)}`).toBe(true);
      }
    }
  });

  it('keeps the zones of the panorama apart', () => {
    const layout = mugLayout('panorama');
    const [left, right] = layout.dividers;
    expect(layout.route.x + layout.route.width).toBeLessThan(left);
    expect(layout.heading.x).toBeGreaterThan(left);
    expect(layout.profile.x + layout.profile.width).toBeLessThan(right);
    expect(layout.side.x).toBeGreaterThan(right);
  });
});

describe('shop links', () => {
  it('leads straight to CEWE without a partner programme and without „Werbung“', () => {
    const shop: Shop = SHOPS.cewe;
    expect(shop.isAffiliate).toBe(false);
    expect(shop.redirect).toBeUndefined();
    const panorama = shopLink(shop, 'panorama');
    expect(panorama).toEqual({ href: 'https://www.cewe.de/fotogeschenke/panorama-fototasse.html', text: 'Panorama-Tasse bei CEWE', advert: false });
    expect(shopLink(shop, 'emaille').href).toBe('https://www.cewe.de/fotogeschenke/emaille-becher.html');
  });

  it('marks a partner link as advertising and passes the format on', () => {
    const shop: Shop = { ...SHOPS.cewe, isAffiliate: true, refParam: 'clickref' };
    const link = shopLink(shop, 'emaille');
    expect(link.advert).toBe(true);
    expect(new URL(link.href).searchParams.get('clickref')).toBe('emaille');
  });

  it('can go through a redirect of its own', () => {
    const shop: Shop = { ...SHOPS.cewe, redirect: '/api/go' };
    expect(shopLink(shop, 'panorama').href).toBe('/api/go?shop=cewe&typ=panorama');
  });
});

describe('PNG resolution', () => {
  /** The smallest PNG: 1 × 1 pixel, IHDR, IDAT, IEND. */
  const TINY = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));

  it('computes CRC-32 as PNG does', () => {
    expect(crc32(new TextEncoder().encode('IEND'))).toBe(0xae426082);
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('writes 300 DPI into the file right after the header', () => {
    expect(pngDpi(TINY)).toBeNull();
    const out = pngWithDpi(TINY, 300);
    expect(out.length).toBe(TINY.length + 21);
    expect(String.fromCharCode(...out.subarray(37, 41))).toBe('pHYs');
    expect(pngDpi(out)).toBe(300);
    expect(dpiToPpm(300)).toBe(11811);
    // Its checksum is right.
    const view = new DataView(out.buffer, out.byteOffset);
    expect(view.getUint32(37 + 13)).toBe(crc32(out.subarray(37, 37 + 13)));
  });

  it('replaces a stated resolution instead of adding a second one', () => {
    const twice = pngWithDpi(pngWithDpi(TINY, 72), 300);
    expect(twice.length).toBe(TINY.length + 21);
    expect(pngDpi(twice)).toBe(300);
  });

  it('leaves other bytes alone', () => {
    const text = new TextEncoder().encode('kein Bild');
    expect(pngWithDpi(text, 300)).toBe(text);
  });
});

describe('mug print', () => {
  it('collects the figures of a tour', () => {
    const facts = mugFacts({ name: 'Wank', points: climb() });
    expect(facts.distance).toMatch(/m$/);
    expect(facts.ascent).toBe('↑ 200 m');
    expect(facts.descent).toBe('↓ 200 m');
    expect(facts.peak?.ele).toBe(900);
    expect(facts.duration).toBeNull();
    expect(facts.date).toBeNull();
  });

  it('takes date and duration only from the times of a recorded tour', () => {
    const start = Date.UTC(2026, 8, 14, 9, 0, 0);
    const facts = mugFacts({ name: 'Wank', points: climb(), times: { start, seconds: [0, 3600, 3 * 3600 + 25 * 60], along: [0, 100, 400] } });
    expect(facts.duration).toBe('3:25 h');
    expect(facts.date).toBe('14. September 2026');
    expect(facts.year).toBe(2026);
    expect(facts.weekday).toBe('Montag');
  });

  it('starts with the tour name, the date and no coordinates', () => {
    const tour = { name: 'Wank – Runde', points: climb() };
    const design = defaultDesign(tour, mugFacts(tour));
    expect(design.title).toBe('Wank – Runde');
    expect(design.subtitle).toBe('');
    expect(design.peak).toBe(false);
    expect(design.format).toBe('panorama');
  });

  it('says where the date comes from, until it is one\'s own', () => {
    const recorded = { date: '14. September 2026', weekday: 'Montag', duration: '3:25 h' };
    const hint = dateHint(recorded, '14. September 2026');
    expect(hint).toContain('Aus der Tourdatei: Montag, 14. September 2026');
    expect(hint).toContain('Dauer (3:25 h)');
    expect(hint).toContain('geplanten Route');
    expect(dateHint(recorded, ' 14. September 2026 ')).toBe(hint);
    // Changed or cleared by hand: no hint, the text is one's own.
    expect(dateHint(recorded, '13. September 2026')).toBeNull();
    expect(dateHint(recorded, '')).toBeNull();
    // A file without times: says so while the field is empty.
    const planned = { date: null, weekday: null, duration: null };
    expect(dateHint(planned, '')).toContain('keine Zeiten');
    expect(dateHint(planned, 'Herbst 2026')).toBeNull();
    expect(dateHint({ ...recorded, duration: null }, '14. September 2026')).not.toContain('Dauer');
  });

  it('has no figures for heights a tour does not have', () => {
    const facts = mugFacts({ name: 'Flach', points: climb().map((p) => ({ ...p, ele: null })) });
    expect(facts.ascent).toBeNull();
    expect(facts.peak).toBeNull();
  });

  it('writes durations and coordinates in German', () => {
    expect(formatDuration(45 * 60)).toBe('45 min');
    expect(formatDuration(6 * 3600 + 45 * 60)).toBe('6:45 h');
    expect(formatCoordinate(47.42107, 10.98523)).toBe('47,4211° N · 10,9852° O');
    expect(formatCoordinate(-33.5, -70.25)).toBe('33,5000° S · 70,2500° W');
  });

  it('makes file names without umlauts or special characters', () => {
    expect(fileSlug('Zugspitze · Höllental')).toBe('zugspitze-hoellental');
    expect(fileSlug('Straße über Grüße!')).toBe('strasse-ueber-gruesse');
    expect(fileSlug('Côte d’Azur')).toBe('cote-d-azur');
    expect(mugFileName('  ')).toBe('bergfuchs-tasse-tour.png');
    expect(fileSlug('a'.repeat(80))).toHaveLength(48);
  });

  it('fits the route into its box with one scale for both directions', () => {
    const points = [{ lat: 47.49, lon: 11.1 }, { lat: 47.5, lon: 11.1 }, { lat: 47.5, lon: 11.12 }];
    const box = { x: 100, y: 50, width: 600, height: 400 };
    const fit = fitTrack(points, box, 20);
    for (const point of points) {
      const [x, y] = fit.project(point);
      expect(x).toBeGreaterThanOrEqual(box.x + 20 - 1e-6);
      expect(x).toBeLessThanOrEqual(box.x + box.width - 20 + 1e-6);
      expect(y).toBeGreaterThanOrEqual(box.y + 20 - 1e-6);
      expect(y).toBeLessThanOrEqual(box.y + box.height - 20 + 1e-6);
    }
    // North is up.
    expect(fit.project(points[1])[1]).toBeLessThan(fit.project(points[0])[1]);
    // 0.01° of latitude is about 1113 m.
    const [, y0] = fit.project(points[0]);
    const [, y1] = fit.project(points[1]);
    expect((y0 - y1) * fit.metresPerPixel).toBeCloseTo(1113.2, 0);
    // East–west at the same scale: 0.02° of longitude at 47.5° N is about 1504 m.
    const [x1] = fit.project(points[1]);
    const [x2] = fit.project(points[2]);
    expect((x2 - x1) * fit.metresPerPixel).toBeCloseTo(1504, -1);
  });

  it('picks a round length for the scale bar', () => {
    expect(niceScale(5, 200)).toMatchObject({ metres: 1_000, label: '1 km' });
    expect(niceScale(12, 200)).toMatchObject({ metres: 2_000, label: '2 km' });
    expect(niceScale(0.9, 200)).toMatchObject({ metres: 100, label: '100 m' });
    expect(niceScale(5, 200).px).toBe(200);
  });

  it('draws the same contour lines for the same tour', () => {
    const a = seededRandom('Wank|41');
    const b = seededRandom('Wank|41');
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(seededRandom('Wank|42')()).not.toBe(seededRandom('Wank|41')());
    expect(hillField(20, 10, 'x')).toEqual(hillField(20, 10, 'x'));
  });

  it('traces a contour line around a hill', () => {
    const size = 41;
    const field = new Float32Array(size * size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) field[y * size + x] = 20 - Math.hypot(x - 20, y - 20);
    const segments = contourSegments(field, size, size, 10);
    expect(segments.length).toBeGreaterThan(40 * 4);
    for (let i = 0; i < segments.length; i += 2) {
      expect(Math.hypot(segments[i] - 20, segments[i + 1] - 20)).toBeCloseTo(10, 0);
    }
    expect(contourSegments(field, size, size, 50)).toEqual([]);
  });
});

describe('mug in 3D', () => {
  it('centres the panorama opposite the handle and the enamel print beside it', () => {
    const panorama = bandAngles(MUG_FORMATS.panorama);
    expect(panorama.start + panorama.length / 2).toBeCloseTo(HANDLE_ANGLE + Math.PI);
    // The gap of the wrap is at the handle.
    expect(panorama.start + panorama.length).toBeLessThan(HANDLE_ANGLE + 2 * Math.PI);
    expect(panorama.start + 2 * Math.PI).toBeGreaterThan(HANDLE_ANGLE);
    const enamel = bandAngles(MUG_FORMATS.emaille);
    expect(enamel.start + enamel.length / 2).toBeCloseTo(0);
    expect(enamel.length).toBeLessThan(Math.PI);
  });

  it('ends with the photo or stamp side in front and the handle to the right', () => {
    for (const spec of [MUG_FORMATS.panorama, MUG_FORMATS.emaille]) {
      const turn = heroTurn(spec);
      const handle = HANDLE_ANGLE + turn;
      // x = sin θ: the handle points right (and does not hide behind the mug).
      expect(Math.sin(handle)).toBeGreaterThan(0.9);
      const band = bandAngles(spec);
      const front = spec === MUG_FORMATS.panorama ? printAngle(band, 0.824) : printAngle(band, 0.5);
      expect(Math.cos(front + turn)).toBeGreaterThan(0.95);
    }
  });

  it('turns the route to the front for a new map under it', () => {
    const route = mugLayout('panorama').route;
    expect(ROUTE_CENTRE_U).toBeCloseTo((route.x + route.width / 2) / printSize(MUG_FORMATS.panorama).width, 6);
    const band = bandAngles(MUG_FORMATS.panorama);
    expect(Math.cos(printAngle(band, ROUTE_CENTRE_U) + routeTurn(MUG_FORMATS.panorama))).toBeCloseTo(1, 9);
    // The enamel mug has only one side: the same as after the entrance.
    expect(routeTurn(MUG_FORMATS.emaille)).toBe(heroTurn(MUG_FORMATS.emaille));
  });

  it('runs the entrance from below to the finished print', () => {
    const start = entranceAt(0);
    expect(start.lift).toBeLessThan(-2);
    expect(start.wipe).toBe(0);
    expect(start.beam).toBe(0);
    const printing = entranceAt((ENTRANCE.wipeFrom + ENTRANCE.wipeTo) / 2);
    expect(printing.wipe).toBeGreaterThan(0.3);
    expect(printing.wipe).toBeLessThan(0.7);
    expect(printing.beam).toBe(1);
    expect(printing.lift).toBeCloseTo(0);
    const after = entranceAt(ENTRANCE.wipeTo + 0.3);
    expect(after.wipe).toBe(1);
    expect(after.ringAlpha).toBeGreaterThan(0);
    const end = entranceAt(ENTRANCE.settle + 2);
    expect(end).toMatchObject({ lift: 0, spin: 0, scale: 1, wipe: 1, beam: 0, steam: 1, dolly: 1, done: true });
    // Smooth: no jumps between frames.
    for (let t = 0; t < ENTRANCE.settle + 1; t += 1 / 60) {
      const a = entranceAt(t);
      const b = entranceAt(t + 1 / 60);
      expect(Math.abs(b.spin - a.spin)).toBeLessThan(0.15);
      expect(Math.abs(b.wipe - a.wipe)).toBeLessThan(0.05);
    }
  });

  it('shows everything at once with reduced motion', () => {
    expect(entranceAt(0, true)).toMatchObject({ wipe: 1, lift: 0, beam: 0, done: true });
  });

  it('turns all round the panorama and sways the one-sided mug', () => {
    expect(idleTurn(0, true)).toBe(0);
    expect(idleTurn(10, true)).toBeCloseTo(0.16 * 9);
    // Starts gently.
    expect(Math.abs(idleTurn(0.1, true))).toBeLessThan(0.001);
    for (let t = 0; t < 30; t += 0.5) expect(Math.abs(idleTurn(t, false))).toBeLessThanOrEqual(0.55);
  });
});

describe('mug in full screen', () => {
  it('keeps the zoom between the whole mug and a close look at the print', () => {
    expect(clampZoom(0.4)).toBe(ZOOM_RANGE.min);
    expect(clampZoom(9)).toBe(ZOOM_RANGE.max);
    expect(clampZoom(Number.NaN)).toBe(1);
    expect(clampZoom(2)).toBe(2);
  });

  it('steps in and out with the buttons and snaps back to the whole mug', () => {
    let zoom = 1;
    const steps: number[] = [];
    for (let i = 0; i < 6; i++) steps.push((zoom = zoomStep(zoom, 1)));
    expect(steps[0]).toBeCloseTo(1.5);
    expect(steps.at(-1)).toBe(ZOOM_RANGE.max);
    // Three steps out from the closest view land exactly on the whole mug, not on 1.04.
    for (let i = 0; i < 4; i++) zoom = zoomStep(zoom, -1);
    expect(zoom).toBe(1);
    expect(zoomStep(1, -1)).toBe(1);
    expect(zoomStep(1.4, -1)).toBe(1);
  });

  it('zooms with two fingers by how far they spread', () => {
    expect(pinchZoom(1, 100, 200)).toBeCloseTo(2);
    expect(pinchZoom(2, 200, 100)).toBeCloseTo(1);
    expect(pinchZoom(3, 100, 400)).toBe(ZOOM_RANGE.max);
    expect(pinchZoom(1.5, 0, 120)).toBe(1.5);
  });

  it('moves the close view up and down only as far as the mug reaches', () => {
    expect(panLimit(1, 2)).toBe(0);
    expect(clampPan(0.5, 1, 2)).toBe(0);
    expect(panLimit(2, 2)).toBeCloseTo(0.5);
    expect(clampPan(0.9, 2, 2)).toBeCloseTo(0.5);
    expect(clampPan(-0.9, 2, 2)).toBeCloseTo(-0.5);
    expect(clampPan(0.2, 2, 2)).toBeCloseTo(0.2);
  });

  it('looks at the whole mug from afar and at the print up close', () => {
    const frame = { x: 0.55, y: 0.4 };
    expect(zoomFocus(1, frame, 0.5, 0)).toEqual(frame);
    const close = zoomFocus(ZOOM_RANGE.max, frame, 0.5, 0);
    // Closer: the handle side drops out of view and the print band comes to the middle.
    expect(close.x).toBeLessThan(frame.x / 2);
    expect(Math.abs(close.y - 0.5)).toBeLessThan(Math.abs(frame.y - 0.5) / 2);
    expect(zoomFocus(2, frame, 0.5, 0.1).y).toBeCloseTo(zoomFocus(2, frame, 0.5, 0).y + 0.1);
  });

  it('covers the whole screen and leaves every finger to the mug', () => {
    const css = readFileSync('src/mug/mugStudio.css', 'utf8');
    const full = css.slice(css.indexOf('\n.mug-view-3d.is-full {'));
    expect(full.slice(0, full.indexOf('}'))).toMatch(/position: fixed;[\s\S]*inset: 0;/);
    expect(css).toContain('.mug-view-3d.is-full .mug-canvas { touch-action: none;');
    expect(css).toContain('env(safe-area-inset-top)');
  });
});

describe('title on the mug', () => {
  // A plain stand-in for the canvas: every character is 0.55 of the font size wide.
  const measure = (text: string, size: number) => text.length * size * 0.55;
  const width = mugLayout('panorama').heading.width;
  const fitsIn = (fit: TitleFit, w: number) => fit.lines.every((line) => measure(line, fit.size) <= w);

  it('keeps a short title on one line, as large as before', () => {
    expect(fitTitle('Unser Klammtag', width, measure, TITLE_SIZES.panorama)).toEqual({ lines: ['Unser Klammtag'], size: 66 });
  });

  it('sets a long title on two lines of about equal length instead of cutting it', () => {
    const title = 'AB3 - Gasthaus Lindenmühle bis Oberdorf';
    const fit = fitTitle(title, width, measure, TITLE_SIZES.panorama);
    expect(fit.lines).toEqual(['AB3 - Gasthaus', 'Lindenmühle bis Oberdorf']);
    // A little below the largest two-line size: the middle of the 19 cm print is 640 px wide.
    expect(fit.size).toBe(48);
    expect(fit.lines.join(' ')).toBe(title);
    expect(fitsIn(fit, width)).toBe(true);
  });

  it('never starts the second line with a dash', () => {
    for (const title of ['AB3 – Lindenmühle', 'Tag 2 – Über den Grat zur Hütte am See', 'X - Y - Z - Höhenweg mit Blick ins Tal']) {
      const fit = fitTitle(title, 400, measure, TITLE_SIZES.panorama);
      expect(fit.lines.length, title).toBe(2);
      expect(fit.lines[1], title).not.toMatch(/^[-–—]/);
      expect(fitsIn(fit, 400), title).toBe(true);
    }
  });

  it('cuts only a title too long even for two lines, at the end', () => {
    const title = 'Große Runde vom Bahnhof über alle sieben Gipfel des Kamms bis zur Hütte und zurück ins Tal';
    const fit = fitTitle(title, width, measure, TITLE_SIZES.panorama);
    expect(fit.size).toBe(TITLE_SIZES.panorama.min);
    expect(fit.lines.length).toBe(2);
    expect(fit.lines[0].endsWith('…')).toBe(false);
    expect(fit.lines[1].endsWith('…')).toBe(true);
    expect(fitsIn(fit, width)).toBe(true);
    // One very long word: one line, cut.
    const word = fitTitle('Donaudampfschifffahrtsgesellschaftskapitänsmützenrundweg', width, measure, TITLE_SIZES.panorama);
    expect(word.lines.length).toBe(1);
    expect(word.lines[0].endsWith('…')).toBe(true);
    expect(fitsIn(word, width)).toBe(true);
  });

  it('has room for two lines in the panorama and moves the enamel profile down only a little', () => {
    const two = (format: 'panorama' | 'emaille'): TitleFit => ({ lines: ['a', 'b'], size: TITLE_SIZES[format].twoLineMax });
    const panorama = mugLayout('panorama');
    expect(headingHeight('panorama', two('panorama'), true)).toBeLessThanOrEqual(panorama.heading.height);
    expect(profileBelow(panorama.profile, panorama.heading.y + headingHeight('panorama', two('panorama'), true))).toBe(panorama.profile);
    // The enamel mug: one line fits its box as before; two lines push the profile down.
    const emaille = mugLayout('emaille');
    expect(headingHeight('emaille', { lines: ['a'], size: 60 }, true)).toBeLessThanOrEqual(emaille.heading.height);
    expect(profileBelow(emaille.profile, emaille.heading.y + headingHeight('emaille', { lines: ['a'], size: 60 }, true))).toBe(emaille.profile);
    const profile = profileBelow(emaille.profile, emaille.heading.y + headingHeight('emaille', two('emaille'), true));
    expect(profile.y).toBeGreaterThan(emaille.profile.y);
    expect(profile.y + profile.height).toBe(emaille.profile.y + emaille.profile.height);
    expect(profile.height).toBeGreaterThanOrEqual(150);
    expect(insideSafe(profile, emaille)).toBe(true);
  });
});

describe('landscape under the route', () => {
  const points = climb();

  it('starts with the day landscape and offers contour lines plus three lights', () => {
    const tour = { name: 'Wank', points };
    expect(defaultDesign(tour, mugFacts(tour)).ground).toBe('day');
    expect(Object.keys(MUG_GROUNDS)).toEqual(['lines', 'day', 'golden', 'moon']);
    expect(MUG_GROUNDS.moon.label).toBe('Mondlicht');
    expect(readFileSync(new URL('./mugStudio.ts', import.meta.url), 'utf8')).not.toContain('requestFullscreen');
    expect(readFileSync(new URL('./mugPreview.ts', import.meta.url), 'utf8')).not.toContain('requestFullscreen');
    // Light from the north-west, as on maps; the golden hour low, the moon in between.
    for (const light of Object.values(MOOD_LIGHT)) {
      expect(light.azimuth).toBeGreaterThanOrEqual(270);
      expect(light.azimuth).toBeLessThanOrEqual(337.5);
    }
    expect(MOOD_LIGHT.golden.altitude).toBeLessThan(MOOD_LIGHT.moon.altitude);
    expect(MOOD_LIGHT.moon.altitude).toBeLessThan(MOOD_LIGHT.day.altitude);
  });

  it('keeps room for the sources at the bottom of a landscape', () => {
    for (const format of ['panorama', 'emaille'] as const) {
      const route = mugLayout(format).route;
      const scale = routeScale(format);
      expect(routeBox(route, false, scale)).toEqual(route);
      const box = routeBox(route, true, scale);
      expect(box).toMatchObject({ x: route.x, y: route.y, width: route.width });
      expect(box.height).toBe(route.height - creditSpace(scale));
      // Three lines of at least 15 px (heights, land cover, map).
      expect(creditSpace(scale)).toBeGreaterThanOrEqual(3 * 15 * 1.3);
    }
  });

  it('fits the route above the sources when a landscape lies under it', () => {
    const route = mugLayout('panorama').route;
    const plain = routeFit(points, 'panorama');
    const onPicture = routeFit(points, 'panorama', 'moon');
    const lowest = (fit: typeof plain) => Math.max(...points.map((p) => fit.project(p)[1]));
    expect(lowest(plain)).toBeLessThanOrEqual(route.y + route.height - 70 + 1e-6);
    expect(lowest(onPicture)).toBeLessThanOrEqual(route.y + route.height - creditSpace(1) - 70 + 1e-6);
    expect(routeFit(points, 'panorama', 'day')).toMatchObject({ metresPerPixel: onPicture.metresPerPixel });
  });

  it('finds the place of each pixel of the route zone again', () => {
    for (const format of ['panorama', 'emaille'] as const) {
      const fit = routeFit(points, format, 'day');
      for (const point of [points[0], points[20], points[40]]) {
        const [x, y] = fit.project(point);
        const back = fit.unproject(x, y);
        expect(back.lat).toBeCloseTo(point.lat, 9);
        expect(back.lon).toBeCloseTo(point.lon, 9);
      }
      // Up is north, right is east.
      const [x, y] = fit.project(points[0]);
      expect(fit.unproject(x, y - 10).lat).toBeGreaterThan(points[0].lat);
      expect(fit.unproject(x + 10, y).lon).toBeGreaterThan(points[0].lon);
    }
  });

  it('takes the box around the four corners of a picture', () => {
    const rect = viewRect([
      { east: -501, north: 300 }, { east: 499, north: 301 }, { east: 501, north: -299 }, { east: -499, north: -300 },
    ]);
    expect(rect).toEqual({ west: -500, east: 500, south: -299.5, north: 300.5 });
  });

  it('turns a picture into moonlight: dark stays night blue, bright turns silver, colours stay apart', () => {
    const pixels = new Uint8ClampedArray([
      0, 0, 0, 255,
      255, 255, 255, 255,
      40, 110, 40, 200, // forest
      60, 90, 150, 255, // water
    ]);
    gradeMoonlight(pixels);
    const [black, white, forest, water] = [0, 4, 8, 12].map((i) => Array.from(pixels.slice(i, i + 4)));
    expect(black.slice(0, 3)).toEqual([14, 25, 45]);
    expect(white[2]).toBeGreaterThan(white[0]);
    expect(white[0]).toBeGreaterThan(180);
    // Blue above red everywhere: it is night.
    for (const pixel of [black, white, forest, water]) expect(pixel[2]).toBeGreaterThan(pixel[0]);
    // A little of the own colour is left: forest greener than water, water bluer than forest.
    expect(forest[1] - forest[2]).toBeGreaterThan(water[1] - water[2]);
    // Transparency is left alone.
    expect(forest[3]).toBe(200);
  });

  it('names the sources of a landscape', () => {
    expect(groundCredit('Höhen: A', null)).toBe('Höhen: A');
    expect(groundCredit('Höhen: A', 'Landbedeckung: B · Karte: C')).toBe('Höhen: A · Landbedeckung: B · Karte: C');
  });
});

describe('mug studio layout', () => {
  // A long tour name once made the studio wider than a phone in portrait: a plain grid column grows to the
  // title's width. The real check is in the browser; this keeps the rules that prevent it.
  const css = readFileSync('src/mug/mugStudio.css', 'utf8');
  const rule = (selector: string): string => {
    const start = css.indexOf(`\n${selector} {`);
    expect(start, selector).toBeGreaterThanOrEqual(0);
    return css.slice(start, css.indexOf('}', start));
  };

  it('keeps every grid column of the studio no wider than the screen', () => {
    for (const selector of ['.mug-box', '.mug-main', '.mug-stage', '.mug-panel']) {
      expect(rule(selector), selector).toContain('grid-template-columns: minmax(0, 1fr);');
    }
    expect(rule('.mug-formats')).toContain('grid-template-columns: repeat(2, minmax(0, 1fr));');
  });

  it('lets the fieldsets and inputs shrink', () => {
    expect(rule('.mug-group')).toContain('min-width: 0;');
    expect(rule('.mug-field input')).toContain('min-width: 0;');
  });
});
