import { describe, expect, it } from 'vitest';
import { APP_MARKUP } from '../app/markup';
import { CameraPower } from '../camera/cameraPower';
import { CourseTracker, type CourseFix } from '../sensors/course';
import { bikeLines, directionText, speedText, voiceButton } from './bike';

const M_PER_LAT = 111_195;

/** Riding north at `speed` m/s, one fix per second; the device gives neither speed nor heading. */
function rideNorth(speed: number, seconds: number, extra: Partial<CourseFix> = {}): CourseFix[] {
  return Array.from({ length: seconds + 1 }, (_, i) => ({ lat: 47 + (i * speed) / M_PER_LAT, lon: 11, time: 1_000_000 + i * 1_000, accuracy: 5, speed: null, heading: null, ...extra }));
}

describe('bike mode', () => {
  it('shows what is left of the tour large, the climbs below', () => {
    expect(bikeLines('noch 12,4 km · ↑ 320 m · ↓ 610 m')).toEqual({ main: 'noch 12,4 km', sub: '↑ 320 m · ↓ 610 m' });
    expect(bikeLines('noch 3,0 km')).toEqual({ main: 'noch 3,0 km', sub: '' });
    expect(bikeLines('350 m neben der Tour')).toEqual({ main: '350 m neben der Tour', sub: '' });
    expect(bikeLines('Tourstart 12 km · SW')).toEqual({ main: 'Tourstart 12 km · SW', sub: '' });
    expect(bikeLines(null).main).toBe('Fahrradmodus');
    // The bend ahead or the wrong direction come first, large.
    expect(bikeLines('In 40 m scharf links · noch 3,0 km')).toEqual({ main: 'In 40 m scharf links', sub: 'noch 3,0 km' });
    expect(bikeLines('Falsche Richtung · noch 3,0 km')).toEqual({ main: 'Falsche Richtung', sub: 'noch 3,0 km' });
  });

  it('has a button for the announcements', () => {
    expect(APP_MARKUP).toContain('id="bike-voice"');
    expect(APP_MARKUP).toContain('id="bike-arrow"');
    expect(voiceButton(true)).toEqual({ text: '🔊', label: 'Ansagen aus' });
    expect(voiceButton(false)).toEqual({ text: '🔇', label: 'Ansagen an' });
  });

  it('gives speed in km/h and says where the direction comes from', () => {
    expect(speedText(5)).toBe('18 km/h');
    expect(speedText(null)).toBe('– km/h');
    expect(directionText(true, false)).toBe('Richtung: Fahrt (GPS)');
    expect(directionText(false, true)).toBe('Richtung: Kompass');
    expect(directionText(false, false)).toBe('Richtung: Nord');
  });

  it('turns the map with the direction of travel from GPS once you ride', () => {
    const tracker = new CourseTracker();
    const fixes = rideNorth(5, 6);
    for (const fix of fixes) tracker.push(fix);
    const now = fixes[fixes.length - 1].time;
    expect(tracker.speed(now)).toBeCloseTo(5, 1);
    expect(tracker.course(now)).toBeCloseTo(0, 3);
    // Old fixes count for nothing.
    expect(tracker.course(now + 6_000)).toBeNull();
    expect(tracker.speed(now + 6_000)).toBeNull();
  });

  it('keeps the compass while standing or pushing the bike', () => {
    const tracker = new CourseTracker();
    const fixes = rideNorth(1, 6);
    for (const fix of fixes) tracker.push(fix);
    expect(tracker.course(fixes[6].time)).toBeNull();
    expect(tracker.speed(fixes[6].time)).toBeCloseTo(1, 1);
  });

  it('finds the GPS course on a slow ride, but ignores the same displacement at poor accuracy', () => {
    const accurate = new CourseTracker();
    const rough = new CourseTracker();
    const fixes = rideNorth(1.7, 6);
    for (const fix of fixes) {
      accurate.push(fix);
      rough.push({ ...fix, accuracy: 25 });
    }
    const last = fixes.at(-1)!;
    expect(accurate.course(last.time)).toBeCloseTo(0, 3);
    expect(rough.course(last.time)).toBeNull();
    accurate.push({ ...last, lat: 48, time: last.time - 1 });
    expect(accurate.course(last.time)).toBeCloseTo(0, 3);
  });

  it('handles a reported zero speed while positions are moving and returns to the compass after stopping', () => {
    const tracker = new CourseTracker();
    const fixes = rideNorth(1.9, 7, { speed: 0, accuracy: 3 });
    for (const fix of fixes) tracker.push(fix);
    const last = fixes.at(-1)!;
    expect(tracker.speed(last.time)).toBeCloseTo(1.9, 1);
    expect(tracker.course(last.time)).toBeCloseTo(0, 3);
    for (let second = 1; second <= 5; second += 1) tracker.push({ ...last, time: last.time + second * 1_000 });
    expect(tracker.speed(last.time + 5_000)).toBe(0);
    expect(tracker.course(last.time + 5_000)).toBeNull();
  });

  it('prefers speed and heading from the device, and ignores rough fixes', () => {
    const tracker = new CourseTracker();
    const fixes = rideNorth(6, 3, { speed: 6, heading: 93 });
    for (const fix of fixes) tracker.push(fix);
    expect(tracker.course(fixes[3].time)).toBe(93);
    tracker.push({ ...fixes[3], time: fixes[3].time + 1_000, lat: 48, accuracy: 400, speed: 0, heading: null });
    expect(tracker.course(fixes[3].time + 1_000)).toBe(93);
    tracker.reset();
    expect(tracker.speed(fixes[3].time)).toBeNull();
  });

  it('switches the camera off at once, without the delay of a short tilt', () => {
    const power = new CameraPower();
    power.reset(0);
    expect(power.pauseReason(100, 'map', false)).toBeNull();
    expect(power.pauseReason(100, 'map', false, true)).toBe('map');
  });

  it('has its panel in the live view and its button in the tour sheet', () => {
    for (const id of ['bike-panel', 'bike-main', 'bike-speed', 'bike-exit', 'bike-start']) expect(APP_MARKUP).toContain(`id="${id}"`);
  });
});
