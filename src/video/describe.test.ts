import { describe, expect, it } from 'vitest';
import { describeAudioTrack, describeProbe, describeVideoTrack } from './describe';
import type { Mp4Audio, Mp4Sample } from './mp4';

const frame = (bytes = 10): Mp4Sample => ({ data: new Uint8Array(bytes), timestamp: 0, duration: 21_333 });
const aac = (count: number): Mp4Audio => ({ codec: 'aac', sampleRate: 48_000, channels: 2, description: Uint8Array.of(0x11, 0x90), samples: Array.from({ length: count }, () => frame()) });

describe('lab report: tracks in words', () => {
  it('describes the picture track', () => {
    const video = { width: 720, height: 1280, description: new Uint8Array(0), samples: Array.from({ length: 150 }, () => frame()) };
    expect(describeVideoTrack(video, { keyFrames: 3, descriptionChanges: 0, gaps: [33_333, 33_334] })).toBe(
      'Bild: 150 Bilder, 3 Schlüsselbilder, Abstand 33,3 ms, Kennung gleichbleibend',
    );
    // A picture the encoder left out shows as a longer gap.
    expect(describeVideoTrack(video, { keyFrames: 1, descriptionChanges: 0, gaps: [33_333, 66_667] })).toContain('Abstand 33,3 ms bis 66,7 ms');
    expect(describeVideoTrack(video, { keyFrames: 3, descriptionChanges: 2, gaps: [33_333, 33_333] })).toBe(
      'Bild: 150 Bilder, 3 Schlüsselbilder, Abstand 33,3 ms, Kennung 2× gewechselt (im Bild nachgetragen)',
    );
  });

  it('describes the sound track and where its description came from', () => {
    // 1608 AAC frames of 1024 samples at 48 kHz: 34.3 s.
    expect(describeAudioTrack(aac(1608), { given: new Uint8Array(39), ascSource: 'unwrapped', missingDurations: 0, adtsFrames: 0 })).toBe(
      'Ton: AAC 48 kHz, 2 Kanäle, 1608 Pakete = 34,3 s, Kennung aus Apple-Hülle ausgepackt (Encoder: 39 Bytes)',
    );
    expect(describeAudioTrack(aac(10), { given: null, ascSource: 'built', missingDurations: 10, adtsFrames: 10 })).toBe(
      'Ton: AAC 48 kHz, 2 Kanäle, 10 Pakete = 0,2 s, Kennung selbst gebildet (Encoder gab keine), Längenangabe fehlte bei 10 Paketen, ADTS-Kopf bei 10 Paketen entfernt',
    );
    const opus: Mp4Audio = { codec: 'opus', sampleRate: 48_000, channels: 2, preSkip: 312, samples: Array.from({ length: 50 }, () => ({ ...frame(), duration: 20_000 })) };
    expect(describeAudioTrack(opus, { given: new Uint8Array(19), ascSource: null, missingDurations: 0, adtsFrames: 0 })).toBe(
      'Ton: Opus 48 kHz, 2 Kanäle, 50 Pakete = 1 s, Kennung vom Encoder (19 Bytes)',
    );
  });

  it('tells whether the sound can be heard', () => {
    expect(describeProbe({ seconds: 34.35, peak: 0.62 })).toBe('hörbar, 34,4 s dekodiert, lauteste Stelle 62 %');
    expect(describeProbe({ seconds: 34.3, peak: 0 })).toBe('stumm (34,3 s dekodiert)');
    expect(describeProbe({ seconds: 5, peak: null })).toBe('5 s dekodiert, Pegel nicht messbar');
  });
});
