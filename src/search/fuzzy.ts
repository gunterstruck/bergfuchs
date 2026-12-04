import { haversineDistance } from '../geo/distance';
import type { Coordinates, Peak } from '../types';

/** Lower case, umlauts spelled out, everything but letters and digits becomes a space. */
export function normalizeName(text: string): string {
  return text
    .toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Words a spoken or typed request wraps around the name ("Ich möchte gerne den Pollen sehen").
 * Generic words like "berg" are only dropped when they stand alone, never inside a name.
 */
const FILLER = new Set([
  'ich', 'moechte', 'mochte', 'will', 'wuerde', 'gerne', 'gern', 'bitte', 'mal', 'zeig', 'zeige', 'zeigen', 'mir', 'uns',
  'wo', 'ist', 'liegt', 'steht', 'der', 'die', 'das', 'den', 'dem', 'des', 'ein', 'eine', 'einen', 'einem', 'zum', 'zur', 'zu',
  'auf', 'am', 'an', 'im', 'in', 'nach', 'von', 'vom', 'suche', 'suchen', 'such', 'finde', 'finden', 'sehen', 'sehe', 'hin',
  'berg', 'gipfel', 'huegel', 'turm', 'burg', 'richtung', 'und', 'oder', 'irgendwie', 'so', 'genannt', 'heisst', 'namens',
]);

export function cleanQuery(query: string): string[] {
  const words = normalizeName(query).split(' ').filter(Boolean);
  const kept = words.filter((word) => !FILLER.has(word));
  return kept.length ? kept : words;
}

/** Name suggestion from a query: the words without the filler around them, first letter upper case. */
export function nameFromQuery(query: string): string {
  const words = query.trim().split(/\s+/).filter(Boolean);
  const kept = words.filter((word) => !FILLER.has(normalizeName(word)));
  const name = (kept.length ? kept : words).join(' ').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N})]+$/gu, '');
  return name.charAt(0).toUpperCase() + name.slice(1);
}

const GROUPS: [string, string][] = [['aeijouy', '0'], ['bp', '1'], ['dt', '2'], ['fvw', '3'], ['gkq', '4'], ['l', '5'], ['mn', '6'], ['r', '7'], ['sz', '8']];
const CODE = new Map<string, string>(GROUPS.flatMap(([letters, code]) => [...letters].map((letter) => [letter, code] as [string, string])));

/**
 * Kölner Phonetik: a German sound code, so that "Pollen", "Bollen" and "Polen" agree. Dictation
 * often gets the spelling of local names wrong, but rarely the sound.
 */
export function colognePhonetic(text: string): string {
  const s = text.toLowerCase().replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 's').replace(/[^a-z]/g, '');
  let digits = '';
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    const prev = s[i - 1] ?? '';
    const next = s[i + 1] ?? '';
    let code: string;
    if (c === 'h') code = '';
    else if (c === 'p') code = next === 'h' ? '3' : '1';
    else if (c === 'd' || c === 't') code = 'csz'.includes(next) && next !== '' ? '8' : '2';
    else if (c === 'c') {
      if (i === 0) code = 'ahkloqrux'.includes(next) && next !== '' ? '4' : '8';
      else code = 'sz'.includes(prev) && prev !== '' ? '8' : 'ahkoqux'.includes(next) && next !== '' ? '4' : '8';
    } else if (c === 'x') code = 'ckq'.includes(prev) && prev !== '' ? '8' : '48';
    else code = CODE.get(c) ?? '';
    digits += code;
  }
  let collapsed = '';
  for (const digit of digits) if (digit !== collapsed[collapsed.length - 1]) collapsed += digit;
  return collapsed ? collapsed[0] + collapsed.slice(1).replace(/0/g, '') : '';
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previous = current;
  }
  return previous[b.length];
}

/** Generic endings of compound names: "Bollenberg" should sound like "Bollen-Berg". */
const GENERIC_ENDING = /(berg|berge|kopf|koepfe|hoehe|horn|spitze|stein|burg|turm|huegel|kuppe|kogel|eck|wand)$/;

/** How well a name matches the cleaned query words, 0 (not at all) to 100 (exactly). */
export function matchScore(name: string, query: string[]): number {
  const full = normalizeName(name);
  const q = query.join(' ');
  if (!q || !full) return 0;
  if (full === q) return 100;
  if (full.startsWith(q)) return 92;
  const words = full.split(' ');
  if (words.some((word) => word.startsWith(q))) return 86;
  if (full.includes(q)) return 78;
  // Sound: every query word sounds like (the start of) a word of the name, and is not spelled
  // completely differently (the code alone is too coarse: "Blom" and "Pollen" are both 156).
  const variants = words.flatMap((w) => {
    const stem = w.replace(GENERIC_ENDING, '');
    return stem.length >= 3 && stem !== w ? [w, stem] : [w];
  });
  const sounds = variants.map(colognePhonetic);
  const soundHits = query.map((word) => {
    const code = colognePhonetic(word);
    if (code.length < 2) return 0;
    let best = 0;
    variants.forEach((w, i) => {
      const match = sounds[i] === code ? 1 : sounds[i].startsWith(code) ? 0.85 : 0;
      const spelling = match ? wordSimilarity(word, w) : 0;
      if (spelling >= 0.4) best = Math.max(best, 15 * match + 15 * spelling);
    });
    return best;
  });
  const sound = soundHits.every((hit) => hit > 0) ? 55 + soundHits.reduce((sum, hit) => sum + hit, 0) / query.length : 0;
  // Spelling: small edit distance to the whole name or to its best matching word.
  const spelled = Math.max(
    similarity(q, full),
    ...query.map((word) => Math.max(...words.map((w) => Math.max(similarity(word, w), similarity(word, w.slice(0, word.length + 1))))) * 0.95),
  );
  return Math.round(Math.max(sound, spelled >= 0.7 ? 40 + 50 * (spelled - 0.7) : 0));
}

/** Similarity of a query word to a word of a name, or to its beginning (compounds: "Böllenberg"). */
function wordSimilarity(word: string, nameWord: string): number {
  return Math.max(similarity(word, nameWord), similarity(word, nameWord.slice(0, word.length + 1)), similarity(word, nameWord.slice(0, word.length)));
}

function similarity(a: string, b: string): number {
  if (!a || !b) return 0;
  return 1 - levenshtein(a, b) / Math.max(a.length, b.length);
}

export interface SearchHit {
  poi: Peak;
  score: number;
  distance: number;
}

/** Search radius: the same as the largest label distance. */
export const SEARCH_RADIUS = 100_000;

/**
 * Ranks the points within SEARCH_RADIUS by how well their name matches. Similar matches: the nearer,
 * better known and more prominent first (1 point of match ≈ 40 km ≈ ten times as many Wikipedia
 * language versions).
 */
export function searchPois(pool: Peak[], query: string, observer: Coordinates, limit = 20): SearchHit[] {
  const words = cleanQuery(query);
  if (!words.length || words.join('').length < 2) return [];
  const hits: SearchHit[] = [];
  for (const poi of pool) {
    const score = matchScore(poi.name, words);
    if (score < 50) continue;
    const distance = haversineDistance(observer, poi);
    if (distance <= SEARCH_RADIUS) hits.push({ poi, score, distance });
  }
  const rank = (hit: SearchHit) => hit.score * 10 + Math.log1p(hit.poi.links ?? 0) * 12 + Math.min(hit.poi.relief ?? 0, 600) / 40 - hit.distance / 4_000;
  return hits.sort((a, b) => rank(b) - rank(a)).slice(0, limit);
}
