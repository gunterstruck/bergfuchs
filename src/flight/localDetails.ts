import { bboxToLocal, parseCells, tileBbox, tilesOver, type Cell } from './landscapeData';
import type { GeoPoint } from './localFrame';

export const LOCAL_DETAIL_RADIUS = 10_000;

export interface DetailIndex {
  zoom: number;
  cells: Set<string>;
}

export interface DetailCentre {
  east: number;
  north: number;
}

export function parseDetailIndex(value: unknown): DetailIndex | null {
  if (!value || typeof value !== 'object') return null;
  const { format, zoom, cells } = value as Record<string, unknown>;
  if (format !== 'bergfuchs-local-details-v1' || zoom !== 13) return null;
  const parsed = parseCells(cells, zoom);
  return parsed?.size ? { zoom, cells: parsed } : null;
}

/** All cells intersecting the circle, nearest cells first. The list includes gaps in the index. */
export function detailCells(frame: GeoPoint, centre: DetailCentre, zoom: number): Cell[] {
  const radius = LOCAL_DETAIL_RADIUS;
  const rect = {
    west: centre.east - radius, east: centre.east + radius,
    south: centre.north - radius, north: centre.north + radius,
  };
  return tilesOver(frame, rect, zoom)
    .map((cell) => {
      const { west, east, south, north } = bboxToLocal(frame, tileBbox(cell, zoom));
      const distance = Math.hypot(
        Math.max(0, west - centre.east, centre.east - east),
        Math.max(0, south - centre.north, centre.north - north),
      );
      const middle = Math.hypot((west + east) / 2 - centre.east, (south + north) / 2 - centre.north);
      return { cell, distance, middle };
    })
    .filter(({ distance }) => distance < radius)
    .sort((a, b) => a.distance - b.distance || a.middle - b.middle)
    .map(({ cell }) => cell);
}
