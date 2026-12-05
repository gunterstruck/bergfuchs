import type { TourGeometry } from './tour';

/**
 * Height profile of a tour as SVG (viewBox width × height): the part behind you pale, the way ahead
 * in the tour colour, and a marker where you are. Heights are scaled to fit the box.
 */
export function drawTourProfile(tour: TourGeometry, done: number | null, width = 320, height = 110): string {
  if (!tour.hasHeights || tour.length <= 0 || tour.minEle === null || tour.maxEle === null) return '';
  const pad = { top: 16, bottom: 6, side: 6 };
  const span = Math.max(40, tour.maxEle - tour.minEle);
  const low = tour.minEle - (span - (tour.maxEle - tour.minEle)) / 2;
  const x = (along: number) => pad.side + (along / tour.length) * (width - 2 * pad.side);
  const y = (ele: number) => height - pad.bottom - ((ele - low) / span) * (height - pad.top - pad.bottom);
  const f = (v: number) => v.toFixed(1);
  const samples = 160;
  const area = (from: number, to: number) => {
    if (to - from <= 0) return '';
    const steps = Math.max(2, Math.round((samples * (to - from)) / tour.length));
    let d = `M${f(x(from))},${height}`;
    for (let k = 0; k <= steps; k += 1) {
      const along = from + ((to - from) * k) / steps;
      d += ` L${f(x(along))},${f(y(tour.at(along).ele ?? low))}`;
    }
    return `${d} L${f(x(to))},${height} Z`;
  };
  const split = done === null ? 0 : Math.max(0, Math.min(tour.length, done));
  const parts = [
    split > 0 ? `<path class="tour-profile-done" d="${area(0, split)}"/>` : '',
    `<path class="tour-profile-ahead" d="${area(split, tour.length)}"/>`,
  ];
  // Highest point.
  let top = 0;
  for (let i = 1; i < tour.points.length; i += 1) if (tour.points[i].ele! > tour.points[top].ele!) top = i;
  parts.push(`<circle class="tour-profile-top" cx="${f(x(tour.along[top]))}" cy="${f(y(tour.points[top].ele!))}" r="2.5"/>`);
  if (done !== null) {
    const ele = tour.at(split).ele ?? low;
    parts.push(
      `<line class="tour-profile-you-line" x1="${f(x(split))}" y1="${f(y(ele))}" x2="${f(x(split))}" y2="${height}"/>`,
      `<circle class="tour-profile-you" cx="${f(x(split))}" cy="${f(y(ele))}" r="4.5"/>`,
    );
  }
  return parts.join('');
}
