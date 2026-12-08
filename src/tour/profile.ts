import type { TourGeometry } from './tour';

/** Sample profile sections separately, including the heights on both sides of a gap. */
export function profileSamples(tour: TourGeometry, from: number, to: number, steps: number): [number, number][][] {
  return tour.sections.flatMap(({ first, last }) => {
    const start = Math.max(from, tour.along[first]);
    const end = Math.min(to, tour.along[last]);
    if (start >= end) return [];
    const count = Math.max(2, Math.round(steps * (end - start) / tour.length));
    const points = Array.from({ length: count + 1 }, (_, i): [number, number] => {
      const along = i === count ? end : start + (end - start) * i / count;
      const point = along === tour.along[first] ? tour.points[first]
        : along === tour.along[last] ? tour.points[last] : tour.at(along);
      return [along, point.ele!];
    });
    return [points];
  });
}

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
  const area = (from: number, to: number) => profileSamples(tour, from, to, 160).map((points) => {
    const d = points.map(([along, ele]) => ` L${f(x(along))},${f(y(ele))}`).join('');
    return `M${f(x(points[0][0]))},${height}${d} L${f(x(points.at(-1)![0]))},${height} Z`;
  }).join(' ');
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
