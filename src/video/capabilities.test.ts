import { describe, expect, it } from 'vitest';
import { canShareFile, containerOf, recorderType, RECORDER_TYPES, videoFileName } from './capabilities';

describe('video formats', () => {
  it('names the file after the container it really is: WebM is never .mp4', () => {
    expect(videoFileName('video/mp4', 'a')).toBe('bergfuchs-videotest-a.mp4');
    expect(videoFileName('video/mp4;codecs=avc1,opus', 'b')).toBe('bergfuchs-videotest-b.mp4');
    expect(videoFileName('video/webm;codecs=vp9,opus', 'b')).toBe('bergfuchs-videotest-b.webm');
    expect(videoFileName('video/x-matroska;codecs=avc1', 'b')).toBe('bergfuchs-videotest-b.mkv');
  });

  it('knows MP4, WebM and Matroska and nothing else', () => {
    expect(containerOf('VIDEO/MP4; codecs="avc1.42E01F,mp4a.40.2"')).toBe('mp4');
    expect(containerOf('video/webm')).toBe('webm');
    expect(containerOf('video/x-matroska')).toBe('mkv');
    expect(containerOf('video/quicktime')).toBeNull();
    expect(() => videoFileName('video/ogg', 'b')).toThrow();
  });

  it('keeps no place, date or tour name in the file name', () => {
    expect(videoFileName('video/mp4', 'a')).toMatch(/^bergfuchs-videotest-[ab]\.(mp4|webm|mkv)$/);
  });

  it('records MP4 where the browser can, else WebM', () => {
    expect(recorderType(() => true)).toBe(RECORDER_TYPES[0]);
    expect(recorderType((type) => type.startsWith('video/webm'))).toBe('video/webm;codecs=vp9,opus');
    expect(recorderType((type) => type === 'video/mp4')).toBe('video/mp4');
    expect(recorderType(() => false)).toBeNull();
    // A browser that throws for unknown types is asked about the next one.
    expect(recorderType((type) => {
      if (type.includes('avc1')) throw new Error('unknown');
      return type === 'video/mp4';
    })).toBe('video/mp4');
  });

  it('asks the share sheet safely: a WebKit that throws means no', () => {
    const file = new File([new Uint8Array(4)], 'test.mp4', { type: 'video/mp4' });
    expect(canShareFile(file, {} as Navigator)).toBeNull();
    expect(canShareFile(file, { canShare: () => true } as unknown as Navigator)).toBe(true);
    expect(canShareFile(file, { canShare: () => { throw new TypeError('boom'); } } as unknown as Navigator)).toBe(false);
  });
});
