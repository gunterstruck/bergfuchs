import type { PoiKind } from '../types';

export interface LabelCandidate {
  id: string;
  /** Screen position of the labelled point. */
  x: number;
  y: number;
  priority: number;
  title: string;
  subtitle: string;
  kind: PoiKind;
  /** The user's own target (marked with a star). */
  own?: boolean;
}

export interface PlacedLabel extends LabelCandidate {
  /** Stack row above the point (0 = lowest). */
  row: number;
  /** y of the label box bottom edge; the leader line runs from here to y. */
  boxBottom: number;
  boxWidth: number;
  /** Horizontal centre of the box (clamped to the screen); the leader line stays at x. */
  boxCenter: number;
}

export interface LabelLayoutOptions {
  width: number;
  height: number;
  topMargin: number;
  rowHeight: number;
  gap: number;
  maxRows: number;
  maxLabels: number;
  charWidth: number;
  padding: number;
  /** Rows of the labels shown in the previous frame: they keep their row and win ties (no flicker). */
  previous?: ReadonlyMap<string, number>;
  /** Priority bonus for labels that were shown in the previous frame. */
  stickiness: number;
}

export const DEFAULT_LABEL_LAYOUT: Omit<LabelLayoutOptions, 'width' | 'height'> = {
  topMargin: 70,
  rowHeight: 42,
  gap: 22,
  maxRows: 4,
  maxLabels: 14,
  charWidth: 7.4,
  padding: 22,
  stickiness: 150,
};

const KIND_WEIGHT: Record<PoiKind, number> = { peak: 1_000, tower: 700, hill: 500, building: 400, castle: 300 };

/**
 * Importance of a label. relief: how far a summit rises above its surroundings (capped, because in
 * the Alps almost every summit rises far); links: number of Wikipedia language versions, a robust
 * measure of how well known a place is. Distance counts logarithmically: 90 km is hardly less
 * relevant than 75 km, but a hill 2 km away is.
 */
export function labelPriority(kind: PoiKind, ele: number, distance: number, relief = 0, links = 0): number {
  return KIND_WEIGHT[kind] + Math.min(relief, 800) * 0.3 + ele * 0.08 + 90 * Math.log1p(links) - 160 * Math.log(Math.max(distance, 500) / 1000);
}

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Half the width a leader line takes, the dot at its top included. */
const LEADER_HALF_WIDTH = 5;
/** The labelled point itself stays clear of other labels by this much. */
const POINT_CLEARANCE = 6;

const overlaps = (a: Box, b: Box, marginX: number, marginY: number) =>
  a.left < b.right + marginX && a.right > b.left - marginX && a.top < b.bottom + marginY && a.bottom > b.top - marginY;

/**
 * Greedy layout: most important labels first, stacked in rows above their point without overlap.
 * A leader line never runs through another label, and no label covers a leader line: of peaks in
 * almost the same direction only the more important one gets its name, the panorama stays readable
 * (turning a little, or the search, shows the others).
 * With `previous`, labels shown in the last frame are placed first and try their old row first, so
 * small movements of the phone do not make labels swap rows or replace each other.
 */
export function layoutLabels(candidates: LabelCandidate[], partial: Partial<LabelLayoutOptions> & { width: number; height: number }): PlacedLabel[] {
  const options = { ...DEFAULT_LABEL_LAYOUT, ...partial };
  const previous = options.previous;
  const placed: PlacedLabel[] = [];
  const boxes: Box[] = [];
  const leaders: Box[] = [];
  const weight = (c: LabelCandidate) => c.priority + (previous?.has(c.id) ? options.stickiness : 0);
  const sorted = candidates
    .filter((c) => c.x >= 0 && c.x <= options.width && c.y >= options.topMargin && c.y <= options.height)
    .sort((a, b) => weight(b) - weight(a));
  for (const candidate of sorted) {
    if (placed.length >= options.maxLabels) break;
    const boxWidth = Math.max(candidate.title.length, candidate.subtitle.length * 0.85) * options.charWidth + options.padding;
    const left = Math.min(Math.max(candidate.x - boxWidth / 2, 4), options.width - boxWidth - 4);
    const oldRow = previous?.get(candidate.id);
    const rows = Array.from({ length: options.maxRows }, (_, row) => row);
    if (oldRow !== undefined && oldRow < options.maxRows) rows.sort((a, b) => (a === oldRow ? -1 : b === oldRow ? 1 : a - b));
    for (const row of rows) {
      const bottom = candidate.y - options.gap - row * options.rowHeight;
      const top = bottom - options.rowHeight + 4;
      if (top < options.topMargin) continue;
      const box = { left, right: left + boxWidth, top, bottom };
      const leader = { left: candidate.x - LEADER_HALF_WIDTH, right: candidate.x + LEADER_HALF_WIDTH, top: bottom, bottom: candidate.y + POINT_CLEARANCE };
      const collides =
        boxes.some((other) => overlaps(box, other, 4, 2) || overlaps(leader, other, 0, 0)) ||
        leaders.some((other) => overlaps(box, other, 0, 0));
      if (collides) continue;
      boxes.push(box);
      leaders.push(leader);
      placed.push({ ...candidate, row, boxBottom: bottom, boxWidth, boxCenter: left + boxWidth / 2 });
      break;
    }
  }
  return placed;
}

/** The screen boxes the labels take, leader lines included: names drawn in the sky keep clear of them. */
export function labelBoxes(labels: readonly PlacedLabel[], rowHeight = DEFAULT_LABEL_LAYOUT.rowHeight): { left: number; right: number; top: number; bottom: number }[] {
  return labels.flatMap((label) => [
    { left: label.boxCenter - label.boxWidth / 2, right: label.boxCenter + label.boxWidth / 2, top: label.boxBottom - rowHeight + 4, bottom: label.boxBottom },
    { left: label.x - 5, right: label.x + 5, top: label.boxBottom, bottom: label.y + 5 },
  ]);
}

export const KIND_ICON: Record<PoiKind, string> = { peak: '▲', hill: '◠', tower: '┃', building: '▮', castle: '♜' };

/** Keeps one DOM element per label id and moves it each frame; labels fade in and out. */
export class LabelLayer {
  private readonly elements = new Map<string, HTMLDivElement>();
  private readonly leaving = new Map<string, { element: HTMLDivElement; timer: number }>();
  /** Rows of the labels placed last frame, for a stable layout (see layoutLabels). */
  readonly rows = new Map<string, number>();

  constructor(private readonly root: HTMLElement) {}

  update(labels: PlacedLabel[], selectedId: string | null, targetId: string | null = null): void {
    const seen = new Set<string>();
    this.rows.clear();
    for (const label of labels) {
      seen.add(label.id);
      this.rows.set(label.id, label.row);
      let element = this.elements.get(label.id);
      if (!element) {
        const leaving = this.leaving.get(label.id);
        if (leaving) {
          window.clearTimeout(leaving.timer);
          this.leaving.delete(label.id);
          element = leaving.element;
          element.classList.remove('leaving');
        } else {
          element = document.createElement('div');
          element.className = 'peak-label';
          element.dataset.id = label.id;
          element.innerHTML = '<button type="button"><strong></strong><span></span></button><i></i><b></b>';
          this.root.append(element);
        }
        this.elements.set(label.id, element);
      }
      const title = `${KIND_ICON[label.kind]} ${label.title}`;
      const strong = element.querySelector('strong')!;
      if (strong.textContent !== title) strong.textContent = title;
      const span = element.querySelector('span')!;
      if (span.textContent !== label.subtitle) span.textContent = label.subtitle;
      element.querySelector('button')!.setAttribute('aria-label', `${label.title}, ${label.subtitle}. Details anzeigen`);
      element.classList.toggle('selected', label.id === selectedId);
      element.classList.toggle('target', label.id === targetId);
      element.classList.toggle('own', label.own === true);
      element.style.left = `${label.boxCenter.toFixed(1)}px`;
      element.style.top = `${label.boxBottom.toFixed(1)}px`;
      const line = element.querySelector('i') as HTMLElement;
      line.style.height = `${Math.max(0, label.y - label.boxBottom).toFixed(1)}px`;
      line.style.left = `calc(50% + ${(label.x - label.boxCenter).toFixed(1)}px)`;
    }
    for (const [id, element] of this.elements) {
      if (seen.has(id)) continue;
      this.elements.delete(id);
      element.classList.add('leaving');
      const timer = window.setTimeout(() => {
        element.remove();
        this.leaving.delete(id);
      }, 220);
      this.leaving.set(id, { element, timer });
    }
  }

  clear(): void {
    this.update([], null);
  }
}
