import { describe, expect, it } from 'vitest';
import { chooseHighlight, directFilm, FILM, filmFacts, spread, type FilmScript, type MemoryFilmDuration } from './director';
import { drapeTour } from './drape';
import { DRONE_LOOK, droneLook, withFilmHorizon } from './filmHorizon';
import { clearView, DRONE, FLIGHT, flightDistance, planFlight, portraitScale, seesWay, viewDistance } from './flightPath';
import { fromLocal } from './localFrame';
import { cameraPosition, ORBIT_LIMITS, safeCameraPosition } from './orbit';
import { overviewState, tourFrame } from './tourFrame';

const center = { lat: 47.47, lon: 11.1 };
const tourOf = (points: [number, number][]) => points.map(([east, north]) => fromLocal(center, east, north));
/** Portrait, as the video. */
const ASPECT = 720 / 1280;

function setup(points: [number, number][], height: (x: number, north: number) => number, photos: number[] = [], seconds?: MemoryFilmDuration) {
  const ground = (x: number, z: number) => height(x, -z);
  const geo = tourOf(points);
  const line = drapeTour(geo, center, 10, height);
  const overview = overviewState(tourFrame(geo), ground, 200, ASPECT);
  return { line, ground, script: directFilm({ line, ground, aspect: ASPECT, overview, photos, seconds }) };
}

const frames = (script: FilmScript) => Array.from({ length: script.duration * FILM.fps + 1 }, (_, i) => script.frameAt(i / FILM.fps));

describe('memory film director', () => {
  it('makes 60 seconds with 36 seconds for the two rides', () => {
    const { script } = setup([[0, 0], [6_000, 0]], () => 400);
    expect(script.duration).toBe(60);
    expect(script.acts.map((act) => act.name)).toEqual(['auftakt', 'reise', 'hoehepunkt', 'finale', 'abspann']);
    expect(script.acts[0].start).toBe(0);
    expect(script.acts.at(-1)!.end).toBeCloseTo(60, 9);
    for (let k = 1; k < script.acts.length; k += 1) expect(script.acts[k].start).toBeCloseTo(script.acts[k - 1].end, 9);
    const length = (name: string) => script.acts.find((act) => act.name === name)!;
    expect(length('auftakt').end - length('auftakt').start).toBe(FILM.opening);
    expect(length('hoehepunkt').end - length('hoehepunkt').start).toBe(FILM.highlight);
    expect(length('abspann').end - length('abspann').start).toBe(FILM.closing);
    expect(length('finale').end - length('reise').start - FILM.highlight).toBeCloseTo(36, 9);
    // Flat and one way: the middle; both rides equally long.
    expect(script.highlight.kind).toBe('middle');
    expect(script.highlight.along).toBeCloseTo(3_000, 0);
    expect(length('reise').end - length('reise').start).toBeCloseTo(length('finale').end - length('finale').start, 6);
  });

  it('fits a compact itinerary and three photo stops into exactly 30 seconds', () => {
    const { script } = setup([[0, 0], [6_000, 0]], () => 400, [900, 2_500, 5_200], 30);
    expect(script.duration).toBe(30);
    expect(script.acts.at(-1)).toMatchObject({ start: 26, end: 30 });
    const seen = new Set(frames(script).flatMap(({ moment }) => moment?.weight === 1 ? [moment.index] : []));
    expect([...seen]).toEqual([0, 1, 2]);
  });

  it('holds a separate midpoint long enough to read its caption without dropping photos or extending the film', () => {
    const geo = tourOf([[0, 0], [9_100, 0]]);
    const ground = () => 55;
    const line = drapeTour(geo, center, 15, ground);
    const midpoint = line.length / 2;
    const script = directFilm({
      line, ground, aspect: ASPECT, overview: overviewState(tourFrame(geo), ground, 200, ASPECT),
      photos: [0, 2_500, midpoint, 6_700, 9_000], seconds: 30, viewpoint: 8_300, pauseAt: midpoint,
    });
    const pictures = frames(script);
    expect(script.acts.at(-1)?.end).toBeCloseTo(30, 8);
    expect(pictures.filter(({ along, moment }) => along === midpoint && !moment).length).toBeGreaterThanOrEqual(34);
    expect(new Set(pictures.flatMap(({ moment }) => moment?.weight === 1 ? [moment.index] : []))).toEqual(new Set([0, 1, 2, 3, 4]));
  });

  it('rides from the start to the high point and on to the finish', () => {
    const { script } = setup([[0, 0], [6_000, 0]], () => 400);
    const at = (time: number) => script.frameAt(time);
    const reise = script.acts[1];
    const finale = script.acts[3];
    expect(at(reise.start).along).toBeCloseTo(0, 3);
    expect(at(reise.end - 1e-6).along).toBeCloseTo(3_000, 0);
    expect(at(script.acts[2].start + 4).along).toBeCloseTo(3_000, 0);
    expect(at(finale.end - 1e-6).along).toBeCloseTo(6_000, 0);
    // No marker over the wide views.
    expect(at(1).along).toBeNull();
    expect(at(59).along).toBeNull();
    // Onwards only.
    let last = -1;
    for (let t = reise.start; t < finale.end; t += 0.1) {
      const along = at(t).along!;
      expect(along).toBeGreaterThanOrEqual(last - 1e-6);
      last = along;
    }
  });

  it('takes the summit as the high point, and rides longer where the way is longer', () => {
    const hill = (x: number) => 600 + 450 * Math.exp(-(((x - 4_200) / 700) ** 2));
    const { script } = setup([[0, 0], [6_000, 0]], hill);
    expect(script.highlight.kind).toBe('summit');
    expect(script.highlight.along).toBeGreaterThan(4_100);
    expect(script.highlight.along).toBeLessThan(4_300);
    const [, reise, , finale] = script.acts;
    expect(reise.end - reise.start).toBeGreaterThan(finale.end - finale.start);
  });

  it('takes the far end of a flat round tour', () => {
    const { line } = setup([[0, 0], [2_000, 0], [2_000, 2_000], [0, 2_000], [0, 0]], () => 300);
    const highlight = chooseHighlight(line);
    expect(highlight.kind).toBe('turn');
    expect(highlight.along).toBeCloseTo(4_000, -1);
  });

  it('leaves out the finale when the tour ends on the summit', () => {
    const climb = (x: number) => 500 + x * 0.25;
    const { script } = setup([[0, 0], [4_000, 0]], climb);
    expect(script.highlight.kind).toBe('summit');
    expect(script.acts.map((act) => act.name)).toEqual(['auftakt', 'reise', 'hoehepunkt', 'abspann']);
    expect(script.acts[1].end - script.acts[1].start).toBeCloseTo(36, 9);
  });

  it('keeps the camera above the ground with a free view, and moves it smoothly', () => {
    // A massif behind the tour, a ridge across it, the summit of the tour on the ridge.
    const height = (x: number, north: number) =>
      600 + 1_800 * Math.exp(-(((x - 2_000) / 900) ** 2 + ((north + 900) / 700) ** 2)) + 900 * Math.exp(-(((x - 4_200) / 400) ** 2));
    const { script, ground } = setup([[0, 0], [1_500, 400], [3_000, -200], [4_200, 300], [6_000, 0]], height, [900, 2_600, 5_200]);
    const all = frames(script);
    let previous = all[0];
    for (const frame of all) {
      const camera = cameraPosition(frame.state);
      expect(clearView(frame.state.target, camera, ground)).toBe(true);
      const before = cameraPosition(previous.state);
      const step = Math.hypot(camera.x - before.x, camera.y - before.y, camera.z - before.z);
      // Fastest where the camera sinks from the wide view and rises back to it, and smooth there too.
      expect(step).toBeLessThan(0.08 * Math.max(frame.state.distance, previous.state.distance));
      const turn = Math.abs(((frame.state.heading - previous.state.heading + 540) % 360) - 180);
      expect(turn).toBeLessThan(5);
      previous = frame;
    }
  });

  it('stops at each photo once, in the order of the way, on the rides', () => {
    const hill = (x: number) => 600 + 450 * Math.exp(-(((x - 3_000) / 700) ** 2));
    // Photos come in out of order.
    const photos = [5_000, 1_000, 2_900, 4_000];
    const { script } = setup([[0, 0], [6_000, 0]], hill, photos);
    expect(script.photos).toEqual([1, 2, 3, 0]);
    const full = new Map<number, number>();
    for (const frame of frames(script)) {
      if (!frame.moment) continue;
      expect(['reise', 'finale']).toContain(frame.act);
      if (frame.moment.weight === 1 && !full.has(frame.moment.index)) full.set(frame.moment.index, frame.actTime);
    }
    expect([...full.keys()]).toEqual([1, 2, 3, 0]);
    // While a photo shows fully, the film stands at its place; photos close to each other are moved
    // apart a little so that each gets its stop, by far less than the camera's distance.
    const distance = script.plan.states[0].distance;
    for (const [index, along] of [[1, 1_000], [3, 4_000], [0, 5_000]] as const) {
      const time = frames(script).findIndex((frame) => frame.moment?.index === index && frame.moment.weight === 1) / FILM.fps;
      expect(Math.abs(script.frameAt(time).along! - along)).toBeLessThan(0.1 * distance);
    }
    // Just before the high point, a photo moves forward a little so that its stop fits.
    const near = setup([[0, 0], [6_000, 0]], hill, [2_900]).script;
    const time = frames(near).findIndex((frame) => frame.moment?.weight === 1) / FILM.fps;
    expect(Math.abs(near.frameAt(time).along! - 2_900)).toBeLessThan(60);
  });

  it.each([30, 60] as const)('shows all five photos with exact endpoint stops in a %i-second film', (seconds) => {
    const { script, line } = setup([[0, 0], [6_000, 0]], () => 400, [0, 800, 1_600, 2_500, 7_000], seconds);
    const holds = new Map<number, number | null>();
    for (const { moment, along } of frames(script)) {
      if (moment?.weight === 1 && !holds.has(moment.index)) holds.set(moment.index, along);
    }
    expect(script.duration).toBe(seconds);
    expect([...holds.keys()]).toEqual([0, 1, 2, 3, 4]);
    expect(holds.get(0)).toBe(0);
    expect(holds.get(4)).toBe(line.length);
  });

  it.each([30, 60] as const)('lowers the camera near halfway without covering a photo in a %i-second film', (seconds) => {
    const hill = (x: number) => 600 + 350 * Math.exp(-(((x - 4_200) / 700) ** 2));
    const { script, line, ground } = setup([[0, 0], [6_000, 0]], hill, [0, 1_600, 3_000, 4_200, 6_000], seconds);
    const withHorizon = withFilmHorizon(script.frameAt, script.acts.at(-1)!.start, line.length, ground);
    const lowered: number[] = [];
    for (const [i, original] of frames(script).entries()) {
      const current = withHorizon(i / FILM.fps);
      expect(current.along).toBe(original.along);
      expect(current.moment).toEqual(original.moment);
      if (original.moment || original.along === null) expect(current.state).toEqual(original.state);
      if (current.state.pitch >= 9 || current.along === null) continue;
      const eye = cameraPosition(current.state);
      const originalEye = safeCameraPosition(original.state, ground);
      expect(eye.x).toBeCloseTo(originalEye.x, 6);
      expect(eye.z).toBeCloseTo(originalEye.z, 6);
      expect(eye.y).toBeLessThan(originalEye.y);
      expect(eye.y).toBeGreaterThanOrEqual(ground(eye.x, eye.z) + ORBIT_LIMITS.clearance - 1e-6);
      lowered.push(current.along);
    }
    expect(lowered.length).toBeGreaterThan(FILM.fps / 2);
    expect(Math.min(...lowered.map((along) => Math.abs(along - line.length / 2)))).toBeLessThan(line.length * 0.22);
  });

  it('uses a shorter view at halfway when photos would push the longer view much farther away', () => {
    const frameAt = (seconds: number) => ({
      along: seconds * 100,
      state: { target: { x: seconds * 100, y: 0, z: 0 }, heading: 90, pitch: 30, distance: 800 },
      moment: (seconds >= 26 && seconds <= 29) || (seconds >= 32 && seconds <= 35) ? { index: 0, weight: 1, progress: 0.5 } : null,
    });
    const withHorizon = withFilmHorizon(frameAt, 60, 6_000, () => 0);
    expect(withHorizon(30.5).state.pitch).toBeLessThan(9);
    for (const t of [0, 20, 27, 33, 40, 60]) expect(withHorizon(t)).toEqual(frameAt(t));
  });

  it('looks toward the evening sun at a specified point on the route', () => {
    const frameAt = (seconds: number) => ({
      along: seconds * 150,
      state: { target: { x: seconds * 150, y: 0, z: 0 }, heading: 350, pitch: 30, distance: 800 },
      moment: null,
    });
    const withHorizon = withFilmHorizon(frameAt, 60, 9_000, () => 0, { along: 7_800, heading: 301 });
    const state = withHorizon(52).state;
    expect(state.heading).toBeCloseTo(301);
    expect(state.pitch).toBeCloseTo(7);
    expect(cameraPosition(state).x).toBeCloseTo(cameraPosition(frameAt(52).state).x);
    expect(withHorizon(30)).toEqual(frameAt(30));
  });

  it('reserves the highlight for a far viewpoint even in a short film with closing photos', () => {
    const geo = tourOf([[0, 0], [9_100, 0]]);
    const ground = () => 50;
    const line = drapeTour(geo, center, 10, ground);
    const overview = overviewState(tourFrame(geo), ground, 200, ASPECT);
    const script = directFilm({ line, ground, aspect: ASPECT, overview, photos: [500, 5_200], seconds: 30, afterSeconds: 4, viewpoint: 8_300 });
    const view = withFilmHorizon(script.frameAt, script.acts.at(-1)!.start, line.length, ground, { along: 8_300, heading: 302 });
    const ready = frames(script).map((_, i) => view(i / FILM.fps)).filter(({ along, state, moment }) =>
      along === 8_300 && state.pitch < 8 && Math.abs(state.heading - 302) < 6 && !moment);
    expect(ready.length).toBeGreaterThan(FILM.fps / 2);
  });

  it('spreads a choice over the whole list', () => {
    expect(spread([1, 2, 3, 4, 5, 6, 7], 3)).toEqual([1, 4, 7]);
    expect(spread([1, 2], 3)).toEqual([1, 2]);
    expect(spread([1, 2, 3], 1)).toEqual([2]);
    expect(spread([1, 2, 3], 0)).toEqual([]);
  });

  it('flies a long tour from farther back, at a calm pace', () => {
    const { script } = setup([[0, 0], [30_000, 5_000], [60_000, 0]], () => 350);
    const base = flightDistance(script.plan.length) * portraitScale(ASPECT);
    expect(script.plan.states[0].distance).toBeGreaterThan(base);
    expect(script.plan.states[0].distance).toBeLessThanOrEqual(3 * base + 1e-6);
    const reise = script.acts[1];
    for (let t = reise.start + 0.1; t < reise.end; t += 0.1) {
      const moved = script.frameAt(t).along! - script.frameAt(t - 0.1).along!;
      // At most the pace, with room for the speed-up at the start.
      expect(moved / 0.1).toBeLessThan(0.6 * script.plan.states[0].distance);
    }
  });

  it('counts the numbers as the tour sheet does, or from the landscape', () => {
    const { line } = setup([[0, 0], [3_000, 0]], (x) => 500 + x * 0.1);
    const own = filmFacts([{ ele: 500 }, { ele: 510 }, { ele: 505 }, { ele: 507 }, { ele: 520 }], line);
    // 500 → 510 (+10), down to 505 (counts as a turn), 507 is noise, then +15.
    expect(own.ascent).toBe(25);
    expect(own.highest).toBe(520);
    expect(own.length).toBeCloseTo(3_000, 0);
    const fromGround = filmFacts([{ ele: null }, { ele: null }], line);
    expect(fromGround.ascent).toBeCloseTo(300, 0);
    expect(fromGround.highest).toBeCloseTo(800, 0);
  });
});


describe('drone view', () => {
  const RAD = Math.PI / 180;
  const droneSetup = (points: [number, number][], height: (x: number, north: number) => number, photos: number[] = [], seconds?: MemoryFilmDuration) => {
    const ground = (x: number, z: number) => height(x, -z);
    const geo = tourOf(points);
    const line = drapeTour(geo, center, 10, height);
    const overview = overviewState(tourFrame(geo), ground, 200, ASPECT);
    const input = { line, ground, aspect: ASPECT, overview, photos, seconds };
    return { line, ground, above: directFilm(input), drone: directFilm({ ...input, view: 'drone' }) };
  };

  it('stands closer to the way than the view from above, never too close', () => {
    for (const length of [2_000, 12_000, 60_000]) {
      for (const aspect of [ASPECT, 16 / 9]) {
        const above = viewDistance(length, aspect);
        expect(above).toBeCloseTo(flightDistance(length) * portraitScale(aspect), 9);
        expect(viewDistance(length, aspect, 'drone')).toBe(Math.max(DRONE.minDistance, above * DRONE.distanceShare));
      }
    }
  });

  it('rides low and close behind the way, and keeps the wide views of the start and the end', () => {
    const { above, drone } = droneSetup([[0, 0], [6_000, 0]], () => 400);
    const ride = (script: FilmScript) => {
      const act = script.acts.find(({ name }) => name === 'reise')!;
      return script.frameAt((act.start + act.end) / 2).state;
    };
    expect(ride(drone).distance).toBeLessThan(ride(above).distance * 0.7);
    expect(ride(drone).pitch).toBeLessThan(DRONE.basePitch + 4);
    expect(ride(above).pitch).toBeGreaterThanOrEqual(FLIGHT.basePitch);
    expect(drone.frameAt(0).state).toEqual(above.frameAt(0).state);
    expect(drone.frameAt(drone.duration).state.distance).toBeCloseTo(above.frameAt(above.duration).state.distance, 6);
  });

  it('flies the whole tour low behind the way as well', () => {
    const ground = () => 400;
    const geo = tourOf([[0, 0], [12_000, 3_000]]);
    const line = drapeTour(geo, center, 10, () => 400);
    for (const aspect of [ASPECT, 16 / 9]) {
      const above = planFlight(line, ground, aspect);
      const drone = planFlight(line, ground, aspect, { view: 'drone' });
      expect(drone.duration).toBe(above.duration);
      for (const state of drone.states) {
        expect(state.pitch).toBeCloseTo(DRONE.basePitch, 6);
        expect(state.distance).toBeCloseTo(viewDistance(line.length, aspect, 'drone'), 6);
      }
      expect(above.states[0].pitch).toBeCloseTo(FLIGHT.basePitch, 6);
    }
  });

  it('keeps the camera above the ground with a free view just above the way among hills', () => {
    const height = (x: number, north: number) =>
      600 + 1_800 * Math.exp(-(((x - 2_000) / 900) ** 2 + ((north + 900) / 700) ** 2)) + 900 * Math.exp(-(((x - 4_200) / 400) ** 2));
    const { drone, ground } = droneSetup([[0, 0], [1_500, 400], [3_000, -200], [4_200, 300], [6_000, 0]], height, [900, 2_600, 5_200]);
    let previous = drone.frameAt(0);
    for (const frame of frames(drone)) {
      const camera = cameraPosition(frame.state);
      expect(seesWay(frame.state.target, camera, ground, 'drone')).toBe(true);
      const view = droneLook(frame.state, ground);
      // The gaze is lifted, the eye stays where the flight checked it.
      const eye = cameraPosition(view);
      const checked = safeCameraPosition(frame.state, ground);
      expect(Math.hypot(eye.x - checked.x, eye.y - checked.y, eye.z - checked.z)).toBeLessThan(1e-6);
      // Smooth: the rise back to the wide view starts closer than from above, so it is a little faster.
      const before = cameraPosition(previous.state);
      expect(Math.hypot(camera.x - before.x, camera.y - before.y, camera.z - before.z)).toBeLessThan(0.09 * Math.max(frame.state.distance, previous.state.distance));
      previous = frame;
    }
  });

  it('lets a low crest hide the way for a moment instead of tilting down steeply', () => {
    const ground = () => 400;
    const target = { x: 0, y: 402, z: 0 };
    // A wall 25 m high, 60 m behind the rider: the way itself is hidden, a point 30 m above it is not.
    const wall = (x: number, z: number) => 400 + (z > 50 && z < 70 ? 25 : 0);
    const camera = cameraPosition({ target, heading: 0, pitch: DRONE.basePitch, distance: 900 });
    expect(clearView(target, camera, ground)).toBe(true);
    expect(clearView(target, camera, wall)).toBe(false);
    expect(seesWay(target, camera, wall)).toBe(false);
    expect(seesWay(target, camera, wall, 'drone')).toBe(true);
    // A crest higher than that still makes the drone tilt.
    const crest = (x: number, z: number) => 400 + (z > 50 && z < 70 ? 60 : 0);
    expect(seesWay(target, camera, crest, 'drone')).toBe(false);
  });

  it('lifts the gaze so the horizon lies near the middle and the way below it, and leaves steep views alone', () => {
    const ground = () => 500;
    const target = { x: 0, y: 502, z: 0 };
    const low = droneLook({ target, heading: 40, pitch: DRONE.basePitch, distance: 900 }, ground);
    expect(low.pitch).toBeCloseTo(DRONE_LOOK.least, 6);
    expect(low.distance).toBe(900);
    expect(cameraPosition(low).y).toBeCloseTo(cameraPosition({ target, heading: 40, pitch: DRONE.basePitch, distance: 900 }).y, 6);
    // Portrait, vertical field of view 50°: the horizon a little above the middle, the way in the lower third.
    const half = Math.tan(25 * RAD);
    const horizon = 0.5 - (0.5 * Math.tan(low.pitch * RAD)) / half;
    const way = 0.5 + (0.5 * Math.tan((DRONE.basePitch - low.pitch) * RAD)) / half;
    expect(horizon).toBeGreaterThan(0.42);
    expect(horizon).toBeLessThan(0.5);
    expect(way).toBeGreaterThan(0.62);
    expect(way).toBeLessThan(0.75);
    // Higher: at most `drop` degrees; the wide views: unchanged.
    expect(droneLook({ target, heading: 40, pitch: 16, distance: 900 }, ground).pitch).toBeCloseTo(16 - DRONE_LOOK.drop, 6);
    const wide = { target, heading: 40, pitch: 38, distance: 40_000 };
    expect(droneLook(wide, ground)).toBe(wide);
    // Continuous in between.
    let last = droneLook({ target, heading: 40, pitch: 10, distance: 900 }, ground).pitch;
    for (let pitch = 10.1; pitch < 40; pitch += 0.1) {
      const next = droneLook({ target, heading: 40, pitch, distance: 900 }, ground).pitch;
      expect(Math.abs(next - last)).toBeLessThan(0.5);
      expect(next).toBeLessThanOrEqual(pitch + 1e-9);
      last = next;
    }
  });
});
