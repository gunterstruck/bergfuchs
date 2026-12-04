import { describe, expect, it } from 'vitest';
import type { Peak } from '../types';
import { cleanQuery, colognePhonetic, levenshtein, matchScore, normalizeName, searchPois, nameFromQuery } from './fuzzy';

describe('Suche: Normalisierung und Klang', () => {
  it('schreibt Umlaute aus und entfernt Satzzeichen', () => {
    expect(normalizeName('Großer Ölberg (Siebengebirge)')).toBe('grosser oelberg siebengebirge');
  });

  it('entfernt Füllwörter eines diktierten Satzes', () => {
    expect(cleanQuery('Ich möchte gerne den Pollen sehen')).toEqual(['pollen']);
    expect(cleanQuery('Zeig mir bitte die Hohe Acht')).toEqual(['hohe', 'acht']);
    expect(cleanQuery('Berg')).toEqual(['berg']); // nur Füllwort: bleibt stehen
  });

  it('Kölner Phonetik nach Lehrbuch', () => {
    expect(colognePhonetic('Müller-Lüdenscheidt')).toBe('65752682'); // roh 60550750206880022
    expect(colognePhonetic('Wikipedia')).toBe('3412');
    expect(colognePhonetic('Pollen')).toBe(colognePhonetic('Bollen'));
    expect(colognePhonetic('Breschnew')).toBe('17863');
  });

  it('Levenshtein', () => {
    expect(levenshtein('kitten', 'sitting')).toBe(3);
    expect(levenshtein('', 'abc')).toBe(3);
  });
});

describe('Suche: Treffer und Rangfolge', () => {
  it('bewertet exakt > Anfang > Klang > Tippfehler', () => {
    const q = cleanQuery('zugspitze');
    expect(matchScore('Zugspitze', q)).toBe(100);
    expect(matchScore('Zugspitzeck', q)).toBeGreaterThan(85);
    expect(matchScore('Zugspitze', cleanQuery('zugspitse'))).toBeGreaterThanOrEqual(60); // Diktat/Tippfehler
    expect(matchScore('Bollenberg', cleanQuery('Pollen'))).toBeGreaterThanOrEqual(60); // klingt gleich
    expect(matchScore('Kahler Asten', cleanQuery('Pollen'))).toBe(0);
  });

  it('verlangt neben dem Klang eine ähnliche Schreibweise', () => {
    const q = cleanQuery('den Pollen');
    // Gleicher Klangcode 156, aber ganz anders geschrieben: kein Treffer.
    expect(matchScore('Blom-Berg', q)).toBe(0);
    expect(matchScore('Burg Blankenstein', q)).toBe(0);
    // Ähnlich geschrieben: Treffer, der nähere Name zuerst.
    expect(matchScore('Bollenberg', q)).toBe(matchScore('Bollen-Berg', q)); // Zusammensetzung zählt wie getrennt
    expect(matchScore('Bollenberg', q)).toBeGreaterThan(matchScore('Böllenberg', q));
    expect(matchScore('Böllenberg', q)).toBeGreaterThanOrEqual(70);
    expect(matchScore('Hoher Ziegspitz', cleanQuery('Zugspitze'))).toBeLessThan(matchScore('Zugspitzeck', cleanQuery('Zugspitze')));
  });

  it('findet den diktierten Namen in der Umgebung, bekannte und nahe Ziele zuerst', () => {
    const at = { lat: 51.42, lon: 7.04 };
    const pool: Peak[] = [
      { id: 1, name: 'Bollenberg', lat: 51.9, lon: 7.9, ele: 405, kind: 'hill', relief: 147 },
      { id: 2, name: 'Pollen', lat: 51.45, lon: 7.1, ele: 210, kind: 'hill', relief: 60 },
      { id: 3, name: 'Isenberg', lat: 51.39, lon: 7.15, ele: 186, kind: 'hill', relief: 125, links: 2 },
    ];
    const hits = searchPois(pool, 'Ich möchte den Pollen sehen', at);
    expect(hits.map((hit) => hit.poi.id)).toEqual([2, 1]);
    expect(hits[0].distance).toBeGreaterThan(3_000);
    expect(searchPois(pool, 'isen', at)[0].poi.id).toBe(3);
    expect(searchPois(pool, 'x', at)).toEqual([]);
    // Außerhalb von 100 km wird nicht gesucht.
    expect(searchPois([{ id: 4, name: 'Pollen', lat: 52.5, lon: 7.04, ele: 100, kind: 'hill' }], 'Pollen', at)).toEqual([]);
  });
});

describe('nameFromQuery', () => {
  it('keeps the name and drops the words around it', () => {
    expect(nameFromQuery('Ich möchte gerne den Pollen sehen')).toBe('Pollen');
    expect(nameFromQuery('pollen')).toBe('Pollen');
    expect(nameFromQuery('  Kahler Asten ')).toBe('Kahler Asten');
    expect(nameFromQuery('')).toBe('');
    expect(nameFromQuery('der Berg')).toBe('Der Berg');
  });
});
