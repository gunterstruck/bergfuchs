export interface Coordinates {
  lat: number;
  lon: number;
  altitude?: number | null;
}

export type PoiKind = 'peak' | 'hill' | 'tower' | 'building' | 'castle';

/** A labelled point: summit, hill, tower or castle. `ele` is the height of the labelled top. */
export interface Peak extends Coordinates {
  id: number | string;
  name: string;
  ele: number;
  prominence?: number;
  /** Peaks and hills: summit height minus the lowest terrain within 2 km (from the terrain pack). */
  relief?: number;
  /** Number of Wikipedia language versions (Wikidata sitelinks), a measure of how well known it is. */
  links?: number;
  kind?: PoiKind;
  /** local: added by hand (scripts/data/extra-pois.json), see `note`; own: added by the user in the app. */
  source?: 'osm' | 'wikidata' | 'local' | 'own';
  /** Own targets: ISO date of creation. */
  created?: string;
  /** Why and how a hand-added point was added. */
  note?: string;
  eleSource?: string;
  /** Title of the German Wikipedia article. */
  wiki?: string;
}

export interface PeakProjection extends Peak {
  distanceMeters: number;
  bearing: number;
  angleDifference: number;
  xPercent: number;
}

export type PlaceKind = 'city' | 'town' | 'village' | 'suburb' | 'hamlet';

/** A place name for the map (public/data/places/<name>/8/<x>/<y>.json, see scripts/build_places.py). */
export interface Place {
  id: string;
  name: string;
  lat: number;
  lon: number;
  kind: PlaceKind;
  /** Inhabitants, where Wikidata knows them. */
  pop?: number;
  /** Number of Wikipedia language versions. */
  links?: number;
}

export interface ReferencePlace extends Coordinates {
  id: number;
  name: string;
  kind: 'city';
}

export interface PlaceProjection extends ReferencePlace {
  distanceMeters: number;
  bearing: number;
  angleDifference: number;
  xPercent: number;
}

export type OrientationSource = 'ios-compass' | 'absolute-orientation' | 'relative-orientation' | 'unavailable';

/** Camera pose of the rear camera. Heading is geographic (declination applied). */
export interface OrientationReading {
  heading: number | null;
  pitch: number | null;
  roll: number | null;
  /** Direction for the map in viewing direction (see mapHeadingFromDeviceOrientation); null if unknown. */
  mapHeading?: number | null;
  accuracy: number | null;
  source: OrientationSource;
  /** Heading from the gyroscope, corrected slowly by the compass (smooth); false: compass only. */
  fused?: boolean;
  needsCalibration: boolean;
  raw?: {
    alpha: number | null;
    beta: number | null;
    gamma: number | null;
    absolute: boolean;
    absoluteEvent: boolean;
    compassHeading: number | null;
    compassAccuracy: number | null;
    screenAngle: number;
  };
  timestamp: number;
}
