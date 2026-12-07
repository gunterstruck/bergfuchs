import { parseCells } from './landscapeData';

export interface DetailIndex {
  zoom: number;
  cells: Set<string>;
}
export function parseDetailIndex(value: unknown): DetailIndex | null {
  if (!value || typeof value !== 'object') return null;
  const { format, zoom, cells } = value as Record<string, unknown>;
  if (format !== 'bergfuchs-local-details-v1' || zoom !== 13) return null;
  const parsed = parseCells(cells, zoom);
  return parsed?.size ? { zoom, cells: parsed } : null;
}
