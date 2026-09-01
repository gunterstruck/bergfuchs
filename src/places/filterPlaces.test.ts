import { describe, expect, it } from 'vitest';
import type { ReferencePlace } from '../types';
import { nearbyPlaces, visiblePlaces } from './filterPlaces';

const bergerhausen = { lat: 51.442, lon: 7.041 };
const places: ReferencePlace[] = [
  { id: 1, name: 'Essen', lat: 51.4582235, lon: 7.0158171, kind: 'city' },
  { id: 2, name: 'Bochum', lat: 51.4818111, lon: 7.2196635, kind: 'city' },
  { id: 3, name: 'München', lat: 48.1374, lon: 11.5755, kind: 'city' },
];

describe('Orientierungsorte', () => {
  it('findet lokale Städte und lässt entfernte Orte weg', () => {
    expect(nearbyPlaces(places, bergerhausen).map((place) => place.name)).toEqual(['Essen', 'Bochum']);
  });

  it('zeigt eine Stadt nur in ihrer Blickrichtung', () => {
    const northWest = visiblePlaces(places, bergerhausen, 315, 60);
    expect(northWest.map((place) => place.name)).toContain('Essen');
    expect(visiblePlaces(places, bergerhausen, 180, 60).map((place) => place.name)).not.toContain('Essen');
  });
});
