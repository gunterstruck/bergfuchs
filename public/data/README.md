# BergFuchs-Daten

Alle Dateien liefert der eigene Origin aus. Die App ruft zur Laufzeit keine Drittanbieter-API ab, deshalb verrät kein Kachelabruf den Standort an fremde Server. Warum die Daten im Repository liegen und nicht in einem Objektspeicher, begründet [`docs/PLAN-DEUTSCHLAND.md`](../../docs/PLAN-DEUTSCHLAND.md).

## `regions.json`

Liste der Datenpakete mit `id`, `name`, `terrain` (Basis-URL des Höhenpakets) und `pois` (Basis-URL der Ziele). Derzeit gibt es nur ein Paket, `de`. Ob ein Standort abgedeckt ist, entscheidet das Höhenmanifest. Die Basis-URLs dürfen auch auf einen anderen Server zeigen, falls die Daten einmal umziehen.

## `terrain/de/`

Höhenpaket im Format `bergfuchs-dem-v2`. Es ist einmalig aus den Terrarium-Kacheln von [Mapterhorn](https://mapterhorn.com) extrahiert (`scripts/build_terrain_pack.py`).

- Kacheln `{z}/{x}/{y}.dem` in Web-Mercator, je 256 × 256 Höhen in ganzen Metern
- Kodierung `gzip-varint-zigzag-planar`:
  - Jede Höhe wird aus ihren Nachbarn vorhergesagt: links + oben − oben-links. In der ersten Zeile gilt nur links, in der ersten Spalte nur oben.
  - Gespeichert wird der Rest als Zickzack-Varint (LEB128), anschließend gzip-komprimiert.
  - Das ist etwa 30 % kleiner als das frühere Format v1 (Int16 mit Zeilen-Delta), und der Decoder bleibt bei rund 20 Zeilen.
- `manifest.json`:
  - pro Detailstufe: Zoom, Puffer um die Landesgrenze, Bounding Box und die vorhandenen Kacheln als Zeilen-Runs (`rows`: y → Liste von [x_von, x_bis])
  - außerdem Extraktionsdatum, Kachelzahl und Größe
  - die Quellen (`sources`) und die vollständige `attribution`
- Zuschnitt um die Landesgrenze (Natural Earth, gemeinfrei; vereinfacht in `scripts/data/germany.geojson`):

  | Stufe | Pixel | Puffer | Kacheln | Größe |
  |---|---|---|---|---|
  | z12 | ≈ 26 m | 20 km | 11 950 | 185 MB |
  | z10 | ≈ 100 m | 100 km | 1 240 | 33 MB |
  | z8 | ≈ 400 m | 180 km | 126 | 4,6 MB |

Die App lädt jede Stufe nur bis zu der Entfernung, ab der der Sampler sie tatsächlich nutzt. Das sind etwa 200–230 Kacheln und 6–8 MB pro neuem Standort. Der Service Worker cacht sie (CacheFirst, höchstens 2 500 Kacheln, 180 Tage).

### Quellen

Die Attribution ergibt sich beim Bau aus der Abdeckungskarte von Mapterhorn. Sie listet genau die Quellen, die in den Kacheln dieses Pakets vorkommen, insgesamt 45:

- die Vermessungsverwaltungen aller 16 Bundesländer
- Österreich (BEV und Länder), Schweiz (swissALTI3D), Frankreich (RGE ALTI, LiDAR HD), Benelux, Dänemark, Tschechien, Polen, Schweden, Slowenien und Italien
- Copernicus GLO-30 für alles Übrige

Der genaue Wortlaut steht in `terrain/de/manifest.json` → `attribution`. Die App zeigt die Einträge an, die zu den geladenen Kacheln gehören. Für Copernicus gilt: © DLR e.V. 2010–2014 und © Airbus Defence and Space GmbH 2014–2018, bereitgestellt unter COPERNICUS von der Europäischen Union und der ESA; alle Rechte vorbehalten. Die für das Copernicus-Programm verantwortlichen Organisationen haften nicht für die Nutzung. Zusammenstellung: © Mapterhorn.

## `pois/de/`

Beschriftete Ziele, gekachelt auf Zoom 8 (etwa 1,4° × 0,9°). Erzeugt mit `scripts/build_pois.py`.

- `index.json`: Name, `tileZoom`, Erzeugungsdatum, Anzahl gesamt und je Art, `attribution`, Liste der Kacheln `[x, y, Anzahl]`
- `8/{x}/{y}.json`: Liste von Zielen mit diesen Feldern:
  - `id`, `name`, `lat`, `lon`
  - `ele`: Höhe der Spitze
  - `kind`: `peak`, `hill`, `tower`, `building` oder `castle`
  - `source` (`wikidata`, `osm` oder `local` für von Hand ergänzt) und `eleSource`
  - optional `relief`: Höhe über dem tiefsten Punkt im Umkreis von 2 km, aus dem Höhenpaket
  - optional `links`: Zahl der Wikipedia-Sprachversionen, ein Maß für die Bekanntheit
  - optional `wiki`: Titel des deutschen Wikipedia-Artikels; das Info-Blatt verlinkt ihn
  - optional `note`: Begründung bei von Hand ergänzten Zielen

Herkunft und Aufbereitung:

1. Wikidata (CC0): pro 1°-Zelle eine SPARQL-Abfrage, Stand 3. Dezember 2026. Eine zweite Abfrage pro Zelle holt die Titel der deutschen Wikipedia-Artikel (4. Dezember 2026). Abgerissene Bauwerke (P576) fallen heraus. Gipfel und Hügel reichen bis 80 bzw. 20 km über die Grenze, Türme und Burgen bis 25 bzw. 12 km.
2. Gipfel werden auf den höchsten DEM-Punkt im Umkreis von 200 m gerückt, weil Wikidata-Koordinaten oft gerundet sind. Unbekannte Höhen kommen aus dem Höhenpaket (`eleSource: "dem"`). Bei Türmen und Hochhäusern ist die Bauwerkshöhe addiert (`"dem+height"`).
3. Kuppen mit weniger als 25 m Relief und ohne Wikipedia-Artikel fallen heraus.
4. Dubletten werden zusammengeführt: OSM vor Wikidata innerhalb 400 m, gleiche Art innerhalb 120 m, gleicher Name innerhalb 300 m. Gipfel und Hügel gelten dabei als eine Art, weil Wikidata für manche Kuppe beide Einträge führt.
5. Um Garmisch kommen die OpenStreetMap-Gipfel aus `scripts/data/garmisch-osm.json` hinzu (© OpenStreetMap-Mitwirkende, ODbL 1.0, extrahiert am 1. September 2026). Die Kacheln, die sie enthalten, stehen deshalb unter ODbL.
6. Von Hand ergänzt werden Kuppen, die weder Wikidata noch OpenStreetMap als Berg führen (`scripts/data/extra-pois.json`, bisher nur der Pollen bei Velbert). Gipfelpunkt und Höhe kommen aus dem Höhenpaket, gesucht im angegebenen Umkreis.

Wie weit ein Gipfel beschriftet wird, richtet sich nach seinem Relief: 250-mal das Relief, mindestens 8 km, höchstens 100 km. Wenn Labels sich überdecken, entscheidet eine Rangfolge aus Art, Relief, Höhe, Bekanntheit und logarithmischer Entfernung.

## `test-places.json`

Zehn OSM-Stadtmittelpunkte im Ruhrgebiet als Orientierungsziele (© OpenStreetMap-Mitwirkende, ODbL). Sie lassen sich im Debug-Panel einblenden.

Die MIT-Lizenz des Repositorys gilt für den Quellcode, nicht für diese Daten.
