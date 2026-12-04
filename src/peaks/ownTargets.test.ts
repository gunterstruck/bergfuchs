import { describe, expect, it } from 'vitest';
import { cleanName, OWN_TARGETS_KEY, OwnTargetStore, ownTargetToPeak } from './ownTargets';

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value), data };
}

const pollen = { name: '  Pollen ', lat: 51.359461234, lon: 7.096654321, ele: 243.4, relief: 155.2 };

describe('OwnTargetStore', () => {
  it('adds, renames and removes targets and keeps them across sessions', () => {
    const storage = memory();
    const store = new OwnTargetStore(storage);
    const { target, stored } = store.add(pollen, new Date('2026-12-04T12:00:00Z'));
    expect(stored).toBe(true);
    expect(target).toMatchObject({ name: 'Pollen', lat: 51.359461, lon: 7.096654, ele: 243, relief: 155, created: '2026-12-04T12:00:00.000Z' });
    expect(target.id).toMatch(/^own:/);

    const again = new OwnTargetStore(storage);
    expect(again.list()).toEqual([target]);
    expect(again.rename(target.id, 'Auf dem Pollen')?.name).toBe('Auf dem Pollen');
    expect(new OwnTargetStore(storage).get(target.id)?.name).toBe('Auf dem Pollen');
    expect(again.remove(target.id)).toBe(true);
    expect(new OwnTargetStore(storage).list()).toEqual([]);
  });

  it('refuses an empty name', () => {
    expect(() => new OwnTargetStore(memory()).add({ ...pollen, name: '   ' })).toThrow();
  });

  it('ignores broken or foreign entries in the storage', () => {
    const storage = memory({ [OWN_TARGETS_KEY]: JSON.stringify([
      { id: 'own:1', name: 'Gut', lat: 51, lon: 7, ele: 200, relief: 50, created: '2026-12-04' },
      { id: 'wd:Q1', name: 'Fremd', lat: 51, lon: 7, ele: 200, relief: 50, created: '2026-12-04' },
      { id: 'own:2', name: 'Kaputt', lat: 'x', lon: 7, ele: 200, relief: 50, created: '2026-12-04' },
      null,
    ]) });
    expect(new OwnTargetStore(storage).list().map((t) => t.name)).toEqual(['Gut']);
    expect(new OwnTargetStore(memory({ [OWN_TARGETS_KEY]: '{kaputt' })).list()).toEqual([]);
  });

  it('works without storage for the session', () => {
    const store = new OwnTargetStore(null);
    expect(store.add(pollen).stored).toBe(false);
    expect(store.list()).toHaveLength(1);
  });
});

describe('own targets as label points', () => {
  it('is a hill or, with a large relief, a summit', () => {
    const base = { id: 'own:1', name: 'X', lat: 51, lon: 7, ele: 500, created: '' };
    expect(ownTargetToPeak({ ...base, relief: 155 })).toMatchObject({ kind: 'hill', source: 'own', eleSource: 'dem' });
    expect(ownTargetToPeak({ ...base, relief: 400 }).kind).toBe('peak');
  });

  it('cleans names', () => {
    expect(cleanName(' Auf\tdem\n Pollen ')).toBe('Auf dem Pollen');
    expect(cleanName('x'.repeat(80))).toHaveLength(60);
  });
});
