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

/** Planar prediction used by bergfuchs-dem-v2: left + up - upleft (first row: left, first column: up). */
function planarPrediction(out: Int16Array | Int32Array, index: number, row: number, col: number, size: number): number {
  if (row === 0) return col === 0 ? 0 : out[index - 1];
  if (col === 0) return out[index - size];
  return out[index - 1] + out[index - size] - out[index - size - 1];
}

/** Decodes a bergfuchs-dem-v2 tile (already decompressed): varint(zigzag(height - planar prediction)). */
export function decodePlanarVarint(raw: Uint8Array, size: number): Int16Array {
  const count = size * size;
  const out = new Int16Array(count);
  let pos = 0;
  for (let index = 0, row = 0, col = 0; index < count; index += 1) {
    let value = 0;
    let shift = 0;
    let byte: number;
    do {
      if (pos >= raw.length || shift > 28) throw new RangeError('DEM tile is truncated or corrupt.');
      byte = raw[pos++];
      value += (byte & 0x7f) * 2 ** shift;
      shift += 7;
    } while (byte & 0x80);
    const residual = value % 2 === 0 ? value / 2 : -(value + 1) / 2;
    out[index] = planarPrediction(out, index, row, col, size) + residual;
    col += 1;
    if (col === size) {
      col = 0;
      row += 1;
    }
  }
  if (pos !== raw.length) throw new RangeError(`DEM tile has ${raw.length - pos} trailing bytes.`);
  return out;
}

/** Encodes heights (whole metres) as bergfuchs-dem-v2 payload before gzip. Used by tests and tooling. */
export function encodePlanarVarint(heights: ArrayLike<number>, size: number): Uint8Array {
  const count = size * size;
  const rounded = new Int32Array(count);
  for (let i = 0; i < count; i += 1) rounded[i] = Math.max(-32768, Math.min(32767, Math.round(heights[i])));
  const bytes: number[] = [];
  for (let index = 0; index < count; index += 1) {
    const row = Math.floor(index / size);
    const col = index - row * size;
    const residual = rounded[index] - planarPrediction(rounded, index, row, col, size);
    let value = residual >= 0 ? residual * 2 : -residual * 2 - 1;
    while (value >= 0x80) {
      bytes.push((value % 0x80) | 0x80);
      value = Math.floor(value / 0x80);
    }
    bytes.push(value);
  }
  return Uint8Array.from(bytes);
}

export type DemEncoding = 'gzip-int16le-rowdelta' | 'gzip-varint-zigzag-planar';

export async function decodeDemTile(bytes: Uint8Array, size: number, encoding: DemEncoding = 'gzip-int16le-rowdelta'): Promise<Int16Array> {
  const raw = isGzip(bytes) ? await gunzip(bytes) : bytes;
  return encoding === 'gzip-varint-zigzag-planar' ? decodePlanarVarint(raw, size) : decodeRowDelta(raw, size);
}
