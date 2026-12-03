import type { Peak } from '../types';

/** Loads the label points of a region from the app's own origin. */
export async function loadPois(url: string, signal?: AbortSignal): Promise<Peak[]> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Gipfeldaten konnten nicht geladen werden (${response.status}).`);
  return (await response.json()) as Peak[];
}
