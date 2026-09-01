import type { ReferencePlace } from '../types';

export async function loadReferencePlaces(signal?: AbortSignal): Promise<ReferencePlace[]> {
  const response = await fetch('/data/test-places.json', { signal });
  if (!response.ok) throw new Error(`Orientierungsorte konnten nicht geladen werden (${response.status}).`);
  return (await response.json()) as ReferencePlace[];
}
