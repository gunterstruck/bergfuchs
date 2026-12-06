import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { adtsFrame, appleCookie } from './testdata/aacFixtures';
import { avcParameterSets, inspectMp4, muxMp4, opusPreSkip, withParameterSets, type Mp4Audio, type Mp4Sample, type Mp4Video } from './mp4';
import samples from './testdata/samples.json';

const bytes = (base64: string) => Uint8Array.from(Buffer.from(base64, 'base64'));
const toSamples = (list: { data: string; timestamp: number; duration: number; key?: boolean }[]): Mp4Sample[] =>
  list.map((s) => ({ data: bytes(s.data), timestamp: s.timestamp, duration: s.duration, key: s.key }));

/** Real samples from WebCodecs (H.264, Opus) and ffmpeg (AAC): scripts/build_video_testdata.cjs. */
const video: Mp4Video = { width: samples.video.width, height: samples.video.height, description: bytes(samples.video.description), samples: toSamples(samples.video.samples) };
const opus: Mp4Audio = { codec: 'opus', sampleRate: 48_000, channels: 2, preSkip: opusPreSkip(bytes(samples.opus.description)), samples: toSamples(samples.opus.samples) };
const aac: Mp4Audio = { codec: 'aac', sampleRate: 48_000, channels: 2, description: bytes(samples.aac.description), samples: toSamples(samples.aac.samples) };

interface Box {
  type: string;
  start: number;
  size: number;
  children: Box[];
}

const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'dinf']);

function parse(file: Uint8Array, start = 0, end = file.length): Box[] {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const boxes: Box[] = [];
  for (let at = start; at < end; ) {
    const size = view.getUint32(at);
    const type = String.fromCharCode(...file.subarray(at + 4, at + 8));
    expect(size).toBeGreaterThanOrEqual(8);
    boxes.push({ type, start: at, size, children: CONTAINERS.has(type) ? parse(file, at + 8, at + size) : [] });
    at += size;
  }
  expect(boxes.reduce((sum, b) => sum + b.size, 0)).toBe(end - start);
  return boxes;
}

function find(boxes: Box[], path: string): Box[] {
  const [head, ...rest] = path.split('/');
  const hits = boxes.filter((b) => b.type === head);
  return rest.length ? hits.flatMap((b) => find(b.children, rest.join('/'))) : hits;
}

const u32 = (file: Uint8Array, at: number) => new DataView(file.buffer, file.byteOffset).getUint32(at);

describe('MP4 writer', () => {
  it('puts the index in front of the data and points at every sample', () => {
    const file = muxMp4(video, aac);
    const top = parse(file);
    expect(top.map((b) => b.type)).toEqual(['ftyp', 'moov', 'mdat']);
    const traks = find(top, 'moov/trak');
    expect(traks).toHaveLength(2);
    const tracks = [video.samples, aac.samples];
    traks.forEach((trak, t) => {
      const stbl = find(trak.children, 'mdia/minf/stbl')[0];
      const stsz = find(stbl.children, 'stsz')[0];
      const stco = find(stbl.children, 'stco')[0];
      const stsc = find(stbl.children, 'stsc')[0];
      expect(u32(file, stsz.start + 16)).toBe(tracks[t].length);
      // Walk the chunks: each sample's bytes lie where the index says.
      const chunkCount = u32(file, stco.start + 12);
      const runs = u32(file, stsc.start + 12);
      const perChunk: number[] = [];
      for (let r = 0; r < runs; r += 1) {
        const first = u32(file, stsc.start + 16 + r * 12);
        const next = r + 1 < runs ? u32(file, stsc.start + 16 + (r + 1) * 12) : chunkCount + 1;
        for (let c = first; c < next; c += 1) perChunk.push(u32(file, stsc.start + 20 + r * 12));
      }
      let sample = 0;
      perChunk.forEach((count, c) => {
        let offset = u32(file, stco.start + 16 + c * 4);
        for (let i = 0; i < count; i += 1, sample += 1) {
          const data = tracks[t][sample].data;
          expect(u32(file, stsz.start + 20 + sample * 4)).toBe(data.length);
          expect(file.subarray(offset, offset + data.length)).toEqual(data);
          offset += data.length;
        }
      });
      expect(sample).toBe(tracks[t].length);
    });
  });

  it('marks key frames and keeps time: 12 frames at 30 per second are 0.4 s', () => {
    const file = muxMp4(video);
    const top = parse(file);
    const stss = find(top, 'moov/trak/mdia/minf/stbl/stss')[0];
    expect(u32(file, stss.start + 12)).toBe(2);
    expect([u32(file, stss.start + 16), u32(file, stss.start + 20)]).toEqual([1, 7]);
    const mdhd = find(top, 'moov/trak/mdia')[0].children.find((b) => b.type === 'mdhd')!;
    // mdhd: timescale at 20, duration at 24.
    expect(u32(file, mdhd.start + 24) / u32(file, mdhd.start + 20)).toBeCloseTo(0.4, 2);
    const mvhd = find(top, 'moov')[0].children.find((b) => b.type === 'mvhd')!;
    expect(u32(file, mvhd.start + 24)).toBe(400);
    expect(find(top, 'moov/trak/mdia/minf/stbl/ctts')).toHaveLength(0);
  });

  it('writes no place, device or time into the file', () => {
    for (const file of [muxMp4(video, aac), muxMp4(video, opus)]) {
      const text = Buffer.from(file).toString('latin1');
      for (const marker of ['udta', 'meta', '©xyz', 'loci', 'ilst', 'Lavf', 'Chrome']) expect(text).not.toContain(marker);
      const top = parse(file);
      const mvhd = find(top, 'moov')[0].children.find((b) => b.type === 'mvhd')!;
      expect([u32(file, mvhd.start + 12), u32(file, mvhd.start + 16)]).toEqual([0, 0]);
      for (const trak of find(top, 'moov/trak')) {
        const tkhd = trak.children.find((b) => b.type === 'tkhd')!;
        expect([u32(file, tkhd.start + 12), u32(file, tkhd.start + 16)]).toEqual([0, 0]);
      }
    }
  });

  it('tells what another file says about itself: creation time and extra boxes', () => {
    expect(inspectMp4(muxMp4(video, aac))).toEqual({ created: null, extra: [] });
    // A file like a recorder writes it: the same, with a creation time and a udta box.
    const file = muxMp4(video);
    const top = parse(file);
    const moov = find(top, 'moov')[0];
    const mvhd = moov.children.find((b) => b.type === 'mvhd')!;
    const stamped = new Uint8Array(file.length + 8);
    stamped.set(file.subarray(0, moov.start + moov.size));
    stamped.set(Uint8Array.of(0, 0, 0, 8, 0x75, 0x64, 0x74, 0x61), moov.start + moov.size);
    stamped.set(file.subarray(moov.start + moov.size), moov.start + moov.size + 8);
    const view = new DataView(stamped.buffer);
    view.setUint32(moov.start, moov.size + 8);
    view.setUint32(mvhd.start + 12, 2_082_844_800 + Date.UTC(2026, 11, 5, 12) / 1_000);
    const seen = inspectMp4(stamped)!;
    expect(seen.created?.toISOString()).toBe('2026-12-05T12:00:00.000Z');
    expect(seen.extra).toEqual(['udta']);
    expect(inspectMp4(Uint8Array.of(0, 0, 0, 8, 0x66, 0x72, 0x65, 0x65))).toBeNull();
  });

  it('describes Opus with dOps and AAC with esds', () => {
    const withOpus = Buffer.from(muxMp4(video, opus)).toString('latin1');
    expect(withOpus).toContain('Opus');
    expect(withOpus).toContain('dOps');
    expect(opusPreSkip(bytes(samples.opus.description))).toBe(312);
    expect(opusPreSkip(null)).toBe(312);
    const withAac = Buffer.from(muxMp4(video, aac)).toString('latin1');
    expect(withAac).toContain('mp4a');
    expect(withAac).toContain('esds');
  });

  it('writes the reordering of B-frames into ctts', () => {
    const frame = (timestamp: number, key = false): Mp4Sample => ({ data: Uint8Array.of(0, 0, 0, 1, 9), timestamp, duration: 33_333, key });
    // Decoding order I P B B: presentation 0, 3, 1, 2 frames.
    const file = muxMp4({ width: 64, height: 48, description: video.description, samples: [frame(0, true), frame(100_000), frame(33_333), frame(66_667)] });
    const ctts = find(parse(file), 'moov/trak/mdia/minf/stbl/ctts');
    expect(ctts).toHaveLength(1);
    expect(file[ctts[0].start + 8]).toBe(1);
  });

  it('refuses a video without pictures', () => {
    expect(() => muxMp4({ ...video, samples: [] })).toThrow();
    expect(() => muxMp4({ ...video, samples: [{ data: new Uint8Array(0), timestamp: 0, duration: 33_333, key: true }] })).toThrow();
  });

  it('writes the same file whatever form the AAC description and frames come in', () => {
    const clean = muxMp4(video, aac);
    // Safari: the description in Apple's wrapper (WebKit bug 302253). Without one: built.
    expect(muxMp4(video, { ...aac, description: appleCookie(bytes(samples.aac.description)) })).toEqual(clean);
    expect(muxMp4(video, { ...aac, description: null })).toEqual(clean);
    // ADTS headers in front of the frames, durations missing: each AAC frame is 1024 samples.
    expect(muxMp4(video, { ...aac, samples: aac.samples.map((s) => ({ ...s, data: adtsFrame(s.data), duration: 0 })) })).toEqual(clean);
  });

  it('leaves out empty samples', () => {
    const clean = muxMp4(video, aac);
    const empty = (timestamp: number): Mp4Sample => ({ data: new Uint8Array(0), timestamp, duration: 0 });
    const withEmpty = {
      video: { ...video, samples: [...video.samples.slice(0, 5), { ...empty(150_000), key: false }, ...video.samples.slice(5)] },
      audio: { ...aac, samples: [...aac.samples.slice(0, 3), empty(64_000), ...aac.samples.slice(3)] },
    };
    expect(muxMp4(withEmpty.video, withEmpty.audio)).toEqual(clean);
  });

  it('puts new parameter sets in front of a picture', () => {
    const sets = avcParameterSets(video.description);
    expect(sets.map((set) => set[0] & 0x1f)).toEqual([7, 8]);
    const picture = Uint8Array.of(0, 0, 0, 2, 0x65, 0x88);
    const out = withParameterSets(picture, video.description, video.description);
    expect(out.length).toBe(picture.length + sets.reduce((sum, set) => sum + 4 + set.length, 0));
    expect(u32(out, 0)).toBe(sets[0].length);
    expect(out.subarray(4, 4 + sets[0].length)).toEqual(sets[0]);
    expect(out.subarray(out.length - picture.length)).toEqual(picture);
  });
});

/** ffprobe and ffmpeg read the files like a player would. Only where they are installed. */
const hasFfmpeg = (() => {
  try {
    execFileSync('ffprobe', ['-version'], { stdio: 'ignore' });
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

describe.skipIf(!hasFfmpeg)('MP4 writer, checked with ffprobe and ffmpeg', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bergfuchs-mp4-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const probe = (name: string, file: Uint8Array) => {
    const path = join(dir, name);
    writeFileSync(path, file);
    const info = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-count_frames', '-of', 'json', path], { encoding: 'utf8' })) as {
      streams: { codec_name: string; codec_type: string; width?: number; height?: number; nb_read_frames?: string; sample_rate?: string; channels?: number; tags?: Record<string, string> }[];
      format: { format_name: string; duration: string; tags?: Record<string, string> };
    };
    // Decoding the whole file gives no errors (ffmpeg writes them to stderr).
    const errors = spawnSync('ffmpeg', ['-v', 'error', '-i', path, '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
    return { info, errors };
  };

  it('reads H.264 with AAC: 64 × 48, 12 frames, 0.4 s, no tags', () => {
    const { info, errors } = probe('aac.mp4', muxMp4(video, aac));
    expect(errors).toBe('');
    expect(info.format.format_name).toContain('mp4');
    expect(Number(info.format.duration)).toBeCloseTo(0.4, 1);
    const [v, a] = info.streams;
    expect([v.codec_name, v.width, v.height, v.nb_read_frames]).toEqual(['h264', 64, 48, '12']);
    expect([a.codec_name, a.sample_rate, a.channels]).toEqual(['aac', '48000', 2]);
    expect(Object.keys(info.format.tags ?? {}).filter((key) => key !== 'major_brand' && key !== 'minor_version' && key !== 'compatible_brands')).toEqual([]);
    expect(info.format.tags?.creation_time).toBeUndefined();
  });

  it('reads H.264 with Opus', () => {
    const { info, errors } = probe('opus.mp4', muxMp4(video, opus));
    expect(errors).toBe('');
    expect(info.streams.map((s) => s.codec_name)).toEqual(['h264', 'opus']);
    expect(info.streams[1].nb_read_frames).toBe(String(opus.samples.length));
  });
});
