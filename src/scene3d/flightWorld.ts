/**
 * The world of the tour flight: landscape, sky, the tour as a line on the ground, start and finish
 * markers. Built once per tour and drawn by the tour flight on the screen and, picture by picture,
 * by the video test (src/scene3d/videoLab.ts).
 */
import { BufferAttribute, BufferGeometry, Mesh, NotEqualStencilFunc, Scene, Sphere, Vector3, type Material, type PerspectiveCamera, type WebGLRenderer } from 'three';
import { drapeTour, linePoint, type DrapedLine } from '../flight/drape';
import { safeCameraPosition, type OrbitState } from '../flight/orbit';
import { groundHeight } from '../flight/terrainMesh';
import type { LineRange } from '../flight/privateZone';
import { tourFrame, type TourFrame } from '../flight/tourFrame';
import type { HorizonClient } from '../terrain/horizonClient';
import type { HeightGrid } from '../terrain/terrainGrid';
import { parseGpx } from '../tour/gpx';
import { BALDENEY_DEMO } from '../flight/baldeneyDemo';
import { prepareTrack } from '../tour/tour';
import type { FlightTour } from '../flight/flightTour';
import type { AtmosphereSample } from '../flight/atmosphere';
import { landscapeLight, skyDome, terrainMaterial, updateLandscapeLight, type FlightLightMode, type LandscapeLight } from './landscape';
import { buildLandscape, loadLandscape, type LandscapeLayer } from './landscapeLayer';
import { loadFlightLandmarks, type FlightLandmark } from './flightLandmarks';
import { PhotoLayer } from './photoLayer';
import { markers, tourLine, type Markers, type TourLine } from './tourLine';

/** The one terrain pack (public/data/regions.json). */
const TERRAIN_URL = '/data/terrain/de/';
/** The example tour: a line computed from OpenStreetMap (scripts/build_demo_tour.py, public/data/README.md). */
export const DEMO_TOUR_URL = '/data/demo/partnachklamm-osm.gpx';
export const FAR = 150_000;
/** Start and finish closer than this: a round tour, one marker. */
const SAME_PLACE = 80;

export const HEIGHTS_CREDIT_HTML = 'Höhen: <a href="https://mapterhorn.com/attribution" target="_blank" rel="noreferrer">© Mapterhorn</a> u. a.';
export const HEIGHTS_CREDIT_TEXT = 'Höhen: © Mapterhorn u. a.';
const DEMO_CREDIT_HTML = 'Weg: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap-Mitwirkende</a> (ODbL)';
const DEMO_CREDIT_TEXT = 'Weg: © OpenStreetMap-Mitwirkende (ODbL)';

export type { FlightTour } from '../flight/flightTour';

/** The example tour, read like any GPX file. */
export async function loadDemoTour(photoDemo = false, signal?: AbortSignal): Promise<FlightTour> {
  const response = await fetch(photoDemo ? BALDENEY_DEMO.route : DEMO_TOUR_URL, { signal });
  if (!response.ok) throw new Error('Die Beispieltour fehlt.');
  const parsed = parseGpx(await response.text());
  return {
    name: parsed.name ?? 'Beispieltour',
    points: prepareTrack(parsed.points),
    credit: photoDemo ? `${DEMO_CREDIT_HTML} · ${BALDENEY_DEMO.credit}` : DEMO_CREDIT_HTML,
    creditText: photoDemo ? `${DEMO_CREDIT_TEXT} · ${BALDENEY_DEMO.creditText}` : DEMO_CREDIT_TEXT,
  };
}

export interface FlightWorld {
  readonly scene: Scene;
  readonly frame: TourFrame;
  readonly grid: HeightGrid;
  readonly light: LandscapeLight;
  readonly line: DrapedLine;
  readonly lineObjects: TourLine;
  readonly ends: Markers;
  /** The current point of the flight. */
  readonly here: Markers;
  /** The photos of the tour: markers on the line, the card of "Ins Bild fliegen". */
  readonly photos: PhotoLayer;
  /** Land cover, water, ways, buildings and bridges where there are data; null elsewhere. */
  readonly landscape: LandscapeLayer | null;
  readonly landmarks: Promise<FlightLandmark[]>;
  /** Start, and the finish unless the tour ends where it began. */
  readonly endPoints: readonly { x: number; y: number; z: number }[];
  readonly round: boolean;
  readonly info: { vertices: number; triangles: number; tiles: number; load: number; build: number; linePoints: number };
  /** Height of the drawn ground (x east, z south). */
  ground(x: number, z: number): number;
  /**
   * Places the camera for a view and draws one picture. `along`: metres into the tour for the
   * current-point marker, null to hide it. `pixelRatio` sizes the line and the markers.
   */
  render(renderer: WebGLRenderer, camera: PerspectiveCamera, state: OrbitState, along: number | null, pixelRatio: number, atmosphere?: AtmosphereSample | null, lightMode?: FlightLightMode): void;
  /**
   * Shows only this piece of the tour (privacy zone of a video): the line outside it, the start
   * and finish markers and the photo markers there are hidden. Null shows everything again.
   */
  setRange(range: LineRange | null): void;
  loadPhotoGround(signal: AbortSignal): Promise<boolean | null>;
  setPhotoSurface(on: boolean): void;
  dispose(): void;
}

/** Loads the landscape around a tour and builds the world; null if it was given up (`cancelled`) on the way. */
export async function buildFlightWorld(tour: FlightTour, client: HorizonClient, cancelled: () => boolean = () => false): Promise<FlightWorld | null> {
  if (tour.points.length < 2) throw new Error('Die Tour hat zu wenige Punkte.');
  const frame = tourFrame(tour.points);
  // The landscape layers load alongside the heights; without them the flight looks as before.
  const layers = loadLandscape(frame, cancelled).catch(() => null);
  const { grid, mesh, tiles, timings } = await client.landscape(TERRAIN_URL, frame.center, frame.layout);
  if (cancelled()) return null;
  const t1 = performance.now();
  const scene = new Scene();
  const light = landscapeLight();
  const material = terrainMaterial(light, frame.layout.outer);
  const position = new BufferAttribute(mesh.positions, 3);
  const normal = new BufferAttribute(mesh.normals, 3);
  for (const chunk of mesh.chunks) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', position);
    geometry.setAttribute('normal', normal);
    geometry.setIndex(new BufferAttribute(mesh.indices.subarray(chunk.start, chunk.start + chunk.count), 1));
    // The shader lowers far ground for the earth's curvature: room for that in the bounds.
    geometry.boundingSphere = new Sphere(new Vector3(...chunk.center), chunk.radius + 400);
    scene.add(new Mesh(geometry, material));
  }
  const sky = skyDome(FAR * 0.8, light);
  scene.add(sky);
  const ground = (x: number, z: number): number => groundHeight(grid.east, grid.north, grid.heights, x, -z);
  // The tour on the drawn ground and the markers.
  const line = drapeTour(tour.points, frame.center, frame.layout.spacing / 4, (x, n) => groundHeight(grid.east, grid.north, grid.heights, x, n));
  const landmarks = loadFlightLandmarks(frame.center, line, ground).catch(() => []);
  const lineObjects = tourLine(line);
  for (const object of lineObjects.meshes) scene.add(object);
  const p = line.positions;
  const n = line.along.length - 1;
  const start = { x: p[0], y: p[1], z: p[2] };
  const finish = { x: p[n * 3], y: p[n * 3 + 1], z: p[n * 3 + 2] };
  const round = Math.hypot(start.x - finish.x, start.z - finish.z) < SAME_PLACE;
  const endPoints = round ? [start] : [start, finish];
  const ends = markers(round ? ['#16a34a'] : ['#16a34a', '#b91c1c'], 13, false);
  endPoints.forEach((point, i) => ends.set(i, point.x, point.y, point.z));
  scene.add(ends.points);
  const here = markers(['#ff4d8d'], 17, true);
  here.points.visible = false;
  scene.add(here.points);
  const photos = new PhotoLayer(scene, line);
  const layerData = await layers;
  if (cancelled()) return null;
  let landscape: LandscapeLayer | null = null;
  if (layerData) {
    try {
      landscape = buildLandscape(layerData, frame, (east, north) => groundHeight(grid.east, grid.north, grid.heights, east, north), scene, material, light);
    } catch {
      landscape = null;
      material.uniforms.landMix.value = 0;
    }
  }
  const info = {
    vertices: mesh.positions.length / 3,
    triangles: mesh.indices.length / 3,
    tiles,
    load: timings.load,
    build: timings.build + (performance.now() - t1),
    linePoints: line.along.length,
  };
  let photoGround: Awaited<ReturnType<typeof import('./nrwOrthophoto')['loadNrwOrthophoto']>> = null;
  function clearPhotoGround(): void {
    material.uniforms.aerialGroundVisible.value = false;
    material.uniforms.aerialGround.value = null;
    photoGround?.dispose();
    photoGround = null;
  }

  return {
    scene,
    frame,
    grid,
    light,
    line,
    lineObjects,
    ends,
    here,
    photos,
    landscape,
    landmarks,
    endPoints,
    round,
    info,
    ground,
    render(renderer, camera, state, along, pixelRatio, atmosphere, lightMode) {
      updateLandscapeLight(light, atmosphere, lightMode);
      const eye = safeCameraPosition(state, ground);
      camera.position.set(eye.x, eye.y, eye.z);
      camera.lookAt(state.target.x, state.target.y, state.target.z);
      // Near plane by the height above the ground: sharp depth far out, no clipping close by.
      const above = Math.max(1, eye.y - ground(eye.x, eye.z));
      camera.near = Math.max(3, Math.min(300, above * 0.3));
      camera.updateProjectionMatrix();
      sky.position.copy(camera.position);
      lineObjects.update(renderer.domElement.width, renderer.domElement.height, pixelRatio, state.distance);
      if (along === null) here.points.visible = false;
      else {
        const point = linePoint(line, along);
        here.set(0, point.x, point.y, point.z);
        here.points.visible = true;
      }
      renderer.render(scene, camera);
    },
    setRange(range) {
      lineObjects.setRange(range);
      ends.points.visible = range === null;
      photos.setRange(range);
    },
    async loadPhotoGround(signal) {
      const { loadNrwOrthophoto } = await import('./nrwOrthophoto');
      const photo = await loadNrwOrthophoto(frame, line, signal);
      if (signal.aborted || !photo) {
        photo?.dispose();
        return null;
      }
      clearPhotoGround();
      photoGround = photo;
      const { rect } = photo;
      material.uniforms.aerialGround.value = photo.image;
      material.uniforms.aerialRect.value.set(rect.west, -rect.north, 1 / (rect.east - rect.west), 1 / (rect.north - rect.south));
      material.uniforms.aerialGroundVisible.value = true;
      return photo.complete;
    },
    setPhotoSurface(on) {
      if (!on) clearPhotoGround();
      // The textured surface replaces the coarser ground wherever its triangles are visible.
      material.stencilWrite = on;
      material.stencilWriteMask = 0;
      material.stencilFunc = NotEqualStencilFunc;
      material.stencilRef = 1;
      landscape?.setAerialView(on);
      // The ground route stays fixed as the photograph brings trees and roofs in front of it.
      lineObjects.setOverlay(on);
      ends.points.material.depthTest = !on;
    },
    dispose() {
      clearPhotoGround();
      photos.dispose();
      landscape?.dispose();
      const materials = new Set<Material>();
      scene.traverse((object) => {
        if (object instanceof Mesh) {
          object.geometry.dispose();
          materials.add(object.material as Material);
        }
      });
      for (const used of materials) used.dispose();
      lineObjects.dispose();
      ends.dispose();
      here.dispose();
      scene.clear();
    },
  };
}
