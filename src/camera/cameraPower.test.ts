import { describe, expect, it } from 'vitest';
import { CameraPower } from './cameraPower';

const pose = (heading: number, pitch = 0, roll = 0) => ({ heading, pitch, roll });

describe('CameraPower', () => {
  it('keeps the camera on in the camera view', () => {
    const power = new CameraPower();
    power.reset(0);
    expect(power.pauseReason(1_000, 'camera', false)).toBeNull();
  });

  it('switches off only after the map has been shown for a moment', () => {
    const power = new CameraPower();
    power.reset(0);
    expect(power.pauseReason(1_000, 'map', false)).toBeNull();
    expect(power.pauseReason(3_000, 'map', false)).toBeNull();
    expect(power.pauseReason(3_500, 'map', false)).toBe('map');
  });

  it('ignores a short tilt into the map and back', () => {
    const power = new CameraPower();
    power.reset(0);
    power.pauseReason(1_000, 'map', false);
    expect(power.pauseReason(2_000, 'camera', false)).toBeNull();
    // The delay starts again with the next map phase.
    expect(power.pauseReason(3_000, 'map', false)).toBeNull();
    expect(power.pauseReason(5_000, 'map', false)).toBeNull();
    expect(power.pauseReason(5_500, 'map', false)).toBe('map');
  });

  it('comes back at once when the phone is raised again', () => {
    const power = new CameraPower();
    power.reset(0);
    power.pauseReason(0, 'map', false);
    expect(power.pauseReason(10_000, 'map', false)).toBe('map');
    power.notePose(10_100, pose(0, 60));
    expect(power.pauseReason(10_100, 'camera', false)).toBeNull();
  });

  it('is off in the background, whatever the view', () => {
    const power = new CameraPower();
    power.reset(0);
    expect(power.pauseReason(100, 'camera', true)).toBe('background');
    expect(power.pauseReason(200, 'camera', false)).toBeNull();
  });

  it('freezes the image after two minutes without movement', () => {
    const power = new CameraPower();
    power.reset(0);
    for (let t = 0; t <= 120_000; t += 1_000) power.notePose(t, pose(100 + (t % 2_000 ? 0.4 : -0.4), 2, 0.3));
    expect(power.pauseReason(119_000, 'camera', false)).toBeNull();
    expect(power.pauseReason(120_000, 'camera', false)).toBe('still');
  });

  it('wakes on a turn or a tap', () => {
    const power = new CameraPower();
    power.reset(0);
    power.notePose(0, pose(359.5));
    expect(power.pauseReason(130_000, 'camera', false)).toBe('still');
    // Across north: 359.5° → 0.5° is a turn of 1°, still resting.
    power.notePose(130_000, pose(0.5));
    expect(power.pauseReason(130_000, 'camera', false)).toBe('still');
    power.notePose(131_000, pose(3));
    expect(power.pauseReason(131_000, 'camera', false)).toBeNull();
    expect(power.pauseReason(260_000, 'camera', false)).toBe('still');
    power.noteActivity(260_500);
    expect(power.pauseReason(260_500, 'camera', false)).toBeNull();
  });

  it('does not report "still" in the map, where the camera is off anyway', () => {
    const power = new CameraPower();
    power.reset(0);
    power.pauseReason(0, 'map', false);
    expect(power.pauseReason(200_000, 'map', false)).toBe('map');
  });
});
