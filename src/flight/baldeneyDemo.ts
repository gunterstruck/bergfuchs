export const BALDENEY_DEMO_ID = 'demo:baldeneysee';

const directory = '/data/demo/baldeneysee';
export const BALDENEY_DEMO = {
  route: `${directory}/abendrunde.gpx`,
  sunset: {
    time: Date.parse('2026-07-12T21:15:00+02:00'),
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
