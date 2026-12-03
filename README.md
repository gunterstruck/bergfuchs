# 🦊 BergFuchs

**Welcher Berg ist das?** BergFuchs ist ein installierbarer Local-first-PWA-Prototyp. Er legt eine sehr transparente Gratlinie aus dem Höhenmodell über das Kamerabild. Sichtbare Gipfel, Hügel, Türme und Burgen bekommen ihr Namensschild genau an ihrer Spitze. Die Ausrichtung lässt sich von Hand korrigieren. Bei klarer Sicht rastet die Linie automatisch an der echten Silhouette ein.

> Prototyp 0.2: ein Werkzeug zum Erkunden, kein Navigations- oder Sicherheitswerkzeug.

## Regionen

| Region | Höhendaten | Beschriftete Ziele |
|---|---|---|
| Garmisch-Partenkirchen (±55 km) | Bayern DGM1, Österreich DGM 10 m, Copernicus GLO-30 (über Mapterhorn) | ~1 100 Gipfel, Hügel, Burgen (OSM + Wikidata) |
| Essen-Süd · Hattingen · Velbert (±40 km) | NRW DGM1, Copernicus GLO-30 (über Mapterhorn) | ~100 Hügel, Burgen, Aussichtstürme, Sender, Hochhäuser (Wikidata) |

Außerhalb dieser Regionen erscheint ein Hinweis. Neue Regionen entstehen mit zwei Skripten (siehe unten).

## So funktioniert es

1. **Horizont aus dem Gelände:** Ein Web Worker lädt das Regionspaket vom eigenen Server und berechnet für den Standort per Ray-Casting den 360°-Horizont in 0,1°-Schritten. Erdkrümmung und Refraktion (k = 0,13) sind eingerechnet, ebenso innere Grate vor der Skyline. Ein eigener Strahl pro Ziel prüft, ob es wirklich sichtbar ist.
2. **Kamera-Pose:** Die volle Rotationsmatrix der Device Orientation (iOS: `webkitCompassHeading`, Android: nur absolute Werte), plus Missweisung der Region.
3. **Projektion:** Lochkamera mit Heading/Pitch/Roll. Das Sichtfeld bezieht sich auf die lange Seite des Videobilds, deshalb gilt ein Wert für Hoch- und Querformat.
4. **Manuell ausrichten:** Ziehen verschiebt die Linie. Zwei Finger ändern das Sichtfeld (Pinch) und den Rollwinkel (Drehen). Ein Anker entsteht so: Label antippen, danach die echte Spitze im Bild antippen. Ein Anker korrigiert Richtung und Neigung, zwei korrigieren zusätzlich den Rollwinkel. Die Werte werden pro Bildschirmausrichtung auf dem Gerät gespeichert.
5. **Automatisch einrasten:** Bei ruhig gehaltenem Gerät analysiert ein zweiter Worker höchstens zweimal pro Sekunde ein auf 320 px verkleinertes Bild. Er erkennt die Bild-Skyline (Sobel-Kanten plus Himmel-Prior plus Dynamic Programming) und richtet die DEM-Linie daran aus (Kurs ±20°, Pitch, Roll). Eingerastet wird nur, wenn alle Gates halten: Abdeckung ≥ 40 %, eindeutiges Minimum, keine flache Kostenkurve, gute Residuen, und drei übereinstimmende Treffer in Folge. Danach ist die Linie durchgezogen. Vorher ist sie gestrichelt („ungefähr“).

Kamerabild, Standort und Sensordaten verlassen das Gerät nicht. Zur Laufzeit kontaktiert die App keine fremden Server: Höhen- und Gipfeldaten kommen vom eigenen Origin, also verrät auch kein Kachelabruf den Standort an Dritte.

## Lokal starten

```bash
pnpm install
pnpm dev
```

Für Kamera und Sensoren braucht ein echtes Smartphone HTTPS, am einfachsten über ein Vercel Preview Deployment.

**Schreibtisch-Demo:** „Am Schreibtisch testen“ zeichnet die Landschaft aus dem Höhenmodell, ohne Kamera und ohne Berechtigungen. Direktlinks: `/?demo=garmisch`, `wank`, `essen`, `hattingen`, `velbert`. Im Debug-Panel simuliert „Kompassfehler simulieren“ einen Fehler von +6°/+1°. Daran lässt sich Einrasten und manuelles Ausrichten prüfen.

## Messmodus (Phase 0)

`?debug=1` öffnet das Messpanel. Es zeigt GPS samt Genauigkeit, Region, DEM-Standorthöhe, Sensor-Heading, Quelle samt Kompassgenauigkeit, Pitch/Roll, Rohwerte α/β/γ, manuelle und automatische Korrektur, Einrast-Status, Horizontrechenzeit und FPS. Die erkannte Bild-Skyline lässt sich rot einblenden.

**Messanleitung:**

1. An einem bekannten Standort (z. B. Garmisch Ortsmitte, Wank, Kreuzeck, Eibsee; im Ruhrgebiet Isenberg, Neue Isenburg, Velbert) `?debug=1` öffnen.
2. Handy ruhig auf einen markanten Gipfel oder Turm richten.
3. „Messpunkt speichern“ drücken. Das JSON mit Pose, Rohwerten, Korrekturen und einem Kamerabild wird nur lokal geteilt oder heruntergeladen.
4. Danach per Anker ausrichten und erneut speichern. Die Differenz der Korrekturen ergibt Kompass- und Neigungsfehler; mehrere Standorte ergeben den FOV-Fehler.

## Tests und Build

```bash
pnpm test     # Vitest: Geometrie, Terrain (inkl. Golden Tests gegen die echten Pakete), Registrierung
pnpm build
```

Ausgewählte Tests: Golden Test Garmisch (Alpspitze von der Ortsmitte, Zugspitze und Alpspitze vom Wank, jeweils Azimut und Elevation ±0,2°). Synthetischer Skyline-Abgleich: Kurs ±8°, Pitch/Roll ±1°, 20 % verdeckt, mit Rauschen; Ergebnis Median 0,10°, Maximum 0,17°. Zusätzlich darf das Verfahren in schwierigem Gelände nie mehr als 1° daneben einrasten und meldet bei Nebel oder vollständiger Verdeckung keine Konfidenz.

## Datenpakete bauen

Höhen (einmalige Extraktion aus Mapterhorn, danach selbst gehostet):

```bash
python3 scripts/build_terrain_pack.py                       # Garmisch
python3 scripts/build_terrain_pack.py --name ruhr-sued --lat 51.385 --lon 7.10 --level 12:16 --level 10:45
```

Ziele (Wikidata, fehlende Höhen aus dem Höhenpaket):

```bash
python3 scripts/build_region_pois.py --region ruhr-sued --bbox 51.25,6.85,51.50,7.35
python3 scripts/build_region_pois.py --region garmisch --bbox 47.18,10.62,47.80,11.58 --merge-osm scripts/data/garmisch-osm.json
```

Danach die Region in `public/data/regions.json` eintragen. Die Skripte brauchen Python 3.10+, Pillow und NumPy.

## Datenquellen und Lizenzen

- Gipfel Garmisch: © OpenStreetMap-Mitwirkende, ODbL
- Weitere Ziele: Wikidata (CC0)
- Höhen: © Mapterhorn; Bayerische Vermessungsverwaltung – www.geodaten.bayern.de (DGM1, CC BY 4.0); geoland.at / data.gv.at (CC BY 4.0); Land NRW (DGM1, dl-de/zero-2.0); Copernicus WorldDEM-30 © DLR e.V. 2010–2014 und © Airbus Defence and Space GmbH 2014–2018, bereitgestellt unter COPERNICUS von der Europäischen Union und der ESA. Die für das Copernicus-Programm verantwortlichen Organisationen haften nicht für die Nutzung.

In der Kameraansicht steht die Attribution dauerhaft unten. Ein Tipp darauf zeigt die vollständigen Quellangaben aus dem jeweiligen Paket-Manifest. Details: [`public/data/README.md`](public/data/README.md).

## Grenzen

- **Ruhrgebiet:** Das NRW-DGM ist ein reines Geländemodell. Die sichtbare Skyline besteht dort oft aus Bäumen und Häusern, die bis zu einige Grad über der DEM-Linie liegen. Der Aligner gewichtet Bild-Skyline oberhalb des Geländes schwächer, rastet bei sehr gleichförmiger Skyline aber bewusst nicht ein. Im Flachland sind die Labels der Hauptnutzen.
- Die Missweisung ist eine Konstante pro Region (Garmisch +4,4°, Ruhr +2,9°); ein WMM-Modell steht noch aus.
- Die Genauigkeit von Kompass, Pitch/Roll und FOV auf echten Geräten ist noch nicht gemessen; dafür ist der Messmodus da.
- Wolken, Nebel und Gegenlicht verhindern das Einrasten. Die Linie bleibt dann gestrichelt.

## Dokumentation

- [`docs/PLAN-GRATLINIE.md`](docs/PLAN-GRATLINIE.md): Plan, PO-Entscheidungen, Status
- [`docs/TECHNISCHE-UNTERSUCHUNG.md`](docs/TECHNISCHE-UNTERSUCHUNG.md): Browser-, Lizenz- und Risikoanalyse von 0.1

## Lizenz

Code: MIT. Die aus OpenStreetMap abgeleiteten Gipfeldaten bleiben unter ODbL; die Höhendaten unter den oben genannten Lizenzen.
