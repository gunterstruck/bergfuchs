# BergFuchs-Daten

Die Dateien in diesem Verzeichnis liefert der BergFuchs-Server aus. „Detailliert“ verwendet in NRW Orthophotos und fotorealistische 3D-Kacheln von Geobasis NRW. „Mit Landschaft“ bezieht bei Bedarf weitere OSM-Details aus den vorbereiteten Vektorkacheln von VersaTiles. Warum die Grunddaten im Repository liegen, steht im [Deutschland-Plan](../../docs/PLAN-DEUTSCHLAND.md).

## `regions.json`

Liste der Datenpakete mit `id`, `name`, `terrain` (Basis-URL des Höhenpakets) und `pois` (Basis-URL der Ziele). Derzeit gibt es nur ein Paket, `de` („Deutschland und Alpenländer“). Es deckt seit Version 0.85 außer Deutschland auch Österreich, die Schweiz, Liechtenstein, Slowenien und Norditalien ab; der Name bleibt `de`, weil die App die Pfade `terrain/de/`, `pois/de/` und `places/de/` fest kennt. Ob ein Standort abgedeckt ist, entscheidet das Höhenmanifest. Die Basis-URLs dürfen auch auf einen anderen Server zeigen, falls die Daten einmal umziehen.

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
- Zuschnitt um das Gebiet, die Vereinigung zweier Dateien:
  - `scripts/data/germany.geojson`: Deutschland (Natural Earth, gemeinfrei, vereinfacht)
  - `scripts/data/alpen.geojson`: Österreich, Schweiz mit Liechtenstein, Slowenien und die acht norditalienischen Regionen Aostatal, Piemont, Ligurien, Lombardei, Trentino-Südtirol, Venetien, Friaul-Julisch Venetien und Emilia-Romagna. Die Umrisse stammen aus OpenStreetMap (© OpenStreetMap-Mitwirkende, ODbL 1.0): die Grenzpolygone von download.openstreetmap.fr (`polygons/europe/…`), Slowenien aus der OSM-Relation 218657 über die OSM-API, auf 0,002° vereinfacht, Koordinaten auf 4 Stellen. Die Datei steht deshalb unter ODbL. Sie dient nur dem Zuschnitt; die App liest sie nicht.

  | Stufe | Pixel | Puffer | Kacheln | Größe |
  |---|---|---|---|---|
  | z12 | ≈ 26 m | 20 km | 18 876 | 358 MB |
  | z10 | ≈ 100 m | 100 km | 1 840 | 53 MB |
  | z8 | ≈ 400 m | 180 km | 170 | 6,4 MB |

  Zusammen 20 886 Kacheln, 417 MB. Bis Version 0.84 war es nur Deutschland mit 13 316 Kacheln und 222 MB; die Erweiterung am 13. Dezember 2026 hat nur Kacheln hinzugefügt, keine vorhandene verändert. Rom und Florenz liegen außerhalb der feinen Stufe, Florenz noch in z10.

Die App lädt jede Stufe nur bis zu der Entfernung, ab der der Sampler sie tatsächlich nutzt. Das sind etwa 200–230 Kacheln und 6–8 MB pro neuem Standort. Der Service Worker cacht sie (CacheFirst, höchstens 2 500 Kacheln, 180 Tage).

### Quellen

Die Attribution ergibt sich beim Bau aus der Abdeckungskarte von Mapterhorn. Sie listet genau die Quellen, die in den Kacheln dieses Pakets vorkommen, insgesamt 50:

- die Vermessungsverwaltungen aller 16 Bundesländer
- Österreich (BEV und Länder, auch Burgenland), Schweiz (swissALTI3D), Frankreich (RGE ALTI, LiDAR HD, auch Korsika), Benelux, Dänemark, Tschechien, die Slowakei, Polen, Schweden, Slowenien und Italien (Regionen und TINITALY)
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

1. Wikidata (CC0): pro 1°-Zelle eine SPARQL-Abfrage, Stand 3. Dezember 2026 für Deutschland und 13. Dezember 2026 für die neuen Zellen der Alpenländer. Eine zweite Abfrage pro Zelle holt die Titel der deutschen Wikipedia-Artikel (4. bzw. 13. Dezember 2026). Abgerissene Bauwerke (P576) fallen heraus. Gipfel und Hügel reichen bis 80 bzw. 20 km über die Grenze des Gebiets, Türme und Burgen bis 25 bzw. 12 km.
   Namen: deutsch, wo Wikidata einen deutschen Namen führt. Sonst holt eine dritte Abfrage pro Zelle (`LOCAL_QUERY`, 13. Dezember 2026) den Namen mit dem Sprachcode `mul` oder in einer Amtssprache des Landes, in dem das Ziel liegt (P17 → P37 → P424; Italienisch vor Französisch, Rätoromanisch, Slowenisch und den übrigen). Erst danach gilt der englische Name. Bis 0.84 galt nach dem deutschen gleich der englische.
2. Gipfel werden auf den höchsten DEM-Punkt im Umkreis von 200 m gerückt, weil Wikidata-Koordinaten oft gerundet sind. Unbekannte Höhen kommen aus dem Höhenpaket (`eleSource: "dem"`). Bei Türmen und Hochhäusern ist die Bauwerkshöhe addiert (`"dem+height"`).
3. Kuppen mit weniger als 25 m Relief und ohne Wikipedia-Artikel fallen heraus.
4. Dubletten werden zusammengeführt: OSM vor Wikidata innerhalb 400 m, gleiche Art innerhalb 120 m, gleicher Name innerhalb 300 m. Gipfel und Hügel gelten dabei als eine Art, weil Wikidata für manche Kuppe beide Einträge führt. Es bleibt der Eintrag mit dem größeren Relief; seit 0.85 kommen Einträge ohne deutschen und englischen Namen dabei zuletzt. Sie sind neu im Paket (vorher fielen sie mangels Namen heraus) und neben einem bekannten Gipfel meist ein Felsturm oder ein zweiter Eintrag für ihn: Ohne diese Regel hätte der Koflerturm die Viererspitze im Karwendel verdrängt.
5. Um Garmisch kommen die OpenStreetMap-Gipfel aus `scripts/data/garmisch-osm.json` hinzu (© OpenStreetMap-Mitwirkende, ODbL 1.0, extrahiert am 1. September 2026). Die Kacheln, die sie enthalten, stehen deshalb unter ODbL.
6. Von Hand ergänzt werden Kuppen, die weder Wikidata noch OpenStreetMap als Berg führen (`scripts/data/extra-pois.json`, bisher nur der Pollen bei Velbert). Gipfelpunkt und Höhe kommen aus dem Höhenpaket, gesucht im angegebenen Umkreis.

Umfang: 69 974 Ziele, davon 33 868 Gipfel, 21 899 Hügel, 12 316 Burgen und Schlösser, 1 759 Türme und 132 Hochhäuser, in 109 Kacheln, zusammen 13,1 MB. 12 474 Namen stammen aus der Regel für die Landessprache. Bis 0.84 (nur Deutschland) waren es 46 083 Ziele in 76 Kacheln, 8,6 MB.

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

Umfang: 182 057 Orte, davon 145 Großstädte, 3 580 Städte, 103 317 Dörfer und Ortsteile, 5 905 Wohnviertel und 69 110 Weiler. Zusammen 17,6 MB: `major.json` 389 kB, 1 172 Kacheln, die größte 196 kB. Bis 0.84 (nur Deutschland) waren es 99 813 Orte in 743 Kacheln, 9,8 MB. Die meisten neuen Weiler liegen in der Schweiz (26 000), wo Wikidata die Ortschaften und Weiler der Landeskarte führt.

1. Wikidata (CC0): pro 1°-Zelle eine SPARQL-Abfrage, Stand 4. Dezember 2026 für Deutschland und 13. Dezember 2026 für die neuen Zellen der Alpenländer. Namen wie bei den Zielen: deutsch, sonst `mul` oder Amtssprache des Landes, sonst englisch. Als Ort gilt jede Gemeinde (Unterklasse von Q15284, auch jenseits der Grenze), jeder Ortsteil (Unterklasse von Q253019) und jedes Objekt, dessen direkte Klasse Dorf, Pfarrdorf, ehemalige Gemeinde, Wohnviertel, Siedlungsteil, Wohnsiedlung, Arbeitersiedlung, Weiler, Wohnplatz, Ortslage, Örtlichkeit, Hofschaft, Bauerschaft oder Siedlung ist. Stadtbezirke als Verwaltungseinheit zählen nicht. Eine zweite Abfrage pro Zelle schließt Wüstungen, Lager, archäologische Stätten, Burgställe, Hügelgräber und Bodendenkmäler aus. Allein in Bayern führt Wikidata gut 11 000 Bodendenkmäler zugleich als „Siedlung“. Einträge aus Denkmallisten mit Hausnummern im Namen („Wohnanlage … Straße 2–12, …“, „Hof 2“) fallen ebenfalls weg.
2. Art:
   - `city`: Gemeinde mit mindestens 100 000 Einwohnern
   - `town`: deutsche Gemeinde mit Stadtrecht (Unterklasse von Stadt oder Kleinstadt) oder mit mindestens 20 000 Einwohnern. Außerhalb Deutschlands zählen nur die Einwohner, ab 10 000, weil der Klassenbaum dort auch kleine Communes und Comuni zur Stadt macht. Welche Gemeinden deutsch sind, sagt `--town-rights` (Grundeinstellung `scripts/data/germany.geojson`).
   - `village`: andere Gemeinde, ehemalige oder aufgehobene Gemeinde (etwa Altona), Ortsteil, Dorf, auch frühere Städte wie Barmen
   - `suburb`: Wohnviertel und Siedlungen in Städten, auch Stadtbezirke, die Wikidata als Gemeinde führt (Stettin)
   - `hamlet`: Weiler, Wohnplätze, Hofschaften und ähnliches
3. Namen werden gekürzt: Klammerzusätze fallen weg („Winkel (Siebeneick)“ → „Winkel“), „Stadtbezirk Mitte von Stettin“ wird „Mitte“ und „Esbjerg Kommune“ wird „Esbjerg“. Seit 0.85 fällt auch „Gemeinde“, „Stadtgemeinde“, „Marktgemeinde“ und „(Mestna) občina“ vorn weg: In Slowenien führt Wikidata die Gemeinde („Stadtgemeinde Ljubljana“) und den Ort („Ljubljana“) getrennt, und ohne die Kürzung stand die Gemeinde als Großstadt und der Ort als Dorf in der Karte. So werden beide nach Regel 4 ein Ort.
4. Gleichnamige Orte innerhalb von 3 km sind ein Ort, etwa eine Gemeinde und ihr Hauptort. Es bleibt der wichtigere. Eine Stadt, die weniger als 500 m neben einer größeren liegt, wird zum Dorf herabgestuft, etwa eine eingemeindete Altstadt.
5. Großstädte reichen 60 km über die Grenze des Gebiets, Städte 30 km, Dörfer 15 km, Wohnviertel und Weiler 10 km.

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

Die Landschaft im Tourflug („Mit Landschaft“), seit Version 0.33 für ganz Deutschland, seit 0.85 auch für Österreich, die Schweiz, Liechtenstein, Slowenien und Norditalien. Erzeugt mit `scripts/build_landscape_de.py` (das ganze Gebiet, in Zellen) und `scripts/build_landscape.py` (ein Gebiet mit allen Details), Stand 13. Dezember 2026.

Die Zellen sind die Web-Mercator-Kacheln von Zoom 10 (bei 50° Breite etwa 25 × 25 km) unter dem Höhenpaket `terrain/de` (sein feinstes Gebiet: Deutschland, Österreich, die Schweiz, Liechtenstein, Slowenien und Norditalien mit 20 km Rand), 1 263 Zellen mit Landbedeckung, davon 1 180 mit Grunddaten aus OpenStreetMap. Die übrigen 83 liegen jenseits der deutschen Grenze im Norden, Westen und Osten, wo der Deutschland-Auszug keine Daten hatte, oder auf dem Meer (Nord- und Ostsee, Ligurisches Meer, Adria). Die App holt nur die Zellen um die Tour, für eine kurze Tour meist zwei bis vier.

- `manifest.json`: Format `bergfuchs-landscape-v2`, Bauzeitpunkt, Landbedeckung (URL-Muster, Zoom der Zellen und der Pixel, Größe, Zellen als Zeilen von Läufen `{"y": [[x0, x1], …]}`, Klassen), die Ebenen der Details (bisher eine: `base`, mit Zellen, Inhalt und Stand), die Gebiete mit allen Details (Bounding Box, Datei, Stand) und die Quellen. Die App lädt es bei jedem Tourflug (8 KB) und holt die übrigen Dateien nur, wenn die Tour in ihr Gebiet fällt.
- `landcover/10/{x}/{y}.webp`: Landbedeckung je Zelle als ein Bild von 2048 × 2048 Pixeln, die Pixel von Zoom 13 (etwa 12 m bei 50° Breite), verlustfreies WebP, der Grauwert ist die Klasse von ESA WorldCover: 10 Wald, 20 Gebüsch, 30 Grasland, 40 Acker, 50 bebaut, 60 kahl oder spärlich bewachsen (Fels, Geröll), 70 Schnee und Eis, 80 Wasser, 90 Feuchtgebiet, 95 Mangroven, 100 Moose und Flechten; 0 heißt keine Angabe (offenes Meer). Zusammen 243 MB, je Zelle meist 110–300 KB (höchstens 456 KB). Die Farben legt die App fest (`src/flight/landscapeData.ts`).
- `osm/base/10/{x}/{y}.det`: die Grunddaten aus OpenStreetMap je Zelle: Flüsse, Bäche und Kanäle, Seen und breite Flüsse als Flächen, Hauptstraßen (Autobahn bis Kreisstraße), Bahnstrecken (auch Straßenbahn), alle Brücken (auch von Wegen und Pfaden) und markante Gebäude (Kirchen, Kapellen, Moscheen, Synagogen, Burgen und Schlösser, Türme, Berghütten, Wind- und Wassermühlen) mit Grundriss und Höhe. Ohne Tunnel und Unterirdisches, ohne Namen, Kennungen, Zeitstempel und Mitwirkende. Zusammen 94 MB, je Zelle meist um 75 KB (höchstens 326 KB); darin 1,25 Millionen Gewässerlinien, 655 000 Seen und Flussflächen, 2,32 Millionen Stücke Hauptstraße, 389 000 Stücke Bahn, 702 000 Brücken und 214 000 markante Gebäude. Kompaktes Binärformat, mit gzip gepackt: Koordinaten in 1/100 000 Grad ab der Südwestecke der Zelle, als Differenzen in Varints, Linien mit 1,5 m Toleranz vereinfacht (Gebäude 0,4 m); Linien und Seen sind an den Zellgrenzen mit etwa 50 m Überstand geschnitten, Brücken und Gebäude liegen ganz in der Zelle ihrer Mitte. Das Format steht in `scripts/build_landscape_de.py`; die App liest es in `decodeCell` (`src/flight/landscapeData.ts`) und überspringt Abschnitte, die sie nicht kennt.
- `osm/partnachklamm.json`: alle Details aus OpenStreetMap über 11,079–11,159° O und 47,438–47,505° N (Beispieltour und 2,5 km Rand, mit Partenkirchen): 175 Bach- und Flussläufe, 39 Wasserflächen, 3 470 Straßen und Wege, 54 Bahnstrecken, 118 Brücken, 6 805 Gebäude. 733 KB, gepackt etwa 280 KB. Koordinaten in Millionstel Grad ab der Südwestecke (`origin`), als Differenzen. Je Gebäude die Höhe in Metern (aus `height` oder `building:levels`, sonst nach Art geschätzt) und eine Art (0 Haus, 1 Kirche, 2 Hütte oder Scheune, 3 Gewerbe). Ohne Namen der Mitwirkenden, Zeitstempel, IDs und andere Merkmale.
- `osm/baldeneysee.json` verwendet dasselbe Format für 7,008–7,056° O und 51,390–51,422° N. Es enthält 1.832 Straßen- und Wegabschnitte, 3.891 Gebäude und 18 Brücken. Die App lädt das Paket von rund 399 KiB für Touren, deren Karte den Ausschnitt am Baldeneysee überlappt.

Straßen in Orten, Feld- und Waldwege, Pfade und weitere Gebäude ergänzen die Grundkarte als eigene Ebene. BergFuchs bevorzugt seine vorbereiteten OSM-Dateien aus `osm/local`. In weiteren Gebieten lädt der Browser die Details für die Tour direkt aus den OSM-Vektorkacheln von VersaTiles (Shortbread). Bei fehlenden Detailkacheln bleibt die Grundkarte sichtbar. [VersaTiles-Nutzungsbedingungen](https://versatiles.org/terms/)

Quellen:

1. Landbedeckung: ESA WorldCover 10 m 2021 v200 (© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium), Lizenz CC BY 4.0. Gelesen aus den Kacheln `ESA_WorldCover_10m_2021_v200_N{42,45,48,51,54}E{003,…,015}_Map.tif` (https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/), für die Alpenländer am 13. Dezember 2026 die 15 Kacheln N42, N45 und N48; Wert des nächsten Pixels je Zellpixel. Zellen, die es schon gab, wurden dabei nicht neu geschrieben.
2. Grunddaten: © OpenStreetMap-Mitwirkende, ODbL 1.0 (https://www.openstreetmap.org/copyright), aus dem Deutschland-Auszug von download.openstreetmap.fr, Stand 5. Dezember 2026 (`germany-latest.osm.pbf`), einmal geladen und mit osmium-tool auf das Gezeichnete gefiltert. Für die Alpenländer und die 64 Zellen an der deutschen Südgrenze, die auch Österreich oder die Schweiz zeigen, aus dem Europa-Auszug derselben Seite, Stand 3. Dezember 2026 (`europe-latest.osm.pbf`, 41 GB): einmal in Stücken von 1 GiB durchgeströmt, dabei mit osmium auf 5,2–17,9° O und 43,1–49,6° N zugeschnitten und gegen die Prüfsumme der Seite geprüft; gespeichert wurde nur der Zuschnitt. Geofabrik, das einen Slowenien-Auszug hätte, war aus der Bauumgebung nicht erreichbar. Die Auszüge stehen ebenfalls unter ODbL.
3. Gebiet Partnachklamm: © OpenStreetMap-Mitwirkende, ODbL 1.0, einmal über die OSM-API in neun Ausschnitten geladen (`api/0.6/map`, 6. Dezember 2026).
4. Gebiet Baldeneysee von den OpenStreetMap-Mitwirkenden (ODbL 1.0), am 7. Dezember 2026 über `api/0.6/map` in vier Abschnitten abgerufen. Die Trennlinien liegen bei 7,032° O und 51,406° N.

Neu bauen (Eingaben vorher einmal laden; die Befehle für den Filter stehen in `scripts/build_landscape_de.py`):

```
python3 -I scripts/build_landscape_de.py landcover --terrain public/data/terrain/de/manifest.json \
  --worldcover ESA_WorldCover_10m_2021_v200_*_Map.tif --out public/data/landscape
python3 -I scripts/build_landscape_de.py details --terrain public/data/terrain/de/manifest.json \
  --osm de-filtered.osm.pbf --out public/data/landscape
python3 -I scripts/build_landscape_de.py landcover --terrain public/data/terrain/de/manifest.json \
  --worldcover ESA_WorldCover_10m_2021_v200_N4{2,5,8}*_Map.tif --skip-existing --out public/data/landscape
python3 -I scripts/build_landscape_de.py details --terrain public/data/terrain/de/manifest.json \
  --osm alps-filtered.osm.pbf --within scripts/data/alpen.geojson --out public/data/landscape
python3 -I scripts/build_landscape_de.py manifest --osm-date 2026-12-03 \
  --osm-source "OpenStreetMap, Auszüge Deutschland (5.12.2026) und Europa (3.12.2026), download.openstreetmap.fr" \
  --out public/data/landscape
python3 -I scripts/build_landscape.py --osm cell_*.osm --area partnachklamm \
  --area-name "Partnachklamm und Garmisch-Partenkirchen" --osm-bbox 11.079,47.438,11.159,47.505 --out public/data/landscape
python3 -I scripts/build_landscape.py --osm baldeney_*.osm --area baldeneysee \
  --area-name "Baldeneysee und Essen" --osm-bbox 7.008,51.390,7.056,51.422 --out public/data/landscape
```

Braucht Python mit numpy, Pillow (mit WebP), pyosmium und shapely. Landbedeckung etwa 5 Minuten mit drei Prozessen, Grunddaten etwa 7 Minuten je Auszug. Die beiden Befehle mit `--skip-existing` und `--within` ergänzen ein bestehendes Gebiet: Der erste schreibt nur fehlende Zellen, der zweite nur die Zellen, die die Alpenländer mit 20 km Rand berühren, und dort aus einem Auszug, der beide Seiten der Grenze enthält. `alps-filtered.osm.pbf` entsteht mit demselben Filter wie oben aus dem zugeschnittenen Europa-Auszug.

Der Service Worker lädt diese Dateien nicht bei der Installation, sondern hält sie nach dem ersten Tourflug dort bereit.

## `test-places.json`

Zehn OSM-Stadtmittelpunkte im Ruhrgebiet als Orientierungsziele (© OpenStreetMap-Mitwirkende, ODbL). Sie lassen sich im Debug-Panel einblenden.

Die MIT-Lizenz des Repositorys gilt für den Quellcode, nicht für diese Daten.

## `landscape/osm/local/` – Detailpilot für den Tourflug

„Mit Landschaft“ lädt passende Zellen dieser Ebene automatisch entlang der Tour. Der Index enthält Zoom-13-Zellen um die Bastei und Dresden. Die Kacheln verwenden das gzip-gepackte BFD-Format und ergänzen Ortsstraßen, Wege und gewöhnliche Gebäude. Die Umgebung der Partnachklamm verwendet ihr eigenes Detailpaket. VersaTiles kann Lücken in der vorbereiteten Abdeckung ergänzen.

Quelle: © OpenStreetMap-Mitwirkende, ODbL 1.0, über [Geofabrik Sachsen](https://download.geofabrik.de/europe/germany/sachsen.html). Der Datenstand steht im Manifest. Die Rohdatei bleibt außerhalb des Repositorys. Der Bau nutzt dieselben Paketabhängigkeiten wie `scripts/build_landscape_de.py`.

```bash
python3 scripts/build_landscape_local.py --osm sachsen-latest.osm.pbf \
  --bbox 13.87 50.84 14.28 51.075 --bbox 13.52 50.93 13.96 51.17 \
  --out public/data/landscape/osm/local \
  --source https://download.geofabrik.de/europe/germany/sachsen.html
```

Für einen eigenen größeren Datenstand dieselbe Ausgabe auf einem statischen Kachelspeicher unter einem versionierten Pfad bereitstellen. `VITE_OSM_DETAILS_PACK` verweist beim App-Build auf diesen Ordner, der `manifest.json` und `13/{x}/{y}.det` enthält. Bei einem eigenen Host müssen CORS und `connect-src` in `vercel.json` den Zugriff erlauben. Die eingebauten Kacheln haben Vorrang. VersaTiles ergänzt die Abdeckung entlang der Route.

## `history/`

Luftbilder für „Damals und heute“. `places.json` listet die Orte; zu jedem Ort gehören:

- `bbox` (Süd, West, Nord, Ost in Grad) und `size` in Pixeln. Die Bilder sind in EPSG:4326 abgerufen, Breite und Länge laufen darin also linear über das Bild. So legt die App eine Tour ohne Umrechnung darüber.
- `tour` und `tourCredit`: die Linie, die über beiden Jahren liegt (optional).
- `images`, das älteste zuerst, je mit:
  - `year` und `file` (WebP, Qualität 72)
  - `service` und `layer`: woher das Bild kommt
  - `licence` (Kennung, Name, Link), `attribution` (Quellenvermerk in der vom Anbieter verlangten Form), `dataset` (URI des Datensatzes) und `changes` (was BergFuchs geändert hat, Pflicht bei Namensnennung)
  - `serviceText`: der Lizenzsatz wörtlich aus dem Dienst
  - `checked`: Tag der letzten erfolgreichen Prüfung

`python3 scripts/build_history.py` liest vor jedem Bau die Angaben des Dienstes (`GetCapabilities`, Felder `Fees` und Ebenen). Fehlt die Ebene oder steht der Lizenzsatz nicht mehr wörtlich dort, bricht das Skript für dieses Bild ab: Dann sind die neuen Bedingungen zu lesen und `places.json` anzupassen. Danach schneidet es den Ausschnitt per `GetMap` aus, prüft, dass der Jahrgang ihn ganz abdeckt (höchstens 0,5 % ohne Bild), und speichert WebP. `--check` prüft nur. Der Test `src/history/historyPlaces.test.ts` verlangt für jedes Bild eine bekannte offene Lizenz, Quellenvermerk, Datensatz, Änderungshinweis wo nötig, Prüfdatum und die angegebene Bildgröße.

| Ort | Jahrgänge | Ausschnitt | Lizenz | Geprüft |
|---|---|---|---|---|
| Baldeneysee | 1952, 2024 | 5,1 × 3,2 km, 2 m je Pixel (2536 × 1614) | 1952: [dl-de/by-2-0](https://www.govdata.de/dl-de/by-2-0), Quellenvermerk „Geobasis NRW, Hansa Luftbild AG, Landesarchiv NRW, Bestand RW 0230“; 2024: [dl-de/zero-2-0](https://www.govdata.de/dl-de/zero-2-0) | 11. Dezember 2026 im [Dienst Historische DOP](https://www.wms.nrw.de/geobasis/wms_nw_hist_dop?SERVICE=WMS&REQUEST=GetCapabilities) |

Die Bilder sind etwa 445 KB (1952) und 840 KB (2024) groß. Sie werden erst beim Öffnen geladen und danach vom Service Worker behalten (`bergfuchs-history-v1`).

## `nrw/scene-roots.json`

Der kleine Index enthält die erste Stufe der I3S-Kachelbäume für das NRW-Luftbild-Mesh und die LoD2-Gebäude. Damit findet die App die Kacheln des gewählten Abschnitts. Geometrie und Texturen kommen beim Antippen direkt von den I3S-Diensten. Beim Wechsel der Datenversion startet die Suche am aktuellen Dienstbaum. Der Schnellindex lässt sich mit `python3 scripts/build_nrw_scene_index.py` aktualisieren. [Luftbild-Mesh](https://www.geoportal.de/info/34a63086-86cd-4645-866d-de9184f728b5) · [3D-Gebäudemodelle](https://www.bezreg-koeln.nrw.de/geobasis-nrw/produkte-und-dienste/3d-gebaeudemodelle) · [Datenlizenz Deutschland – Zero – Version 2.0](https://www.govdata.de/dl-de/zero-2-0)
