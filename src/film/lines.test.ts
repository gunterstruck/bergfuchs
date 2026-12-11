import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { allFilmLines, FILM_LINE_SETS, spokenText, yearWords } from './lines';

const root = new URL('../../public/audio/thorsten/', import.meta.url);
const index = JSON.parse(readFileSync(new URL('index.json', root), 'utf8')) as Record<string, string>;

describe('film narration', () => {
  it('has a recording for every sentence, and none for sentences that are gone', () => {
    const texts = allFilmLines();
    for (const text of texts) {
      const file = index[text];
      expect(file, `keine Aufnahme für „${text}“ – node scripts/build_speech.mjs`).toBeTruthy();
      expect(file).toBe(`${createHash('sha256').update(text).digest('hex').slice(0, 16)}.mp3`);
      const path = new URL(file, root);
      expect(existsSync(path)).toBe(true);
      expect(statSync(path).size).toBeGreaterThan(5_000);
    }
    expect(Object.keys(index).sort()).toEqual([...texts].sort());
    expect(existsSync(new URL('ready.mp3', root))).toBe(true);
  });

  it('keeps sentences short enough for a speech bubble on a phone', () => {
    for (const text of allFilmLines()) expect(text.length).toBeLessThanOrEqual(130);
  });

  it('collects every film once, even when two films share a sentence', () => {
    const all = allFilmLines();
    expect(new Set(all).size).toBe(all.length);
    for (const lines of Object.values(FILM_LINE_SETS)) {
      for (const text of Object.values(lines) as string[]) expect(all).toContain(text);
    }
  });

  it('reads the app name as one word', () => {
    expect(spokenText('Was BergFuchs kann: „Berge erkennen“')).toBe('Was Bergfuchs kann: Berge erkennen');
  });

  it('spells GPX, QR and 3D letter by letter', () => {
    expect(spokenText('Hier lädst du die GPX-Datei.')).toBe('Hier lädst du die Ge-Pe-Ix-Datei.');
    expect(spokenText('Das geht mit einem QR-Code.')).toBe('Das geht mit einem Ku-Er-Code.');
    expect(spokenText('„Eigene Tour in 3D fliegen“')).toBe('Eigene Tour in drei-De fliegen');
  });

  it('reads years before 2000 the way they are said', () => {
    expect(yearWords(1952)).toBe('neunzehnhundertzweiundfünfzig');
    expect(yearWords(1901)).toBe('neunzehnhunderteins');
    expect(yearWords(1890)).toBe('achtzehnhundertneunzig');
    expect(yearWords(1100)).toBe('elfhundert');
    expect(spokenText('Luftbilder von 1952 und 2024.')).toBe('Luftbilder von neunzehnhundertzweiundfünfzig und 2024.');
    expect(spokenText('2.743 m, 120 km')).toBe('2.743 m, 120 km');
  });
});
