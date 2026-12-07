import { TILE, tilesOver, type Cell } from '../flight/landscapeData';
import type { DrapedLine } from '../flight/drape';
import { linePoint } from '../flight/drape';
import { fetchSceneBytes } from '../flight/nrwScenes';
import type { TourFrame } from '../flight/tourFrame';
import { canvasFor, drawCover, texture } from './landscapeLayer';

const TILE_URL = 'https://www.wmts.nrw.de/geobasis/wmts_nw_dop/tiles/nw_dop/EPSG_3857_16';
const TILE_LIMIT = 144;
const MARGIN = 3_500;

async function loadTile([x, y]: Cell, zoom: number, signal: AbortSignal): Promise<ImageBitmap> {
  // The global Web Mercator matrix of the NRW service starts at zoom 5 (matrix 00).
  const matrix = String(zoom - 5).padStart(2, '0');
  const bytes = await fetchSceneBytes(`${TILE_URL}/${matrix}/${x}/${y}`, signal);
  return createImageBitmap(new Blob([bytes]));
}

/** A continuous overhead image for the terrain, including the area behind the flight path. */
export async function loadNrwOrthophoto(frame: TourFrame, line: DrapedLine, signal: AbortSignal) {
  const east = frame.layout.halfEast + MARGIN;
  const north = frame.layout.halfNorth + MARGIN;
  const rect = { west: -east, east, south: -north, north };
  let zoom = 14;
  let cells = tilesOver(frame.center, rect, zoom);
  while (cells.length > TILE_LIMIT && zoom > 5) cells = tilesOver(frame.center, rect, --zoom);
  const x0 = Math.min(...cells.map(([x]) => x));
  const x1 = Math.max(...cells.map(([x]) => x));
  const y0 = Math.min(...cells.map(([, y]) => y));
  const y1 = Math.max(...cells.map(([, y]) => y));
  const mosaic = document.createElement('canvas');
  mosaic.width = (x1 - x0 + 1) * TILE;
  mosaic.height = (y1 - y0 + 1) * TILE;
  const mosaicContext = mosaic.getContext('2d')!;

  async function paint(cell: Cell): Promise<void> {
    const [x, y] = cell;
    const dx = (x - x0) * TILE;
    const dy = (y - y0) * TILE;
    let bitmap: ImageBitmap;
    try {
      bitmap = await loadTile(cell, zoom, signal);
    } catch {
      signal.throwIfAborted();
      // Fill a failed tile from the next coarser original photograph.
      if (zoom === 5) return;
      bitmap = await loadTile([Math.floor(x / 2), Math.floor(y / 2)], zoom - 1, signal);
      try {
        mosaicContext.drawImage(bitmap, x % 2 * TILE / 2, y % 2 * TILE / 2, TILE / 2, TILE / 2, dx, dy, TILE, TILE);
      } finally {
        bitmap.close();
      }
      return;
    }
    try {
      mosaicContext.drawImage(bitmap, dx, dy, TILE, TILE);
    } finally {
      bitmap.close();
    }
  }

  try {
    for (let cursor = 0; cursor < cells.length; cursor += 8) {
      signal.throwIfAborted();
      await Promise.allSettled(cells.slice(cursor, cursor + 8).map(paint));
    }
    signal.throwIfAborted();
    const { canvas, ctx, metres, metresY } = canvasFor(rect, 3_072, 4);
    drawCover(ctx, canvas.width, canvas.height, rect, frame.center, { canvas: mosaic, x0, y0, tile: TILE }, zoom);
    let covered = 0;
    const stations = Math.max(1, Math.min(256, Math.ceil(line.length / 300)));
    for (let i = 0; i <= stations; i += 1) {
      const { x, z } = linePoint(line, line.length * i / stations);
      const pixel = ctx.getImageData(Math.floor((x - rect.west) / metres), Math.floor((z + rect.north) / metresY), 1, 1);
      if (pixel.data[3] > 127) covered += 1;
    }
    if (!covered) {
      canvas.width = canvas.height = 0;
      return null;
    }
    const image = texture(canvas);
    return {
      image,
      rect,
      complete: covered === stations + 1,
      dispose() {
        image.dispose();
        canvas.width = canvas.height = 0;
      },
    };
  } finally {
    mosaic.width = mosaic.height = 0;
  }
}
