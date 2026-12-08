/**
 * The height profile on the computer: large, with kilometre and height axes, the highest point
 * and the chosen point marked. SVG markup at the real size of the box (no stretched text); the view
 * moves a cursor over it while the mouse hovers. Pure functions, no DOM.
 */
import type { TourGeometry } from '../tour/tour';
import { profileSamples } from '../tour/profile';
import { formatNumber } from '../ui/describe';

export interface ProfileLayout {
  width: number;
  height: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  length: number;
  low: number;
  high: number;
  /** Kilometre marks (m along the tour) and height lines (m). */
  xTicks: number[];
  yTicks: number[];
}

/** The largest of 1, 2, 5 × 10ⁿ not above the value. */
function nice(value: number): number {
  const power = 10 ** Math.floor(Math.log10(Math.max(value, 1e-9)));
  const unit = value / power;
  return (unit >= 5 ? 5 : unit >= 2 ? 2 : 1) * power;
}

/** Marks from `from` to `to` every `step`, starting at a whole step. */
function ticks(from: number, to: number, step: number): number[] {
  const out: number[] = [];
  // „+ 0“ turns −0 into 0.
  for (let v = Math.ceil(from / step - 1e-9) * step; v <= to + 1e-9; v += step) out.push(Math.round(v * 1e6) / 1e6 + 0);
  return out;
}

export function profileLayout(tour: TourGeometry, width: number, height: number): ProfileLayout | null {
  if (!tour.hasHeights || tour.length <= 0 || tour.minEle === null || tour.maxEle === null || width < 120 || height < 60) return null;
  const span = Math.max(60, tour.maxEle - tour.minEle);
  const yStep = nice(span / 3);
  const low = Math.floor((tour.minEle - span * 0.06) / yStep) * yStep;
  const high = Math.ceil((tour.maxEle + span * 0.12) / yStep) * yStep;
  // About one kilometre mark per 90 px.
  const xStep = Math.max(100, nice((tour.length / Math.max(1, (width - 60) / 90))));
  return {
    width, height, left: 48, right: 12, top: 10, bottom: 24, length: tour.length, low, high,
    xTicks: ticks(0, tour.length, xStep),
    yTicks: ticks(low, high, yStep),
  };
}

export function profileX(layout: ProfileLayout, along: number): number {
  return layout.left + (along / layout.length) * (layout.width - layout.left - layout.right);
}

export function profileY(layout: ProfileLayout, ele: number): number {
  return layout.height - layout.bottom - ((ele - layout.low) / (layout.high - layout.low)) * (layout.height - layout.top - layout.bottom);
}

/** Metres along the tour at a screen column (clamped to the tour). */
export function alongAtX(layout: ProfileLayout, x: number): number {
  const t = (x - layout.left) / (layout.width - layout.left - layout.right);
  return Math.max(0, Math.min(layout.length, t * layout.length));
}

/** „3 km“, „2,5 km“, „800 m“ for the axis. */
export function kmLabel(meters: number): string {
  return meters >= 1_000 || meters === 0 ? `${formatNumber(meters / 1_000, meters % 1_000 === 0 ? 0 : 1)} km` : `${formatNumber(meters)} m`;
}

export function profileSvg(tour: TourGeometry, layout: ProfileLayout, selected: number | null): string {
  const f = (v: number) => v.toFixed(1);
  const { width, height, left, right, top, bottom } = layout;
  const parts: string[] = [];
  // Height lines and their labels.
  for (const ele of layout.yTicks) {
    const y = profileY(layout, ele);
    parts.push(`<line class="desk-grid" x1="${left}" y1="${f(y)}" x2="${width - right}" y2="${f(y)}"/>`);
    parts.push(`<text class="desk-axis" x="${left - 6}" y="${f(y + 3.5)}" text-anchor="end">${formatNumber(ele)} m</text>`);
  }
  // Kilometre marks.
  for (const along of layout.xTicks) {
    const x = profileX(layout, along);
    parts.push(`<line class="desk-tick" x1="${f(x)}" y1="${height - bottom}" x2="${f(x)}" y2="${height - bottom + 4}"/>`);
    parts.push(`<text class="desk-axis" x="${f(x)}" y="${height - 7}" text-anchor="middle">${kmLabel(along)}</text>`);
  }
  // The terrain under the tour: one point per two pixels.
  const steps = Math.max(2, Math.round((width - left - right) / 2));
  const base = height - bottom;
  for (const points of profileSamples(tour, 0, tour.length, steps)) {
    const line = points.map(([along, ele], i) => `${i ? 'L' : 'M'}${f(profileX(layout, along))},${f(profileY(layout, ele))}`).join(' ');
    parts.push(`<path class="desk-profile-area" d="${line} L${f(profileX(layout, points.at(-1)![0]))},${base} L${f(profileX(layout, points[0][0]))},${base} Z"/>`);
    parts.push(`<path class="desk-profile-line" d="${line}"/>`);
  }
  // Highest point.
  const topIndex = highestIndex(tour);
  const tx = profileX(layout, tour.along[topIndex]);
  const ty = profileY(layout, tour.points[topIndex].ele ?? layout.low);
  parts.push(`<circle class="desk-profile-top" cx="${f(tx)}" cy="${f(ty)}" r="3.5"/>`);
  parts.push(`<text class="desk-profile-top-text" x="${f(Math.max(left + 30, Math.min(width - right - 30, tx)))}" y="${f(Math.max(top + 9, ty - 8))}" text-anchor="middle">${formatNumber(tour.points[topIndex].ele ?? 0)} m</text>`);
  if (selected !== null) {
    const ele = tour.at(selected).ele ?? layout.low;
    const x = profileX(layout, selected);
    parts.push(`<line class="desk-profile-pick-line" x1="${f(x)}" y1="${top}" x2="${f(x)}" y2="${base}"/>`);
    parts.push(`<circle class="desk-profile-pick" cx="${f(x)}" cy="${f(profileY(layout, ele))}" r="5.5"/>`);
  }
  return parts.join('');
}

/** Index of the highest point (the first, if several are equal); 0 without heights. */
export function highestIndex(tour: TourGeometry): number {
  let best = 0;
  for (let i = 1; i < tour.points.length; i += 1) if ((tour.points[i].ele ?? -Infinity) > (tour.points[best].ele ?? -Infinity)) best = i;
  return best;
}
