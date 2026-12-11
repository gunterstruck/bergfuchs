// Pure helpers of scripts/record_film.mjs and record_promo.mjs: subtitles, the music level under the
// voice, the list of frames for ffmpeg and the timeline of the promo film. No browser, no ffmpeg
// here, so the tests can check them (scripts/film_cut.test.mjs).

/** „00:01:02,345“ for SRT. */
export function srtTime(seconds) {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  return `${pad(Math.floor(ms / 3_600_000))}:${pad(Math.floor(ms / 60_000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
}

/** Subtitles from the spoken sentences: `cues` = [{ start, seconds, text }] in seconds of the video. */
export function subtitles(cues) {
  return cues
    .map((cue, i) => `${i + 1}\n${srtTime(cue.start)} --> ${srtTime(cue.start + cue.seconds)}\n${cue.text}\n`)
    .join('\n');
}

const num = (x) => Number(x.toFixed(3));

/**
 * ffmpeg expression for the music volume over time: `level`, and `level * ducked` while the voice
 * speaks, with soft ramps of `ramp` seconds as in the app (MUSIC_DUCKED, fade 0.4 s).
 */
export function duckExpression(cues, level, ducked, ramp = 0.4) {
  if (cues.length === 0) return String(level);
  // Per cue a trapezoid 0…1: up before the sentence, down after it.
  const bumps = cues.map(({ start, seconds }) => {
    const a = num(start - ramp);
    const b = num(start + seconds + ramp);
    return `clip(min((t-${a})/${ramp}\\,(${b}-t)/${ramp})\\,0\\,1)`;
  });
  const voice = bumps.reduce((acc, bump) => `max(${acc}\\,${bump})`);
  return `${level}*(1-${num(1 - ducked)}*${voice})`;
}

/**
 * Concat list for ffmpeg: each frame stands until the next one arrives, the last one until `end`.
 * `frames` = [{ file, time }] with times in seconds of the video, sorted.
 */
export function concatList(frames, end) {
  const lines = ['ffconcat version 1.0'];
  frames.forEach((frame, i) => {
    const next = i + 1 < frames.length ? frames[i + 1].time : end;
    lines.push(`file '${frame.file.replaceAll("'", "'\\''")}'`, `duration ${Math.max(0.001, next - frame.time).toFixed(4)}`);
  });
  // The concat demuxer ignores the duration of the last entry: list the last frame once more.
  if (frames.length > 0) lines.push(`file '${frames.at(-1).file.replaceAll("'", "'\\''")}'`);
  return `${lines.join('\n')}\n`;
}

/**
 * Sentences heard in the recording: the start of each clip the page played (epoch ms), relative to
 * the first frame, with its text and length. Unknown files and the silent unlock clip drop out, and
 * so does a second report of the same start.
 */
export function speechCues(plays, clips, videoStartMs) {
  const cues = [];
  for (const play of [...plays].sort((a, b) => a.at - b.at)) {
    const name = play.src.split('/').pop();
    const clip = clips.get(name);
    if (!clip) continue;
    const start = Math.max(0, (play.at - videoStartMs) / 1000);
    // One start can be reported twice (an earlier play() of the same element resolves with it).
    const last = cues.at(-1);
    if (last && last.file === clip.file && start - last.start < 0.5) continue;
    cues.push({ file: clip.file, text: clip.text, seconds: clip.seconds, start });
  }
  return cues;
}

// ---------- the promo film (scripts/record_promo.mjs) ----------

/**
 * Where each scene of the promo film lies in the recording: from the mark with its name to the
 * next empty mark (Film.mark), in ms. `marks` = [{ name, at }] in the order they came.
 */
export function sceneWindows(marks, names) {
  const windows = {};
  for (const name of names) {
    const start = marks.findIndex((mark) => mark.name === name);
    if (start < 0) throw new Error(`Szene „${name}“ fehlt in der Aufnahme`);
    const end = marks.slice(start + 1).find((mark) => mark.name === '');
    windows[name] = { start: marks[start].at, end: end ? end.at : Infinity };
  }
  return windows;
}

/** Index of the last frame taken at or before `at` (ms), the first frame for earlier times. `frames` sorted by `at`. */
export function frameAt(frames, at) {
  let low = 0;
  let high = frames.length - 1;
  if (high < 0) throw new Error('Keine Bilder aufgenommen');
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (frames[middle].at <= at) low = middle;
    else high = middle - 1;
  }
  return low;
}

/**
 * The promo film's parts in seconds: the opening card, the scenes one after another, the closing
 * card. `scenes` = [{ name, seconds }]; returns { total, parts: [{ kind, name, index, start, end }] }.
 */
export function promoTimeline(intro, scenes, outro) {
  const parts = [{ kind: 'intro', name: 'intro', index: -1, start: 0, end: intro }];
  let at = intro;
  scenes.forEach((scene, index) => {
    parts.push({ kind: 'scene', name: scene.name, index, start: at, end: at + scene.seconds });
    at += scene.seconds;
  });
  parts.push({ kind: 'outro', name: 'outro', index: scenes.length, start: at, end: at + outro });
  return { total: at + outro, parts };
}

/** The part shown at `t` seconds (the last one from its end on). */
export function partAt(timeline, t) {
  return timeline.parts.find((part) => t < part.end) ?? timeline.parts.at(-1);
}
