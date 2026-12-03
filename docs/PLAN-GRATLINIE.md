# Plan: Gratlinie und Gipfellabels über dem Kamerabild

Stand: 3. Dezember 2026 · Rolle: Product Owner · Grundlage: Machbarkeitsstudie „Gipfelnamen und transparente Gratlinie“

## Produktziel

Über dem Kamerabild liegt eine sehr transparente Linie, die der echten Bergsilhouette folgt. Gipfelnamen sitzen genau am Gipfelpunkt und erscheinen nur, wenn der Gipfel vom Standort aus wirklich sichtbar ist. Die Linie kommt aus dem Höhenmodell, nicht aus dem Kamerabild. Das Kamerabild dient nur dazu, Kompass, Neigung und Rollwinkel zu korrigieren.

## PO-Entscheidungen

| Frage | Entscheidung | Begründung |
|---|---|---|
| Höhendaten | Mapterhorn-Terrarium-Kacheln (Copernicus GLO-30, Bayern DGM1, Österreich DGM 10 m), **einmalig** per Skript extrahiert und selbst gehostet | Beste frei verfügbare Mischung für Garmisch. Zur Laufzeit gibt es keinen Kontakt zu Drittanbietern, also verrät kein Kachelabruf den Standort an fremde Server. |
| Paketformat | Eigene `.dem`-Kacheln: 256 × 256 Int16-Meter, zeilenweise Delta-kodiert, gzip-komprimiert; Web-Mercator z/x/y; drei Detailstufen | Kein PNG/WebP-Decoder nötig. `DecompressionStream` gibt es in Browser und Node, deshalb läuft derselbe Code in der App und in den Tests. |
| Regionszuschnitt | z12 (≈ 26 m) ±20 km, z10 (≈ 100 m) ±55 km, z8 (≈ 400 m) ±150 km um Garmisch | Fein, wo der Nahbereich zählt, grob, wo die Ferne nur noch den Horizont prägt. Die Paketgröße bleibt in einem Rahmen, den Git und Vercel tragen. |
| Horizont | Einmal pro Standort 360° in 0,1°-Schritten im Web Worker berechnen, Krümmung und Refraktion (k = 0,13) eingerechnet | Schwenken kostet danach nichts mehr. Neu gerechnet wird erst nach mehr als 75 m Standortwechsel. |
| Sichtbarkeit | Pro Gipfel ein eigener Strahl im Worker | Exakt und billig (wenige Dutzend Gipfel) |
| Projektion | Lochkamera mit Heading/Pitch/Roll aus der vollen Rotationsmatrix der Device Orientation; FOV bezieht sich auf die **lange Seite** des Videobilds | Im Hochformat wäre ein „horizontales FOV“ von 60° falsch (real ≈ 40°). Mit der langen Seite gilt ein Wert für beide Haltungen. |
| Kompass | iOS `webkitCompassHeading`, Android nur absolute Werte, Missweisung +4,4° (Region, TODO WMM) | Laut Studie: Relative Android-Werte sind unbrauchbar. |
| Ausrichtung MVP | Ziehen (Heading/Pitch), Pinch (FOV), Gipfel-Anker (1 Anker → Heading + Pitch, 2 Anker → zusätzlich Roll), gespeichert pro Bildschirmausrichtung | Wie bei PeakFinder. Liefert ohne Computer Vision sofort eine passende Linie. |
| Einrasten (M2) | Klassisch: Sobel + Himmel-Prior + Dynamic Programming auf 320 px, robuste Registrierung, drei Gates | Kein OpenCV.js, kein ML-Laufzeitrisiko auf iOS |
| ML (M3) | Nur Schnittstelle `SkySegmenter` | Laut Studie ist ONNX auf iOS noch instabil. |
| Lieferung | Ein Branch, ein Draft-PR, je Meilenstein eigene Commits | In dieser Sitzung darf nur ein Branch gepusht werden. Die Meilensteine sind trotzdem getrennt reviewbar. |

## Meilensteine und Umfang

### M1 – Terrain und Horizont (ohne Computer Vision)

1. `scripts/build_terrain_pack.py` plus `public/data/terrain/`: Regionspaket Garmisch mit Manifest und Attribution
2. `src/terrain/`: `tileSource` (`.dem` und optional Terrarium), `demSampler` (bilinear, mehrere Auflösungen), `horizonProfile` (Ray-Casting, Skyline, innere Grate), `visibility`, `horizon.worker`
3. `src/render/`: `projection` (Lochkamera, inklusive Umkehrung), `ridgeOverlay` (Canvas, weiß, Alpha 0,25, 1,5 px, dunkler Halo, durchgezogen/gestrichelt), Labelplatzierung
4. `src/sensors/orientation.ts`: Rotationsmatrix → Kamera-Pose, Quellenregeln, Missweisung, Qualitäts- und Kalibrierflag
5. `src/ui/manualAlign.ts`: Gesten, Anker, Persistenz
6. Attribution im Kamerabild, `?debug=1` mit Messpunkt-Export (JSON plus Frame, nur lokal über Teilen/Download)

### M2 – Automatisches Einrasten

1. `src/vision/skyline.ts` plus Worker: Bild-Skyline y(x) mit Konfidenz pro Spalte
2. `src/registration/aligner.ts`: Heading-Grobsuche ±20°, Pitch per Median, Nelder-Mead-Verfeinerung (Heading, Pitch, Roll, optional FOV), einseitiges Huber für Vordergrund, Gates (Abdeckung ≥ 40 %, Eindeutigkeit, 3× stabil)
3. `src/registration/offsetFilter.ts`: Glättung der Offsets; der Gyro trägt die Bewegung
4. Nur bei ruhigem Gerät und höchstens 2 Hz

### M3 – vorbereitet

`src/vision/skySegmenter.ts`: Schnittstelle, die später ein WASM/ONNX-Modell als Himmel-Prior einsetzen kann

## Tests (Vitest)

- Terrarium-Dekodierung, `.dem`-Roundtrip, Krümmung/Refraktion mit bekannten Werten, Projektions-Roundtrip, Anker-Löser
- Synthetisches DEM: Gipfel hinter einer Wand unsichtbar
- Golden Test mit echtem Paket: Zugspitze und Alpspitze von der Ortsmitte Garmisch, Azimut und Elevation ±0,2°
- Synthetische Registrierung: gerendertes Bild, Heading ±8°, Pitch/Roll ±1° gestört, 20 % verdeckt plus Rauschen → Median-Fehler ≤ 0,3°; komplett verdeckt → keine Konfidenz
- Performance: Horizont für 65° FOV in 0,1°-Schritten unter 1 s (Node)

## Abnahme (auf echten Geräten, nicht in CI prüfbar)

Siehe Akzeptanzkriterien der Studie: ≥ 30 fps, ≤ 10 px nach manueller Ausrichtung an drei Standorten in Garmisch, mit M2 Einrasten in ≥ 80 % der ruhigen Halteversuche, kein falsches Einrasten bei Wolken oder Vordergrund. Vorher: Phase-0-Messkampagne mit `?debug=1`.

## Risiken, die der Plan bewusst offenlässt

- Die Missweisung ist eine regionale Konstante; ein WMM-Modell folgt erst mit weiteren Regionen.
- Österreich ist im Paket mit DGM 10 m (Gelände ohne Wald) abgedeckt. Bewaldete Nahrücken erscheinen bis zu ~0,7° zu niedrig. Das einseitige Huber im Aligner fängt das ab, die manuelle Linie nicht.
- Paketgröße: mehrere MB. Die Kacheln werden zur Laufzeit gecacht (CacheFirst), nicht beim Installieren vorgeladen.
