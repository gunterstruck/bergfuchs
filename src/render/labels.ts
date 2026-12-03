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
}

export interface PlacedLabel extends LabelCandidate {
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
}

export const DEFAULT_LABEL_LAYOUT: Omit<LabelLayoutOptions, 'width' | 'height'> = {
  topMargin: 70,
  rowHeight: 42,
  gap: 22,
  maxRows: 4,
  maxLabels: 14,
  charWidth: 7.4,
  padding: 22,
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

/** Greedy layout: most important labels first, stacked in rows above their point without overlap. */
export function layoutLabels(candidates: LabelCandidate[], partial: Partial<LabelLayoutOptions> & { width: number; height: number }): PlacedLabel[] {
  const options = { ...DEFAULT_LABEL_LAYOUT, ...partial };
  const placed: PlacedLabel[] = [];
  const boxes: { left: number; right: number; top: number; bottom: number }[] = [];
  const sorted = candidates
    .filter((c) => c.x >= 0 && c.x <= options.width && c.y >= options.topMargin && c.y <= options.height)
    .sort((a, b) => b.priority - a.priority);
  for (const candidate of sorted) {
    if (placed.length >= options.maxLabels) break;
    const boxWidth = Math.max(candidate.title.length, candidate.subtitle.length * 0.85) * options.charWidth + options.padding;
    const left = Math.min(Math.max(candidate.x - boxWidth / 2, 4), options.width - boxWidth - 4);
    for (let row = 0; row < options.maxRows; row += 1) {
      const bottom = candidate.y - options.gap - row * options.rowHeight;
      const top = bottom - options.rowHeight + 4;
      if (top < options.topMargin) break;
      const box = { left, right: left + boxWidth, top, bottom };
      const collides = boxes.some((other) => box.left < other.right + 4 && box.right > other.left - 4 && box.top < other.bottom + 2 && box.bottom > other.top - 2);
      if (collides) continue;
      boxes.push(box);
      placed.push({ ...candidate, boxBottom: bottom, boxWidth, boxCenter: left + boxWidth / 2 });
      break;
    }
  }
  return placed;
}

const KIND_ICON: Record<PoiKind, string> = { peak: '▲', hill: '◠', tower: '┃', building: '▮', castle: '♜' };

/** Keeps one DOM element per label id and moves it each frame. */
export class LabelLayer {
  private readonly elements = new Map<string, HTMLDivElement>();

  constructor(private readonly root: HTMLElement) {}

  update(labels: PlacedLabel[], selectedId: string | null): void {
    const seen = new Set<string>();
    for (const label of labels) {
      seen.add(label.id);
      let element = this.elements.get(label.id);
      if (!element) {
        element = document.createElement('div');
        element.className = 'peak-label';
        element.dataset.id = label.id;
        element.innerHTML = '<button type="button"><strong></strong><span></span></button><i></i><b></b>';
        this.root.append(element);
        this.elements.set(label.id, element);
      }
      element.querySelector('strong')!.textContent = `${KIND_ICON[label.kind]} ${label.title}`;
      element.querySelector('span')!.textContent = label.subtitle;
      element.classList.toggle('selected', label.id === selectedId);
      element.style.left = `${label.boxCenter}px`;
      element.style.top = `${label.boxBottom}px`;
      const line = element.querySelector('i') as HTMLElement;
      line.style.height = `${Math.max(0, label.y - label.boxBottom)}px`;
      line.style.left = `calc(50% + ${label.x - label.boxCenter}px)`;
    }
    for (const [id, element] of this.elements) {
      if (!seen.has(id)) {
        element.remove();
        this.elements.delete(id);
      }
    }
  }

  clear(): void {
    this.update([], null);
  }
}
