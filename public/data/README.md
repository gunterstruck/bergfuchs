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

## `places/de/`

Ortsnamen für die Karte. Erzeugt mit `scripts/build_places.py`.

- `major.json`: alle Großstädte und Städte (Arten `city` und `town`), die wichtigsten zuerst. Diese Datei lädt die App einmal und braucht sie in jedem Maßstab.
- `10/{x}/{y}.json`: Dörfer, Ortsteile, Wohnviertel und Weiler, gekachelt auf Zoom 10 (etwa 0,35° × 0,23°, rund 25 km). Die Kacheln sind kleiner als bei den Zielen, weil allein Bayern Zehntausende Weiler hat. Die App lädt sie erst, wenn die Karte Dörfer beschriftet.
- `index.json`: Name, `tileZoom`, Datum, Anzahl gesamt und je Art, `attribution`, `major` (Dateiname) und die Kacheln `[x, y, Anzahl]`
- Jeder Ort hat diese Felder:
  - `id` (Wikidata-ID), `name`, `lat`, `lon` (auf 4 Stellen, etwa 10 m)
  - `kind`: `city`, `town`, `village`, `suburb` oder `hamlet`
  - optional `pop`: Einwohnerzahl laut Wikidata (P1082, der größte angegebene Wert)
  - optional `links`: Zahl der Wikipedia-Sprachversionen

Herkunft und Aufbereitung:

Umfang: 99 813 Orte, davon 106 Großstädte, 2 823 Städte, 81 296 Dörfer und Ortsteile, 3 562 Wohnviertel und 12 026 Weiler. Zusammen 9,8 MB: `major.json` 305 kB, 743 Kacheln, die größte 150 kB.

1. Wikidata (CC0): pro 1°-Zelle eine SPARQL-Abfrage, Stand 4. Dezember 2026. Als Ort gilt jede Gemeinde (Unterklasse von Q15284, auch jenseits der Grenze), jeder Ortsteil (Unterklasse von Q253019) und jedes Objekt, dessen direkte Klasse Dorf, Pfarrdorf, ehemalige Gemeinde, Wohnviertel, Siedlungsteil, Wohnsiedlung, Arbeitersiedlung, Weiler, Wohnplatz, Ortslage, Örtlichkeit, Hofschaft, Bauerschaft oder Siedlung ist. Stadtbezirke als Verwaltungseinheit zählen nicht. Eine zweite Abfrage pro Zelle schließt Wüstungen, Lager, archäologische Stätten, Burgställe, Hügelgräber und Bodendenkmäler aus. Allein in Bayern führt Wikidata gut 11 000 Bodendenkmäler zugleich als „Siedlung“. Einträge aus Denkmallisten mit Hausnummern im Namen („Wohnanlage … Straße 2–12, …“, „Hof 2“) fallen ebenfalls weg.
2. Art:
   - `city`: Gemeinde mit mindestens 100 000 Einwohnern
   - `town`: deutsche Gemeinde mit Stadtrecht (Unterklasse von Stadt oder Kleinstadt) oder mit mindestens 20 000 Einwohnern. Jenseits der Grenze zählen nur die Einwohner, ab 10 000, weil der Klassenbaum dort auch kleine Communes zur Stadt macht.
   - `village`: andere Gemeinde, ehemalige oder aufgehobene Gemeinde (etwa Altona), Ortsteil, Dorf, auch frühere Städte wie Barmen
   - `suburb`: Wohnviertel und Siedlungen in Städten, auch Stadtbezirke, die Wikidata als Gemeinde führt (Stettin)
   - `hamlet`: Weiler, Wohnplätze, Hofschaften und ähnliches
3. Namen werden gekürzt: Klammerzusätze fallen weg („Winkel (Siebeneick)“ → „Winkel“), „Stadtbezirk Mitte von Stettin“ wird „Mitte“ und „Esbjerg Kommune“ wird „Esbjerg“.
4. Gleichnamige Orte innerhalb von 3 km sind ein Ort, etwa eine Gemeinde und ihr Hauptort. Es bleibt der wichtigere. Eine Stadt, die weniger als 500 m neben einer größeren liegt, wird zum Dorf herabgestuft, etwa eine eingemeindete Altstadt.
5. Großstädte reichen 60 km über die Grenze, Städte 30 km, Dörfer 15 km, Wohnviertel und Weiler 10 km.

Welche Arten die Karte beschriftet, hängt vom Maßstab ab (`PLACE_MAX_MPP` in `src/render/mapView.ts`). „Offline speichern“ legt `major.json` und die Dorfkacheln im Umkreis von 30 km in den Cache.

## `sky.json`

Sterne, Sternbilder und Sternfiguren für den Himmel im Kamerabild. Erzeugt mit `scripts/build_stars.py` aus einmal von Hand geladenen Dateien. Die App lädt die Datei erst, wenn Sterne zu zeigen sind; sie liegt im Offline-Paket. 50 KB, gzip 19 KB.

- `format`: `bergfuchs-sky-v1`, `epoch`: `J2000`, `magLimit` 5.0, `decLimit` −45
- `attribution`: die beiden Quellenangaben (deutsch)
- `stars`: vier gleich lange Listen `ra`, `dec` (Grad, J2000, 3 Stellen), `mag` (scheinbare Helligkeit), `bv` (Farbindex B−V; fehlt er, 0,6). Sortiert nach Helligkeit, Index 0 ist Sirius.
- `names`: `[Index, Name]` für die hellen Sterne bis 2,1 mag und einige bekannte schwächere (Polarstern, Mizar, Alkor, Megrez, Phekda, Algol, Albireo, Thuban …), in deutscher Schreibweise (Wega, Atair, Beteigeuze, Arktur, Kapella, Prokyon, Kastor)
- `constellations`: je Sternbild `id` (IAU-Kürzel), `name` (deutsch), `label` (`[ra, dec]` für den Namen) und `lines` (Linienzüge als flache Liste `[ra, dec, ra, dec, …]`)
- `asterisms`: Großer Wagen, Sommerdreieck, Wintersechseck als Ketten von Sternindizes; `lines` sagt, ob BergFuchs sie gestrichelt nachzieht (beim Großen Wagen nicht, das tun die Linien des Großen Bären)

Herkunft und Aufbereitung:

1. Sterne: HYG-Datenbank v4.4 (David Nash, astronexus, https://codeberg.org/astronexus/hyg), Lizenz CC BY-SA 4.0. Behalten werden die Sterne bis 5,0 mag nördlich von −45° Deklination; noch weiter südlich geht von Deutschland aus nichts auf. Dieser Auszug steht ebenfalls unter CC BY-SA 4.0.
2. Sternbild-Linien und deutsche Namen: d3-celestial (© 2015 Olaf Frohn, https://github.com/ofrohn/d3-celestial), Lizenz BSD-3-Clause; die Linien folgen den Sternbildkarten der IAU und von Sky & Telescope. Übernommen werden die Linienzüge, die wenigstens teilweise nördlich von −45° verlaufen. Die Schlange (Serpens) hat zwei Teile mit je eigenem Namen.
3. Die Planeten stehen nicht in der Datei; `src/sky/planets.ts` rechnet sie aus den Bahnelementen von E. M. Standish (JPL).

## `demo/partnachklamm-osm.gpx`

Die Beispieltour für den Tourflug in 3D: die Runde „Partnachklamm und Graseck“ bei Garmisch-Partenkirchen, 6,4 km, 363 Punkte. Vom Skistadion geht es zur Kasse der Partnachklamm, durch die Klamm zum Stausee an ihrem oberen Ende, hinauf zum Graseck, hinunter zum Klammhaus und zurück zum Skistadion.

Herkunft: Die Linie ist aus OpenStreetMap-Daten berechnet (© OpenStreetMap-Mitwirkende, ODbL 1.0, https://www.openstreetmap.org/copyright) und steht wie diese unter ODbL. `scripts/build_demo_tour.py` sucht über die begehbaren OSM-Wege den kürzesten Weg zwischen diesen fünf Orten (Wege bevorzugt vor Straßen; ein schon gegangener Weg zählt anderthalbfach, damit die Runde zurück einen anderen Weg nimmt, wo es einen ähnlich kurzen gibt). Grundlage war ein einmal über die OSM-API geladener Ausschnitt (`api/0.6/map?bbox=11.104,47.455,11.134,47.487`, Dezember 2026). Die Datei enthält nur Name und Linie: keine Zeitstempel, Höhen, Metadaten oder Wegpunkte. Der Tourflug legt die Linie auf das Höhenmodell. Die App lädt sie erst beim Öffnen der Demo, nicht bei der Installation.

Bis Version 0.25 lag hier `demo/partnachklamm-graseck.gpx`, ein GPX-Export einer Komoot-Tour. Sie war fälschlich als Export des Autors beschrieben, die Tour stammte aber nicht vom Autor. Darum wurde sie durch die selbst berechnete Linie ersetzt.

## `landscape/`

Die Landschaft im Tourflug („Mit Landschaft“): Landbedeckung, Gewässer, Wege, Bahnen, Brücken und Häuser. Erzeugt mit `scripts/build_landscape.py`, Stand 6. Dezember 2026. Derzeit nur für die Gegend der Beispieltour (Version 0.31, ein Versuch); Touren in anderen Gegenden zeigen nur das Relief.

- `manifest.json`: Format `bergfuchs-landscape-v1`, Bauzeitpunkt, Landbedeckung (Zoom, URL-Muster, Bounding Box, Liste der Kacheln, Klassen), die Gebiete mit Details (Bounding Box, Datei, Stand) und die Quellen. Die App lädt es bei jedem Tourflug (4 KB) und holt die übrigen Dateien nur, wenn die Tour in ihr Gebiet fällt.
- `landcover/13/{x}/{y}.png`: Landbedeckung als Kacheln in Web Mercator, Zoom 13 (etwa 13 m pro Pixel bei Garmisch), 256 × 256, 8-Bit-Grau. Jeder Grauwert ist eine Klasse von ESA WorldCover: 10 Wald, 20 Gebüsch, 30 Grasland, 40 Acker, 50 bebaut, 60 kahl oder spärlich bewachsen (Fels, Geröll), 70 Schnee und Eis, 80 Wasser, 90 Feuchtgebiet, 95 Mangroven, 100 Moose und Flechten; 0 heißt keine Angabe. 72 Kacheln über 10,96–11,28° O und 47,364–47,58° N (etwa 24 × 24 km um die Beispieltour), zusammen 316 KB. Die Farben legt die App fest (`src/flight/landscapeData.ts`).
- `osm/partnachklamm.json`: Details aus OpenStreetMap über 11,079–11,159° O und 47,438–47,505° N (Beispieltour und 2,5 km Rand, mit Partenkirchen): 175 Bach- und Flussläufe, 39 Wasserflächen, 3 470 Straßen und Wege, 54 Bahnstrecken, 118 Brücken, 6 805 Gebäude. 733 KB, gepackt etwa 280 KB. Koordinaten in Millionstel Grad ab der Südwestecke (`origin`), als Differenzen. Je Gebäude die Höhe in Metern (aus `height` oder `building:levels`, sonst nach Art geschätzt) und eine Art (0 Haus, 1 Kirche, 2 Hütte oder Scheune, 3 Gewerbe). Ohne Namen der Mitwirkenden, Zeitstempel, IDs und andere Merkmale.

Quellen:

1. Landbedeckung: ESA WorldCover 10 m 2021 v200 (© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium), Lizenz CC BY 4.0. Gelesen aus der Kachel `ESA_WorldCover_10m_2021_v200_N45E009_Map.tif` (https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/), Wert des nächsten Pixels je Kachelpixel.
2. Details: © OpenStreetMap-Mitwirkende, ODbL 1.0 (https://www.openstreetmap.org/copyright), einmal über die OSM-API in neun Ausschnitten geladen (`api/0.6/map`, 6. Dezember 2026). Der Auszug steht ebenfalls unter ODbL.

Neu bauen (Eingaben vorher einmal laden):

```
python3 -I scripts/build_landscape.py --worldcover ESA_WorldCover_10m_2021_v200_N45E009_Map.tif \
  --osm cell_*.osm --area partnachklamm --area-name "Partnachklamm und Garmisch-Partenkirchen" \
  --osm-bbox 11.079,47.438,11.159,47.505 --cover-bbox 10.96,47.364,11.28,47.58 --out public/data/landscape
```

Der Service Worker lädt diese Dateien nicht bei der Installation, sondern hält sie nach dem ersten Tourflug dort bereit.

## `test-places.json`

Zehn OSM-Stadtmittelpunkte im Ruhrgebiet als Orientierungsziele (© OpenStreetMap-Mitwirkende, ODbL). Sie lassen sich im Debug-Panel einblenden.

Die MIT-Lizenz des Repositorys gilt für den Quellcode, nicht für diese Daten.
