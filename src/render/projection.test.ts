import { describe, expect, it } from 'vitest';
import { solveOffsetFromAnchors, solvePoseFromAnchors } from './anchors';
import { coverIntrinsics, focalFromLongSideFov, project, unproject, type Pose } from './projection';
import { alphaFromCompassHeading, poseFromDeviceOrientation } from '../sensors/devicePose';

const intrinsics = { focal: 900, cx: 540, cy: 960 };

describe('Lochkamera-Projektion', () => {
  it('setzt die Blickrichtung in die Bildmitte', () => {
    const p = project({ heading: 200, pitch: 3, roll: 0 }, intrinsics, 200, 3);
    expect(p.x).toBeCloseTo(540, 6);
    expect(p.y).toBeCloseTo(960, 6);
    expect(p.inFront).toBe(true);
  });

  it('rechts ist größerer Azimut, oben ist größere Elevation', () => {
    const pose = { heading: 0, pitch: 0, roll: 0 };
    expect(project(pose, intrinsics, 10, 0).x).toBeGreaterThan(540);
    expect(project(pose, intrinsics, 0, 5).y).toBeLessThan(960);
    expect(project(pose, intrinsics, 180, 0).inFront).toBe(false);
  });

  it('Roundtrip Pixel → Richtung → Pixel mit Pitch und Roll', () => {
    const pose: Pose = { heading: 359, pitch: 7.5, roll: -4 };
    for (const [x, y] of [[0, 0], [1080, 1920], [300, 1200], [540, 960]]) {
      const direction = unproject(pose, intrinsics, x, y);
      const back = project(pose, intrinsics, direction.azimuth, direction.elevation);
      expect(back.x).toBeCloseTo(x, 6);
      expect(back.y).toBeCloseTo(y, 6);
    }
  });

  it('positiver Roll (Kamera im Uhrzeigersinn gedreht) hebt das rechte Horizontende', () => {
    const pose = { heading: 0, pitch: 0, roll: 5 };
    const left = project(pose, intrinsics, -10, 0);
    const right = project(pose, intrinsics, 10, 0);
    expect(right.y).toBeLessThan(left.y);
  });

  it('object-fit: cover skaliert die Brennweite', () => {
    const f = focalFromLongSideFov(1920, 64);
    expect(f).toBeCloseTo(960 / Math.tan((32 * Math.PI) / 180), 6);
    const view = coverIntrinsics(390, 844, 1080, 1920, 64);
    expect(view.focal).toBeCloseTo(f * Math.max(390 / 1080, 844 / 1920), 6);
  });
});

describe('Kamera-Pose aus DeviceOrientation', () => {
  it('Hochformat aufrecht nach Norden', () => {
    const pose = poseFromDeviceOrientation(0, 90, 0, 0);
    expect(pose.heading).toBeCloseTo(0, 6);
    expect(pose.pitch).toBeCloseTo(0, 6);
    expect(pose.roll).toBeCloseTo(0, 6);
  });

  it('Alpha dreht gegen den Uhrzeigersinn: alpha 90 → Blick nach Westen', () => {
    expect(poseFromDeviceOrientation(90, 90, 0).heading).toBeCloseTo(270, 6);
  });

  it('Beta über 90 neigt die Kamera nach oben', () => {
    expect(poseFromDeviceOrientation(0, 100, 0).pitch).toBeCloseTo(10, 6);
  });

  it('Querformat (Bildschirmwinkel 90) bei aufrechter Haltung', () => {
    // Device lying on its right side: gamma = -90 with the screen facing the user.
    const pose = poseFromDeviceOrientation(0, 0, -90, 90);
    expect(pose.pitch).toBeCloseTo(0, 6);
    expect(Math.abs(pose.roll)).toBeLessThan(1e-6);
  });

  it('iOS-Kompass ersetzt Alpha', () => {
    expect(poseFromDeviceOrientation(alphaFromCompassHeading(123), 90, 0).heading).toBeCloseTo(123, 6);
    // Tilted 45° towards the ground: the camera still looks in the compass direction.
    expect(poseFromDeviceOrientation(alphaFromCompassHeading(123), 45, 0).heading).toBeCloseTo(123, 6);
  });
});

describe('Gipfel-Anker', () => {
  const truth: Pose = { heading: 212.3, pitch: 4.1, roll: 1.7 };
  const anchorFor = (azimuth: number, elevation: number) => ({ azimuth, elevation, ...project(truth, intrinsics, azimuth, elevation) });

  it('ein Anker löst Heading und Pitch', () => {
    const start = { heading: 205, pitch: 2, roll: 1.7 };
    const solved = solvePoseFromAnchors(start, intrinsics, [anchorFor(210, 6)]);
    expect(solved.heading).toBeCloseTo(truth.heading, 4);
    expect(solved.pitch).toBeCloseTo(truth.pitch, 4);
  });

  it('zwei Anker lösen zusätzlich Roll', () => {
    const solved = solvePoseFromAnchors({ heading: 220, pitch: 0, roll: 0 }, intrinsics, [anchorFor(200, 8), anchorFor(225, 3)]);
    expect(solved.heading).toBeCloseTo(truth.heading, 4);
    expect(solved.pitch).toBeCloseTo(truth.pitch, 4);
    expect(solved.roll).toBeCloseTo(truth.roll, 4);
  });

  it('Anker aus verschiedenen Momenten ergeben einen gemeinsamen Offset', () => {
    const offset = { heading: 6.5, pitch: -1.2, roll: 0.8 };
    const bases = [{ heading: 190, pitch: 2, roll: 0 }, { heading: 230, pitch: 4, roll: -1 }];
    const anchors = bases.map((base, i) => {
      const direction = { azimuth: base.heading + offset.heading + (i ? 3 : -4), elevation: 5 + i };
      const pose = { heading: base.heading + offset.heading, pitch: base.pitch + offset.pitch, roll: base.roll + offset.roll };
      return { ...direction, ...project(pose, intrinsics, direction.azimuth, direction.elevation), base, intrinsics };
    });
    const solved = solveOffsetFromAnchors({ heading: 0, pitch: 0, roll: 0 }, anchors);
    expect(solved.heading).toBeCloseTo(offset.heading, 4);
    expect(solved.pitch).toBeCloseTo(offset.pitch, 4);
    expect(solved.roll).toBeCloseTo(offset.roll, 4);
  });
});
