# BergFuchs-Daten

Alle Dateien werden vom eigenen Origin ausgeliefert. Zur Laufzeit ruft die App keine Drittanbieter-API ab.

## `regions.json`

Liste der Regionen mit Mittelpunkt, Radius, Pfad zum Höhenpaket, Pfad zu den Zielen und regionaler Missweisung.

## `terrain/<region>/`

Höhenpaket im Format `bergfuchs-dem-v1`. Es ist einmalig aus den Terrarium-Kacheln von [Mapterhorn](https://mapterhorn.com) extrahiert (`scripts/build_terrain_pack.py`).

- Kacheln `{z}/{x}/{y}.dem`: 256 × 256 Int16-Höhen in Metern, zeilenweise Delta-kodiert, gzip-komprimiert, Web-Mercator
- `manifest.json`: Detailstufen, Abdeckung, Extraktionsdatum, Attribution
- Garmisch: z12 (≈ 26 m) ±20 km, z10 (≈ 100 m) ±55 km, z8 (≈ 400 m) ±150 km, 6,5 MB
- Ruhr-Süd: z12 ±16 km, z10 ±45 km, 2,7 MB

Quellen und Lizenzen (laut Mapterhorn-Attribution):

- Bayerische Vermessungsverwaltung – www.geodaten.bayern.de, DGM1, CC BY 4.0
- geoland.at / data.gv.at, DGM Österreich 10 m, CC BY 4.0
- Land NRW, DGM1, Datenlizenz Deutschland – Zero – Version 2.0
- Copernicus WorldDEM-30 © DLR e.V. 2010–2014 und © Airbus Defence and Space GmbH 2014–2018, bereitgestellt unter COPERNICUS von der Europäischen Union und der ESA; alle Rechte vorbehalten. Die für das Copernicus-Programm verantwortlichen Organisationen haften nicht für die Nutzung.
- Zusammenstellung: © Mapterhorn

## `regions/<region>-pois.json`

Beschriftete Ziele mit `id`, `name`, `lat`, `lon`, `ele` (Höhe der Spitze), `kind` (`peak`, `hill`, `tower`, `building`, `castle`), `source` und `eleSource`. Erzeugt mit `scripts/build_region_pois.py`:

- Wikidata (CC0), einmalig über den SPARQL-Endpunkt abgefragt, Stand 3. Dezember 2026
- Garmisch zusätzlich: die OpenStreetMap-Testgipfel aus `scripts/data/garmisch-osm.json` (© OpenStreetMap-Mitwirkende, ODbL 1.0, extrahiert am 1. September 2026). Die zusammengeführte Datei `garmisch-pois.json` steht deshalb unter ODbL.
- Fehlende Höhen stammen aus dem Höhenpaket (`eleSource: "dem"`). Bei Türmen und Hochhäusern ist die Bauwerkshöhe aus Wikidata addiert (`"dem+height"`).

## `test-places.json`

Zehn OSM-Stadtmittelpunkte im Ruhrgebiet als Orientierungsziele (© OpenStreetMap-Mitwirkende, ODbL). Sie lassen sich im Debug-Panel einblenden.

Die MIT-Lizenz des Repositorys gilt für den Quellcode, nicht für diese Daten.
