# 🦊 BergFuchs

**Welcher Berg ist das?** BergFuchs ist ein kleiner, installierbarer Local-first-PWA-Prototyp. Er öffnet die rückwärtige Kamera, liest nach Zustimmung Standort und Geräteorientierung und positioniert passende Gipfelnamen horizontal über dem Kamerabild.

> Prototyp 0.1 beweist die Geometrie. Er ist noch kein verlässliches Navigations- oder Sicherheitswerkzeug.

## Was bereits funktioniert

- rückwärtige Kamera über `getUserMedia`
- laufende GPS-Position über `watchPosition`
- iOS-Compass-/absolute Device-Orientation-Pfade mit Feature Detection
- lokale OpenStreetMap-Testgipfel rund um Garmisch-Partenkirchen
- Haversine-Entfernung, Bearing, FOV-Filter und horizontale Projektion
- Debugmodus mit GPS, Genauigkeit, Heading, Pitch/Roll und Sensorquelle
- manuelle Kompasskorrektur und einstellbares Kamera-Sichtfeld
- Schreibtisch-Demo ohne Berechtigungen
- optionaler Orientierungstest mit klar gekennzeichneten Städten im Ruhrgebiet, wenn lokal keine Testgipfel vorliegen
- installierbare und offline gecachte PWA-App-Shell
- Vercel-Konfiguration mit Sensor-, Sicherheits- und Cache-Headern

Kamera, Standort und Sensordaten werden weder hochgeladen noch dauerhaft gespeichert. Es gibt kein Konto, Backend, Tracking und keine KI-API.

## Lokal starten

```bash
pnpm install
pnpm dev
```

Für Kamera und Sensoren braucht ein echtes Smartphone HTTPS. Ein Vercel Preview Deployment ist der einfachste Gerätetest. `localhost` funktioniert nur auf dem Entwicklungsgerät als sicherer Kontext.

## Tests und Build

```bash
pnpm test
pnpm build
```

## Vercel

Das Repository ist ohne weitere Einstellungen Vercel-fähig:

- Framework: Vite
- Build command: `pnpm build`
- Output: `dist`
- Node.js: 24

Nach Import des GitHub-Repositories in Vercel wird jede Änderung auf `main` automatisch produktiv gebaut. Preview Deployments eignen sich für Smartphone-Tests vor dem Merge.

## Testregion austauschen

Die kleine Berg-Testregion liegt unter `public/data/test-peaks.json`. Pro Gipfel werden `id`, `name`, `lat`, `lon`, `ele` und optional `prominence` erwartet. `public/data/test-places.json` enthält zehn Stadtmittelpunkte für den Orientierungstest im Ruhrgebiet. Die Laufzeit fragt keine öffentliche Overpass-API ab.

Gipfeldaten: [© OpenStreetMap-Mitwirkende, ODbL](https://www.openstreetmap.org/copyright).

## Dokumentation

Die aktuelle Browser-, Lizenz-, Terrain- und Risikoanalyse steht in [`docs/TECHNISCHE-UNTERSUCHUNG.md`](docs/TECHNISCHE-UNTERSUCHUNG.md).

## Bewusste Grenzen von 0.1

- keine Terrain-Tiles und keine Sichtlinienprüfung
- keine vertikale Gipfelprojektion
- keine Skyline-Erkennung und keine KI
- angenommener, manuell verstellbarer Kamera-FOV
- Gerätekompass kann deutlich abweichen

Erst der Smartphone-Test entscheidet, ob Version 0.2 mit regional erzeugten OSM-Daten folgt.

## Lizenz

Code: MIT. Die mitgelieferten, aus OpenStreetMap abgeleiteten Gipfeldaten bleiben unter ODbL.
