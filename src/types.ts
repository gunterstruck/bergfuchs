export interface Coordinates {
  lat: number;
  lon: number;
  altitude?: number | null;
}

export interface Peak extends Coordinates {
  id: number;
  name: string;
  ele: number;
  prominence?: number;
}

export interface PeakProjection extends Peak {
  distanceMeters: number;
  bearing: number;
  angleDifference: number;
  xPercent: number;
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

export interface OrientationReading {
  heading: number | null;
  pitch: number | null;
  roll: number | null;
  accuracy: number | null;
  source: 'ios-compass' | 'absolute-orientation' | 'relative-orientation' | 'unavailable';
}
