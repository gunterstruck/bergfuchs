/**
 * Sun and moon on the screen: in the camera image at their place in the sky, on the map as a sun
 * path chart around you (low sun at the ring, high sun towards the middle). Dotted where the terrain
 * hides them. Drawn under the labels: summit names go first.
 */
import type { SkySnapshot } from '../sky/skyModel';
import type { PathPoint } from '../sky/skyEvents';
import { clock } from '../sky/skyText';
import type { MapFrame } from './mapView';
import { cameraBasis, directionVector, projectWithBasis, type Intrinsics, type Pose, type Vec3 } from './projection';

const RAD = Math.PI / 180;
export const SUN_COLOUR = '#fbbf24';
export const MOON_COLOUR = '#e2e8f0';

function haloText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, colour: string): void {
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = 'rgba(7,23,20,0.85)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = colour;
  ctx.fillText(text, x, y);
}

/** The sun: a bright disc with a glow; only an outline where the terrain hides it. */
export function drawSunGlyph(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, visible: boolean): void {
  ctx.save();
  if (visible) {
    const glow = ctx.createRadialGradient(x, y, r * 0.6, x, y, r * 3.2);
    glow.addColorStop(0, 'rgba(253,224,71,0.55)');
    glow.addColorStop(1, 'rgba(253,224,71,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, r * 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff4c2';
    ctx.strokeStyle = SUN_COLOUR;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(251,191,36,0.16)';
    ctx.strokeStyle = 'rgba(251,191,36,0.85)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * The moon with its phase: the lit part faces `toSun` (screen angle in radians, 0 = right).
 * `phase` 0 new, 0.5 full.
 */
export function drawMoonGlyph(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, phase: number, toSun: number, visible: boolean): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = visible ? 1 : 0.55;
  ctx.fillStyle = 'rgba(15,23,42,0.6)';
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(toSun);
  const k = Math.cos(2 * Math.PI * phase);
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  // The limb on the side of the sun, top to bottom; back along the terminator, a half ellipse that
  // bulges towards the sun for a crescent and away from it past the quarter.
  ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, false);
  ctx.ellipse(0, 0, Math.max(0.01, r * Math.abs(k)), r, 0, Math.PI / 2, -Math.PI / 2, k > 0);
  ctx.closePath();
  ctx.fill();
  ctx.rotate(-toSun);
  // A thin rim: the lit part has to stand out, even as a narrow crescent.
  ctx.strokeStyle = 'rgba(226,232,240,0.5)';
  ctx.lineWidth = 1;
  if (!visible) ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

interface SkyDirection {
  azimuth: number;
  elevation: number;
}

interface ScreenPoint {
  x: number;
  y: number;
  ok: boolean;
}

/** A path as runs of equal visibility: solid-dotted where in sight, faint where the terrain hides it. */
function strokePath(ctx: CanvasRenderingContext2D, points: ScreenPoint[], path: PathPoint[], colour: string, alpha: number, width: number): void {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = colour;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    if (!a.ok || !b.ok) continue;
    const visible = path[i - 1].visible && path[i].visible;
    ctx.globalAlpha = visible ? alpha : alpha * 0.45;
    ctx.lineWidth = visible ? width : width * 0.8;
    ctx.setLineDash(visible ? [1, 6] : [1, 9]);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.restore();
}

/** Screen angle (radians, 0 = right, clockwise) from the moon towards the sun in the camera image. */
export function moonToSunAngle(basis: ReturnType<typeof cameraBasis>, intrinsics: Intrinsics, sky: { sun: SkyDirection; moon: SkyDirection }): number {
  const m = directionVector(sky.moon.azimuth, sky.moon.elevation);
  const s = directionVector(sky.sun.azimuth, sky.sun.elevation);
  const along = m[0] * s[0] + m[1] * s[1] + m[2] * s[2];
  const t: Vec3 = [s[0] - along * m[0], s[1] - along * m[1], s[2] - along * m[2]];
  const length = Math.hypot(t[0], t[1], t[2]) || 1;
  const step = 0.02 / length;
  const tip: Vec3 = [m[0] + t[0] * step, m[1] + t[1] * step, m[2] + t[2] * step];
  const tipElevation = Math.asin(Math.max(-1, Math.min(1, tip[2] / Math.hypot(...tip)))) / RAD;
  const tipAzimuth = Math.atan2(tip[0], tip[1]) / RAD;
  const p0 = projectWithBasis(basis, intrinsics, sky.moon.azimuth, sky.moon.elevation);
  const p1 = projectWithBasis(basis, intrinsics, tipAzimuth, tipElevation);
  return Math.atan2(p1.y - p0.y, p1.x - p0.x);
}

/** Sun and moon in the camera image, with their paths across the day and hour marks on the sun's. */
export function drawSkyInCamera(ctx: CanvasRenderingContext2D, sky: SkySnapshot, pose: Pose, intrinsics: Intrinsics, width: number, height: number, fontFamily: string): void {
  const basis = cameraBasis(pose);
  const margin = Math.max(width, height);
  const project = (azimuth: number, elevation: number): ScreenPoint => {
    const p = projectWithBasis(basis, intrinsics, azimuth, elevation);
    return { x: p.x, y: p.y, ok: p.inFront && Math.abs(p.x - width / 2) < 4 * margin && Math.abs(p.y - height / 2) < 4 * margin };
  };
  const inView = (p: ScreenPoint, pad: number) => p.ok && p.x > -pad && p.x < width + pad && p.y > -pad && p.y < height + pad;
  const perDegree = intrinsics.focal * RAD;

  const moonPoints = sky.moonPath.map((point) => project(point.azimuth, point.elevation));
  strokePath(ctx, moonPoints, sky.moonPath, MOON_COLOUR, 0.55, 2.5);
  const sunPoints = sky.sunPath.map((point) => project(point.azimuth, point.elevation));
  strokePath(ctx, sunPoints, sky.sunPath, SUN_COLOUR, 0.9, 3);

  // Hour marks on the sun's path.
  ctx.save();
  ctx.font = `700 11px ${fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  let lastX = -Infinity;
  let lastY = -Infinity;
  sky.sunPath.forEach((point, i) => {
    const p = sunPoints[i];
    if (point.hour === null || !inView(p, -4)) return;
    if (Math.hypot(p.x - lastX, p.y - lastY) < 44) return;
    lastX = p.x;
    lastY = p.y;
    ctx.globalAlpha = point.visible ? 0.95 : 0.6;
    ctx.fillStyle = SUN_COLOUR;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.6, 0, Math.PI * 2);
    ctx.fill();
    // Below the disc, should the sun stand on this hour.
    haloText(ctx, `${point.hour} Uhr`, p.x, p.y + 13, '#fde68a');
  });
  ctx.restore();

  if (sky.moon.elevation > -3) {
    const p = project(sky.moon.azimuth, sky.moon.elevation);
    const r = Math.max(12, sky.moon.radius * perDegree);
    if (inView(p, r * 3)) drawMoonGlyph(ctx, p.x, p.y, r, sky.phase.phase, moonToSunAngle(basis, intrinsics, sky), sky.moon.visible);
  }
  if (sky.sun.elevation > -3) {
    const p = project(sky.sun.azimuth, sky.sun.elevation);
    const r = Math.max(10, sky.sun.radius * perDegree);
    if (inView(p, r * 3)) drawSunGlyph(ctx, p.x, p.y, r, sky.sun.visible);
  }
}

/** The ring radius of the sun path chart on the map: as large as the room around you allows. */
export function skyRingRadius(frame: Pick<MapFrame, 'width' | 'height' | 'originX' | 'originY' | 'top' | 'bottom'>): number {
  const room = Math.min(frame.originX - 14, frame.width - frame.originX - 14, frame.originY - frame.top - 18, frame.bottom - frame.originY - 18);
  return Math.max(56, Math.min(0.42 * Math.min(frame.width, frame.height), room));
}

/** Screen position in the sun path chart: the direction as on the map, elevation 0° at the ring, 90° in the middle. */
export function chartPoint(frame: Pick<MapFrame, 'originX' | 'originY' | 'heading'>, ring: number, azimuth: number, elevation: number): { x: number; y: number } {
  const a = (azimuth - frame.heading) * RAD;
  const r = ring * (90 - elevation) / 90;
  return { x: frame.originX + r * Math.sin(a), y: frame.originY - r * Math.cos(a) };
}

/**
 * The sun path chart around you on the map: the ring is the horizon, the middle straight up. The
 * paths of sun and moon for the day, hour marks, and where the sun comes out and disappears.
 */
export function drawSkyOnMap(ctx: CanvasRenderingContext2D, frame: MapFrame, sky: SkySnapshot, fontFamily: string): void {
  const ring = skyRingRadius(frame);
  const at = (azimuth: number, elevation: number) => chartPoint(frame, ring, azimuth, elevation);
  ctx.save();
  ctx.strokeStyle = 'rgba(251,191,36,0.35)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(frame.originX, frame.originY, ring, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  const toScreen = (path: PathPoint[]) => path.map((point) => ({ ...at(point.azimuth, Math.max(point.elevation, -2)), ok: true }));
  strokePath(ctx, toScreen(sky.moonPath), sky.moonPath, MOON_COLOUR, 0.6, 2.5);
  const sunPoints = toScreen(sky.sunPath);
  strokePath(ctx, sunPoints, sky.sunPath, SUN_COLOUR, 0.95, 3.2);

  ctx.save();
  ctx.font = `700 11px ${fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Where the sun comes out over the ridge and disappears behind it: a tick on the ring and the time.
  const crossings = [sky.sunEvents.appear, sky.sunEvents.disappear].flatMap((crossing) => {
    if (!crossing) return [];
    const a = (crossing.azimuth - frame.heading) * RAD;
    const x = Math.max(28, Math.min(frame.width - 28, frame.originX + (ring + 24) * Math.sin(a)));
    const y = Math.max(frame.top + 8, Math.min(frame.bottom - 8, frame.originY - (ring + 20) * Math.cos(a)));
    return [{ a, x, y, text: `${crossing.rising ? '↑' : '↓'} ${clock(crossing.time)}` }];
  });
  // Hour marks, fewer where they crowd; the numbers sit on the side away from you, not on the times.
  let last: { x: number; y: number } | null = null;
  sky.sunPath.forEach((point, i) => {
    if (point.hour === null || point.elevation < 0) return;
    const p = sunPoints[i];
    if (last && Math.hypot(p.x - last.x, p.y - last.y) < 30) return;
    const dx = p.x - frame.originX;
    const dy = p.y - frame.originY;
    const d = Math.hypot(dx, dy) || 1;
    const tx = p.x + (dx / d) * 11;
    const ty = p.y + (dy / d) * 11;
    if (crossings.some((c) => Math.abs(c.x - tx) < 36 && Math.abs(c.y - ty) < 14)) return;
    last = p;
    ctx.fillStyle = SUN_COLOUR;
    ctx.globalAlpha = point.visible ? 1 : 0.6;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.4, 0, Math.PI * 2);
    ctx.fill();
    haloText(ctx, String(point.hour), tx, ty, '#fde68a');
  });
  ctx.globalAlpha = 1;
  ctx.font = `800 11.5px ${fontFamily}`;
  for (const { a, x, y, text } of crossings) {
    ctx.strokeStyle = SUN_COLOUR;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(frame.originX + ring * Math.sin(a), frame.originY - ring * Math.cos(a));
    ctx.lineTo(frame.originX + (ring + 9) * Math.sin(a), frame.originY - (ring + 9) * Math.cos(a));
    ctx.stroke();
    haloText(ctx, text, x, y, '#fde68a');
  }
  ctx.restore();

  if (sky.moon.elevation > -3) {
    const p = at(sky.moon.azimuth, sky.moon.elevation);
    const s = at(sky.sun.azimuth, sky.sun.elevation);
    drawMoonGlyph(ctx, p.x, p.y, 10, sky.phase.phase, Math.atan2(s.y - p.y, s.x - p.x), sky.moon.visible);
  }
  if (sky.sun.elevation > -3) {
    const p = at(sky.sun.azimuth, sky.sun.elevation);
    ctx.save();
    ctx.strokeStyle = 'rgba(251,191,36,0.55)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(frame.originX, frame.originY);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.restore();
    drawSunGlyph(ctx, p.x, p.y, 10, sky.sun.visible);
  }
}
