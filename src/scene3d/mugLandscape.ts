/**
 * The landscape under the route on the mug: the world of the tour flight (heights, land cover,
 * water, ways and buildings) seen from straight above, north up, without haze, in the light of a
 * mood (src/mug/mugGround.ts). Loaded only when the landscape is chosen in the Tassen-Studio; the
 * same data as the tour flight, from the same servers. Each picture is drawn once at the size of
 * the route zone (300 DPI) and kept by the studio.
 */
import { OrthographicCamera, WebGLRenderer } from 'three';
import { toLocal, type GeoPoint } from '../flight/localFrame';
import { HorizonClient } from '../terrain/horizonClient';
import { gradeMoonlight, groundCredit, MOOD_LIGHT, viewRect, type MugLightMood } from '../mug/mugGround';
import { buildFlightWorld, HEIGHTS_CREDIT_TEXT, type FlightWorld } from './flightWorld';
import { lightDirection, updateLandscapeLight } from './landscape';
import { landscapeCredit } from './landscapeLayer';

export interface MugLandscapePicture {
  width: number;
  height: number;
  /** Where a pixel of the picture lies (x to the right, y down from the top left corner). */
  at(x: number, y: number): GeoPoint;
}

export interface MugLandscape {
  /** Sources of what the pictures show, for the small print on the mug. */
  readonly credit: string;
  /** Whether there were land cover and map data (false: heights only, coloured by height). */
  readonly detailed: boolean;
  draw(picture: MugLandscapePicture, mood: MugLightMood): HTMLCanvasElement;
  dispose(): void;
}

/** Loads the landscape around a tour; null if it was given up on the way (`cancelled`). Throws where there is none. */
export async function loadMugLandscape(tour: { name: string; points: readonly GeoPoint[] }, cancelled: () => boolean = () => false): Promise<MugLandscape | null> {
  const client = new HorizonClient();
  let world: FlightWorld | null = null;
  try {
    world = await buildFlightWorld({ name: tour.name, points: tour.points }, client, cancelled);
    if (!world || cancelled()) {
      world?.dispose();
      return null;
    }
    if (world.landscape) {
      world.landscape.setVisible(true);
      await world.landscape.prepareWays(world.line);
    }
  } catch (error) {
    world?.dispose();
    throw error;
  } finally {
    client.terminate();
  }
  if (cancelled()) {
    world.dispose();
    return null;
  }
  const scene = world;
  // The route is drawn by the mug itself, sharper and in its colours: the 3D line and markers stay off.
  for (const mesh of scene.lineObjects.meshes) mesh.visible = false;
  scene.ends.points.visible = false;
  scene.here.points.visible = false;
  scene.light.hazeScale.value = 0;
  let highest = -Infinity;
  let lowest = Infinity;
  for (const h of scene.grid.heights) {
    if (!Number.isFinite(h)) continue;
    highest = Math.max(highest, h);
    lowest = Math.min(lowest, h);
  }
  if (!Number.isFinite(highest)) {
    highest = 3000;
    lowest = -100;
  }
  const layerCredit = scene.landscape ? landscapeCredit(scene.landscape, 'text', undefined).credit : null;
  let disposed = false;

  return {
    credit: groundCredit(HEIGHTS_CREDIT_TEXT, layerCredit),
    detailed: Boolean(scene.landscape),
    draw(picture, mood) {
      if (disposed) throw new Error('The landscape was already given back.');
      const { width, height } = picture;
      const center = scene.frame.center;
      const corners = [[0, 0], [width, 0], [width, height], [0, height]].map(([x, y]) => {
        const point = picture.at(x, y);
        return toLocal(center, point.lat, point.lon);
      });
      const rect = viewRect(corners);
      const midEast = (rect.west + rect.east) / 2;
      const midNorth = (rect.south + rect.north) / 2;
      const halfWidth = (rect.east - rect.west) / 2;
      const halfHeight = (rect.north - rect.south) / 2;
      const top = highest + 500;
      const camera = new OrthographicCamera(-halfWidth, halfWidth, halfHeight, -halfHeight, 1, top - lowest + 1_000);
      // Straight down, north (−z in the scene) at the top of the picture.
      camera.up.set(0, 0, -1);
      camera.position.set(midEast, top, -midNorth);
      camera.lookAt(midEast, lowest, -midNorth);
      camera.updateProjectionMatrix();

      const light = MOOD_LIGHT[mood];
      updateLandscapeLight(scene.light, null, light.mode);
      scene.light.lightDir.value.copy(lightDirection(light.azimuth, light.altitude));
      scene.light.sunDisc.value = 0;
      scene.light.moonDisc.value = 0;

      const glCanvas = document.createElement('canvas');
      const renderer = new WebGLRenderer({ canvas: glCanvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
      try {
        renderer.setPixelRatio(1);
        renderer.setSize(width, height, false);
        renderer.render(scene.scene, camera);
        const out = document.createElement('canvas');
        out.width = width;
        out.height = height;
        const ctx = out.getContext('2d', { willReadFrequently: mood === 'moon' })!;
        ctx.drawImage(glCanvas, 0, 0);
        if (mood === 'moon') {
          const image = ctx.getImageData(0, 0, width, height);
          gradeMoonlight(image.data);
          ctx.putImageData(image, 0, 0);
        }
        return out;
      } finally {
        renderer.dispose();
        renderer.forceContextLoss();
        glCanvas.width = glCanvas.height = 0;
      }
    },
    // The studio may give it back twice (on closing, and when a load it waited for ends): once is enough.
    dispose() {
      if (disposed) return;
      disposed = true;
      scene.dispose();
    },
  };
}
