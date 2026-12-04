import type { TerrainSection } from '../terrain/terrainProfile';

export interface SectionDrawing {
  /** Inner SVG markup for a viewBox of width × height. */
  markup: string;
  /** Terrain rises above the line of sight somewhere. */
  blocked: boolean;
  /** Vertical exaggeration of the drawing (1 = true to scale). */
  exaggeration: number;
}

/**
 * Terrain section as SVG: terrain area, the straight line of sight from you to the target, and in
 * red the stretches where the terrain rises above it. Heights are exaggerated to fit the box.
 */
export function drawSection(section: TerrainSection, width = 320, height = 120): SectionDrawing {
  const { distance, height: ground, observerHeight, targetHeight, total } = section;
  const pad = { top: 14, bottom: 6, side: 8 };
  const valid = Array.from(ground).filter(Number.isFinite);
  const low = Math.min(observerHeight, targetHeight, ...valid);
  const high = Math.max(observerHeight, targetHeight, ...valid);
  const span = Math.max(20, high - low);
  const x = (d: number) => pad.side + (d / Math.max(1, total)) * (width - 2 * pad.side);
  const y = (h: number) => height - pad.bottom - ((h - low) / span) * (height - pad.top - pad.bottom);
  const sight = (d: number) => observerHeight + ((targetHeight - observerHeight) * d) / Math.max(1, total);
  const f = (v: number) => v.toFixed(1);

  let area = `M${f(x(0))},${height}`;
  const segments: string[][] = [];
  let open: string[] | null = null;
  for (let i = 0; i < distance.length; i += 1) {
    const h = Number.isFinite(ground[i]) ? ground[i] : low;
    const point = `${f(x(distance[i]))},${f(y(h))}`;
    area += ` L${point}`;
    // Ignore the last 8 % (the target's own flank), as the visibility test does.
    if (h > sight(distance[i]) && distance[i] > 150 && distance[i] < total * 0.92) {
      if (!open) segments.push((open = []));
      open.push(point);
    } else open = null;
  }
  area += ` L${f(x(total))},${height} Z`;
  const blocked = segments.length > 0;
  const blockedD = segments.map((segment) => `M${segment.join(' L')}${segment.length === 1 ? ` l0.1,0` : ''}`).join(' ');
  const exaggeration = ((total / (width - 2 * pad.side)) / (span / (height - pad.top - pad.bottom)));
  const markup = [
    `<path class="section-ground" d="${area}"/>`,
    `<line class="section-sight" x1="${f(x(0))}" y1="${f(y(observerHeight))}" x2="${f(x(total))}" y2="${f(y(targetHeight))}"/>`,
    blockedD ? `<path class="section-blocked" d="${blockedD}"/>` : '',
    `<circle class="section-you" cx="${f(x(0))}" cy="${f(y(observerHeight))}" r="4"/>`,
    `<path class="section-target" d="M${f(x(total))},${f(y(targetHeight) - 9)} l5,9 l-10,0 Z"/>`,
  ].join('');
  return { markup, blocked, exaggeration: Math.max(1, exaggeration) };
}
