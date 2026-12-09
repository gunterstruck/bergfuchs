import { VectorTile } from '@mapbox/vector-tile';
import Pbf from 'pbf';
import { gunzip, isGzip } from './demCodec';

const TILES = 'https://tiles.versatiles.org/tiles/osm-vector';
let retryAt = 0;

export const osmRetryAt = () => retryAt;

export async function loadOsmVectorTile(z: number, x: number, y: number, signal: AbortSignal): Promise<VectorTile | null> {
  if (Date.now() < retryAt) return null;
  const response = await fetch(`${TILES}/${z}/${x}/${y}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
    credentials: 'omit',
    referrerPolicy: 'origin',
  });
  if (response.status === 429) {
    const retry = response.headers.get('Retry-After');
    const seconds = retry === null ? NaN : Number(retry);
    const delay = Number.isFinite(seconds) ? seconds * 1_000 : Date.parse(retry ?? '') - Date.now();
    retryAt = Math.max(retryAt, Date.now() + (Number.isFinite(delay) ? Math.max(1_000, delay) : 60_000));
    await response.body?.cancel();
    return null;
  }
  if (!response.ok) return null;
  const bytes = new Uint8Array(await response.arrayBuffer());
  signal.throwIfAborted();
  return new VectorTile(new Pbf(isGzip(bytes) ? new Uint8Array(await gunzip(bytes)) : bytes));
}
