import { describe, expect, it } from 'vitest';
import { parseGpx, xmlText } from './gpx';
import { CLIMB_THRESHOLD, fillHeights, prepareTrack, simplifyTrack, TourGeometry, type TourPoint } from './tour';
import { ACTIVE_TOUR_KEY, decodeTour, encodeTour, MAX_TOURS, TourStore, TOURS_KEY, tourName } from './tourStore';

const KOMOOT = `<?xml version='1.0' encoding='UTF-8'?>
<gpx version="1.1" creator="https://www.komoot.de" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>Wank – Runde von Garmisch</name>
    <author><link href="https://www.komoot.de"><text>komoot</text><type>text/html</type></link></author>
  </metadata>
  <trk>
    <name>Wank &amp; Eckbauer – Runde</name>
    <trkseg>
      <trkpt lat="47.492046" lon="11.100524"><ele>708.2</ele><time>2026-12-05T08:00:00Z</time></trkpt>
      <trkpt lat="47.493000" lon="11.103000"><ele>720.5</ele></trkpt>
      <trkpt lat='47.494100' lon='11.106000'><ele>745</ele></trkpt>
      <trkpt lon="11.106000" lat="47.494100"><ele>745</ele></trkpt>
      <trkpt lat="47.495500" lon="11.109200"/>
      <trkpt lat="47.497000" lon="11.112000"><ele>790.1</ele></trkpt>
    </trkseg>
  </trk>
</gpx>`;

/** A straight line of `n` points going north from Garmisch, about 11.1 m apart, with given heights. */
function line(n: number, ele: (i: number) => number | null = () => 700): TourPoint[] {
  return Array.from({ length: n }, (_, i) => ({ lat: 47.49 + i * 0.0001, lon: 11.1, ele: ele(i) }));
}

describe('GPX', () => {
  it('reads a Komoot track: name, points in order, heights, duplicates merged', () => {
    const gpx = parseGpx(KOMOOT);
    expect(gpx.name).toBe('Wank & Eckbauer – Runde');
    expect(gpx.points).toHaveLength(5);
    expect(gpx.points[0]).toEqual({ lat: 47.492046, lon: 11.100524, ele: 708.2, time: Date.UTC(2026, 11, 5, 8) });
    expect(gpx.points[2]).toEqual({ lat: 47.4941, lon: 11.106, ele: 745 });
    expect(gpx.points[3].ele).toBeNull();
  });

  it('falls back to route points, the file name and namespaced tags', () => {
    const route = parseGpx(`<gpx:gpx xmlns:gpx="http://www.topografix.com/GPX/1/1"><gpx:metadata><gpx:name><![CDATA[Über den Grat]]></gpx:name></gpx:metadata>
      <gpx:rte><gpx:rtept lat="47.1" lon="11.1"></gpx:rtept><gpx:rtept lat="47.2" lon="11.2"/></gpx:rte></gpx:gpx>`);
    expect(route.name).toBe('Über den Grat');
    expect(route.points.map((p) => [p.lat, p.lon, p.ele])).toEqual([[47.1, 11.1, null], [47.2, 11.2, null]]);
  });

  it('ignores waypoints and says what is wrong with other files', () => {
    const withWaypoints = parseGpx(`<gpx><wpt lat="1" lon="1"><name>Hütte</name></wpt><trk><trkseg><trkpt lat="47" lon="11"/><trkpt lat="47.01" lon="11"/></trkseg></trk></gpx>`);
    expect(withWaypoints.name).toBeNull();
    expect(withWaypoints.points).toHaveLength(2);
    expect(() => parseGpx('{"format":"bergfuchs-eigene-ziele"}')).toThrow('keine GPX-Datei');
    expect(() => parseGpx('<gpx><wpt lat="47" lon="11"/></gpx>')).toThrow('nur Wegpunkte');
    expect(() => parseGpx('<gpx><trk><trkseg><trkpt lat="95" lon="11"/></trkseg></trk></gpx>')).toThrow('keine Strecke');
  });

  it('decodes entities and character references in names', () => {
    expect(xmlText(' Gipfel&#xFC;berschreitung &lt;3&gt; &#8211; x ')).toBe('Gipfelüberschreitung <3> – x');
  });
});

describe('preparing a track', () => {
  it('interpolates missing heights along the way and keeps none if there are none', () => {
    const filled = fillHeights([
      { lat: 47, lon: 11, ele: null }, { lat: 47.001, lon: 11, ele: 100 }, { lat: 47.002, lon: 11, ele: null },
      { lat: 47.004, lon: 11, ele: 130 }, { lat: 47.005, lon: 11, ele: null },
    ]);
    expect(filled.map((p) => Math.round(p.ele!))).toEqual([100, 100, 110, 130, 130]);
    expect(fillHeights([{ lat: 47, lon: 11, ele: null }, { lat: 47.1, lon: 11, ele: null }]).every((p) => p.ele === null)).toBe(true);
  });

  it('drops points on a straight line but keeps corners and height changes', () => {
    expect(simplifyTrack(line(50), 2)).toHaveLength(2);
    const corner = [...line(10), { lat: 47.4909, lon: 11.101, ele: 700 }];
    expect(simplifyTrack(corner, 2)).toHaveLength(3);
    const bump = line(21, (i) => (i === 10 ? 760 : 700));
    expect(simplifyTrack(bump, 2).map((p) => p.ele)).toContain(760);
  });

  it('stays below the point limit for very long tracks', () => {
    const wiggly = Array.from({ length: 20_000 }, (_, i) => ({ lat: 47 + i * 0.00005, lon: 11 + Math.sin(i / 3) * 0.0002, ele: 600 + Math.sin(i / 50) * 40 }));
    const prepared = prepareTrack(wiggly, 3_000);
    expect(prepared.length).toBeLessThanOrEqual(3_000);
    expect(prepared[0]).toEqual(wiggly[0]);
    expect(prepared[prepared.length - 1]).toEqual(wiggly[wiggly.length - 1]);
  });
});

describe('tour geometry', () => {
  it('measures length, ascent and descent with a little hysteresis against noise', () => {
    // 1.1 km north: up 100 m, down 50 m, with ±1 m noise that must not count.
    const tour = new TourGeometry(line(101, (i) => (i <= 50 ? 700 + 2 * i : 800 - (i - 50)) + (i % 2 ? 1 : -1)));
    expect(tour.length).toBeCloseTo(1_113, -1);
    expect(tour.ascent).toBeGreaterThan(97);
    expect(tour.ascent).toBeLessThan(103);
    expect(tour.descent).toBeGreaterThan(46);
    expect(tour.descent).toBeLessThan(53);
    expect(tour.minEle).toBe(699);
    expect(tour.maxEle).toBe(800);
    expect(CLIMB_THRESHOLD).toBeGreaterThan(2);
  });

  it('finds where a position lies on the tour and what is left', () => {
    const tour = new TourGeometry(line(101, (i) => 700 + i));
    // 30 m east of the point 55 m along.
    const here = tour.locate(47.49 + 0.0005, 11.1 + 30 / (111_320 * Math.cos(47.49 * Math.PI / 180)));
    expect(here!.along).toBeCloseTo(55.66, 0);
    expect(here!.offset).toBeCloseTo(30, 0);
    const rest = tour.rest(here!.along);
    expect(rest.distance).toBeCloseTo(tour.length - 55.66, 0);
    expect(rest.ascent).toBeGreaterThan(90);
    expect(rest.descent).toBe(0);
    expect(tour.at(tour.length / 2).ele).toBeCloseTo(750, 0);
  });

  it('follows the passage nearest to the last position on an out-and-back tour', () => {
    const out = line(51);
    const tour = new TourGeometry([...out, ...out.slice(0, -1).reverse()]);
    const lat = 47.49 + 0.002; // 222 m from the start, passed on the way out and back.
    expect(tour.locate(lat, 11.1)!.along).toBeCloseTo(222.6, 0);
    expect(tour.locate(lat, 11.1, 820)!.along).toBeCloseTo(tour.length - 222.6, 0);
    expect(tour.locate(lat, 11.1, 300)!.along).toBeCloseTo(222.6, 0);
  });

  it('has no heights to show when the file had none', () => {
    const tour = new TourGeometry(line(5, () => null));
    expect(tour.hasHeights).toBe(false);
    expect(tour.rest(10)).toMatchObject({ ascent: null, descent: null });
  });
});

class MemoryStorage {
  data = new Map<string, string>();
  quota = Infinity;
  getItem(key: string) { return this.data.get(key) ?? null; }
  setItem(key: string, value: string) {
    if (value.length > this.quota) throw new DOMException('full', 'QuotaExceededError');
    this.data.set(key, value);
  }
  removeItem(key: string) { this.data.delete(key); }
}

describe('tour store', () => {
  const gpx = parseGpx(KOMOOT);

  it('encodes compactly and decodes to a metre and a decimetre', () => {
    const tour = { id: 'tour:x', name: 'T', created: '2026-12-05T00:00:00.000Z', points: line(3, (i) => 700.04 + i) };
    const stored = encodeTour(tour);
    expect(stored.d.slice(3)).toEqual([10, 0, 10, 10, 0, 10]);
    const back = decodeTour(stored);
    back.points.forEach((p, i) => {
      expect(p.lat).toBeCloseTo(tour.points[i].lat, 5);
      expect(p.ele).toBeCloseTo(tour.points[i].ele!, 1);
    });
  });

  it('lends itself to a film: empty, in memory, and the device untouched afterwards', () => {
    const storage = new MemoryStorage();
    const store = new TourStore(storage);
    const own = store.add(gpx, 'wank.gpx');
    const before = new Map(storage.data);
    store.borrow();
    expect(store.borrowed).toBe(true);
    expect(store.list()).toEqual([]);
    expect(store.active()).toBeNull();
    // Even past MAX_TOURS nothing of the device's tours goes.
    for (let i = 0; i <= MAX_TOURS; i++) store.add(gpx, `film-${i}.gpx`);
    expect(store.list()).toHaveLength(MAX_TOURS);
    store.setActive(null);
    expect(storage.data).toEqual(before);
    store.giveBack();
    expect(store.borrowed).toBe(false);
    expect(store.list().map((tour) => tour.id)).toEqual([own.tour.id]);
    expect(store.active()?.id).toBe(own.tour.id);
    expect(storage.data).toEqual(before);
  });

  it('keeps tours across restarts, newest first, the new one active', () => {
    const storage = new MemoryStorage();
    const store = new TourStore(storage);
    const first = store.add(gpx, 'wank.gpx');
    const second = store.add({ name: null, points: gpx.points }, 'Mein_Weg.gpx');
    expect(first.stored).toBe(true);
    expect(second.tour.name).toBe('Mein Weg');
    const again = new TourStore(storage);
    expect(again.list().map((t) => t.name)).toEqual(['Mein Weg', 'Wank & Eckbauer – Runde']);
    expect(again.active()?.id).toBe(second.tour.id);
    expect(again.active()?.points).toHaveLength(second.tour.points.length);
    expect(storage.getItem(ACTIVE_TOUR_KEY)).toBe(second.tour.id);
  });

  it('switches, hides, renames and deletes tours', () => {
    const storage = new MemoryStorage();
    const store = new TourStore(storage);
    const a = store.add(gpx).tour;
    const b = store.add(gpx).tour;
    store.setActive(a.id);
    expect(new TourStore(storage).active()?.id).toBe(a.id);
    store.setActive(null);
    expect(new TourStore(storage).active()).toBeNull();
    expect(store.rename(b.id, '  Neuer\nName ')).toBe(true);
    expect(new TourStore(storage).list()[0].name).toBe('Neuer Name');
    store.setActive(b.id);
    expect(store.remove(b.id)).toBe(true);
    expect(store.active()).toBeNull();
    expect(new TourStore(storage).list().map((t) => t.id)).toEqual([a.id]);
  });

  it('applies writes from two tabs to the latest shared list', async () => {
    const storage = new MemoryStorage();
    const first = new TourStore(storage);
    const second = new TourStore(storage);
    const [a, b] = await Promise.all([
      first.edit(() => first.add({ ...gpx, name: 'Nord' }).tour),
      second.edit(() => second.add({ ...gpx, name: 'Süd' }).tour),
    ]);
    expect(first.list().map((tour) => tour.name).sort()).toEqual(['Nord', 'Süd']);
    await first.edit(() => first.remove(a.id));
    await second.edit(() => second.rename(b.id, 'Südufer'));
    expect(new TourStore(storage).list().map((tour) => tour.name)).toEqual(['Südufer']);
  });

  it('makes room for a new tour when the limit or the storage is full', () => {
    const storage = new MemoryStorage();
    const store = new TourStore(storage);
    for (let i = 0; i < MAX_TOURS; i += 1) store.add(gpx);
    expect(store.add(gpx).dropped).toBe(1);
    expect(store.list()).toHaveLength(MAX_TOURS);
    storage.quota = storage.getItem(TOURS_KEY)!.length - 100;
    const full = store.add(gpx);
    expect(full.stored).toBe(true);
    expect(full.dropped).toBeGreaterThanOrEqual(2);
  });

  it('still shows a tour for the session when the browser stores nothing', () => {
    const storage = new MemoryStorage();
    storage.quota = 10;
    const store = new TourStore(storage);
    const result = store.add(gpx);
    expect(result.stored).toBe(false);
    expect(store.active()?.id).toBe(result.tour.id);
    expect(new TourStore(null).add(gpx).stored).toBe(false);
  });

  it('names a tour without a name from the file or the date', () => {
    expect(tourName({ name: null, points: [] }, 'Zugspitze_über_Höllental.gpx')).toBe('Zugspitze über Höllental');
    expect(tourName({ name: '  ', points: [] }, '', new Date(2026, 11, 5))).toBe('Tour vom 5.12.2026');
  });
});
