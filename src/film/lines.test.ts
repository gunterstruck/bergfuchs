import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LINES, spokenText } from './lines';

const root = new URL('../../public/audio/thorsten/', import.meta.url);
const index = JSON.parse(readFileSync(new URL('index.json', root), 'utf8')) as Record<string, string>;

describe('film narration', () => {
  it('has a recording for every sentence, and none for sentences that are gone', () => {
    const texts = Object.values(LINES) as string[];
    for (const text of texts) {
      const file = index[text];
      expect(file, `keine Aufnahme für „${text}“ – node scripts/build_film_speech.mjs`).toBeTruthy();
      expect(file).toBe(`${createHash('sha256').update(text).digest('hex').slice(0, 16)}.mp3`);
      const path = new URL(file, root);
      expect(existsSync(path)).toBe(true);
      expect(statSync(path).size).toBeGreaterThan(5_000);
    }
    expect(Object.keys(index).sort()).toEqual([...texts].sort());
    expect(existsSync(new URL('ready.mp3', root))).toBe(true);
  });

  it('keeps sentences short enough for a speech bubble on a phone', () => {
    for (const text of Object.values(LINES)) expect(text.length).toBeLessThanOrEqual(130);
  });

  it('reads the app name as one word', () => {
    expect(spokenText('Was BergFuchs kann: „Berge ansehen“')).toBe('Was Bergfuchs kann: Berge ansehen');
  });
});
