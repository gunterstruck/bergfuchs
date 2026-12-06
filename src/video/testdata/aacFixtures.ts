/** Test helpers: AAC the way some encoders hand it out. */

/** An ES descriptor as Apple's AAC encoder gives it (four-byte lengths), around an ASC. */
export function appleCookie(asc: Uint8Array): Uint8Array {
  return Uint8Array.of(
    ...[0x03, 0x80, 0x80, 0x80, 0x22, 0x00, 0x00, 0x00],
    ...[0x04, 0x80, 0x80, 0x80, 0x14, 0x40, 0x15, 0x00, 0x18, 0x00, 0x00, 0x01, 0xf4, 0x00, 0x00, 0x01, 0xf4, 0x00],
    ...[0x05, 0x80, 0x80, 0x80, asc.length, ...asc],
    ...[0x06, 0x80, 0x80, 0x80, 0x01, 0x02],
  );
}

/** A frame with an ADTS header in front (no CRC): AAC-LC, 48 kHz, stereo. */
export function adtsFrame(raw: Uint8Array): Uint8Array {
  const length = raw.length + 7;
  const header = Uint8Array.of(0xff, 0xf1, (1 << 6) | (3 << 2) | 0, (2 << 6) | ((length >> 11) & 0x03), (length >> 3) & 0xff, ((length & 0x07) << 5) | 0x1f, 0xfc);
  return Uint8Array.of(...header, ...raw);
}
