import type { Peak } from '../types';

export async function loadTestPeaks(signal?: AbortSignal): Promise<Peak[]> {
  const response = await fetch('/data/test-peaks.json', { signal });
  if (!response.ok) throw new Error(`Gipfeldaten konnten nicht geladen werden (${response.status}).`);
  return (await response.json()) as Peak[];
}
