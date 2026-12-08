import { PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { drapeTour } from '../flight/drape';
import { landmarksOutsidePrivateZones, projectFlightLabel, type FlightLandmark } from './flightLandmarks';

const flat = () => 0;
const castle = (x: number): FlightLandmark => ({ id: String(x), kind: 'castle', title: 'Burg', priority: 1, x, y: 30, z: 0 });

describe('sights in a tour flight', () => {
  it('omits sights near either end in a privacy-cropped film', () => {
    const start = { lat: 50, lon: 8 };
    const line = drapeTour([start, { ...start, lon: 8.03 }], start, 30, flat);
    const points = [castle(30), castle(900), castle(line.length - 30)];
    expect(landmarksOutsidePrivateZones(points, line)).toEqual([points[1]]);
  });

  it('shows a sight on visible ground and drops it behind a ridge', () => {
    const camera = new PerspectiveCamera(50, 1, 10, 50_000);
    camera.position.set(0, 100, 1_000);
    camera.lookAt(0, 30, 0);
    camera.updateMatrixWorld();
    expect(projectFlightLabel(castle(0), camera, flat, 400, 400)).toEqual({ x: 200, y: expect.closeTo(200, 0) });
    expect(projectFlightLabel(castle(0), camera, (_x, z) => z > 400 && z < 600 ? 200 : 0, 400, 400)).toBeNull();
  });
});
