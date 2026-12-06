import { describe, expect, it } from 'vitest';
import { aacConfig, adtsHeaderLength, buildAsc, parseAsc, rawAacFrame, unwrapAsc } from './aac';
import { adtsFrame, appleCookie } from './testdata/aacFixtures';

/** AAC-LC, 48 kHz, stereo. */
const ASC = Uint8Array.of(0x11, 0x90);

describe('AAC description', () => {
  it('reads and builds AudioSpecificConfigs', () => {
    expect(parseAsc(ASC)).toEqual({ objectType: 2, sampleRate: 48_000, channels: 2 });
    expect(buildAsc(48_000, 2)).toEqual(ASC);
    expect(parseAsc(buildAsc(44_100, 1))).toEqual({ objectType: 2, sampleRate: 44_100, channels: 1 });
    // A rate outside the table is written out.
    const odd = buildAsc(50_000, 2);
    expect(odd).toHaveLength(5);
    expect(parseAsc(odd)).toEqual({ objectType: 2, sampleRate: 50_000, channels: 2 });
    // Safari's wrapper read as an ASC: object type 0, nothing usable (WebKit bug 302253).
    expect(parseAsc(appleCookie(ASC))).toBeNull();
  });

  it('takes the ASC out of an ES descriptor, a decoder config or a whole esds box', () => {
    const cookie = appleCookie(ASC);
    expect(unwrapAsc(cookie)).toEqual(ASC);
    expect(unwrapAsc(cookie.subarray(8))).toEqual(ASC);
    const box = Uint8Array.of(0, 0, 0, 12 + cookie.length, 0x65, 0x73, 0x64, 0x73, 0, 0, 0, 0, ...cookie);
    expect(unwrapAsc(box)).toEqual(ASC);
    // With short lengths, as other writers do it.
    expect(unwrapAsc(Uint8Array.of(0x03, 0x19, 0x00, 0x01, 0x00, 0x04, 0x11, 0x40, 0x15, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x05, 0x02, 0x11, 0x90, 0x06, 0x01, 0x02))).toEqual(ASC);
    expect(unwrapAsc(ASC)).toBeNull();
    expect(unwrapAsc(Uint8Array.of(0x03, 0x80))).toBeNull();
  });

  it('chooses what goes into the file', () => {
    expect(aacConfig(ASC, 48_000, 2)).toEqual({ config: ASC, source: 'encoder' });
    expect(aacConfig(appleCookie(ASC), 48_000, 2)).toEqual({ config: ASC, source: 'unwrapped' });
    expect(aacConfig(null, 48_000, 2)).toEqual({ config: ASC, source: 'built' });
    expect(aacConfig(Uint8Array.of(0, 0, 0), 48_000, 2)).toEqual({ config: ASC, source: 'built' });
    expect(aacConfig(null, 44_100, 1, adtsFrame(Uint8Array.of(0x21, 0x10, 0x05)))).toEqual({ config: ASC, source: 'adts' });
  });

  it('takes ADTS headers off and leaves raw frames alone', () => {
    const raw = Uint8Array.of(0x21, 0x10, 0x05, 0x00, 0x14);
    const framed = adtsFrame(raw);
    expect(adtsHeaderLength(framed)).toBe(7);
    expect(rawAacFrame(framed)).toEqual(raw);
    expect(adtsHeaderLength(raw)).toBe(0);
    expect(rawAacFrame(raw)).toBe(raw);
    // The sync word alone is not enough: the length must fit.
    expect(adtsHeaderLength(Uint8Array.of(0xff, 0xf1, 0x4c, 0x80, 0x7f, 0xff, 0xfc, 0x00))).toBe(0);
  });
});
