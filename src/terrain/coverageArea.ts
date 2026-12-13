/**
 * The area BergFuchs has terrain, labels and landscape for (public/data/terrain/de, scripts/data/germany.geojson
 * and scripts/data/alpen.geojson), worded for messages. The finest terrain reaches 20 km beyond its borders.
 */
export const AREA_NAMES = 'Deutschland, Österreich, die Schweiz, Liechtenstein, Slowenien und Norditalien';
/** The same, after "in" (dative). */
export const IN_AREA = 'in Deutschland, Österreich, der Schweiz, Liechtenstein, Slowenien und Norditalien';
/** The whole sentence part: the countries plus the border strip. */
export const AREA_WITH_BORDER = `${AREA_NAMES} samt 20 km Grenzgebiet`;
