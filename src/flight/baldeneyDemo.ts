import type { FlightTour } from './flightTour';

export const BALDENEY_DEMO_ID = 'demo:baldeneysee';

/** An illustrative camera track at the lake, rather than a routed hiking recommendation. */
export const BALDENEY_DEMO: FlightTour = {
  name: 'Baldeneysee · Luftbildflug',
  points: [
    { lat: 51.40818, lon: 7.026 },
    { lat: 51.40813, lon: 7.0275 },
    { lat: 51.40813, lon: 7.029 },
    { lat: 51.40815, lon: 7.031 },
    { lat: 51.40803, lon: 7.0325 },
    { lat: 51.40787, lon: 7.034 },
    { lat: 51.40769, lon: 7.036 },
    { lat: 51.40744, lon: 7.038 },
    { lat: 51.40720, lon: 7.040 },
    { lat: 51.40702, lon: 7.041 },
  ],
};
