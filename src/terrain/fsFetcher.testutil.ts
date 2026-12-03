import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DemSampler } from './demSampler';
import { TerrainPack, type ByteFetcher } from './tileSource';

export function fsFetcher(directory: string): ByteFetcher {
  return async (path) => {
    try {
      return new Uint8Array(await readFile(join(directory, path)));
    } catch {
      return null;
    }
  };
}

export async function loadRegionSampler(region: string, lat: number, lon: number, radius = 160_000) {
  const pack = await TerrainPack.open(fsFetcher(join(process.cwd(), 'public/data/terrain', region)));
  await pack.loadAround(lat, lon, radius);
  return { pack, sampler: new DemSampler(pack.tiles, pack.levels, lat) };
}
