/** Terrarium encoding used by Mapterhorn and AWS terrain tiles. */
export function decodeTerrarium(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768;
}

/** Decodes Terrarium RGBA pixels into heights in metres. */
export function decodeTerrariumPixels(rgba: Uint8ClampedArray | Uint8Array, out = new Float32Array(rgba.length / 4)): Float32Array {
  for (let i = 0, p = 0; i < out.length; i += 1, p += 4) out[i] = decodeTerrarium(rgba[p], rgba[p + 1], rgba[p + 2]);
  return out;
}

export function isGzip(bytes: Uint8Array): boolean {
  return bytes.length > 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
}

export async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Reverses the row-wise delta encoding of a bergfuchs-dem-v1 tile (already decompressed). */
export function decodeRowDelta(raw: Uint8Array, size: number): Int16Array {
  if (raw.byteLength !== size * size * 2) throw new RangeError(`DEM tile has ${raw.byteLength} bytes, expected ${size * size * 2}.`);
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const out = new Int16Array(size * size);
  for (let row = 0; row < size; row += 1) {
    let value = 0;
    for (let col = 0; col < size; col += 1) {
      const index = row * size + col;
      const delta = view.getInt16(index * 2, true);
      value = col === 0 ? delta : value + delta;
      out[index] = value;
    }
  }
  return out;
}

/** Encodes heights (whole metres) with the row delta scheme. Used by tests and tooling. */
export function encodeRowDelta(heights: ArrayLike<number>, size: number): Uint8Array {
  const out = new Uint8Array(size * size * 2);
  const view = new DataView(out.buffer);
  for (let row = 0; row < size; row += 1) {
    let previous = 0;
    for (let col = 0; col < size; col += 1) {
      const index = row * size + col;
      const value = Math.round(heights[index]);
      view.setInt16(index * 2, col === 0 ? value : value - previous, true);
      previous = value;
    }
  }
  return out;
}

export async function decodeDemTile(bytes: Uint8Array, size: number): Promise<Int16Array> {
  const raw = isGzip(bytes) ? await gunzip(bytes) : bytes;
  return decodeRowDelta(raw, size);
}
