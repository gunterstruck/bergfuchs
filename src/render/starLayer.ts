/**
 * Stars, constellation lines and planets in the camera image. Drawn under everything else: sun and
 * moon, the ridge line, the tour, and above all the summit names. Names in the sky (planets, star
 * figures, bright stars, constellations, in that order) stay out of the summit labels' way.
 * By day ("Immer") only the brighter stars, with a dark rim, so that they read on a light sky.
 */
import type { NightSky } from '../sky/nightSky';
import { starColour, starRadius, type SkyCatalog, type StarStyle } from '../sky/stars';
import { cameraBasis, projectVector, type Intrinsics, type Pose, type Vec3 } from './projection';
import { drawMoonGlyph, moonToSunAngle } from './skyLayer';

const RAD = Math.PI / 180;

export interface ScreenBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Something drawn in the sky that can be tapped (to align at night). */
export interface SkyTarget {
  id: string;
  x: number;
  y: number;
  /** How close a tap has to be, in px. */
  reach: number;
}

/** Star colours in a few steps from blue-white to orange: stars of a step are drawn in one go. */
const COLOUR_STEPS = [-0.2, 0.05, 0.3, 0.55, 0.8, 1.15, 1.6];
const STEP_COLOURS = COLOUR_STEPS.map(starColour);
const steps = new WeakMap<SkyCatalog, Uint8Array>();

function colourSteps(catalog: SkyCatalog): Uint8Array {
  let out = steps.get(catalog);
  if (!out) {
    out = new Uint8Array(catalog.bv.length);
    for (let i = 0; i < out.length; i += 1) {
      let best = 0;
      for (let k = 1; k < COLOUR_STEPS.length; k += 1) if (Math.abs(catalog.bv[i] - COLOUR_STEPS[k]) < Math.abs(catalog.bv[i] - COLOUR_STEPS[best])) best = k;
      out[i] = best;
    }
    steps.set(catalog, out);
  }
  return out;
}

/** Number of stars down to a magnitude (the catalogue is sorted by brightness). */
export function starCount(catalog: SkyCatalog, magnitude: number): number {
  let lo = 0;
  let hi = catalog.mag.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (catalog.mag[mid] <= magnitude) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Puts names where they collide neither with the summit labels nor with each other. */
class NamePlacer {
  private readonly taken: ScreenBox[];

  constructor(obstacles: readonly ScreenBox[], private readonly area: ScreenBox) {
    this.taken = [...obstacles];
  }

  /** Reserves the box if it is free and on the screen. */
  place(box: ScreenBox): boolean {
    if (box.left < this.area.left || box.right > this.area.right || box.top < this.area.top || box.bottom > this.area.bottom) return false;
    if (this.taken.some((other) => box.left < other.right + 3 && box.right > other.left - 3 && box.top < other.bottom + 2 && box.bottom > other.top - 2)) return false;
    this.taken.push(box);
    return true;
  }
}

function haloText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, colour: string, halo: string): void {
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3;
  ctx.strokeStyle = halo;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = colour;
  ctx.fillText(text, x, y);
}

export interface StarDrawOptions {
  /** Boxes of the summit labels: names in the sky keep clear of them. */
  obstacles?: readonly ScreenBox[];
  /** Draw the moon here too (when the sun-and-moon layer is off). */
  drawMoon?: boolean;
}

/** Stars, lines, planets and names in the camera image; returns what can be tapped. */
export function drawStarsInCamera(
  ctx: CanvasRenderingContext2D, sky: NightSky, style: StarStyle, pose: Pose, intrinsics: Intrinsics,
  width: number, height: number, fontFamily: string, options: StarDrawOptions = {},
): SkyTarget[] {
  const targets: SkyTarget[] = [];
  if (!style.show) return targets;
  const basis = cameraBasis(pose);
  const { catalog } = sky;
  const day = style.day;
  const halo = day ? 'rgba(8,18,24,0.8)' : 'rgba(4,10,20,0.85)';
  const pad = 20;
  const onScreen = (x: number, y: number, margin = pad) => x > -margin && x < width + margin && y > -margin && y < height + margin;
  const project = (v: Vec3 | Float32Array, offset = 0) => {
    const p = projectVector(basis, intrinsics, [v[offset], v[offset + 1], v[offset + 2]]);
    // Well in front only: close to 90° off the view direction the projection runs away.
    const forward = v[offset] * basis.forward[0] + v[offset + 1] * basis.forward[1] + v[offset + 2] * basis.forward[2];
    return { x: p.x, y: p.y, ok: forward > 0.1 };
  };
  const placer = new NamePlacer(options.obstacles ?? [], { left: 4, right: width - 4, top: 64, bottom: height - 80 });
  ctx.save();

  // Constellation lines: thin, under the stars; not behind the terrain.
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const line of sky.lines) {
    let last: { x: number; y: number; ok: boolean } | null = null;
    for (let k = 0; k < line.hidden.length; k += 1) {
      const p = project(line.points, k * 3);
      const ok = p.ok && !line.hidden[k];
      if (ok && last?.ok && (onScreen(p.x, p.y, width) || onScreen(last.x, last.y, width))) {
        ctx.moveTo(last.x, last.y);
        ctx.lineTo(p.x, p.y);
      }
      last = { x: p.x, y: p.y, ok };
    }
  }
  if (day) {
    ctx.strokeStyle = 'rgba(8,18,24,0.45)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(191,219,254,0.8)';
    ctx.lineWidth = 1.2;
  } else {
    ctx.strokeStyle = 'rgba(125,170,230,0.42)';
    ctx.lineWidth = 1;
  }
  ctx.stroke();

  // Figures BergFuchs draws itself (Sommerdreieck, Wintersechseck): dashed, golden.
  ctx.beginPath();
  for (const asterism of sky.asterisms) {
    if (!asterism.lines) continue;
    for (const chain of asterism.chains) {
      for (let k = 1; k < chain.length; k += 1) {
        const a = chain[k - 1];
        const b = chain[k];
        if (sky.hidden[a] || sky.hidden[b]) continue;
        const pa = project(sky.stars, a * 3);
        const pb = project(sky.stars, b * 3);
        if (!pa.ok || !pb.ok) continue;
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
      }
    }
  }
  ctx.setLineDash([5, 6]);
  ctx.strokeStyle = day ? 'rgba(253,224,138,0.85)' : 'rgba(253,224,138,0.5)';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.setLineDash([]);

  // Stars: in a few colour steps, the faintest (close to the limit) fainter.
  const count = starCount(catalog, style.magnitude);
  const colour = colourSteps(catalog);
  const xs = new Float32Array(count);
  const ys = new Float32Array(count);
  const shown = new Uint8Array(count);
  for (let i = 0; i < count; i += 1) {
    if (sky.hidden[i]) continue;
    const p = project(sky.stars, i * 3);
    if (!p.ok || !onScreen(p.x, p.y)) continue;
    xs[i] = p.x;
    ys[i] = p.y;
    shown[i] = 1;
  }
  const faint = style.magnitude - 0.8;
  for (let step = 0; step < COLOUR_STEPS.length; step += 1) {
    for (const dim of [false, true]) {
      ctx.beginPath();
      let any = false;
      for (let i = 0; i < count; i += 1) {
        if (!shown[i] || colour[i] !== step || (catalog.mag[i] > faint) !== dim) continue;
        const r = starRadius(catalog.mag[i]) * (day ? 1.15 : 1);
        ctx.moveTo(xs[i] + r, ys[i]);
        ctx.arc(xs[i], ys[i], r, 0, Math.PI * 2);
        any = true;
      }
      if (!any) continue;
      if (day) {
        ctx.globalAlpha = dim ? 0.6 : 0.95;
        ctx.strokeStyle = 'rgba(8,18,24,0.8)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.globalAlpha = dim ? 0.55 : 1;
      ctx.fillStyle = STEP_COLOURS[step];
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  // A soft glow round the brightest at night.
  if (!day) {
    for (let i = 0; i < count && catalog.mag[i] < 1; i += 1) {
      if (!shown[i]) continue;
      const glow = ctx.createRadialGradient(xs[i], ys[i], 1, xs[i], ys[i], 9);
      glow.addColorStop(0, 'rgba(255,255,255,0.35)');
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(xs[i], ys[i], 9, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const perDegree = intrinsics.focal * RAD;
  // The moon, if the sun-and-moon layer does not draw it.
  if (options.drawMoon && sky.moon.elevation > -3) {
    const p = project(sky.moon.v);
    const r = Math.max(12, sky.moon.radius * perDegree);
    if (p.ok && onScreen(p.x, p.y, r * 3)) {
      drawMoonGlyph(ctx, p.x, p.y, r, sky.moon.phase, moonToSunAngle(basis, intrinsics, sky), !sky.moon.hidden);
    }
  }
  if (!sky.moon.hidden && sky.moon.elevation > 0) {
    const p = project(sky.moon.v);
    if (p.ok && onScreen(p.x, p.y, 0)) targets.push({ id: 'moon', x: p.x, y: p.y, reach: Math.max(34, sky.moon.radius * perDegree + 16) });
  }

  // Planets: a dot with a ring, and their name first.
  ctx.font = `700 12px ${fontFamily}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  for (const planet of sky.planets) {
    if (planet.hidden || planet.magnitude > style.magnitude) continue;
    const p = project(planet.v);
    if (!p.ok || !onScreen(p.x, p.y)) continue;
    const r = Math.max(2.6, Math.min(5, 3.6 - 0.45 * planet.magnitude));
    ctx.fillStyle = planet.colour;
    ctx.strokeStyle = day ? 'rgba(8,18,24,0.85)' : 'rgba(4,10,20,0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fill();
    ctx.strokeStyle = planet.colour;
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r + 3.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    targets.push({ id: planet.id, x: p.x, y: p.y, reach: 30 });
    const w = ctx.measureText(planet.name).width;
    const x = p.x + r + 7;
    if (placer.place({ left: x, right: x + w, top: p.y - 8, bottom: p.y + 8 })) haloText(ctx, planet.name, x, p.y, planet.colour, halo);
  }

  // The figures BergFuchs names itself (Großer Wagen …), then the bright stars, then the constellations.
  ctx.textAlign = 'center';
  ctx.font = `750 11.5px ${fontFamily}`;
  for (const asterism of sky.asterisms) {
    // Named once most of the figure is in sight (part of it may stand behind the ridge), in the middle of what is.
    const members = [...new Set(asterism.chains.flat())];
    const inSight = members.filter((i) => i < count && !sky.hidden[i]);
    if (inSight.length < 3) continue;
    const middle: Vec3 = [0, 0, 0];
    for (const i of inSight) for (let k = 0; k < 3; k += 1) middle[k] += sky.stars[i * 3 + k];
    const p = project(middle.map((value) => value / inSight.length) as Vec3);
    if (!p.ok) continue;
    const w = ctx.measureText(asterism.name).width;
    // In the middle, or a little beside it where a summit label or a planet's name is in the way.
    for (const [dx, dy] of [[0, 0], [0, -18], [0, 18], [-w / 2, 0], [w / 2, 0]]) {
      const x = p.x + dx;
      const y = p.y + dy;
      if (!placer.place({ left: x - w / 2, right: x + w / 2, top: y - 8, bottom: y + 8 })) continue;
      haloText(ctx, asterism.name, x, y, '#fde68a', halo);
      break;
    }
  }
  ctx.textAlign = 'left';
  ctx.font = `650 11px ${fontFamily}`;
  for (const [i, name] of catalog.names) {
    if (i >= count || !shown[i]) continue;
    const r = starRadius(catalog.mag[i]);
    if (catalog.mag[i] <= 1.5) targets.push({ id: `star:${i}`, x: xs[i], y: ys[i], reach: 24 });
    // Fainter named stars only once the sky is dark enough to show them well.
    if (catalog.mag[i] > style.magnitude - 1.2 && catalog.mag[i] > 2.2) continue;
    const w = ctx.measureText(name).width;
    // Right of the star, or left of it at the edge of the screen or next to a summit label.
    const right = xs[i] + r + 5;
    const left = xs[i] - r - 5 - w;
    const x = placer.place({ left: right, right: right + w, top: ys[i] - 7, bottom: ys[i] + 7 }) ? right
      : placer.place({ left, right: left + w, top: ys[i] - 7, bottom: ys[i] + 7 }) ? left : null;
    if (x !== null) haloText(ctx, name, x, ys[i], day ? '#e2e8f0' : '#cbd5e1', halo);
  }
  ctx.textAlign = 'center';
  ctx.font = `italic 600 11px ${fontFamily}`;
  for (const constellation of sky.constellations) {
    if (constellation.hidden || constellation.elevation < 3) continue;
    const p = project(constellation.v);
    if (!p.ok) continue;
    const w = ctx.measureText(constellation.name).width;
    if (placer.place({ left: p.x - w / 2, right: p.x + w / 2, top: p.y - 7, bottom: p.y + 7 })) {
      ctx.globalAlpha = day ? 0.95 : 0.8;
      haloText(ctx, constellation.name, p.x, p.y, day ? '#bfdbfe' : '#93c5fd', halo);
      ctx.globalAlpha = 1;
    }
  }
  ctx.restore();
  return targets;
}

/** The sky object a tap means: the nearest within reach. */
export function hitSkyTarget(targets: readonly SkyTarget[], x: number, y: number): SkyTarget | null {
  let best: SkyTarget | null = null;
  let bestDistance = Infinity;
  for (const target of targets) {
    const distance = Math.hypot(target.x - x, target.y - y);
    if (distance <= target.reach && distance < bestDistance) {
      best = target;
      bestDistance = distance;
    }
  }
  return best;
}
