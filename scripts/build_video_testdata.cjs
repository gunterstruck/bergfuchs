// Builds src/video/testdata/samples.json: a few real encoded samples for the tests of the MP4 writer.
// - H.264 and Opus from WebCodecs in Chromium (the encoders BergFuchs uses), a moving test picture
//   and a sine tone.
// - AAC from ffmpeg's own encoder (Chromium here has no AAC encoder), the same sine tone.
// Needs Playwright with Chromium and ffmpeg. Run: node scripts/build_video_testdata.cjs
const { execFileSync } = require('node:child_process');
const { mkdtempSync, readFileSync, writeFileSync, mkdirSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { chromium } = require('playwright');

const OUT = join(__dirname, '..', 'src', 'video', 'testdata', 'samples.json');

async function webCodecs() {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  // WebCodecs needs a secure context: a made-up https page, answered by Playwright itself.
  await page.route('https://video.test/', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>test</title>' }));
  await page.goto('https://video.test/');
  const result = await page.evaluate(async () => {
    const b64 = (bytes) => btoa(String.fromCharCode(...bytes));
    // Video: 12 frames of 64 × 48 at 30 frames per second, a key frame every 6.
    const canvas = new OffscreenCanvas(64, 48);
    const ctx = canvas.getContext('2d');
    const video = { codec: 'avc1.42E01F', width: 64, height: 48, description: '', samples: [] };
    const encoder = new VideoEncoder({
      output: (chunk, meta) => {
        if (meta?.decoderConfig?.description) video.description = b64(new Uint8Array(meta.decoderConfig.description));
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        video.samples.push({ data: b64(data), timestamp: chunk.timestamp, duration: chunk.duration, key: chunk.type === 'key' });
      },
      error: (e) => { throw e; },
    });
    encoder.configure({ codec: video.codec, width: 64, height: 48, bitrate: 200_000, framerate: 30, avc: { format: 'avc' } });
    for (let i = 0; i < 12; i += 1) {
      ctx.fillStyle = '#2a6';
      ctx.fillRect(0, 0, 64, 48);
      ctx.fillStyle = '#f48';
      ctx.fillRect(4 + i * 4, 16, 12, 12);
      const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / 30), duration: Math.round(1e6 / 30) });
      encoder.encode(frame, { keyFrame: i % 6 === 0 });
      frame.close();
    }
    await encoder.flush();
    // Audio: 0.3 s of a 440 Hz tone, stereo, 48 kHz, as Opus.
    const opus = { sampleRate: 48000, channels: 2, description: '', samples: [] };
    const audioEncoder = new AudioEncoder({
      output: (chunk, meta) => {
        if (meta?.decoderConfig?.description) opus.description = b64(new Uint8Array(meta.decoderConfig.description));
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        opus.samples.push({ data: b64(data), timestamp: chunk.timestamp, duration: chunk.duration });
      },
      error: (e) => { throw e; },
    });
    audioEncoder.configure({ codec: 'opus', sampleRate: 48000, numberOfChannels: 2, bitrate: 64_000 });
    const frames = 14_400;
    const planes = new Float32Array(frames * 2);
    for (let i = 0; i < frames; i += 1) planes[i] = planes[frames + i] = 0.3 * Math.sin((2 * Math.PI * 440 * i) / 48000);
    audioEncoder.encode(new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: frames, numberOfChannels: 2, timestamp: 0, data: planes }));
    await audioEncoder.flush();
    return { video, opus };
  });
  await browser.close();
  return result;
}

/** AAC frames from an ADTS stream: the 7- or 9-byte headers dropped, the AudioSpecificConfig built from the first. */
function aac() {
  const dir = mkdtempSync(join(tmpdir(), 'bf-aac-'));
  const file = join(dir, 'tone.aac');
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=0.3:sample_rate=48000', '-ac', '2', '-c:a', 'aac', '-b:a', '96k', '-f', 'adts', file]);
  const bytes = readFileSync(file);
  const samples = [];
  let config = null;
  for (let at = 0; at + 7 <= bytes.length; ) {
    const protectionAbsent = bytes[at + 1] & 1;
    const profile = bytes[at + 2] >> 6;
    const rateIndex = (bytes[at + 2] >> 2) & 0xf;
    const channels = ((bytes[at + 2] & 1) << 2) | (bytes[at + 3] >> 6);
    const length = ((bytes[at + 3] & 3) << 11) | (bytes[at + 4] << 3) | (bytes[at + 5] >> 5);
    const header = protectionAbsent ? 7 : 9;
    if (!config) {
      const objectType = profile + 1;
      const value = (objectType << 11) | (rateIndex << 7) | (channels << 3);
      config = Buffer.from([value >> 8, value & 0xff]).toString('base64');
    }
    samples.push({ data: bytes.subarray(at + header, at + length).toString('base64'), timestamp: Math.round((samples.length * 1024 * 1e6) / 48000), duration: Math.round((1024 * 1e6) / 48000) });
    at += length;
  }
  return { sampleRate: 48000, channels: 2, description: config, samples };
}

(async () => {
  const { video, opus } = await webCodecs();
  const data = { note: 'Generated by scripts/build_video_testdata.cjs: a test picture and a sine tone, no real content.', video, opus, aac: aac() };
  mkdirSync(join(OUT, '..'), { recursive: true });
  writeFileSync(OUT, `${JSON.stringify(data, null, 1)}\n`);
  console.log(`${OUT}: ${video.samples.length} video, ${opus.samples.length} Opus, ${data.aac.samples.length} AAC samples`);
})();
