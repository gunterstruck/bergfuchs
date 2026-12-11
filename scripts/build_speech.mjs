// Records everything BergFuchs says with Piper and the Thorsten voice (de_DE-thorsten-high), offline:
// the narration of all films (src/film/lines.ts → public/audio/thorsten) and the announcements while
// following a tour (src/tour/courseLines.ts → public/audio/kurs).
// Piper and the model stay on the author's machine; the app only loads the finished MP3 files.
//
//   PIPER_PYTHON=/pfad/zu/venv/bin/python PIPER_MODEL=/pfad/zu/de_DE-thorsten-high.onnx \
//     node scripts/build_speech.mjs
//
// Piper: `pip install piper-tts==1.3.0` in a virtual environment. Model and its .json from
// huggingface.co/rhasspy/piper-voices (de/de_DE/thorsten/high), SHA-256 in docs/licenses/thorsten-voice.md.
// Existing recordings are kept; FORCE=1 records everything again.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { allFilmLines, spokenText } from '../src/film/lines.ts';
import { COURSE_LINES } from '../src/tour/courseLines.ts';

const SETS = [
  { name: 'Film', output: resolve('public/audio/thorsten'), lines: allFilmLines() },
  { name: 'Tour', output: resolve('public/audio/kurs'), lines: Object.values(COURSE_LINES) },
];
const python = process.env.PIPER_PYTHON || 'python3';
const model = process.env.PIPER_MODEL;
const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg';
if (!model) throw new Error('PIPER_MODEL fehlt (Pfad zu de_DE-thorsten-high.onnx)');

function run(bin, args, input) {
  return new Promise((done, fail) => {
    const child = spawn(bin, args, { stdio: ['pipe', 'ignore', 'pipe'] });
    let error = '';
    child.stderr.on('data', (chunk) => { error = (error + chunk).slice(-2000); });
    child.on('error', fail);
    child.on('close', (code) => (code === 0 ? done() : fail(new Error(`${bin}: ${error}`))));
    child.stdin.end(input ?? '');
  });
}

/** File name of a sentence: stable as long as the text stays the same. */
export function clipName(text) {
  return `${createHash('sha256').update(text).digest('hex').slice(0, 16)}.mp3`;
}

const scratch = mkdtempSync(join(tmpdir(), 'bergfuchs-speech-'));
try {
  for (const { name, output, lines } of SETS) {
    mkdirSync(output, { recursive: true });
    const manifest = {};
    for (const text of lines) {
      const file = clipName(text);
      manifest[text] = file;
      if (existsSync(join(output, file)) && !process.env.FORCE) continue;
      const wav = join(scratch, 'line.wav');
      await run(python, ['-m', 'piper', '-m', model, '-f', wav, '--length-scale', '1.04', '--sentence-silence', '0.3'], `${spokenText(text)}\n`);
      // Mono MP3, 22.05 kHz, 64 kbit/s: small and clear enough for speech.
      await run(ffmpeg, ['-v', 'error', '-y', '-i', wav, '-af', 'loudnorm=I=-16:TP=-1.5', '-codec:a', 'libmp3lame', '-b:a', '64k', '-ar', '22050', '-ac', '1', join(output, file)]);
      console.log(`Thorsten (${name}): ${file} ${text.slice(0, 60)}`);
    }
    // A silent clip: played in a tap (start of the film, of the live view), so that iOS lets the same
    // player speak later without one.
    await run(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'anullsrc=r=22050:cl=mono', '-t', '0.15', '-codec:a', 'libmp3lame', '-b:a', '32k', join(output, 'ready.mp3')]);
    // Recordings of sentences that no longer exist go away.
    const wanted = new Set([...Object.values(manifest), 'ready.mp3', 'index.json']);
    for (const file of readdirSync(output)) if (!wanted.has(file)) unlinkSync(join(output, file));
    writeFileSync(join(output, 'index.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    console.log(`${name}: ${Object.keys(manifest).length} Sätze bereit in ${output}`);
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
