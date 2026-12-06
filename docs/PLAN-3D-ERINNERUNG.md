# Plan: Tourflug in 3D und persönliche Erinnerungen (Entscheidungsvorlage)

Stand: 6. Dezember 2026 · Ausgangspunkt: Prototyp 0.19 (`main` bei `718c45d`) · Vorgänger: [`PLAN-WEITERENTWICKLUNG.md`](PLAN-WEITERENTWICKLUNG.md), Schritte 1–7 umgesetzt

**Status: Entscheidungsvorlage, Phase 1 (1a und 1b) umgesetzt (Prototyp 0.22), Versuch von Phase 2 gebaut (Videolabor, 0.24), Tests auf S24 und iPhone gemacht: zwei Fehler gefunden, mit 0.25 gehen Weg A mit Ton auf beiden und das Weiterleiten an WhatsApp auf dem S24, Beispieltour durch eine aus OpenStreetMap berechnete ersetzt (0.26), Tourflug als Video speichern und teilen mit Privatzone um Start und Ziel (0.27, auf Handys noch nicht geprüft), Phase 3 als Versuch: Fotos im Tourflug mit zwei Übergängen zum Vergleichen, auch im Video (0.28; laut Nutzer funktioniert alles, auch auf dem iPhone; Vorzug für „Ins Bild fliegen“), Phase 4 Schritt 1: Fotos ordnen sich nach Aufnahmezeit und Ort selbst ein (0.30, nur mit Testfotos geprüft), Landschaftsebenen als Versuch an der Partnachklamm: Landbedeckung, Gewässer, Wege, Brücken und Häuser, umschaltbar (0.31, nur in der Arbeitsumgebung geprüft), Phase 4 Schritt 2: regelbasierter Regisseur und 30-Sekunden-Erinnerungsfilm als Video (0.32, nur in der Arbeitsumgebung geprüft), Landschaftsebenen Schritt 2: ganz Deutschland mit Landbedeckung, Gewässern, Hauptstraßen, Bahn, Brücken und markanten Gebäuden (0.33, nur in der Arbeitsumgebung geprüft).** Für die Vorlage wurde der Code gelesen, die Tests und der Build wurden ausgeführt, und die Größe der Bibliotheken wurde gemessen.

**Stand der Umsetzung (0.22):**
- **Umgesetzt, Phase 1a „Landschaft“ (0.21):** 3D-Landschaft Garmisch mit Zugspitze, Alpspitze und Wank, damals unter „Am Schreibtisch testen“ und über `#tourflug` erreichbar (seit 1b ersetzt durch die Beispieltour).
  - Gelände aus dem vorhandenen Höhenpaket im Horizont-Worker (Anfrage `grid`): in der Mitte 30-m-Gitter auf 13 × 14 km, außen gröber bis 45 km.
  - Shader mit Farben nach Höhe und Steilheit, Licht, Dunst und Himmel wie im Panorama, Erdkrümmung.
  - Freies Drehen, Zoomen und Verschieben, Ankunftsflug, Rundflug, Startansicht, Messanzeige.
  - three.js nur im nachgeladenen Teil, nicht im Vorab-Cache, Aufräumen beim Schließen.
- **Gemessen in der Arbeitsumgebung (Software-Grafik, Bildraten nicht aussagekräftig):**
  - Nachlade-Teil 540 KB (136 KB gzip). Das Hauptbundle wächst um 1,4 KB, der Worker um 3 KB.
  - 27 Kacheln, rund 538.000 Punkte und 1,07 Mio. Dreiecke, etwa 26 MB Puffer.
  - Daten und Netz in unter 0,5 s bei Kacheln im Cache.
  - Nach fünfmal Öffnen und Schließen bleibt kein Canvas zurück, und der JS-Speicher bleibt gleich.
- **Umgesetzt, Phase 1b „Tourflug“ (0.22):** Die 3D-Landschaft liegt jetzt um die jeweilige Tour; die Garmisch-Landschaft aus 1a ist in der Beispieltour aufgegangen.
  - `tourFrame`: Gitter um die Tour, Kern mindestens 13 × 13 km mit 30 m, für lange Touren größer und gröber (Grenze 600.000 Punkte), Übersicht mit Blick zu den Bergen, im Hochformat weiter weg.
  - `drape` und `tourLine`: Linie auf der gezeichneten Oberfläche (dreiecksgenau), Band fester Bildschirmbreite, verdeckt gestrichelt, Start- und Zielmarken mit Schild.
  - `flightPath` mit Tests: Drohnenfahrt von hinten und oben, geglättete Richtung, Neigung vor Bergen, freie Sicht, sanftes Anfahren und Bremsen, Dauer 25 bis 80 s.
  - Steuerung: Pause/Weiter, Neustart, Übersicht, Schieber mit Kilometern; Drehen und Zoomen während und nach dem Flug.
  - Einstiege: Startseite bei den Touraktionen, Ansicht am Rechner, Beispieltour unter „Weitere Orte und Tourflug“ (bis 0.28 „Am Schreibtisch testen“), Adressen `#tourflug` und `#tourflug=<Tour>`.
  - Beispieltour Partnachklamm und Graseck (6,4 km, ohne Zeitstempel und Metadaten). Bis 0.25 war das eine Komoot-Tour, die fälschlich als Export des Autors galt; seit 0.26 ist es eine aus OpenStreetMap-Wegen berechnete Runde (siehe unten).
- **Gemessen für 1b in der Arbeitsumgebung (Software-Grafik):**
  - Nachlade-Teil 558 KB (141 KB gzip). Das Hauptbundle wächst gegenüber 0.21 um 1,7 KB (0,6 KB gzip).
  - Beispieltour: 23 Kacheln, 514.000 Punkte, 1,03 Mio. Dreiecke, Linie 950 Punkte, Flug 34 s. Eine künstliche 47-km-Fahrt: 65 Kacheln, 342.000 Punkte, Gitter 90 m, Flug 80 s.
  - Nach fünfmal Öffnen und Schließen bleibt kein 3D-Fenster zurück, und der JS-Speicher bleibt gleich (41–42 MB).
  - Ohne Netz geht der Tourflug für die Beispieltour und für eine eigene Tour, wenn er einmal mit Netz geöffnet war.
- **Abweichung vom Plan:** kein Knopf im Tourblatt der Live-Ansicht. Dort laufen Kamera und Sensoren; 3D zusätzlich wäre zu viel für Akku und Speicher. Unterwegs geht es über die Startseite.
- **Phase 1 auf Geräten:** Der Nutzer hat den Tourflug mit Musik und Abspann (0.23) auf dem Samsung Galaxy S24 und einem iPhone ausprobiert: läuft. Bildraten und Speicher sind dort nicht gemessen.
- **Gebaut, Phase 2 „Videoexport-Spike“ (0.24):** das Videolabor unter `/?labor=video` (Abschnitt 8, Ergebnisse in 8.5).
- **Erste Gerätetests (6. Dezember 2026), Korrekturen in 0.25:**
  - Weg A ist auf dem S24 und dem iPhone schnell (Hardware-H.264 und AAC).
  - Auf dem iPhone fehlte der Ton. Die Ursache ist gefunden und behoben, auf dem Gerät aber noch nicht bestätigt.
  - Auf dem S24 brach ein Weg-A-Video in WhatsApp nach etwa 3 s ab.
  - Einzelheiten in 8.5.
- **Zweite Gerätetests (6. Dezember 2026, Labor ab 0.25):**
  - iPhone: Weg A hat Ton. Der Fehler ist auf dem Gerät behoben.
  - S24, Weiterleiten an WhatsApp: Weg A geht, jetzt bricht Weg B nach etwa 3 s ab (umgekehrt zu 0.24).
  - Ergebnis von Phase 2: Weg A ist der Weg für den Export; Empfehlung, Weg B nicht weiterzuverfolgen. Einzelheiten in 8.5.
- **Korrektur 0.26, Beispieltour:** Die bisherige Datei stammte aus einer Komoot-Tour, die nicht der Autor geplant oder gelaufen hat; „Komoot-Export des Autors“ war falsch. Ersetzt durch eine eigene Linie: `scripts/build_demo_tour.py` berechnet den kürzesten Weg über begehbare OSM-Wege zwischen Skistadion, Kasse der Klamm, Stausee, Graseck und Klammhaus (© OpenStreetMap-Mitwirkende, ODbL; die Linie ebenfalls). Die alte Datei bleibt in der Git-Geschichte, ausgeliefert wird sie nicht mehr.
  - Gemessen in der Arbeitsumgebung: 6,3 km in der App, Flug 34 s, 23 Kacheln, 514.000 Punkte, Linie 929 Punkte. Die Messwerte von 1b und die Gerätetests von 0.24 gelten für die alte Linie; sie war fast gleich lang.
- **Umgesetzt, Videoexport des Tourflugs (0.27):** 🎬 in der Leiste des Tourflugs, für die Beispieltour und jede eigene Tour.
  - Nur Weg A (WebCodecs, eigener Muxer), wie in 8.5 empfohlen. Ohne H.264 in WebCodecs gibt es keinen Knopf. Weg B bleibt nur im Labor.
  - Wahl: Musik, Tourname im Bild, „Start und Ziel verbergen“ (Privatzone in einfacher Form, Abschnitt 10). Fortschritt mit Abbrechen, Bildschirm bleibt an.
  - Pflicht-Vorschau (Abschnitt 11): Speichern und Teilen erst, wenn das Video läuft. Neutraler Dateiname, keine Metadaten.
  - Die Bausteine kamen aus dem Labor: `makeMp4` in `src/video/encode.ts`, `FlightClip` mit Ausschnitt der Linie, `sliceLine` in `drape.ts`, `privateRange` in `src/flight/privateZone.ts`.
  - Musikrechte für geteilte Videos geprüft (Abschnitt 12).
  - Gemessen in der Arbeitsumgebung (Software-Grafik): Beispieltour 34 s, 19,9 MB; mit Privatzone 32 s, 18,5 MB. ffmpeg dekodiert fehlerfrei. Auf Handys nicht geprüft.
  - Befund an einer echten Runde von 0,9 km: Sie liegt fast ganz im 400-m-Kreis um den Start, das Verbergen ist dort gesperrt, und der Hinweis sagt, dass Start und Ziel zu sehen sind. **Offen:** ein kleinerer Radius für kurze Touren?
- **Umgesetzt, Phase 3 als Versuch (0.28):** Fotos im Tourflug, wie in Abschnitt 9 beschrieben.
  - 📷 oben im Tourflug: bis zu drei Fotos, Kopie mit höchstens 1600 px im Canvas, HEIC-Hinweis. Die Originale werden nur gelesen.
  - Zuordnung von Hand: Schieber an die Stelle, dann „Hierher“. Gelbe Marken an der Linie.
  - Im Flug ein Halt an jedem Foto (`photoTimeline`: 1,6 s bremsen, 2,8 s halten, 1,6 s anfahren).
  - Beide Übergänge aus 9.2 gebaut und im Blatt umschaltbar: „Ins Bild fliegen“ (`photoPose`, Karte in der Sichtlinie, Kamera fliegt bis bildfüllend hinein) und „Überblenden“ (`photoFade`).
  - Nur für die Sitzung (E7). Auch im Video, wählbar; Fotos in der Privatzone fallen weg.
  - Geprüft in der Arbeitsumgebung mit Testbildern.
  - **Rückmeldung des Nutzers nach dem Ausprobieren (6. Dezember 2026), ohne kopierten Bericht:**
    - „Funktioniert alles.“ Auf dem iPhone ebenfalls; die Fotoauswahl hat dort ohne HEIC-Hinweis funktioniert.
    - Hochkantfotos stehen offenbar richtig („glaube ich“).
    - Übergang: schwer zu entscheiden, „ins Bild fliegen ist, glaube ich, super“. Damit bleibt „Ins Bild fliegen“ die Vorgabe, „Überblenden“ bleibt wählbar (E10).
    - Nicht einzeln berichtet: welches Android-Gerät, Videos mit Fotos, große Fotos auf schwachen Handys.
- **Umgesetzt, Phase 4 Schritt 1 (0.30): Fotos ordnen sich selbst ein** (Abschnitt 10).
  - GPX-Zeiten werden gelesen; beim Laden entsteht ein Zeitprofil (Meter entlang der gespeicherten Tour gegen Zeit), gespeichert mit der Tour im Feld `t`. Alte Touren bleiben lesbar, Link, QR-Code und GPX-Export enthalten keine Zeiten.
  - Eigener EXIF-Leser für JPEG: Aufnahmezeit mit Zeitzone, GPS-Ort und GPS-Uhr.
  - Zuordnung mit „sicher“, „unsicher“ (gelb markiert, „bitte prüfen“) oder „keine“, jeweils mit Grund; „Hierher“ korrigiert.
  - Geprüft mit Unit-Tests, mit Fotos, die Pillow mit EXIF geschrieben hat, und im Browser an einer selbst aufgezeichneten Runde von 0,9 km (nicht im Repository). Mit echten Handyfotos nicht geprüft.
- **Umgesetzt, Landschaftsebenen Schritt 1 (0.31): Wald, Wasser, Wege und Häuser an der Partnachklamm** (Abschnitt 6.4, Landschaftsebenen).
  - Schalter „Nur Relief / Mit Landschaft“ im Tourflug, gilt auch für das Video; Quellen unten im Bild, im Abspann und im Video.
  - Daten vom eigenen Server, gebaut aus ESA WorldCover (CC BY 4.0) und OpenStreetMap (ODbL), nur für das Versuchsgebiet.
  - Geprüft mit Unit-Tests, im Browser (Desktop und S24-Größe, Software-Grafik) und mit einem Video der Beispieltour. Auf echten Handys nicht geprüft.
- **Umgesetzt, Phase 4 Schritt 2 (0.32): Regisseur und Erinnerungsfilm** (Abschnitt 10, Regisseur und Zeitleiste).
- **Umgesetzt, Landschaftsebenen Schritt 2 (0.33): ganz Deutschland, mit Abweichung im Umfang** (Abschnitt 6.4, Landschaftsebenen).
  - Landbedeckung und Grunddaten aus OpenStreetMap in Zellen von etwa 25 × 25 km; geladen werden nur die Zellen um die Tour.
  - Abweichung: Straßen in Orten, Feld- und Waldwege, Pfade und gewöhnliche Häuser fehlen außerhalb der Partnachklamm, weil sie für Deutschland weit über ein Gigabyte wären.
  - Geprüft mit Unit-Tests (auch gegen die ausgelieferten Dateien), im Browser mit drei ausgedachten Touren (Bastei, Göttingen, 40 km Göttingen–Kassel) und der Beispieltour, dazu ein Erinnerungsfilm. Auf echten Handys nicht geprüft.
  - In der Videokarte vorgewählt: „Erinnerungsfilm, 30 s“ in fünf Akten (Auftakt, Reise, Höhepunkt, Finale, Abspann); „Ganzer Tourflug“ bleibt wählbar.
  - Höhepunkt ist der höchste Punkt, bei flachen Rundtouren der Umkehrpunkt, sonst die Mitte; Abspann mit Logo, Name, Länge, Anstieg und höchstem Punkt; höchstens drei Fotos mit kurzem Halt.
  - Geprüft mit Unit-Tests (freie Sicht, ruhige Kamera an allen 900 Bildern über einem künstlichen Gebirge) und mit zwei Filmen der Beispieltour im Browser (Software-Grafik), einer mit drei Testbildern und verborgenem Start und Ziel. Auf Handys nicht geprüft.
- **Nicht umgesetzt:** der Rest von Phase 4 („Meine Erinnerungen“, weitere Musikstücke, Abweichung der Kamerauhr, Szenen aus steilen Abschnitten und Aussichtspunkten); Landschaftsebenen für ganz Deutschland (Schritt 2).

**Leitidee:** BergFuchs – Entdecke die Welt. Erlebe deinen Weg. Teile deine Geschichte.
„Komoot zeichnet deinen Weg auf. BergFuchs erzählt deine Geschichte.“

## Kurzfassung

- **Ziel und Reihenfolge:** Die langfristige Vision bleibt vollständig (Abschnitt 1). Geändert werden nur die Reihenfolge und der Umfang der Schritte. Es gibt vier Phasen, jede mit einem eigenen, überprüfbaren Erfolg:
  1. Tourflug
  2. Videoexport-Spike
  3. Erster Erinnerungsmoment
  4. Automatisierung
- **Grundlage ist vorhanden:**
  - Das Höhenpaket, der Lader `TerrainPack` mit `loadArea`/`loadPoints`, der Sampler, der Rechen-Worker und die Tourgeometrie tragen eine echte 3D-Landschaft ohne zweites Höhenmodell.
  - Die Farbwelten von Reliefkarte und Panorama lassen sich direkt übernehmen.
- **Empfehlung für die 3D-Technik:** Three.js (r187, MIT).
  - Es wird nur bei Bedarf geladen, mit eigenen Shadern für den BergFuchs-Look.
  - Gemessen: 137 KB gzip für eine Minimal-Szene. MapLibre GL JS braucht rund 450 KB gzip.
  - Alles, was Gelände, Tour und Kamerafahrt berechnet, liegt in reinen, testbaren Modulen ohne Three.js. Damit bleibt ein späterer Wechsel des Renderers möglich.
- **Eine Grundlage für beides:** Tourflug und späterer Film nutzen dieselbe Szene und dieselbe Kamerafunktion `cameraAt(t)`. Interaktiv läuft die Uhr in Echtzeit, beim Export Bild für Bild (t = i/30).
- **Datenschutz beim Export ist verbindlich:**
  - Kopien enthalten keine Metadaten.
  - Die Originale bleiben unberührt.
  - Vor dem Teilen gibt es immer eine Vorschau.
  - Privatzonen sind im Aufbau von Anfang an vorgesehen (Abschnitt 10).
- **Vor Phase 1 zu entscheiden:** neun Punkte, jeweils mit Empfehlung (Abschnitt 14). Der wichtigste betrifft die **Beispieltour**: Im Repository gibt es noch keine GPX-Datei für die Demo.

---

## 1. Die Vision (unverändert)

BergFuchs wird vom Werkzeug zur Landschaftserkennung zum Begleiter für Wanderungen, Radtouren und persönliche Abenteuer, mit drei verbundenen Erlebniswelten.

| Welt | Wann | Was |
|---|---|---|
| **Entdecken** | vor der Tour | geplante Touren ansehen, Landschaften virtuell erkunden, die Aussicht künftiger Gipfel erleben, Höhenprofile verstehen, Vorfreude |
| **Erleben** | während der Tour | Gipfel erkennen, Gratlinie einrasten, den eigenen Weg in der Landschaft sehen, Kamera ↔ Reliefkarte, Sonne, Mond, Sterne und Planeten, offline unabhängig |
| **Erinnern** | nach der Tour | die Tour erneut erleben, in 3D durch die Landschaft fliegen, eigene Fotos mit der Tour verbinden, einen eigenen 30-Sekunden-Film erzeugen, speichern und teilen |

Der Schwerpunkt der nächsten Entwicklungsstufe ist **Erinnern**.

**Typischer Ablauf, ohne Konkurrenz zu Komoot:**
1. Tour planen, etwa mit Komoot, und unterwegs aufzeichnen.
2. Fotos machen.
3. Die GPX-Datei exportieren und in BergFuchs laden.
4. Fotos hinzufügen.
5. BergFuchs erzeugt den 3D-Film, der Nutzer speichert oder teilt ihn.

BergFuchs bleibt anbieterunabhängig und braucht keine Komoot-API. Es gibt keine eigene Tourenplanung, keine Aktivitätsaufzeichnung und kein soziales Netzwerk.

**Die zehn Wow-Momente:**
1. Die Landschaft bekommt Namen.
2. Die Gratlinie rastet ein.
3. Eine Handbewegung macht aus der Kamera die Reliefkarte.
4. Der eigene Weg erscheint in der Landschaft.
5. Die Aussicht des nächsten Gipfels zu Hause erleben.
6. Die GPX-Tour wird zur 3D-Landschaftsreise.
7. Die virtuelle Landschaft geht ins eigene Foto über.
8. Aus der Tour entsteht automatisch ein Film.
9. Freunde und Familie erleben das Abenteuer mit.
10. Die Erinnerungen bleiben dauerhaft beim Menschen.

Die Momente 1–4 gibt es schon. Phase 1 bringt Moment 6 und den Grundstein für 5. Phase 3 bringt Moment 7, Phase 4 die Momente 8–10.

**Später:** fünf offizielle Produkttrailer von je etwa 30 Sekunden:
- „Welcher Berg ist das?“
- „Dein Weg wird sichtbar“
- „Zwei Welten. Eine Bewegung.“
- „Morgen bin ich dort“
- „Stunden voller Abenteuer. 30 Sekunden voller Erinnerungen.“

Dazu kommt eine gemeinsame FuchsWelt-Erlebnisplattform. Beides gehört nicht zu den Phasen 1–4.

Eine Tour. 30 Sekunden. Deine Geschichte. · 🦊 FuchsWelt – Die Welt mit anderen Augen sehen.

## 2. Grundsätze

**Übergeordnet:**
- Kostenlos, quelloffen, ohne Registrierung, Konto, Abo oder Bezahlschranke.
- Keine Grenze bei der Zahl der Filme.
- Local first, ohne Cloud-Verarbeitung.
- Keine generative KI, keine kostenpflichtigen APIs, keine Tracking-Dienste.
- Vorhandene Komponenten wiederverwenden, alle bestehenden Funktionen erhalten.
- Neue Module nur bei Bedarf laden.
- Technische Grenzen ehrlich dokumentieren.
- Keine ungefragte Änderung am Produktionsdeployment.

**Die Grundregeln aus [`PLAN-WEITERENTWICKLUNG.md`](PLAN-WEITERENTWICKLUNG.md) gelten weiter:**
- **Strom sparen:** Der Tourflug zeichnet nur, solange er läuft oder bedient wird. Im Stillstand gibt es keine Bildschleife.
- **Alles bleibt lokal.**
- **Gipfelnamen haben Vorrang.**
- **Neue Daten** nur mit geprüfter Lizenz.
- **Jeder Schritt** bekommt Tests, eine Prüfung im Browser, README, Antworten im Info-Fenster und einen eigenen PR. Gemergt wird erst nach Freigabe.

**Ehrliche Genauigkeit:** Das feinste Raster des Höhenpakets misst etwa 26 m. Bäume, Häuser, schmale Wege und Felsdetails kann die 3D-Landschaft nicht zeigen. Sie wirkt gezielt stilisiert, nicht fotorealistisch, und sagt das auch (Abschnitt 6.3).

**Hosting:**
- Der Tourflug lädt dieselben Höhenkacheln wie Karte und Panorama, über den vorhandenen Service-Worker-Cache.
- Es gibt keine neuen Daten auf dem Server und keine Kosten pro Film.

## 3. Namensgebung (Vorschlag, endgültig später)

| Was | heute | Vorschlag |
|---|---|---|
| Produktdemonstration (`src/film/`, Knopf „Film“ in der Kopfzeile, Titel „BergFuchs in zwei Minuten“) | „Film“ | **„BergFuchs kennenlernen“** |
| Interaktive 3D-Ansicht einer Tour | – | **„Tourflug“** (Knopf: „🦊 Tourflug“) |
| Persönlicher 30-Sekunden-Film | – | **„Mein Abenteuerfilm“** |
| Lokale Sammlung | – | **„Meine Erinnerungen“** |

- **Umbenennung der Demonstration:** Empfohlen ist die Umbenennung in der Oberfläche, sobald es „Mein Abenteuerfilm“ gibt (Phase 4). Vorher kollidiert „Tourflug“ mit nichts.
- **Namen im Code:** Der Code bleibt englisch, wie bisher (`tour`, `desk`, `sky`). `src/film/` bleibt die Produktdemonstration. Neue Ordner heißen nicht „film“ (Abschnitt 6).

## 4. Was schon da ist (Bestandsaufnahme)

### 4.1 Geprüfter Zustand

| Prüfung | Ergebnis |
|---|---|
| Vitest | 45 Dateien, **373 Tests grün** |
| `tsc -b` und `pnpm build` | ohne Fehler |
| Hauptbundle | 303 KB, **109 KB gzip** |
| Service Worker | precacht 50 Dateien, **858 KiB** |

Der Service Worker precacht auch nachgeladene Teile, etwa den QR-Leser jsQR (130 KB, 47 KB gzip), weil `globPatterns` alle `.js` erfasst.

### 4.2 Bausteine und ihr Nutzen

| Baustein | Datei | Was er kann | Nutzen |
|---|---|---|---|
| Höhenpaket | `public/data/terrain/de/` | siehe unten | Gelände für den Tourflug, ohne neue Daten |
| Paket-Lader | `src/terrain/tileSource.ts` (`TerrainPack`) | siehe unten | Nah- und Fernbereich des Tourflugs (Phase 1) |
| Sampler | `src/terrain/demSampler.ts` | bilinear, mehrstufig, wählt die Stufe nach Entfernung (0,4 %); `heightAtWorld` für Gitter | Höhengitter für das 3D-Netz |
| Rechen-Worker | `src/terrain/horizon.worker.ts`, `horizonClient.ts` | Anfragen `compute`, `inspect`, `locate`, `relief`, `path`, `area`, `heights` | neue Anfrage `grid` im selben Worker. Die Tour-Ansicht nutzt eine eigene Instanz und beendet sie beim Schließen. Dasselbe Muster gilt für den Tourflug. |
| Relief-Farben | `src/terrain/reliefMap.ts` | Farbverlauf Tiefland-Grün → Oliv → Sand → heller Fels, Schummerung, Höhenlinien, `toLocal`/`fromLocal` | Palette des Gelände-Shaders, Höhenlinien als Stilmittel |
| Panorama-Farben | `src/desk/panorama.ts` | siehe unten | Luftperspektive und Himmel im 3D-Bild |
| Tourlinie | `src/render/tourLayer.ts`, `tourCamera.ts` | Farbe `#ff4d8d`, Start (grüner Punkt mit weißem Rand), Ziel (Zielflagge); im Kamerabild durchgezogen, wo sichtbar, gestrichelt, wo verdeckt | dieselbe Bildsprache in 3D |
| Tourgeometrie | `src/tour/tour.ts` | `fillHeights`, Vereinfachung (Douglas-Peucker 2 m/6 m), höchstens 6 000 Punkte, `TourGeometry` mit `along`, `at()`, `locate()`, `rest()`, Auf- und Abstieg | Linie aufs Gelände legen, Kamerapfad |
| GPX | `src/tour/gpx.ts` | lat/lon/ele, seit 0.30 auch `<time>`; `writeGpx` (ohne Zeiten) | Phase 4: Zeitstempel *(0.30: Zeitprofil `src/tour/timeProfile.ts`)* |
| Tourspeicher | `src/tour/tourStore.ts` | `localStorage` `bergfuchs.touren.v1`, delta-kodiert, höchstens 30 Touren mit je 30–80 kB | Tourflug für gespeicherte Touren; Phase 4 rückwärtskompatibel erweitern |
| Sicht auf die Tour | `src/tour/tourSight.ts`, `src/terrain/pathSight.ts` | welche Tourpunkte von einem Ort sichtbar sind | Aussichtspunkte für den späteren Regisseur |
| Tour-Ansicht („Karte, Profil, Panorama“) | `src/desk/deskView.ts` | Karte, Profil, Panorama, Hash-Route `#ansicht`, Zurück-Taste, Gesten, eigener Worker | Vorlage für Aufbau und Lebenszyklus der Tourflug-Ansicht |
| Offline | `src/app/offline.ts` | plant und lädt Kacheln entlang einer Tour (Fernsicht 150 km), `keepStorage()` bittet um dauerhaften Speicher | Tourflug funktioniert offline, wenn die Tour offline gespeichert ist |
| Teilen | `src/app/shareFile.ts` (`shareOrDownload`) | Web Share mit Dateien, sonst Download | Phase 2: Video teilen (siehe 13.2, WebKit-Eigenheit) |
| Produktfilm | `src/film/` | Uhr mit Pause und Abbruch (`FilmPlayback`), Musik, Thorsten | Muster für Wiedergabesteuerung; Musikrechte für Nutzerfilme neu prüfen (Abschnitt 11) |
| Himmel | `src/sky/` | Sonnen- und Mondstand lokal | später: Licht wie am Tag der Tour |
| Sicherheitsregeln | `vercel.json` (CSP) | `media-src 'self' blob:`, `worker-src 'self' blob:`, `img-src 'self' data:`, `connect-src 'self'` | Videovorschau als `blob:` ist erlaubt; Fotovorschauen als `<img src="blob:…">` bräuchten `img-src blob:` (Abschnitt 9) |

**Höhenpaket im Detail:**
- Format `bergfuchs-dem-v2`, 13 316 Kacheln, laut Manifest ≈ 222 MB.
- Stufen z12/z10/z8 mit ≈ 26/100/400 m, Puffer 20/100/180 km um Deutschland.
- Je Kachel 256 × 256 Höhen. Dekodiert belegt eine Kachel 128 KB, eine z12-Kachel ist bei 47,5° N etwa 6,6 km breit.

**Paket-Lader im Detail:**
- `loadAround` liefert den Umkreis mit passender Stufe je Entfernung.
- `loadArea` lädt einen Ausschnitt mit Stufe nach Pixelgröße, höchstens 160 Kacheln plus die gröbste Stufe.
- `loadPoints` lädt Kacheln entlang eines Pfads.
- Dazu kommt ein Cache mit Obergrenze.

**Panorama-Farben im Detail:**
- `distanceShade` arbeitet logarithmisch von 1 bis 150 km.
- Die Schichtfarben reichen von nahem Dunkelgrün über Blaugrau bis Hellblau.
- Der Himmelsverlauf geht von `#5f97d0` über `#a9cbe9` nach `#e3eef6`.
- Die Erdkrümmung wird mit `REFRACTION_K` aus `geodesy.ts` berechnet.

### 4.3 Was fehlt

- eine 3D-Bibliothek
- IndexedDB, bisher ungenutzt
- Zeitstempel aus GPX
- EXIF-Auswertung
- Videokodierung und Muxer
- eine **Beispieltour (GPX)** für die Demo

Die bisherigen Demos („Am Schreibtisch testen“) sind Standorte ohne Tour. Echte Wegdaten konnten hier nicht automatisch geholt werden: Der Overpass-Dienst von OpenStreetMap war aus der Arbeitsumgebung nicht erreichbar.

### 4.4 Schwesterprojekte (nur gelesen)

- **SoundFuchs** (MIT):
  - Lokale Geräuschanalyse, keine Musikerzeugung.
  - Gutes Vorbild für Phase 4: IndexedDB über die kleine Bibliothek `idb` mit Schema-Migrationen und Tests (`src/data/db.ts`, `dbMigration.test.ts`).
  - Teilen von Dateien als gewöhnliche Formate, „damit der Empfänger weder SoundFuchs noch ein Spezialformat braucht“.
  - Dort dokumentiert: Manche WebKit-Versionen werfen bei `navigator.canShare({ files })` einen Fehler, statt `false` zu liefern. BergFuchs' `shareOrDownload` fing das nicht ab (Abschnitt 13.2; abgesichert in 0.24).
- **TourFuchs** (MIT): Thorsten-Stimme und Sprechblasen-Demos, dasselbe Muster wie der BergFuchs-Produktfilm.
- **SoundPointer:** AR-Richtungsreferenz aus Geräteorientierung (Quaternion). BergFuchs hat dafür eigene, ausgereiftere Sensorik. Für den Tourflug gibt es nichts zu übernehmen.

## 5. 3D-Technik: Vergleich und Empfehlung

### 5.1 Größen

Gemessen in diesem Repository, minifiziert und mit gzip -9:

| Technik | Lizenz | Größe | Bemerkung |
|---|---|---|---|
| **Three.js 0.187.0** | MIT, keine Abhängigkeiten | **619 KB / 137 KB gzip** | Minimal-Szene: `WebGLRenderer`, `Scene`, `PerspectiveCamera`, `BufferGeometry`, `ShaderMaterial`, `Mesh`; Vite-Build mit Tree-Shaking |
| MapLibre GL JS 6.21.0 | BSD-3-Clause | 1 125 KB / 302 KB gzip + Worker 524 KB / 150 KB gzip | dist-Dateien des npm-Pakets |
| Eigener WebGL2-Renderer | MIT (eigen) | geschätzt 15–30 KB | nicht gemessen |
| Babylon.js, CesiumJS | Apache-2.0 | deutlich größer | nicht weiter verfolgt: Cesium ist auf den Globus und eigene Datendienste ausgelegt, Babylon bringt für unseren Zweck zu viel mit |

### 5.2 Bewertung

| Kriterium | Three.js | MapLibre GL JS | eigenes WebGL2 |
|---|---|---|---|
| Freie Kamera (Drohne, Kino, Umkreisen) | frei | kartenzentriert: Neigung ≤ 85°, Bewegung um einen Kartenmittelpunkt | frei |
| Vorhandenes Höhenmodell nutzen | direkt: eigene Typed Arrays als `BufferGeometry` | erwartet Terrarium-/Mapbox-RGB-PNG-Kacheln; unser Format bräuchte eine Umwandlung über `addProtocol` | direkt |
| Eigene Ästhetik (Höhenfarben, Dunst, Höhenlinien, gestrichelte verdeckte Linie) | eigene Shader | über Style-Spezifikation, begrenzt | eigene Shader |
| Linie auf dem Gelände | selbst bauen (Abschnitt 6.4) | sehr gut, eingebaut | selbst bauen |
| Detailstufen und Kachelverwaltung | selbst bauen (Phase 1 einfach, später Quadtree) | eingebaut | selbst bauen |
| Fotoübergänge, Render-Targets, Videoexport | gut: Render-Targets, Texturen, gleicher Canvas | eingeschränkt | möglich, viel Eigenarbeit |
| Smartphones | WebGL2, breit erprobt | gut | WebGL2, Eigenrisiko (Kontextverlust, Treiber) |
| Größe (Abschnitt 5.1) | mittel | groß | sehr klein |
| Wartung | große Gemeinschaft, häufige Versionen | gut | alles selbst |

### 5.3 Empfehlung

**Three.js**, aus folgenden Gründen:
- Es passt am besten zu freier Kameraführung, eigener Bildsprache, Fotoübergängen (Phase 3) und Videoexport (Phase 2).
- Es übernimmt unsere Höhendaten ohne Umweg.

**So wird es eingebunden:**
- Nur die Kernklassen und eigene Shader.
- Geladen per `import()`, wenn der Tourflug geöffnet wird.
- Die 137 KB gzip fallen nur für Nutzer an, die den Tourflug öffnen (Abschnitt 6.6).

**Absicherung gegen eine Sackgasse:** Netzaufbau, Linie, Kamerafahrt und später Regisseur und Zeitleiste sind reine Module ohne Three.js. Ein Wechsel zu einem eigenen WebGL2-Renderer bliebe möglich, ohne die Planung neu zu schreiben.

**WebGPU:** Für den Prototyp nicht nötig. Three.js hat einen `WebGPURenderer`, den man später prüfen kann. Phase 1 setzt auf WebGL2.

## 6. Vorgeschlagene Architektur

### 6.1 Module

```
src/terrain/      vorhanden: TerrainPack, DemSampler, horizon.worker
  terrainGrid.ts    neu, rein: Höhengitter für einen Ausschnitt (Worker-Anfrage „grid“)
src/flight/       neu, rein, ohne Three.js, mit Vitest getestet
  localFrame.ts     Ortskoordinaten in Metern um die Tourmitte, Erdkrümmung
  terrainMesh.ts    Höhengitter → Positionen, Normalen, Indizes (Typed Arrays), Randschürzen
  drape.ts          Tour aufs Gelände legen (verdichten, Höhe aus demselben Gitter, Versatz)
  flightPath.ts     Kamerafahrt als Funktion der Zeit: cameraAt(t) → Position, Blickziel
  (Phase 4: director.ts – Regisseur, timeline.ts – Zeitleiste des Films)
src/scene3d/      neu, Three.js, nur bei Bedarf geladen
  tourFlight.ts     die Ansicht: Laden, Steuerung, Lebenszyklus, Aufräumen
  landscape.ts      Gelände-Material (Shader), Himmel, Dunst
  tourLine.ts       pinke Linie (sichtbar durchgezogen, verdeckt gestrichelt), Start, Ziel
src/video/        Phase 2: capabilities.ts, mp4.ts (Muxer), encoder.ts (WebCodecs), recorder.ts (MediaRecorder)
src/memories/     Phase 3/4: photos.ts (Import, verkleinerte Kopien ohne Metadaten), store.ts (IndexedDB)
```

**Trennung:**
- Datenzugriff in `terrain/`.
- Geometrie und Kameraführung in `flight/`.
- Darstellung in `scene3d/`.
- Kodierung und Export in `video/`.
- Fotos und Speicher in `memories/`.
- Oberfläche in `scene3d/tourFlight.ts` und den vorhandenen UI-Modulen.

Szenenplanung und Zeitleiste kennen nur `cameraAt(t)` und Datenobjekte, keinen Renderer.

### 6.2 Datenfluss im Tourflug

```
Tour (TourGeometry)
  → Begrenzungsrahmen + Rand
  → Worker „grid“ (TerrainPack.loadArea + DemSampler)
      → Höhengitter nah (fein) und fern (grob)
  → terrainMesh: Positionen/Normalen/Indizes (Typed Arrays, im Worker, übertragen ohne Kopie)
  → Three.js BufferGeometry + Gelände-Shader
Tour → drape (Höhen aus demselben Gitter) → Linie, Start, Ziel
Tour + Gelände → flightPath → cameraAt(t) → Kamera
```

### 6.3 Koordinaten, Netz und Detailstufen (Phase 1)

**Koordinaten:**
- Ortssystem in Metern um die Tourmitte: x nach Osten, y nach oben, z nach Süden (Three.js-Konvention).
- Float32 reicht: Auf 100 km liegt die Auflösung unter einem Zentimeter.
- Die Erdkrümmung wird beim Netzbau eingerechnet (Absenkung d²/2R · (1 − k), mit `REFRACTION_K` wie im Panorama). Ferne Gipfel sinken dadurch so ab, wie man sie sieht.

**Zwei feste Ringe statt sichtabhängiger Detailstufen** (einfach und robust für den ersten Tourflug):
- **Nahbereich:**
  - Rahmen der Tour plus 3 km.
  - Rasterweite = max(26 m, Ausdehnung / 384), höchstens etwa 150 000 Punkte.
  - Für die Wank-Demo (etwa 10 × 10 km) ergibt das das volle 26-m-Raster.
  - In Kacheln von 64 × 64 Zellen geteilt, damit Three.js Unsichtbares wegschneiden kann (Frustum Culling).
- **Fernring:**
  - bis etwa ±50 km, Rasterweite etwa 250 m (z10/z8), mit Loch über dem Nahbereich.
  - Randschürzen (kurze senkrechte Wände nach unten) verdecken Ritzen an der Naht.
  - Der Dunst blendet den Rand aus.
- **Lange Touren** (etwa 60 km Radtour) bekommen im Nahbereich ein gröberes Raster, um 120 m. Das ist eine ehrlich dokumentierte Grenze von Phase 1.
- **Sichtabhängige Detailstufen** (Quadtree-Kacheln mit Schürzen, CDLOD) folgen später.

**Geschätzter Speicher für die Demo:**
- Nahbereich ≈ 150 000 Punkte, Fernring ≈ 150 000 Punkte.
- Positionen und Normalen 24 Byte je Punkt, dazu Indizes. Das sind zusammen **≈ 15 MB Grafikspeicher**.
- Im Worker liegen kurzzeitig etwa 40 dekodierte Kacheln (≈ 5 MB). Sie werden nach dem Netzbau freigegeben.

Das sind Schätzungen. Gemessen wird in Phase 1 (Abschnitt 7).

**Ehrlicher Hinweis in der Ansicht:** „Gelände aus dem Höhenmodell, etwa 26 m Raster. Bäume, Häuser und Wege sind nicht dargestellt.“

### 6.4 Die BergFuchs-Landschaft

**Gelände-Shader:**
- Höhenfarben nach der Relief-Palette (Tiefland-Grün → Oliv → Sand → heller Fels).
- In den Alpen über etwa 2 300 m und an flachen Stellen ein zarter Schnee-Ton, an steilen Flanken Fels.
- Weiche Schattierung: Licht von links oben, wie bei der Reliefkarte, plus Himmelslicht. Später auch der echte Sonnenstand des Tourtags aus `src/sky/`.

**Luftperspektive und Himmel:**
- Mit der Entfernung zur Kamera verblassen die Farben zu den Schichtfarben des Panoramas (Grün → Blaugrau → Hellblau). So entstehen gestaffelte Gebirgszüge.
- Der Himmel nimmt den Verlauf des Panoramas.
- In der Ferne liegt dezenter Dunst.

**Weitere Stilmittel:**
- Feine Höhenlinien als zurückhaltendes Stilmittel, abschaltbar.
- Keine Satellitenbilder, kein graues Drahtgitter.

**Landschaftsebenen (Wunsch des Nutzers vom 6. Dezember 2026: „wo Flüsse und Brücken sind, wichtige Häuser, vielleicht sogar Gebüsch und Natur“, wählbar „nur Relief“ oder mit den anderen Sachen):**
- **Schritt 1, umgesetzt als Versuch (0.31), nur rund um die Partnachklamm** (die 72 Kacheln der Landbedeckung sind seit 0.33 durch die Zellen von Schritt 2 ersetzt, die Details der Klamm bleiben):
  - Landbedeckung aus ESA WorldCover 10 m 2021 v200 (CC BY 4.0, elf Klassen wie Wald, Grasland, Fels, Schnee, Wasser) für rund 24 × 24 km: 72 PNG-Kacheln in Web Mercator, Zoom 13, je Pixel die Klasse (316 KB). Die Farben passen zu denen des Reliefs.
  - Aus OpenStreetMap (ODbL) für 6 × 7,5 km um die Klamm: Flüsse, Bäche und Seen, Straßen, Wege und Pfade, Bahn, 118 Brücken und 6805 Gebäude mit Höhe und Art, ohne Namen und Kennungen, in Millionstel Grad als Differenzen (733 KB, gepackt etwa 280 KB). Geladen einmalig über die OSM-API in neun Ausschnitten; `scripts/build_landscape.py` baut beides nur mit Python-Standardbibliothek und Pillow.
  - Im Tourflug zwei Bilder auf dem Gelände (weit 12 m, nah etwa 3,6 m pro Pixel), Häuser als Blöcke mit flachem Dach, Brücken als Decks von Ufer zu Ufer. Laden 0,3 s, Aufbau 0,9 s, 110.423 Dreiecke zusätzlich (Arbeitsumgebung).
  - Schalter „Nur Relief / Mit Landschaft“, gespeichert auf dem Gerät, gilt auch für das Video. Die Quellen stehen unten im Bild, im Abspann und am Ende des Videos.
- **Schritt 2, umgesetzt (0.33), mit Abweichung im Umfang:** ganz Deutschland (Wunsch des Nutzers: „Phase 3 komplettieren für ganz Deutschland“).
  - Zellen: die Web-Mercator-Kacheln von Zoom 10 (etwa 25 × 25 km) unter dem Höhenpaket, Deutschland mit 20 km Rand, 801 Zellen. Die App holt nur die Zellen um die Tour (bei kurzen Touren zwei bis vier), danach liegen sie im Service Worker.
  - Landbedeckung: ESA WorldCover aus 16 Kacheln, je Zelle ein verlustfreies WebP mit 2048 × 2048 Pixeln (etwa 12 m), zusammen 146 MB. WebP statt PNG spart rund 30 %.
  - Grunddaten aus OpenStreetMap (Deutschland-Auszug von download.openstreetmap.fr, Stand 5. Dezember 2026; die Geofabrik brach die Verbindung ab): Flüsse, Bäche, Kanäle, Seen und breite Flüsse, Hauptstraßen von der Autobahn bis zur Kreisstraße, Bahnstrecken, alle Brücken und 100 000 markante Gebäude (Kirchen, Kapellen, Burgen, Türme, Berghütten, Mühlen). Eigenes Binärformat je Zelle (Varints, 1/100 000 Grad, 1,5 m vereinfacht, gzip), zusammen 48 MB in 716 Zellen. `scripts/build_landscape_de.py` baut beides in etwa 12 Minuten (Python mit numpy, Pillow, pyosmium, shapely).
  - Abweichung vom Wunsch „alles“: Gemessen an Göttingen, Leipzig und dem Schwarzwald brauchen alle Wege und Häuser etwa 2,8 KB je km², für Deutschland weit über ein Gigabyte; das passt nicht in das Repository und auf den Server. Gebaut ist daher, was aus der Drohnenhöhe am meisten zählt (Grunddaten, etwa 0,2 KB je km²). Weitere Ebenen (Straßen, Wege, alle Häuser) können als eigene Dateien je Zelle dazukommen, ohne die vorhandenen neu zu schreiben; das Manifest führt sie als Liste.
  - Die Partnachklamm behält ihre vollen Details. Außerhalb Deutschlands enden die Grunddaten an der Grenze des Auszugs.
  - Offen: wie oft die Daten neu gebaut werden (bisher einmal, von Hand).
- **Schritt 3, bewusst weggelassen:** Luftbilder (Orthofotos). Sie sind je Land unterschiedlich lizenziert, groß und würden die Landschaft fotografisch statt im BergFuchs-Stil zeigen.
- **Offen:** Bäume als Körper, Dachformen, Laufzeit und Speicher auf Handys, schwächere Geräte.

**Hell und Dunkel:** Die Landschaft bleibt bei Tageslicht, wie das Panorama. Bedienleiste und Rahmen folgen der gewählten Darstellung.

### 6.5 Tourlinie auf dem Gelände

- **Höhe:**
  - Die Tour wird alle 10–20 m verdichtet.
  - Ihre Höhe kommt aus **demselben Gitter**, aus dem das Netz gebaut ist, plus 3 m Versatz. So verschwindet die Linie nicht im Gelände und schwebt nicht darüber.
  - GPX-Höhen bestimmen nicht die Lage (nur das Höhenprofil). Fehlende oder unplausible GPX-Höhen spielen deshalb keine Rolle.
- **Darstellung:**
  - Ein Band mit gleichbleibender Breite auf dem Bildschirm, etwa 4 px Pink mit dunklem Saum.
  - Leichter Tiefenversatz gegen Flimmern.
- **Verdeckte Teile:** Ein zweiter Durchgang zeichnet sie blass und gestrichelt. Das ist dieselbe Sprache wie im Kamerabild und im Panorama.
- **Start und Ziel:** Start als grüner Punkt mit weißem Rand, Ziel als Zielflagge, beide als Billboards. Ein bereits gelaufener Abschnitt kann blasser werden.

### 6.6 Der Tourflug (Drohnenmodus) und die Steuerung

**Kamerafahrt:**
- **Aufbereitung:** Die Tour wird nach Weglänge neu abgetastet und für die Kamera stärker geglättet als für die Linie (Fenster proportional zur Tourlänge).
- **Kameraposition:**
  - Die Kamera folgt einem Blickpunkt, der auf der Tour vorausläuft.
  - Sie steht ein Stück dahinter und darüber.
  - Ihre Höhe richtet sich nach dem höchsten Gelände unter ihr und auf der Sichtlinie zum Blickpunkt, plus Sicherheitsabstand. So fliegt sie nie durchs Gelände.
- **Glättung:** Die Höhe steigt zügig und sinkt langsam. Die Drehgeschwindigkeit ist begrenzt, Anfahrt und Ende sind sanft.
- **Ablauf:**
  - **Auftakt** etwa 4 s: Übersicht → Anflug auf den Start.
  - **Reise:** Dauer nach Tourlänge, etwa 25–60 s.
  - **Finale** etwa 6 s: Aufsteigen bis zur ganzen Tour, langsames Umkreisen.
- **Deterministisch:** `cameraAt(t)` hängt nur von der Zeit ab. Die Fahrt wird einmal vorausberechnet und als Funktion der Zeit ausgewertet. Derselbe Code dient später dem Videoexport.
- **Bedienung:**
  - ▶/⏸ (Start und Pause) und ↺ (Neustart).
  - Ziehen dreht den Blick um den aktuellen Punkt der Fahrt, auch während des Flugs. Zwei Finger oder das Mausrad zoomen.
  - In der Pause ist freies Erkunden möglich. „Weiter“ kehrt weich zur Fahrt zurück.
  - Im Stillstand wird nur bei Bedienung neu gezeichnet.

### 6.7 Laden, Lebenszyklus und Einstieg

**Laden:**
- Three.js und `src/scene3d/` kommen in einen eigenen Teil des Bundles, geladen per `import()` beim Öffnen.
- Ohne Anpassung würde der Service Worker diesen Teil beim Installieren für alle vorab laden (+137 KB gzip, Abschnitt 4.1).
- **Empfehlung:** Den Teil aus dem Vorab-Cache nehmen (`globIgnores`) und beim ersten Öffnen mit `CacheFirst` speichern. Danach geht er auch offline.

**Schließen:**
- Animationen stoppen.
- Geometrien, Materialien und Texturen freigeben.
- `renderer.dispose()` und `forceContextLoss()` aufrufen, den Canvas entfernen.
- Den Worker beenden und die Arrays loslassen.
- Prüfung: Fünfmal öffnen und schließen darf den Speicher nicht wachsen lassen (`renderer.info`).

**Kontextverlust:** iOS kann den WebGL-Kontext im Hintergrund verwerfen. Dann zeigt die Ansicht „Neu laden“, statt schwarz zu bleiben.

**Einstieg:**
- „🦊 Tourflug“ im Tourblatt neben „Weitergeben · QR-Code“. *(Umgesetzt anders: nicht im Tourblatt, siehe Stand der Umsetzung.)*
- Auf der Startseite bei den Touraktionen neben „Ansehen: Karte, Profil, Panorama“. *(Umgesetzt als „🏔 Tourflug in 3D“.)*
- In der Tour-Ansicht. *(Umgesetzt in der Ansicht am Rechner.)*
- Eigene Hash-Route `#tourflug`, Zurück-Taste wie bei `#ansicht`. *(Umgesetzt, mit `#tourflug=<Tour>` für eigene Touren.)*

**Demo ohne Kamera und Standort:** Ein Eintrag „Tourflug Garmisch · Wank (Beispiel)“ bei „Am Schreibtisch testen“. Dafür braucht es eine Beispieltour (Entscheidung E2). *(Umgesetzt als „🏔 Tourflug Partnachklamm“; seit 0.26 mit einer aus OpenStreetMap-Wegen berechneten Runde, siehe E2.)*

### 6.8 Leistung messen

**In der Arbeitsumgebung:**
- Headless-Chromium zeichnet WebGL in Software (SwiftShader). Bildraten von dort sagen nichts über Handys.
- Belastbar messbar sind dort:
  - Bundle-Größen
  - Ladezeit der Höhendaten
  - Zahl der Punkte und Dreiecke
  - Speicher der Arrays
  - `renderer.info`
  - Freigabe beim Schließen

**Auf echten Handys** (Nutzertest, Abschnitt 7) mit einer kleinen Anzeige im Messmodus (⚙):
- Bilder pro Sekunde
- Zeit bis zum ersten Bild
- Netzgröße

**Ziele für Phase 1:**
- ≥ 30 Bilder/s auf einem drei bis vier Jahre alten Mittelklasse-Android.
- Erstes Bild nach < 3 s, wenn die Kacheln schon im Cache liegen.
- Grafikspeicher < 40 MB.

## 7. Phase 1 – Der erste BergFuchs-Tourflug

**Wow-Moment:** Die eigene Tour wird zur dreidimensionalen Landschaftsreise.

**Umfang:**
- Echte 3D-Landschaft aus dem vorhandenen Höhenpaket, zunächst für die Demo-Region Garmisch/Wank und für gespeicherte Touren in der Nähe.
- Pinke Tourlinie mit Start und Ziel.
- Natürliche Farben, Licht und Fernsicht wie in Abschnitt 6.4.
- Weiche Drohnenfahrt, manuelle Betrachtung, Start, Pause und Neustart.
- Leistungsmessung auf Smartphones.
- Keine Beeinträchtigung bestehender Funktionen.

**Nicht in Phase 1:**
- Erlebnis-, Kino- und Entdeckermodus als eigene Modi.
- Beschriftungen in 3D (Gipfelnamen kommen in einer Folgestufe, mit Vorrang wie überall).
- Fotos, Export und Musik.
- Sichtabhängige Detailstufen für sehr lange Touren.

**Vorschlag für zwei PRs:**
- **1a „Landschaft“:**
  - Worker-Anfrage `grid`, `terrainMesh`.
  - Shader mit Farben, Licht und Dunst.
  - Freies Drehen und Zoomen.
  - Demo-Region, Laden bei Bedarf, Aufräumen.
- **1b „Tourflug“:**
  - `drape` und Linie mit Start und Ziel.
  - `flightPath` mit Tests.
  - Steuerleiste, Einstieg im Tourblatt, auf der Startseite und in der Tour-Ansicht, Beispieltour.
  - README und Antwort im Info-Fenster.

**Abnahme** (Stand 0.22; geprüft in der Arbeitsumgebung mit Software-Grafik):
- [x] Die Demo öffnet ohne Kamera- und Standortfreigabe (Beispieltour Partnachklamm statt Wank).
- [x] Eine gespeicherte Tour lässt sich im Tourflug öffnen (Startseite und Ansicht am Rechner).
- [x] Die Linie liegt sichtbar auf dem Gelände, ohne Versinken oder Schweben (Screenshots aus mehreren Blickwinkeln, quer und hoch).
- [x] Die Kamera fliegt nie durchs Gelände (Test mit `flightPath` über einem künstlichen Gebirge; zusätzlich hält die Ansicht 60 m Abstand).
- [x] Start, Pause und Neustart funktionieren; Drehen und Zoomen gehen während und nach dem Flug.
- [x] Das Hauptbundle wächst um höchstens wenige KB (1,7 KB), Three.js steckt nur im nachgeladenen Teil.
- [x] Schließen gibt die Grafik-Ressourcen frei (fünfmal öffnen und schließen, Speicher gleich).
- [x] Alle bisherigen Tests grün, Build ok, die bisherigen Browserprüfungen ohne Rückschritt.
- [ ] Leistung auf mindestens einem Android und einem iPhone gemessen (vom Nutzer, mit der Messanzeige). **Offen:** Samsung Galaxy S24 und iPhone.

## 8. Phase 2 – Videoexport-Spike

Ein kleiner technischer Versuch, bevor die Filmerstellung Aufwand bekommt. **Ziel:** eine fünfsekündige Animation, vollständig lokal, als echte Videodatei.

### 8.1 Zwei Wege

| | A: WebCodecs + MP4-Muxer | B: MediaRecorder + `canvas.captureStream()` |
|---|---|---|
| Zeit | Bild für Bild, deterministisch (t = i/30), unabhängig von der Rechenleistung | Echtzeit, ruckelt bei Last |
| Video | H.264, z. B. `avc1.42E01F` (Constrained Baseline, Level 3.1, ohne B-Frames). 720 × 1280 bei 30 Bildern/s liegt genau an der Grenze von Level 3.1. Geprüft werden auch Main/High Level 4.0 (`avc1.4D4028`, `avc1.640028`). | was der Browser kann: MP4, wenn `isTypeSupported('video/mp4;codecs=avc1…')` es erlaubt, sonst WebM |
| Ton | AAC `mp4a.40.2` über `AudioEncoder`, falls vorhanden; Ersatz Opus | im selben Recorder |
| Datei | MP4 aus eigenem Muxer | genau das Format, das der Recorder liefert |
| Grenze | `VideoEncoder`/`AudioEncoder` gibt es nicht überall, H.264-Encoder hängen von Plattform und Build ab | Format und Qualität bestimmt der Browser |

**Regel:** Die Dateiendung folgt dem tatsächlichen Container. Eine WebM-Datei wird nie als `.mp4` gespeichert. Ein Test prüft das.

### 8.2 Muxer

Größen gemessen in diesem Repository:

| Option | Lizenz | Größe | Bemerkung |
|---|---|---|---|
| Mediabunny 1.66.5 | MPL-2.0 | 294 KB / 68 KB gzip | Ausgabe als MP4 mit H.264 und AAC; gepflegt, kann viel |
| mp4-muxer 5.2.2 | MIT | – | vom Autor als abgelöst markiert (Nachfolger: Mediabunny) |
| eigener Minimal-Muxer | MIT (eigen) | geschätzt wenige KB | eine Videospur (avcC) und eine Tonspur (esds), `moov` vorn |

**Empfehlung für den Spike:** der eigene Minimal-Muxer.
- Er ist klein, ohne neue Lizenz, und reicht für genau eine Video- und eine Tonspur.
- Geprüft wird er mit `ffprobe` in den Tests und auf echten Geräten.
- Zeigen Geräte Probleme, wird auf Mediabunny gewechselt. Das ist der dokumentierte Plan B.

### 8.3 Speicher und Qualität

- **Speicher:**
  - 5 s bei 4–6 Mbit/s sind ≈ 2,5–4 MB.
  - 30 s sind ≈ 15–23 MB plus ≈ 0,5 MB Ton.
  - Bilder werden sofort kodiert, es gibt keinen Bildpuffer.
- **Qualität:**
  - Gerendert wird genau in 720 × 1280 mit Pixelverhältnis 1 und Kantenglättung.
  - Die Bitrate wird im Versuch abgestimmt und mit eigenen Augen auf dem Handy beurteilt.

### 8.4 Testoberfläche für echte Geräte (umgesetzt in 0.24)

Echte Smartphones stehen in der Arbeitsumgebung nicht zur Verfügung. Deshalb gibt es das „Videolabor“, erreichbar über `/?labor=video` und nicht im normalen Menü. Mit ihm kann der Nutzer die Versuche selbst machen.

**Was das Videolabor zeigt und kann:**
- Fähigkeiten des Geräts:
  - `VideoEncoder.isConfigSupported` für die H.264-Varianten
  - `AudioEncoder` (AAC, Opus)
  - `MediaRecorder.isTypeSupported` für MP4/WebM
  - `navigator.canShare({ files })` für eine Videodatei
- „Video erzeugen (5 s)“ über Weg A, falls möglich, sonst B.
  - Danach: Vorschau im `<video>`, Größe, Dauer, Format, Bitrate, Renderzeit, Speicherspitze (soweit messbar).
- „Speichern“ (Download) und „Teilen“ (Systemblatt).
- „Bericht kopieren“: Text mit Browser, Version und Ergebnissen, **ohne Standort und ohne persönliche Daten**. Der Nutzer entscheidet selbst, ob er ihn weitergibt.
- Seit 0.25 bei Weg A außerdem „Bildspur“ und „Tonspur“ (was die Encoder geliefert haben, im Bericht als „Spuren“) und „Tonprobe“ (die Tonspur wird auf dem Gerät dekodiert, siehe 8.5).

**Prüfmatrix** (Stand 6. Dezember 2026, nach den Rückmeldungen des Nutzers zu den Laboren 0.24 und ab 0.25):

| Gerät / Umgebung | Weg A | Weg B | Teilen | WhatsApp |
|---|---|---|---|---|
| Android Chrome, Browser | offen | offen | offen | offen |
| Android, installierte PWA (Galaxy S24, Chrome 158) | **geht**: H.264 + AAC mit Hardware, ganzer Flug in 0,2–0,3 × Videolänge, Bild und Ton gut | **geht**, aber Erstellungszeit in der Datei | Teilen-Menü öffnet sich | Chat, Labor ab 0.25: Weg A **geht**; Weg B **bricht nach etwa 3 s ab**. Bei 0.24 umgekehrt gemeldet. Status: offen |
| iPhone Chrome (WebKit), Browser, iOS 26.3.1 | **geht** (H.264 + AAC mit Hardware, 0,3 ×); Ton fehlte in 0.24, **mit 0.25 da** | **geht**, aber Erstellungszeit in der Datei | laut Nutzer ohne Probleme | nicht einzeln berichtet |
| iPhone Safari, Browser | offen (Chrome auf dem iPhone nutzt dieselbe WebKit-Technik, ähnliche Ergebnisse sind zu erwarten) | offen | offen | offen |
| iPhone, Home-Bildschirm-App | offen | offen | offen | offen |
| Desktop Chrome / Firefox / Safari | offen | offen | – | – |
| Headless-Chromium der Arbeitsumgebung (automatisiert) | **geht** (H.264 + Opus, kein AAC) | **geht**, aber Bilder fehlen (Software-Grafik) | nicht angeboten | – |

**Hinweise zur Prüfmatrix:**
- Die automatisierte Prüfung zeigt nur, ob die APIs da sind und ob eine gültige Datei entsteht (`ffprobe`). Das Playwright-Chromium hat womöglich keine H.264-/AAC-Encoder. Ein Fehlschlag dort sagt also nichts über Handys.
- Ob WhatsApp ein geteiltes Video direkt als Status anbietet, hängt von Plattform und App-Version ab. Das lässt sich nur auf Geräten prüfen. Der normale Dateiexport bleibt immer verfügbar.

### 8.5 Was gebaut ist und was der Versuch bisher zeigt (0.24, Gerätetests, Korrekturen 0.25, zweite Gerätetests)

**Gebaut:**
- `src/video/mp4.ts`: eigener MP4-Schreiber, wie in E6 empfohlen. Eine H.264-Spur (`avcC`) und höchstens eine Tonspur, AAC (`esds`) oder Opus (`dOps`). Das Inhaltsverzeichnis `moov` steht vorn, Video und Ton liegen in Halbsekunden-Stücken abwechselnd. Bei B-Frames schreibt er `ctts`. Zeit 0, keine `udta`/`meta`-Felder, neutrale Namen der Spuren.
- Tests mit echten Proben aus WebCodecs (H.264, Opus) und ffmpeg (AAC): Aufbau, Zeiger auf jede Probe, Schlüsselbilder, Dauer, keine Metadaten. Wo vorhanden, lesen ffprobe und ffmpeg die Dateien und dekodieren sie fehlerfrei.
- `src/scene3d/flightWorld.ts`: Der Aufbau der Szene ist aus dem Tourflug gelöst. Tourflug und Video zeichnen dieselbe Welt mit derselben Kamerafunktion (`cameraAt`). Die Bilder des Tourflugs sind danach pixelgleich mit vorher.
- `src/scene3d/flightClip.ts`: die Bilder fürs Video, 720 × 1280. Linie und Marken sind so groß wie auf einem Handy mit 360 CSS-Pixeln Breite. Am Anfang stehen Tourname und „Tourflug · Testvideo“ im Bild, in den letzten Sekunden die Quellen.
- Weg A (`src/video/encode.ts`): Bild für Bild mit t = i/30, höchstens drei Bilder warten beim Encoder. Musik mit OfflineAudioContext gemischt, Ton als AAC, sonst Opus.
- Weg B (`src/video/record.ts`): `canvas.captureStream(30)` mit MediaRecorder in Echtzeit, Musik über einen MediaStreamDestination-Knoten. Die Dateiendung folgt dem gemeldeten Format: MP4, WebM oder Matroska.
- `src/scene3d/videoLab.ts`: das Videolabor wie in 8.4. Dazu „Angaben in der Datei“ (Erstellungszeit, Zusatzfelder) und die Prüfung, ob der eigene Abspieler die Datei spielt.
- 13.2 erledigt: `navigator.canShare` steht in `try/catch` (`src/app/shareFile.ts`).
- Bündel: Alle Dateien mit three.js heißen jetzt `scene3d-*` und bleiben aus dem Vorab-Cache. Das Hauptbündel wächst um 0,9 KB.

**Gemessen in der Arbeitsumgebung (Headless-Chromium 158, Software-Grafik, kein Handy):**

| | Weg A, 5 s | Weg A, ganzer Flug | Weg B, 5 s | Weg B, ganzer Flug |
|---|---|---|---|---|
| Format | MP4, H.264 Baseline 3.1, Opus | dasselbe | MP4 (fragmentiert), H.264, Opus | dasselbe |
| Größe | 2,5 MB (4,2 Mbit/s) | 19,9 MB (4,9 Mbit/s) | 0,5 MB | 3,2 MB |
| Bilder | 150 von 150 | 1029 von 1029 | 44 von 150 | 266 von 1029 |
| Rechenzeit | 9,4 s (1,9 × Videolänge) | 64,5 s (1,9 ×) | Echtzeit | Echtzeit |
| Angaben in der Datei | keine | keine | **Erstellungszeit** | **Erstellungszeit** |
| ffprobe/ffmpeg | fehlerfrei | fehlerfrei | fehlerfrei | fehlerfrei |

**Erkenntnisse bisher:**
1. Weg A liefert die vollständige, gleichmäßige Datei, auch wenn das Gerät langsamer rechnet als Echtzeit. Weg B verliert unter Last Bilder.
2. Weg B schreibt in Chrome die Erstellungszeit in die Datei. Das widerspricht Abschnitt 11.3. Für einen echten Export kommt Weg B nur infrage, wenn die Zeit danach entfernt wird, sonst nur Weg A.
3. Dieses Chromium hat keinen AAC-Encoder. Ob Android-Chrome und Safari AAC kodieren, zeigt erst das Gerät. Mit Opus im MP4 spielen manche Abspieler und Messenger nicht. Das ist auf Geräten zu prüfen, vor allem WhatsApp.
4. Der gemessene JS-Speicher steigt kaum (13,6 auf 14,5 MB). Die kodierten Daten liegen in Puffern, die Chrome dort nicht mitzählt. Sie sind so groß wie die Datei, beim ganzen Flug also rund 20 MB, und kommen beim Speichern noch einmal als Datei hinzu.

#### Erste Tests auf Handys (6. Dezember 2026, Labor 0.24)

Gemacht und berichtet vom Nutzer. Die Zahlen stammen aus den kopierten Laborberichten, „Ton“ und „WhatsApp“ aus seiner Rückmeldung.

| | Galaxy S24, installierte App, Chrome 158 | iPhone, Chrome (WebKit), iOS 26.3.1, Browser |
|---|---|---|
| Encoder für Weg A | H.264 Baseline, Main, High mit Hardware; AAC und Opus | dasselbe |
| Weg A, 5 s | 3 MB, Rechenzeit 2,7 s (0,5 × Videolänge) | nicht gemacht |
| Weg A, ganzer Flug (34,3 s) | 20,7 MB, Rechenzeit 6,3 und 10,5 s (0,2–0,3 ×); Bild und Ton gut | 10,6 MB, Rechenzeit 9,4 s (0,3 ×); Bild gut, **kein Ton** |
| Weg A, Angaben in der Datei | keine | keine |
| Weg A nach WhatsApp (Chat) | **bricht nach etwa 3 s ab** | nicht einzeln berichtet |
| Weg B, 5 s und ganzer Flug | 3 MB und 20,7 MB, MP4 (H.264 + AAC), Echtzeit | 2 MB und 17,4 MB, MP4 (H.264 + AAC), Echtzeit |
| Weg B, Angaben in der Datei | **Erstellungszeit** | **Erstellungszeit** |
| Weg B nach WhatsApp (Chat) | geht, mit Musik | nicht einzeln berichtet |
| JS-Speicher | immer 9,5 MB, nicht aussagekräftig | nicht messbar |

**Erkenntnisse aus den Gerätetests:**

5. **Weg A ist der Weg für den Export.**
   - Auf beiden Handys rechnet er mit Hardware-Encoder 3- bis 5-mal schneller als Echtzeit.
   - Er liefert H.264 mit AAC, also MP4 in der Form, die überall abspielt.
   - Er schreibt keine Metadaten.
   - Vorher müssen der Ton auf dem iPhone und das Teilen nach WhatsApp stimmen.
6. **iPhone ohne Ton: Ursache gefunden.**
   - Safaris AAC-Encoder liefert seine Beschreibung in Apples Hülle, einem MPEG-4-ES-Deskriptor, statt der nackten AudioSpecificConfig, die die WebCodecs-Registrierung verlangt. Gemeldet als [WebKit-Fehler 302253](https://bugs.webkit.org/show_bug.cgi?id=302253).
   - Der MP4-Schreiber hat sie unverändert in `esds` geschrieben. Abspieler lesen daraus „Objekttyp 0, 22050 Hz, 0 Kanäle“ und spielen nichts.
   - In der Arbeitsumgebung nachgestellt: Mit der alten Fassung meldet ffprobe „22050 Hz, 0 channels“, und ffmpeg kann den Ton nicht dekodieren. Mit 0.25 meldet ffprobe „AAC LC, 48000 Hz, stereo“ und dekodiert fehlerfrei.
   - Auf dem iPhone bestätigt: Mit dem Labor ab 0.25 ist der Ton da.
7. **S24 (Labor 0.24): Weg A in WhatsApp bricht nach etwa 3 s ab, Weg B nicht.** Mit 0.25 umgekehrt, siehe Erkenntnis 11.
   - Im Labor spielt dieselbe Datei vollständig, mit Bild und Ton.
   - WhatsApp verarbeitet Videos selbst neu und ist dabei strenger. In Frage kommen eine Angabe der Tonspur (zum Beispiel Paketlängen), ein Wechsel der H.264-Parameter oder zu wenige Schlüsselbilder.
   - 0.25 macht die Datei in diesen Punkten robuster (unten) und zeigt im Bericht, was die Encoder geliefert haben.
   - Nächster Test: Weg A mit und ohne Musik an WhatsApp weiterleiten. Daran sieht man, ob es an der Tonspur liegt.
8. **Die iPhone-Datei ist bei gleichem Ziel nur halb so groß.** Ziel ist 5 Mbit/s; das iPhone erreicht etwa 2,5 Mbit/s, das S24 trifft das Ziel. Ob die Bildqualität auf dem iPhone reicht, ist mit eigenen Augen zu beurteilen.
9. **Der JS-Speicher ist auf den Handys nicht aussagekräftig.** Chrome meldet immer denselben Wert, Safari keinen.

#### Korrekturen in 0.25

- **`src/video/aac.ts`: die AAC-Kennung.**
  - Die Kennung des Encoders wird geprüft.
  - Steckt sie in einem ES-Deskriptor, einem DecoderConfig-Deskriptor oder einem `esds`-Kasten, wird sie ausgepackt.
  - Taugt sie nicht, wird sie aus dem ADTS-Kopf des ersten Pakets gebildet, sonst für AAC-LC selbst.
  - ADTS-Köpfe vor den Paketen werden entfernt.
- **`src/video/mp4.ts`: robustere Datei.**
  - Jedes AAC-Paket zählt 1024 Samples. Die Längenangabe der Encoder ist nicht immer da und nicht immer richtig.
  - Leere Proben werden weggelassen.
  - Wechselt der H.264-Encoder unterwegs die Parameter (SPS/PPS), stehen die neuen vor dem Schlüsselbild, das sie braucht. Die Datei hat in ihrem Kopf nur Platz für einen Satz.
- **Tests.**
  - Dieselben Proben in anderer Form müssen Byte für Byte dieselbe Datei ergeben. Geprüft werden: Kennung in Apples Hülle oder fehlend, Pakete mit ADTS-Kopf, Längen 0, eingestreute leere Proben.
  - Der ffmpeg-Test liest jetzt die Fehlerausgabe mit; vorher hätte er Dekodierfehler übersehen.
- **Labor.**
  - „Bildspur“ und „Tonspur“: Bilder, Schlüsselbilder, Bildabstände und Parameterwechsel; Tonpakete, Länge und Herkunft der Kennung.
  - „Tonprobe“: Das Gerät dekodiert die Tonspur mit genau der Kennung, die in der Datei steht, und meldet die lauteste Stelle. Schlägt das fehl, versucht es die Kennung des Encoders und nennt beides.

#### Zweite Tests auf Handys (6. Dezember 2026, Labor ab 0.25)

Gemacht und berichtet vom Nutzer, auf denselben Geräten; ohne kopierte Berichte.

| | Galaxy S24, installierte App | iPhone, Chrome (WebKit), iOS 26.3.1 |
|---|---|---|
| Weg A, Ton | wie vorher gut | **hörbar** (in 0.24 stumm) |
| Weg A nach WhatsApp (Chat) | **geht** | nicht einzeln berichtet |
| Weg B nach WhatsApp (Chat) | **bricht nach etwa 3 s ab** | nicht einzeln berichtet |
| Geschwindigkeit | Weg A schneller als Weg B | Weg A schneller als Weg B |

**Erkenntnisse aus den zweiten Tests:**

10. **Der iPhone-Ton ist behoben.** Das Auspacken der AAC-Kennung aus Apples Hülle (0.25) war die Lösung.
11. **WhatsApp auf dem S24: Weg A geht, Weg B bricht ab, umgekehrt zu 0.24.**
    - Weg B ist seit 0.24 unverändert. Entweder hat 0.25 Weg A repariert (Parameter vor dem Schlüsselbild, feste AAC-Längen), oder die erste Meldung hat die Wege vertauscht. Das lässt sich nicht mehr klären.
    - Vermutung zu Weg B, nicht geprüft: Chromes MediaRecorder schreibt ein fragmentiertes MP4. Im Kopf steht als Gesamtlänge 0 (kein `mehd`), Bild und Ton folgen in Stücken (`moof`). In der Arbeitsumgebung nachgesehen: drei Stücke, Gesamtlänge im Kopf 0. Liest WhatsApp nur das erste Stück, endet das Video dort. Weg A schreibt eine gewöhnliche MP4 mit vollständigem `moov` vorn.
12. **Ergebnis von Phase 2: Weg A ist der Weg für den Export.**
    - Er ist auf beiden Handys schnell, mit Ton, ohne Metadaten, und WhatsApp nimmt ihn auf dem S24 an.
    - **Empfehlung (zu entscheiden):** Weg B nicht weiterverfolgen. Er schreibt die Erstellungszeit, verliert unter Last Bilder und wird in WhatsApp abgeschnitten. Im Labor bliebe er nur zum Vergleich.
    - Dann fehlt ein Ersatz für Geräte ohne WebCodecs-H.264. Solche Geräte bekämen vorerst keinen Videoexport.

**Offen (auf Geräten):**
- WhatsApp auf dem iPhone.
- WhatsApp-Status auf beiden.
- Safari selbst, die iPhone-App auf dem Home-Bildschirm und Android im Browser statt als App.
- Ein schwächeres Gerät.
- Die Bildqualität auf dem iPhone, mit eigenen Augen beurteilt.

## 9. Phase 3 – Der erste persönliche Erinnerungsmoment

**Wow-Moment:**
- Die Kamera nähert sich dem Gipfel, die pinke Linie führt hin.
- Am Aufnahmeort erscheint das echte Gipfelfoto.
- Die berechnete Landschaft wird für einen Moment zur persönlichen Erinnerung, dann fliegt die Kamera weiter.

### 9.1 Fotos importieren und zuordnen

- **Import:**
  - Über `<input type="file" accept="image/*" multiple>`, zwei bis drei Fotos. Es gibt keine Berechtigungsabfrage.
  - Die Originale werden nur gelesen, nie verändert.
- **Kopien:**
  - `createImageBitmap` → Canvas → JPEG-Kopie mit höchstens 1 600 px Kantenlänge (≈ 0,3–0,6 MB).
  - Durch das Neukodieren fallen **alle Metadaten weg** (EXIF, GPS, XMP).
- **HEIC:**
  - Safari dekodiert HEIC.
  - Chrome auf Android und Desktop meist nicht. Dann kommt ein klarer Hinweis: „Dieses Format kann der Browser nicht öffnen – bitte als JPEG exportieren.“
  - Das Verhalten der iPhone-Fotoauswahl (gibt sie JPEG oder HEIC weiter?) wird auf dem Gerät geprüft.
- **Zuordnung:**
  - Manuell: Punkt im Höhenprofil oder auf der Linie antippen. Gespeichert wird die Position entlang der Tour (`along`).
  - Die Fotos erscheinen als kleine Marker an der Linie.

### 9.2 Der Übergang

Zwei Varianten werden kurz gebaut und nebeneinander angesehen:
- **„Ins Bild fliegen“:**
  - Am Aufnahmeort steht das Foto als Karte in der Landschaft, in Blickrichtung der Fahrt.
  - Die Kamera fliegt hinein, bis das Foto den Bildschirm füllt.
  - Das Foto bleibt etwa 2,5 s mit langsamem Zoom stehen und öffnet sich dann wieder zur Landschaft.
- **„Überblenden“:**
  - Die Fahrt wird langsamer, die Landschaft wird weich.
  - Das Foto blendet mit leichter Vignette ein, hält und blendet aus, die Fahrt geht weiter.

**Darstellung:**
- Fotos werden als Textur aus einem `ImageBitmap` gezeichnet. Das braucht keine CSP-Änderung.
- Vorschaubildchen werden in einen Canvas gezeichnet statt als `<img src="blob:…">`. So muss `img-src` nicht erweitert werden.

*Umgesetzt in 0.28:* beide Varianten, umschaltbar im Fotoblatt („Übergang zum Foto (zum Vergleichen)“). Gemeinsam ist der Halt am Foto aus `src/flight/photoTimeline.ts`.
- „Ins Bild fliegen“ (`src/flight/photoPose.ts`, `src/scene3d/photoLayer.ts`): Die Karte steht nicht am Boden, sondern quer in der Sichtlinie der Drohne, 60 % des Wegs zur Tour. Die Kamera fliegt auf dieser Linie hinein, bis das Foto 90 % von Breite oder Höhe füllt. So bleibt sie auf einem Weg, den der Flug schon frei von Bergen geplant hat; die Karte wird ohne Tiefentest gezeichnet und von keinem Hügel geschnitten.
- „Überblenden“ (`src/scene3d/photoFade.ts`): Die Landschaft wird durch Verkleinern und Vergrößern weich, ohne Canvas-Filter (Safari kennt ihn nicht überall). Darüber eine leichte Vignette und das Foto mit weißem Rand und langsamem Zoom.
- Beide gehen auch ins Video, Bild für Bild über dieselbe Zeitleiste.

### 9.3 Speichern in Phase 3

- **Empfehlung:** Fotos und Zuordnung nur für die laufende Sitzung. Nach dem Schließen bleibt nichts gespeichert.
- Dauerhaft wird erst mit „Meine Erinnerungen“ gespeichert (Phase 4).
- Das hält den Versuch klein und datensparsam (Entscheidung E7).

## 10. Phase 4 – Intelligente Automatisierung

Schritt für Schritt, jeweils als eigener PR.

**GPX-Zeitstempel, rückwärtskompatibel:**
- `TrackPoint.time?` in Millisekunden UTC aus `<time>`.
- Beim Vereinfachen bleiben die Zeiten der behaltenen Punkte.
- Dazu kommt ein eigenes **Zeitprofil**: Weglänge → Zeit, getrennt vereinfacht.
  - Der Grund: Douglas-Peucker entfernt Punkte, an denen man stillstand. Das Zeitprofil erhält Pausen (Gipfelrast, Fotostopp), auf die es bei der Fotozuordnung ankommt.
- `StoredTour` bekommt ein optionales Feld `t` (Sekunden, delta-kodiert).
  - Alte Touren bleiben lesbar. Tests mit gespeicherten Beispieldaten des alten Formats sichern das ab.
- Die Original-GPX einer Erinnerung kommt als Blob in IndexedDB, nicht in `localStorage`.

**EXIF:**
- Gelesen werden Aufnahmezeit (`DateTimeOriginal`, `OffsetTimeOriginal`) und GPS.
- Kandidat ist `exifr` 7.1.3 (MIT): lite (JPEG + HEIC) 45 KB / 15 KB gzip, mini (nur JPEG) 29 KB / 9 KB gzip, gemessen.
- Alternative: ein eigener Leser für genau diese Felder.

**Automatische Zuordnung:**
- **Zeit:**
  - GPX-Zeit ist UTC. EXIF-Zeit ist oft Ortszeit ohne Zone.
  - Dann gilt die Zone des Tourgebiets am Tourtag (über `Intl`).
  - Eine Abweichung der Kamerauhr wird aus Fotos mit GPS geschätzt, sonst von Hand verschoben.
- **Ort:** Er bestätigt die Zeit. Bei mehrfach besuchten Stellen (Rundtour, Hin und zurück) entscheidet die Zeit über den Durchgang.
- **Sicherheit:** Jede Zuordnung bekommt „sicher“, „unsicher“ oder „keine“. Unsicheres wird markiert, bestätigt oder korrigiert.

*Umgesetzt in 0.30 (Schritt 1), mit Abweichungen:*
- **Zeitstempel:** `TrackPoint.time` und `until` (Wiederholungen am selben Ort, also Rast). Statt Zeiten an den behaltenen Punkten gibt es nur das Zeitprofil (`src/tour/timeProfile.ts`): Jeder Originalpunkt wird auf das Stück der vereinfachten Strecke projiziert, in dem er liegt; die Folge (Zeit, Meter) wird nie rückwärts, rückspringende Uhren fallen weg; dann eigene Vereinfachung auf 8 m, höchstens 2 000 Stützpunkte. Gespeichert als `t` = Start in Sekunden, erste Meter, dann Differenzen. Unlesbares `t` lässt die Tour ohne Zeiten, nicht verloren. Test mit dem gespeicherten Format von 0.29.
- **EXIF:** eigener Leser (`src/flight/exif.ts`, ein paar KB im nachgeladenen Teil) statt `exifr`. Nur JPEG; HEIC und PNG ordnen sich nicht selbst ein. Zone: aus dem Foto, sonst aus der GPS-Uhr, sonst fest `Europe/Berlin` (das Gebiet von BergFuchs liegt ganz in dieser Zone).
- **Regeln** (`src/flight/photoPlace.ts`): 100 m neben der Linie gilt als auf der Tour, bis 300 m unsicher; Zeit und Ort passen bis 300 m Abstand entlang der Tour zusammen; 15 Minuten vor dem Start oder nach dem Ende zählen noch, unsicher. Bei Widerspruch gilt der Ort.
- **Nicht gebaut:** die Abweichung der Kamerauhr schätzen; die Original-GPX in IndexedDB (gehört zu „Meine Erinnerungen“).
- **Offen auf Geräten:** Ob die Fotoauswahl auf iPhone und Android den Aufnahmeort mitgibt; ob Handyfotos `OffsetTimeOriginal` tragen.

**Regelbasierter Regisseur:**
- Er erkennt aus Tour und Gelände:
  - Start und Ziel, Länge, Höhenmeter, höchsten Punkt
  - steile Abschnitte und deutliche Richtungswechsel
  - Aussichtspunkte (aus `pathSight`/Horizont), markante Gipfel (Zieldaten), Fotoorte
- Daraus entstehen Szenen:
  - Kamerapfade mit Splines, sanftem Beschleunigen und Abbremsen.
  - Automatische Flughöhe und Kollisionsschutz.
- Er passt sich an:
  - Rundtour oder Streckentour.
  - Kurze oder lange Tour: Bei langen gibt es ausgewählte Szenen statt durchgehendem Tiefflug.
  - Flachland, Mittelgebirge oder Alpen: Eine flache Radtour wirkt nicht wie eine Gipfelbesteigung.

**Zeitleiste:**
- Reine Daten: Szenen, Kamera, Einblendungen, Musikmarken.
- Genau 900 Bilder bei 30 Bildern/s, also 30 s.
- Dramaturgie als Vorlage:
  - Auftakt 0–4 s
  - Reise 4–12 s
  - Höhepunkt 12–20 s
  - Finale 20–26 s
  - Abspann 26–30 s mit Tourname, km, Höhenmetern, höchstem Punkt, Logo und Quellen

*Umgesetzt in 0.32 (Schritt 2), mit Abweichungen:*
- **Regisseur** (`src/flight/director.ts`, rein, mit Tests): erkennt Start und Ziel, Länge, Anstieg, höchsten Punkt und ob die Tour eine Runde ist. Höhepunkt: der höchste Punkt, wenn er mindestens 60 m über Start oder Ziel liegt; sonst bei Rundtouren (Start und Ziel unter 80 m auseinander) die Stelle am weitesten vom Start; sonst die Mitte. Endet die Tour am Gipfel, entfällt das Finale.
- **Zeitleiste:** genau 900 Bilder. Auftakt 4 s, Höhepunkt 8 s und Abspann 4 s stehen fest; Reise und Finale teilen sich die übrigen 14 s nach ihrer Länge, jede mit Weg mindestens 2,5 s, dazu 2,6 s je Foto (0,8 s bremsen, 1,8 s halten). Die Zeiten der Vorlage (Reise 4–12 s, Finale 20–26 s) gelten also nur, wenn der Höhepunkt in der Mitte liegt.
- **Kamera:** kein eigener Spline, sondern der Flugplan des Tourflugs mit eigenem Abstand (je nach Tempo bis zum Dreifachen, höchstens etwa ein Drittel des Abstands pro Sekunde) und stärkerer Glättung. Zwischen Überblick und Weg gleitet sie; Blickpunkt und Neigung werden für alle Bilder vorab geprüft und weich angehoben, wo ein Hang die Sicht nähme.
- **Lange und kurze Touren:** nur über Abstand und Tempo, nicht mit ausgewählten Szenen. Flachland und Alpen unterscheiden sich über den Höhepunkt (Gipfel oder Umkehrpunkt/Mitte), sonst nicht.
- **Einblendungen:** Titel (3 s), Name des Höhepunkts („Höchster Punkt · 893 m“, „Umkehrpunkt · nach 3,2 km“, „Halbzeit · 3,1 km“), Abspann mit Logo, Name, Zahlen und Quellen. Keine Musikmarken: dasselbe Stück wie im Tourflug, auf 30 s gekürzt.
- **Nicht gebaut:** steile Abschnitte, Richtungswechsel, Aussichtspunkte und markante Gipfel als eigene Szenen; Wahl der Filmlänge; Übergänge, die der Regisseur selbst wählt (es gilt der im Fotoblatt gewählte, E10).

**Musik:** wenige Stile, nur korrekt lizenzierte, lokal ausgelieferte Stücke. Die Rechte werden vorher geprüft (Abschnitt 11).

**Zuverlässiger Export und Teilen:** nach den Ergebnissen von Phase 2.

**„Meine Erinnerungen“:**
- IndexedDB mit `idb` (Muster SoundFuchs) für Tourdaten, Fotos (Blobs), Film (Blob), Vorschaubild und Notiz.
- `navigator.storage.persist()` (vorhanden als `keepStorage()`) und `estimate()` für die Speicheranzeige.
- **Sicherung außerhalb der App:** Export einer Erinnerung als Datei (etwa ZIP mit GPX, Fotos, Film und Notiz) und wieder einlesbar.
- Kein Cloud-Album.

**Privatzonen:** Bereiche um Start und Ziel (Radius) oder Abschnitte (`along` von–bis) werden ausgeblendet:
- Die Linie wird gekürzt.
- Die Kamera meidet die Zonen.
- Ortsnamen in der Nähe entfallen, Fotos dort werden ausgeschlossen.
- Die reinen Module (`drape`, `flightPath`, später Regisseur) bekommen dafür von Anfang an einen Masken-Parameter.

*Umgesetzt in einfacher Form (0.27):* ein Kreis von 400 m um Start und Ziel. Gezeigt wird die Linie vom ersten Verlassen des Startkreises bis zum letzten Betreten des Zielkreises (`privateRange`); die Kamera fliegt nur dieses Stück (`sliceLine`), Start- und Zielmarke fehlen. Durchgänge durch einen Kreis unterwegs bleiben sichtbar. Bleiben weniger als 300 m oder 30 % übrig, lässt sich die Zone nicht wählen. Noch nicht: frei gewählte Abschnitte, Ortsnamen (der Tourflug zeigt keine), Fotos.

## 11. Datenschutz beim Export (verbindlich)

1. **Originale bleiben unverändert.** BergFuchs liest Fotos und GPX nur. Bearbeitet und geteilt werden Kopien.
2. **Keine Metadaten in exportierten Fotos.**
   - Kopien entstehen durch Neukodieren im Canvas, also ohne EXIF, GPS und XMP.
   - Ein Test prüft, dass die exportierten Bytes keinen EXIF-/GPS-Block enthalten.
   - *Stand 0.28:* Fotos werden noch nicht als Datei exportiert. Ins Video kommen nur die Bildpunkte der Kopie im Canvas; die MP4 trägt keine Metadaten (Punkt 3).
3. **Keine Metadaten im Video.**
   - Der eigene Muxer schreibt keine Orts- oder Gerätedaten (kein `udta`/`©xyz`).
   - Die Erstellungszeit ist neutral. Ein Test prüft das.
4. **Neutrale Dateinamen**, ohne Koordinaten; der Tourname nur, wenn gewünscht.
5. **Sichtbarer Inhalt kann trotzdem verraten:**
   - die Tourlinie, Ortsnamen, Start und Ziel (oft die Haustür)
   - Fotos (Gesichter, Hausnummern, Kennzeichen)

   Deshalb gilt:
   - Vor dem Teilen ist die **Vorschau Pflicht**.
   - Der Teilen-Dialog enthält einen kurzen Hinweis darauf.
   - Privatzonen (Abschnitt 10) sind im Aufbau vorgesehen. *Seit 0.27 im Video des Tourflugs: „Start und Ziel verbergen“, bei eigenen Touren vorgewählt; Vorschau ist Pflicht, und der Hinweis davor sagt, ob Start und Ziel zu sehen sind. Seit 0.28 nennt er auch die Fotos (Gesichter, Hausnummern, Kennzeichen); Fotos in der Privatzone fallen aus dem Video.*
6. **Nichts wird hochgeladen.** Geteilt wird nur über das Systemblatt oder als Download.

## 12. Rechte an Inhalten in geteilten Filmen (Musik geprüft, Höhen offen)

**Musik:**
- Das vorhandene Stück ist „Tropical Island House 2024“ von Sascha Ende (ende.app), CC BY 4.0 plus ende.app-Standardlizenz.
- Laut den bisherigen Angaben in `lizenz.html` ist der Urheber in keiner Verwertungsgesellschaft.
- CC BY 4.0 erlaubt Weitergabe und Bearbeitung mit Namensnennung (Titel, Urheber, Quelle, Lizenz, Hinweis auf Änderungen).
- **Offen:**
  - Gelten die ende.app-Bedingungen für nutzererzeugte Videos, die privat geteilt oder veröffentlicht werden (WhatsApp-Status, YouTube mit Content-ID)?
  - Reicht die Namensnennung im Abspann?

  Das wird vor Phase 4 am aktuellen Text der Lizenzseite geprüft. **Die Rechte werden nicht vorausgesetzt.**
- **Geprüft vor dem Videoexport (0.27):** am gesicherten Text vom 25.09.2026; die Live-Seite lieferte aus der Arbeitsumgebung HTTP 403. Einzelheiten in `docs/licenses/tropical-island-house-2024/README.md`.
  - Die Anbieterbedingungen erlauben Videos ausdrücklich, auch kommerziell und auf YouTube; die FAQ nennt YouTube und TikTok. Verboten sind nur das unveränderte Hochladen als eigener Titel (Spotify usw.) und die Registrierung bei Content ID oder ähnlichen Systemen.
  - CC BY 4.0 ist unwiderruflich. Die Namensnennung steht im Video: Titel, Urheber, Quelle, Lizenz, „gekürzt, ein- und ausgeblendet“ und der Verweis auf die Quellenseite.
  - Ergebnis: Nutzererzeugte Videos mit dem Stück dürfen geteilt und veröffentlicht werden. Die FAQ der App weist auf das Content-ID-Verbot hin. Keine Rechtsberatung.
- Wird Musik später lokal erzeugt, entfällt die Frage. Das ist eine mögliche Alternative.

**Höhendaten:**
- Mapterhorn-Zusammenstellung aus 45 Quellen: 16 Landesvermessungen, BEV, swissALTI3D, IGN, Copernicus GLO-30 und weitere.
- Viele verlangen Namensnennung, Copernicus einen festen Hinweis.
- **Weiter offen (0.27):** Das Video nennt „Höhen: © Mapterhorn u. a.“ und verweist auf `bergfuchs.vercel.app/lizenz.html`. Ob das für jede der Quellen reicht, ist nicht einzeln geprüft.
- **Offen:** Reicht im Abspann eine kurze Zeile mit Verweis auf eine Quellenseite, etwa „Höhendaten: © Mapterhorn u. a. – Quellen: bergfuchs.vercel.app/lizenz.html“? CC BY 4.0 erlaubt eine Namensnennung über einen Verweis. Für Lizenzen wie dl-de/by-2-0 ist das einzeln zu prüfen.

**Landschaftsebenen (0.31, seit 0.33 für ganz Deutschland):** ESA WorldCover steht unter CC BY 4.0, OpenStreetMap unter ODbL; ein Video ist bei OpenStreetMap ein „Produced Work“, für das ein Hinweis auf die Quelle genügt. Das Video nennt mit Landschaft „Landbedeckung: © ESA WorldCover 2021 (CC BY 4.0)“ und „Karte: © OpenStreetMap-Mitwirkende (ODbL)“ (bei der Beispieltour „Karte und Weg“), dazu den Verweis auf `lizenz.html`, wo der vollständige Hinweis von WorldCover steht. Keine Rechtsberatung.

**Namen:** Wikidata ist CC0. Die OpenStreetMap-Gipfel um Garmisch stehen unter ODbL. Erscheinen sie im Film, gehört „© OpenStreetMap-Mitwirkende“ in den Abspann.

**Sterne:** Der Sternauszug (HYG v4.4) steht unter CC BY-SA 4.0. Zeigt ein Film später Sterne, gehört die Quelle in den Abspann. Ob die Weitergabepflicht unter gleichen Bedingungen dann den ganzen Film erfasst, ist vorher zu prüfen. In den Phasen 1–4 sind keine Sterne vorgesehen.

**Stimme:** Thorsten ist CC0, es gibt nichts zu beachten.

## 13. Risiken

### 13.1 Übersicht

| Risiko | Wirkung | Gegenmaßnahme |
|---|---|---|
| Grafikleistung schwacher Handys | Ruckeln, Hitze, Akku | Punktbudget, zwei Ringe, Culling; Zeichnen nur bei Bewegung; Messanzeige; geringere Auflösung als Rückfall |
| WebGL-Kontextverlust und Speichergrenzen (vor allem iOS) | schwarzer Bildschirm, Tab-Neustart | Speicher begrenzen (< 40 MB Ziel), Kontextverlust abfangen, sauber aufräumen |
| Bundle und Vorab-Cache | langsamere Installation für alle | eigener Teil des Bundles, aus dem Vorab-Cache genommen, beim ersten Öffnen gecacht |
| 26-m-Raster | Gelände wirkt in Bodennähe weich | stilisierte Bildsprache, Flughöhe, ehrlicher Hinweis |
| Sehr lange Touren | gröberes Gelände in Phase 1 | Raster nach Tourlänge, später sichtabhängige Detailstufen |
| Linie versinkt oder schwebt | wirkt falsch | Höhe aus demselben Gitter wie das Netz, Versatz, Tiefenversatz, verdeckte Teile gestrichelt |
| Kamera im Gelände | stört den Eindruck | Kollisionsprüfung entlang der Sichtlinie, Höhenglättung, Tests über künstlichem Gebirge |
| H.264-/AAC-Encoder fehlen | kein MP4 auf manchen Geräten | Weg B (MediaRecorder), ehrliches Format, Prüfmatrix |
| Teilen aus der installierten PWA | Systemblatt fehlt oder wirft Fehler | `canShare` mit `try/catch` (Abschnitt 13.2), Download immer als Ersatz |
| HEIC | Foto lässt sich nicht öffnen | Hinweis, Geräteprüfung |
| Browser löscht Daten | Erinnerungen weg | `persist()`, Speicheranzeige, Export als Sicherungsdatei |
| Lizenzen in geteilten Filmen | Rechtsverstoß | Prüfung vor Phase 4, Abspann mit Quellen |
| Fehlende Beispieltour | keine eindrucksvolle Demo | Entscheidung E2 (erledigt: Partnachklamm) |

### 13.2 Bekannter Fehler unabhängig von 3D

Die vorhandene Funktion `shareOrDownload` ruft `navigator.canShare?.({ files })` ohne Fehlerbehandlung auf. Laut den Erfahrungen in SoundFuchs werfen manche WebKit-Versionen dabei einen Fehler. Das betrifft heute schon das Teilen von GPX-Dateien. Die Absicherung ist eine Zeile. **Erledigt in 0.24:** `canShareFiles` fängt den Fehler ab und bietet dann den Download an.

## 14. Offene Fragen und Entscheidungen

| Nr. | Frage | Empfehlung |
|---|---|---|
| E1 | Three.js als 3D-Grundlage (MIT, 137 KB gzip, nur bei Bedarf geladen)? | **Ja** (umgesetzt in 1a: 136 KB gzip mit Ansicht) |
| E2 | Woher kommt die Beispieltour für die Demo? (a) eine echte GPX des Autors, etwa eine Wank-Runde; (b) eine aus dem Geländemodell berechnete, als „berechnet, kein echter Weg“ gekennzeichnete Linie; (c) später aus OpenStreetMap-Wegen (ODbL, Namensnennung) | **(c)** seit 0.26: Runde Partnachklamm und Graseck, aus OpenStreetMap-Wegen berechnet. In 1b stand hier (a); die Datei war aber eine Komoot-Tour, die nicht vom Autor stammte. |
| E3 | Name „Tourflug“ und Einstiege (Tourblatt, Startseite, Tour-Ansicht, Demo)? | **Ja**, Namen endgültig später (umgesetzt in 1b ohne Tourblatt) |
| E4 | 3D-Teil aus dem Vorab-Cache nehmen und erst beim ersten Öffnen speichern? | **Ja** (umgesetzt in 1a) |
| E5 | Phase 1 als zwei PRs (Landschaft, dann Tourflug)? | **Ja** (1a ist der erste) |
| E6 | Muxer im Spike: eigener Minimal-Muxer, Mediabunny als Plan B? | **Ja** |
| E7 | Fotos in Phase 3 nur für die Sitzung, dauerhaft erst mit „Meine Erinnerungen“? | **Ja** |
| E8 | Welche Geräte stehen für Nutzertests bereit (Android-Modell, iPhone-Modell und iOS-Version)? | Android: **Samsung Galaxy S24** (Oberklasse, Messungen dort fallen eher günstig aus). iPhone: ein iPhone mit **iOS 26.3.1**, Modell nicht genannt |
| E10 | Welcher Übergang zum Foto: „Ins Bild fliegen“ oder „Überblenden“ (Abschnitt 9.2)? | beide gebaut (0.28). Nutzer nach dem Ansehen: „ins Bild fliegen ist, glaube ich, super“, aber noch unentschieden. **Vorgabe „Ins Bild fliegen“, „Überblenden“ bleibt wählbar**; endgültig, wenn der Regisseur in Phase 4 Übergänge auswählt |
| E9 | Musik für Filme: Lizenz des vorhandenen Stücks prüfen oder eigene/lokal erzeugte Musik? | erst prüfen, vor Phase 4 entscheiden. *Geprüft (0.27): Das vorhandene Stück darf in geteilten Videos sein (Abschnitt 12).* |

## 15. Reihenfolge auf einen Blick

| Phase | Ergebnis | Voraussetzung |
|---|---|---|
| 1a | 3D-Landschaft der Demo-Region, frei drehbar | E1, E4, E5 |
| 1b | Tourflug mit pinker Linie, Drohnenfahrt, Steuerung, Einstiege | E2, E3 |
| 2 | Videolabor: 5-s-Video lokal, Prüfmatrix ausgefüllt (Labor 0.24; mit 0.25 geht Weg A auf S24 und iPhone schnell und mit Ton, auf dem S24 auch nach WhatsApp; Empfehlung: Weg B nicht weiterverfolgen) | E6, E8 |
| 0.27 | Tourflug als Video speichern und teilen (Weg A), Musik, Tourname, Privatzone um Start und Ziel, Pflicht-Vorschau | Ergebnis von 2, E9 |
| 3 | Zwei bis drei Fotos, Übergang „Landschaft → Erinnerung“ (0.28 als Versuch: beide Übergänge, auch im Video) | E7, überzeugendes 1b; danach E10 |
| 4 | Zeitstempel, EXIF, Zuordnung, Regisseur, 30-s-Film, Musik, Export, Teilen, „Meine Erinnerungen“, Privatzonen | E9, Ergebnisse aus 2 und 3 |
| 0.31 | Landschaftsebenen als Versuch an der Partnachklamm: Landbedeckung, Gewässer, Wege, Brücken, Häuser, Schalter „Nur Relief / Mit Landschaft“ | Wunsch des Nutzers |
| 0.32 | Phase 4 Schritt 2: regelbasierter Regisseur, Erinnerungsfilm von 30 s als Video mit Höhepunkt und Abspann (noch ohne „Meine Erinnerungen“) | Phase 4 Schritt 1 |
| 0.33 | Landschaftsebenen Schritt 2: ganz Deutschland in Zellen, Landbedeckung, Gewässer, Hauptstraßen, Bahn, Brücken, markante Gebäude (Straßen in Orten, Wege und alle Häuser später als eigene Ebenen) | 0.31, Wunsch des Nutzers |
| später | Erlebnis-, Kino- und Entdeckermodus, Beschriftung in 3D, sichtabhängige Detailstufen, fünf Produkttrailer, FuchsWelt-Plattform | – |

Lieber mehrere kleine, überzeugende Erfolge als eine große Baustelle.

**BergFuchs – Entdecke die Welt. Erlebe deinen Weg. Teile deine Geschichte.**
Stunden voller Abenteuer. 30 Sekunden voller Erinnerungen.
