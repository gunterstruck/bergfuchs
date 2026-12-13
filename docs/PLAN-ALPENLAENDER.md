# Plan: Österreich, Schweiz, Liechtenstein, Slowenien und Norditalien

Stand: 13. Dezember 2026, Prototyp 0.85 · Vorgänger: [`PLAN-DEUTSCHLAND.md`](PLAN-DEUTSCHLAND.md)

## Ziel

BergFuchs soll nicht nur in Deutschland funktionieren, sondern auch in den Alpenländern: in Österreich, der Schweiz mit Liechtenstein, Slowenien und Norditalien. Das bedeutet Gratlinie, Gipfelnamen, Ortsnamen auf der Karte, Tourflug mit Landschaft und Tassen-Landschaft, jeweils bis 20 km hinter der Grenze. Rechenweg, Bedienung und Datenschutz bleiben gleich.

Zu Norditalien zählen hier die acht Regionen Aostatal, Piemont, Ligurien, Lombardei, Trentino-Südtirol, Venetien, Friaul-Julisch Venetien und Emilia-Romagna. Die Toskana und alles Weitere im Süden gehören nicht dazu. Florenz hat nur die mittlere Stufe (≈ 100 m), Rom gar keine Höhen.

## Entscheidung: ein Paket statt zwei

Das bestehende Paket `de` wird erweitert. Ein zweites Paket wird nicht angelegt.

- Die App kennt die Pfade `/data/terrain/de/`, `/data/pois/de/`, `/data/places/de/` und `/data/landscape/` fest, unter anderem im Tourflug (`TERRAIN_URL` in `src/flight/flightWorld.ts`), beim Offline-Speichern und im Service Worker. Ein zweites Paket hätte all diese Stellen und den Wechsel zwischen Paketen an der Grenze berührt.
- Die Kachelformate erlauben beliebige Gebiete. Das Manifest beschreibt die Abdeckung als Zeilen von Läufen. Die Erweiterung fügt also nur Kacheln hinzu und ändert keine vorhandene Höhenkachel.
- Der Name in `regions.json` lautet jetzt „Deutschland und Alpenländer“. Die Kennung bleibt `de`, damit vorhandene Caches und Links gültig bleiben.

Die Daten liegen weiter im Repository und damit auf Vercels CDN (Begründung in `PLAN-DEUTSCHLAND.md`). Dafür wächst das Repository deutlich, siehe [Größen](#größen).

## Gebiet

Das Gebiet ist die Vereinigung von `scripts/data/germany.geojson` (Natural Earth, gemeinfrei) und `scripts/data/alpen.geojson`. Die zweite Datei ist neu. Sie enthält elf Flächen: Österreich, „Schweiz und Liechtenstein“, Slowenien und die acht italienischen Regionen. Alle Bauskripte (`build_terrain_pack.py`, `build_pois.py`, `build_places.py`) nehmen dafür jetzt mehrere `--area`-Dateien und vereinigen sie.

Herkunft der Umrisse: OpenStreetMap (© OpenStreetMap-Mitwirkende, ODbL 1.0). Die Grenzpolygone stammen von download.openstreetmap.fr (`polygons/europe/…`). Dessen Schweiz-Polygon schließt Liechtenstein mit ein. Slowenien kam aus der OSM-Relation 218657 über die OSM-API, weil es dort kein Polygon gab. Die Umrisse sind auf 0,002° vereinfacht und auf 4 Stellen gerundet (76 KB). Die Datei steht unter ODbL. Sie dient nur dem Zuschnitt beim Bau, die App liest sie nicht.

## Umsetzung

| Baustein | Stand | Nachweis |
|---|---|---|
| Höhenpaket: z12 bis 20 km, z10 bis 100 km, z8 bis 180 km um das ganze Gebiet | fertig | 20 886 Kacheln, 417 MB (vorher 13 316 Kacheln, 222 MB), 50 Quellen (neu: Burgenland, IGN LiDAR HD, RGE ALTI Korsika, Slowakei); keine vorhandene Kachel verändert |
| Golden Tests in den Alpen | fertig | Gipfelhöhen ±25 m: Monte Rosa 4 618 m (echt 4 634), Matterhorn 4 459 m (4 478), Großglockner 3 783 m (3 798), Triglav 2 857 m (2 864). Sichtbar: Monte Rosa vom Mailänder Dom (115 km), Triglav vom Laibacher Burgberg (63 km), Matterhorn von Zermatt (8,6 km). Abdeckung an zwölf Orten von Wien bis Chamonix, Florenz/Rom/Budapest außerhalb |
| Gipfel, Türme, Burgen aus Wikidata | fertig | 69 974 Ziele (vorher 46 083), 109 Kacheln, 13,1 MB. In Deutschland ist kein Ziel weggefallen, Lage, Höhe und Relief sind unverändert, 8 Namen haben sich geändert (englisch → deutsch, etwa „Frankenstein Castle“ → „Burg Frankenstein“). Im alten Grenzstreifen: 246 Namen jetzt in der Landessprache, 68 Gipfel in einem benachbarten mit mehr Relief aufgegangen, 5 853 Gipfelpunkte genauer, weil dort jetzt die feine Höhenstufe liegt. Stichproben: Ortler, Königspitze, Langkofel, Triglav, Škrlatica, Großglockner, Piz Bernina, Dufourspitze. Tour bei Zermatt: 156 Ziele in Sicht (vorher 0) |
| Ortsnamen aus Wikidata | fertig | 182 057 Orte (vorher 99 813), 1 172 Kacheln, 17,6 MB. Im alten Gebiet hat kein Ort seine Art geändert; 10 Einträge sind in einem gleichnamigen Ort aufgegangen, 34 Namen haben sich geändert: 31 jenseits der Grenze (Niederlande, Belgien, Luxemburg, Lothringen, Polen) stehen jetzt in der Landessprache statt auf Englisch, und drei frühere deutsche Gemeinden heißen „Raisdorf“ statt „Gemeinde Raisdorf“. Neue Regel, weil Slowenien sonst „Stadtgemeinde Ljubljana“ als Großstadt und „Ljubljana“ als Dorf zeigte: „Gemeinde“, „Stadtgemeinde“ und „občina“ fallen vorn weg |
| Namen in der Landessprache, wo es keinen deutschen gibt | fertig | siehe [Sprachregel](#sprachregel-für-namen) |
| Landbedeckung (ESA WorldCover) | fertig | 462 neue Zellen, 96 MB; zusammen 1 263 Zellen, 243 MB. Vorhandene Zellen nicht neu gebaut, weil WorldCover weltweit ist und die Randzellen schon vollständig waren |
| OSM-Grunddaten (Gewässer, Hauptstraßen, Bahn, Brücken, markante Gebäude) | fertig | 528 Zellen geschrieben, 464 davon neu; von den 716 alten Zellen haben sich 50 Grenzzellen geändert, 666 sind byte-gleich geblieben, und keine ist auf weniger als 99,8 % ihrer alten Größe geschrumpft; zusammen 1 180 Zellen, 94 MB. Europa-Auszug mit der Prüfsumme des Servers verglichen |
| Gletscher in der 2D-Karte | fertig | VersaTiles führt Gletscher in derselben Ebene wie Seen (`water_polygons`, `kind: glacier`). „Mit Landschaft“ malte sie deshalb blau; jetzt fast weiß wie Schnee und Eis im Tourflug (`waterStyle` in `src/render/mapLandscape.ts`, mit Test). In Deutschland fiel das kaum auf |
| Texte der App | fertig | Ein Ort für die Gebietsnamen (`src/terrain/coverageArea.ts`), genutzt in Startseite, Info, Meldungen außerhalb der Abdeckung, Tassen-Studio und Werbefilm |
| Prüfung im Browser (Arbeitsumgebung, Chromium mit Software-Grafik) | fertig | Drei ausgedachte Touren: Zermatt, Bohinj, Drei Zinnen. Ansicht am Rechner mit Karte, Profil und Panorama (Zermatt 156, Bohinj 16 Ziele in Sicht, slowenische Namen wie Rodica und Šija). Tourflug mit Landschaft lädt in gut 7 s, mit Landbedeckung, Grunddaten und Häusern; Gletscher weiß, Gornergratbahn sichtbar. Keine Seitenfehler; fremder Host nur tiles.versatiles.org wie bisher. Tests 721/721, Typprüfung und Build grün |
| Abnahme auf echten Geräten in den Alpen | **offen** | |

## Sprachregel für Namen

Wikidata liefert jeden Namen nach Möglichkeit auf Deutsch. Bisher galt sonst der englische Name. Das passte in Deutschland, wo fast alles einen deutschen Namen hat. In Italien und Slowenien fehlt aber vielen Gipfeln und Dörfern ein deutscher Eintrag, und der englische ist oft nur eine Übersetzung oder fehlt ganz.

Neue Regel in `scripts/build_pois.py` (`LOCAL_QUERY`, `local_names`), auch von `build_places.py` genutzt:

1. Gibt es einen deutschen Namen, gilt er. Südtirol und das Aostatal behalten so zum Beispiel ihre deutschen Namen, soweit Wikidata sie führt.
2. Sonst gilt der Name mit dem Sprachcode `mul`, den Wikidata für überall gleich geschriebene Eigennamen nutzt.
3. Sonst gilt der Name in einer Amtssprache des Landes, in dem das Objekt liegt (P17 → P37 → P424). Bei mehreren hat Italienisch Vorrang vor Französisch, Rätoromanisch, Slowenisch und den übrigen Sprachen.
4. Erst danach gilt der englische Name wie bisher.

Das gilt auch für Orte jenseits der deutschen Grenze, die schon vorher im Paket waren, etwa in Frankreich, Tschechien oder Polen. Dort steht jetzt ein französischer oder tschechischer Name, wo es bisher den englischen gab. Bei den Zielen sind es 246 Namen im Ausland und 8 in Deutschland, bei den Ortsnamen 31 im Ausland. Darunter sind Grenzgipfel in Tschechien, deren englischer Name in Wikidata der alte deutsche ist: Aus „Großer Eibenberg“ wird „Velká Tisová“, weil es keinen deutschen Eintrag gibt. Wer das anders will, müsste den deutschen Namen in Wikidata eintragen.

Die Regel für Stadtrecht bleibt auf Deutschland beschränkt (`--town-rights scripts/data/germany.geojson`). Im Ausland gilt ein Ort ab 10 000 Einwohnern als Stadt, weil der Klassenbaum von Wikidata dort auch kleine Gemeinden zur Stadt macht.

## Landschaft

Die Landschaft im Tourflug und auf der Tasse besteht aus zwei Teilen:

- Die Landbedeckung kommt aus ESA WorldCover 2021. Die 15 Kacheln `N42/N45/N48 × E003–E015` wurden einmal von der S3-Ablage der ESA geladen.
- Die Grunddaten kommen aus OpenStreetMap. Geofabrik und Overpass waren aus der Bauumgebung nicht erreichbar, und download.openstreetmap.fr hat keinen Auszug für Slowenien. Deshalb wurde der Europa-Auszug von openstreetmap.fr (Stand 3. Dezember 2026, 41 GB) einmal durchgeströmt und dabei mit osmium auf den Kasten 5,2–17,9° O, 43,1–49,6° N zugeschnitten. Gespeichert wurde nur der Zuschnitt, der Europa-Auszug selbst nie, dafür reichte der Platz nicht.

`build_landscape_de.py details --within scripts/data/alpen.geojson` schreibt nur die Zellen, die das neue Gebiet mit 20 km Rand berühren und Daten enthalten. Das sind 528 Zellen, 464 davon neu. Die übrigen 64 Zellen liegen an der deutschen Südgrenze und hatten schon vorher Grunddaten aus dem Deutschland-Auszug. Sie wurden aus dem Europa-Zuschnitt neu gebaut, damit sie auch den österreichischen und schweizerischen Teil enthalten. 50 davon haben sich dabei geändert, 14 sind byte-gleich geblieben. Ihr deutscher Teil hat damit den Stand 3. Dezember statt 5. Dezember 2026.

Wege, Ortsstraßen und gewöhnliche Häuser kommen wie bisher beim Tourflug von VersaTiles. Das gilt jetzt auch in den Alpenländern.

## Größen

| Teil | vorher (0.84) | jetzt (0.85) |
|---|---|---|
| Höhen | 13 316 Kacheln, 222 MB | 20 886 Kacheln, 417 MB |
| Ziele | 46 083 Ziele, 76 Kacheln, 8,6 MB | 69 974 Ziele, 109 Kacheln, 13,1 MB |
| Ortsnamen | 99 813 Orte, 743 Kacheln, 9,8 MB | 182 057 Orte, 1 172 Kacheln, 17,6 MB |
| Landbedeckung | 801 Zellen, 146 MB | 1 263 Zellen, 243 MB |
| OSM-Grunddaten | 716 Zellen, 48 MB | 1 180 Zellen, 94 MB |

Pro Standort lädt die App unverändert etwa 6–8 MB, weil sie nur die Kacheln der Umgebung holt. Das Repository wächst um etwa 356 MB (340 MiB) und 8 958 Dateien, auf 826 MB in 24 936 Dateien unter `public/`. Für Vercel ist die Zahl der Dateien das größere Risiko als die Größe: Die Vorschau-Deployments von Teil 2 und Teil 3 (rund 24 900 Dateien) waren nach 52 und 42 Sekunden fertig und lieferten neue Kacheln aus, ein Limit wurde nicht erreicht. Die Produktion ist unverändert, weil nichts gemergt ist.

## Bewusst offen

- **Abnahme auf echten Geräten.** In den Alpen ist BergFuchs noch nicht vor Ort mit einem Handy geprüft. Geprüft sind die Daten über Golden Tests und die Anzeige im Browser am Rechner.
- **Namen.** Wikidata hat in Norditalien und Slowenien weniger kleine Gipfel als OpenStreetMap. Wie vollständig die Beschriftung in den Bergen dort wirkt, zeigt erst die Nutzung. OSM-Gipfel gibt es wie bisher nur um Garmisch.
- **Zweisprachige Gebiete.** In Südtirol gilt der deutsche Name, wenn Wikidata einen führt. Doppelnamen wie „Bozen – Bolzano“ zeigt BergFuchs nicht.
- **Sprachen der App.** Die Oberfläche bleibt deutsch.
- **Größe des Repositorys.** Wenn das Repository für Vercel oder GitHub zu groß wird, ist der Weg aus `PLAN-DEUTSCHLAND.md` vorgesehen: die Daten auf einen eigenen Speicher legen und nur die Basis-URLs in `regions.json` ändern. Für den Tourflug müsste dazu noch `TERRAIN_URL` konfigurierbar werden.
