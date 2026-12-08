import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { announceDistance, Course, findTurns, turnKind, type CourseEvent } from './course';
import { COURSE_LINES } from './courseLines';
import { TourGeometry, type TourPoint } from './tour';
import { ON_TOUR } from './tourUi';

const LAT0 = 47.49;
const LON0 = 11.1;
const COS0 = Math.cos(LAT0 * Math.PI / 180);
/** A point `east` and `north` metres from Garmisch. */
const at = (east: number, north: number) => ({ lat: LAT0 + north / 111_320, lon: LON0 + east / (111_320 * COS0) });

/** A tour through the given corners (metres east, north), with a point every 10 m. */
function tourThrough(corners: [number, number][]): TourGeometry {
  const points: TourPoint[] = [];
  for (let c = 1; c < corners.length; c += 1) {
    const [x0, y0] = corners[c - 1];
    const [x1, y1] = corners[c];
    const steps = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 10));
    for (let s = c === 1 ? 0 : 1; s <= steps; s += 1) points.push({ ...at(x0 + (x1 - x0) * s / steps, y0 + (y1 - y0) * s / steps), ele: null });
  }
  return new TourGeometry(points);
}

/** 500 m north, then 500 m east. */
const ell = tourThrough([[0, 0], [0, 500], [500, 500]]);

/** Follows a list of positions like the tour bar does, one fix per second. */
class Walker {
  hint: number | null = null;
  time = 1_000_000;
  events: { kind: string; at: number; turn?: string }[] = [];
  readonly course: Course;

  constructor(readonly tour: TourGeometry, readonly accuracy = 8) {
    this.course = new Course(tour);
  }

  fix(east: number, north: number, seconds = 1): CourseEvent[] {
    this.time += seconds * 1_000;
    const here = at(east, north);
    const position = this.tour.locate(here.lat, here.lon, this.hint);
    if (position && position.offset <= ON_TOUR) this.hint = position.along;
    const events = this.course.step(here, position, this.accuracy, this.time, true);
    for (const event of events) this.events.push({ kind: event.kind, at: position!.along, turn: event.kind === 'turn' ? event.turn.kind : undefined });
    return events;
  }

  /** Waits without a new fix (the position stays). */
  wait(seconds: number, east: number, north: number): void {
    for (let s = 0; s < seconds; s += 1) {
      this.time += 1_000;
      const here = at(east, north);
      const position = this.tour.locate(here.lat, here.lon, this.hint);
      for (const event of this.course.step(here, position, this.accuracy, this.time, false)) this.events.push({ kind: event.kind, at: position!.along });
    }
  }

  /** Walks along a straight line at `speed` m/s. */
  walk(from: [number, number], to: [number, number], speed = 1.4): void {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const steps = Math.max(1, Math.round(length / speed));
    for (let s = 1; s <= steps; s += 1) this.fix(from[0] + (to[0] - from[0]) * s / steps, from[1] + (to[1] - from[1]) * s / steps);
  }
}

describe('course: bends of the line', () => {
  it('guides only as far as the end of the current recorded section', () => {
    const tour = new TourGeometry([
      { ...at(0, 0), ele: null }, { ...at(200, 0), ele: null },
      { ...at(200, 2_000), ele: null, breakBefore: true }, { ...at(220, 2_000), ele: null },
    ]);
    const walker = new Walker(tour);
    walker.walk([0, 0], [190, 0], 5);
    expect(walker.course.view.bearing).toBeCloseTo(90, 0);
    walker.fix(200, 0);
    expect(walker.course.view.bearing).toBeNull();
    expect(walker.course.view.state).toBe('on');
  });

  it('finds a right angle where it is, and says which way', () => {
    const turns = findTurns(ell);
    expect(turns).toHaveLength(1);
    expect(turns[0].along).toBeCloseTo(500, -1);
    expect(turns[0].angle).toBeCloseTo(90, 0);
    expect(turns[0].kind).toBe('right');
    const left = findTurns(tourThrough([[0, 0], [0, 300], [-300, 300]]));
    expect(left.map((t) => t.kind)).toEqual(['left']);
  });

  it('names slight and sharp bends, and the way back on an out-and-back tour', () => {
    const slight = findTurns(tourThrough([[0, 0], [0, 300], [300 * Math.sin(55 * Math.PI / 180), 300 + 300 * Math.cos(55 * Math.PI / 180)]]));
    expect(slight.map((t) => t.kind)).toEqual(['slight-right']);
    const sharp = findTurns(tourThrough([[0, 0], [0, 300], [300 * Math.sin(140 * Math.PI / 180), 300 + 300 * Math.cos(140 * Math.PI / 180)]]));
    expect(sharp.map((t) => t.kind)).toEqual(['sharp-right']);
    const back = findTurns(tourThrough([[0, 0], [0, 400], [0, 0]]));
    expect(back).toHaveLength(1);
    expect(back[0].kind).toBe('u-turn');
    expect(back[0].along).toBeCloseTo(400, -1);
    // A hairpin with 20 m between the legs is a sharp bend, no way back.
    const hairpin = findTurns(tourThrough([[0, 0], [0, 300], [20, 300], [20, 0]]));
    expect(hairpin.map((t) => t.kind)).toEqual(['sharp-right']);
  });

  it('keeps quiet on wiggles and gentle curves', () => {
    const wiggle: [number, number][] = Array.from({ length: 41 }, (_, i) => [i % 2 ? 4 : -4, i * 20]);
    expect(findTurns(tourThrough(wiggle))).toEqual([]);
    // A quarter circle with a radius of 300 m: some 470 m of gentle curve.
    const arc: [number, number][] = Array.from({ length: 31 }, (_, i) => [300 - 300 * Math.cos(i * Math.PI / 60), 300 * Math.sin(i * Math.PI / 60)]);
    expect(findTurns(tourThrough(arc))).toEqual([]);
    expect(findTurns(tourThrough([[0, 0], [0, 40]]))).toEqual([]);
  });

  it('counts a curve drawn out over 60 m by its whole angle', () => {
    const corners: [number, number][] = [[0, 0], [0, 200]];
    for (let i = 1; i <= 6; i += 1) corners.push([38.2 - 38.2 * Math.cos(i * Math.PI / 12), 200 + 38.2 * Math.sin(i * Math.PI / 12)]);
    corners.push([238.2, 238.2]);
    const turns = findTurns(tourThrough(corners));
    expect(turns).toHaveLength(1);
    expect(turns[0].kind).toBe('right');
  });

  it('sorts angles into words', () => {
    expect(turnKind(50, false)).toBe('slight-right');
    expect(turnKind(-80, false)).toBe('left');
    expect(turnKind(-130, false)).toBe('sharp-left');
    expect(turnKind(170, true)).toBe('u-turn');
    expect(turnKind(170, false)).toBe('sharp-right');
  });

  it('announces earlier the faster you go', () => {
    expect(announceDistance(null)).toBe(35);
    expect(announceDistance(1.3)).toBe(25);
    expect(announceDistance(6)).toBe(48);
    expect(announceDistance(30)).toBe(100);
  });
});

describe('course: following a tour', () => {
  it('says once that you are on the tour, then the bend ahead, once', () => {
    const walker = new Walker(ell);
    walker.fix(0, 5);
    expect(walker.events).toEqual([{ kind: 'joined', at: expect.closeTo(5, 0) }]);
    expect(walker.course.view.state).toBe('on');
    walker.walk([0, 5], [0, 480]);
    const turns = walker.events.filter((e) => e.kind === 'turn');
    expect(turns).toHaveLength(1);
    expect(turns[0].turn).toBe('right');
    // On foot some 25 m before the bend.
    expect(turns[0].at).toBeGreaterThan(470);
    expect(turns[0].at).toBeLessThan(480);
    expect(walker.course.view.turn?.turn.kind).toBe('right');
    expect(walker.course.view.turn?.distance).toBeCloseTo(20, -1);
    walker.walk([0, 480], [0, 500]);
    walker.walk([0, 500], [100, 500]);
    expect(walker.events.filter((e) => e.kind === 'turn')).toHaveLength(1);
    expect(walker.course.view.turn).toBeNull();
  });

  it('points along the tour, and back to it from beside it', () => {
    const walker = new Walker(ell);
    walker.walk([0, 0], [0, 100]);
    expect(walker.course.view.bearing).toBeCloseTo(0, 0);
    // Just before the bend the arrow already leans towards the new direction.
    walker.walk([0, 100], [0, 495]);
    expect(walker.course.view.bearing!).toBeGreaterThan(20);
    expect(walker.course.view.bearing!).toBeLessThan(90);
    // 60 m east of the line, back near the start: the arrow points west, a little north.
    const lost = new Walker(ell);
    lost.walk([0, 0], [0, 200]);
    lost.walk([0, 200], [60, 200]);
    lost.wait(5, 60, 200);
    expect(lost.course.view.state).toBe('off');
    expect(lost.course.view.bearing!).toBeGreaterThan(270);
    expect(lost.course.view.bearing!).toBeLessThan(300);
  });

  it('warns once when you leave the tour, and says when you are back', () => {
    const walker = new Walker(ell);
    walker.walk([0, 0], [0, 200]);
    walker.walk([0, 200], [60, 200]);
    walker.wait(10, 60, 200);
    expect(walker.events.filter((e) => e.kind === 'off')).toHaveLength(1);
    expect(walker.course.view.offset).toBeCloseTo(60, 0);
    // No bend hints while off the tour.
    expect(walker.course.view.turn).toBeNull();
    walker.walk([60, 200], [0, 230]);
    walker.wait(3, 0, 230);
    expect(walker.events.map((e) => e.kind)).toEqual(['joined', 'off', 'back']);
    expect(walker.course.view.state).toBe('on');
  });

  it('takes a single GPS jump for no departure, and allows for rough GPS', () => {
    const walker = new Walker(ell);
    walker.walk([0, 0], [0, 200]);
    walker.fix(90, 202);
    walker.fix(0, 203);
    walker.walk([0, 203], [0, 300]);
    expect(walker.events.map((e) => e.kind)).toEqual(['joined']);
    // With ± 40 m from the GPS, 50 m beside the line is no proof of leaving it.
    const rough = new Walker(ell, 40);
    rough.walk([0, 0], [0, 200]);
    rough.walk([0, 200], [50, 200]);
    rough.wait(10, 50, 200);
    expect(rough.events.map((e) => e.kind)).toEqual(['joined']);
  });

  it('notices the wrong direction, and lets go once you turn round', () => {
    const walker = new Walker(ell);
    walker.walk([0, 0], [0, 300]);
    walker.walk([0, 300], [0, 230]);
    expect(walker.events.map((e) => e.kind)).toEqual(['joined', 'wrong-way']);
    expect(walker.course.view.state).toBe('wrong-way');
    // The arrow still points along the tour: behind you.
    expect(walker.course.view.bearing).toBeCloseTo(0, 0);
    walker.walk([0, 230], [0, 260]);
    expect(walker.course.view.state).toBe('on');
    walker.walk([0, 260], [0, 480]);
    expect(walker.events.map((e) => e.kind)).toEqual(['joined', 'wrong-way', 'turn']);
  });

  it('announces the finish once, and not for a start right beside it', () => {
    const walker = new Walker(ell);
    walker.walk([0, 0], [0, 500]);
    walker.walk([0, 500], [480, 500]);
    expect(walker.events.filter((e) => e.kind === 'arrived')).toHaveLength(1);
    expect(walker.course.view.state).toBe('arrived');
    expect(walker.course.view.bearing).toBeNull();
    // Walking on to the car is no departure.
    walker.walk([480, 500], [500, 600]);
    walker.wait(10, 500, 600);
    expect(walker.events.map((e) => e.kind)).toEqual(['joined', 'turn', 'arrived']);
    const late = new Walker(ell);
    late.walk([450, 500], [500, 500]);
    expect(late.events.map((e) => e.kind)).toEqual(['joined']);
  });

  it('follows an out-and-back tour round the turning point', () => {
    const tour = tourThrough([[0, 0], [0, 400], [0, 0]]);
    const walker = new Walker(tour);
    walker.walk([0, 0], [0, 400]);
    walker.walk([0, 400], [0, 0]);
    expect(walker.events.map((e) => e.turn ?? e.kind)).toEqual(['joined', 'u-turn', 'arrived']);
  });

  it('tells nothing without a position', () => {
    const course = new Course(ell);
    expect(course.step(null, null, 10, 0, true)).toEqual([]);
    expect(course.view).toEqual({ state: 'approach', bearing: null, turn: null, offset: null });
  });
});

describe('course: recordings', () => {
  it('has a recording for every sentence, served from the app itself', () => {
    const index = JSON.parse(readFileSync('public/audio/kurs/index.json', 'utf8')) as Record<string, string>;
    for (const text of Object.values(COURSE_LINES)) {
      expect(index[text], text).toMatch(/^[0-9a-f]{16}\.mp3$/);
      expect(existsSync(`public/audio/kurs/${index[text]}`)).toBe(true);
    }
    expect(existsSync('public/audio/kurs/ready.mp3')).toBe(true);
  });
});
