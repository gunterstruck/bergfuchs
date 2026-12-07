/** The position and texture arrays of Geobasis NRW's uncompressed I3S geometry buffer. */
export function readNrwMesh(bytes: Uint8Array, expectedVertices: number): { position: Float32Array; uv: Float32Array } {
  if (bytes.byteLength < 8) throw new Error('Das Mesh enthält keine Geometrie.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint32(0, true);
  if (!count || count !== expectedVertices || count % 3 || bytes.byteLength < 8 + count * 20) {
    throw new Error('Das Format der Mesh-Geometrie hat sich geändert.');
  }
  const position = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  for (let i = 0; i < position.length; i += 1) position[i] = view.getFloat32(8 + i * 4, true);
  for (let i = 0; i < uv.length; i += 1) uv[i] = view.getFloat32(8 + position.byteLength + i * 4, true);
  return { position, uv };
}
