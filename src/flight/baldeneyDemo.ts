import type { WeatherHour } from './atmosphere';

export const BALDENEY_DEMO_ID = 'demo:baldeneysee';

const directory = '/data/demo/baldeneysee';
const arrival = Date.parse('2026-07-12T21:15:00+02:00');

// Open-Meteo archive, 12 July 2026 for 51.4° N, 7.1° E (regional model, CC BY 4.0).
// Bundled so that a demo plays with the same weather even without a connection to the archive.
const weather: readonly WeatherHour[] = [
  { time: Date.UTC(2026, 6, 12, 16), temperature: 30.1, code: 2, cloudCover: 79, windSpeed: 9.4, precipitation: 0 },
  { time: Date.UTC(2026, 6, 12, 17), temperature: 29.6, code: 2, cloudCover: 64, windSpeed: 7.9, precipitation: 0 },
  { time: Date.UTC(2026, 6, 12, 18), temperature: 29.4, code: 2, cloudCover: 62, windSpeed: 9.5, precipitation: 0 },
  { time: Date.UTC(2026, 6, 12, 19), temperature: 28.5, code: 1, cloudCover: 30, windSpeed: 11.2, precipitation: 0 },
];

export const BALDENEY_DEMO = {
  route: `${directory}/abendrunde.gpx`,
  previewTimeline: { start: Date.parse('2026-07-12T18:45:00+02:00'), end: arrival },
  weather,
  sunset: {
    time: arrival,
    position: { lat: 51.3943, lon: 7.0551 },
  },
  photos: [
    { url: `${directory}/schloss-baldeney.jpg`, title: 'Schloss Baldeney', position: { lat: 51.40755, lon: 7.02401 }, closing: false },
    { url: `${directory}/kampmannbruecke.jpg`, title: 'Kampmannbrücke', position: { lat: 51.39724, lon: 7.07931 }, closing: false },
    { url: `${directory}/zeche-poertingsiepen.jpg`, title: 'Zeche Pörtingsiepen', position: { lat: 51.39399, lon: 7.04336 }, closing: true },
  ],
  credit: 'Demofotos: <a href="/lizenz.html#baldeneysee" target="_blank" rel="noreferrer">Sir Gawain, Sleske und Wiki05</a>',
  creditText: 'Fotos (verkleinert): Sir Gawain (CC BY-SA 2.0 DE), Sleske (CC BY-SA 4.0), Wiki05 (gemeinfrei) · bergfuchs.vercel.app/lizenz.html#baldeneysee',
};
