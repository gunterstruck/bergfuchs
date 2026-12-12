# Ausblick: WanderFuchs und KüstenFuchs

Stand 11. Dezember 2026, BergFuchs Prototyp 0.84. Festgehalten, was für zwei neue, eigenständige Repositories geplant ist. Beide gibt es noch nicht; hier steht nur der Plan, umgesetzt ist nichts davon.

## Entscheidungen (11. Dezember 2026)

- **BergFuchs bleibt, wie es ist.** Kein Umbau der Startseite, keine neuen Abzweige. BergFuchs bleibt privat und nicht kommerziell (siehe [`POSITIONIERUNG.md`](POSITIONIERUNG.md)).
- **Der Entwurf „Der Weg“ ist ein eigener Zweig.** Die Startseite als Tour von Punkt zu Punkt ([`entwurf-startseite/`](entwurf-startseite/README.md)) wird nicht in BergFuchs gebaut, sondern ist die Vorlage für WanderFuchs.
- **WanderFuchs wird ein eigenes Repository.** Es soll nur den Kern tragen: die Geschichte von der Tour zum Film und zur Tasse, ohne Abzweige. Am Ende stehen Partnerlinks zu CEWE, um auszuprobieren, wie Geldverdienen mit einer App funktioniert. Es geht weniger um den Betrag als darum, das Ganze drumherum kennenzulernen.
- **KüstenFuchs ist eine spätere Idee:** BergFuchs für die Nordfriesischen Inseln und das Wattenmeer, mit dem Relief der Priele.
- Reihenfolge: Erst wird das Repository für WanderFuchs angelegt, dann wird übernommen. Bis dahin bleibt der Entwurf, wie er ist.

## 1. WanderFuchs

### Was rein soll

Genau die Geschichte des Entwurfs, die Startseite eingeschlossen:

| Punkt | Was | Woher aus BergFuchs (voraussichtlich) |
|---|---|---|
| 1 Deine Tour | GPX laden, Umriss, Länge | `src/tour/` (Einlesen, Vereinfachen, Tourspeicher), `src/geo/` |
| 2 Fotos dazu | Fotos nach Zeit und Ort einordnen | `src/flight/exif.ts`, `photoTimeline.ts`, `photoPlace.ts`, `photoPose.ts`, `src/scene3d/photos*` |
| 3 Abheben | Tourflug in 3D mit Landschaft und Licht | `src/scene3d/`, `src/flight/`, `src/terrain/`, Daten `public/data/terrain`, `landscape`, `nrw` |
| 4 30 Sekunden Film | Film rechnen, speichern, teilen | `src/video/` (MP4), `src/scene3d/flightClip.ts`, `flightVideo.ts`, `src/flight/director.ts`, `src/app/shareFile.ts` |
| Ziel: Tasse | Tassen-Studio, Druckvorlage, Link zu CEWE | `src/mug/`, `src/scene3d/mugScene.ts`, `mugLandscape.ts` |
| Rahmen | Startseite „Der Weg“, Impressum, Datenschutz, Lizenzen, Farbwelt | `docs/entwurf-startseite/`, `src/app/about.ts`, `public/datenschutz.html`, `public/lizenz.html` |

Wie viel genau davon abhängt, zeigt sich erst beim Kopieren; die Spalte rechts ist ein erster Blick in die Ordner, keine geprüfte Liste.

### Was weg kann

Alles, was im Entwurf „Abstecher“ heißt, und was die Geschichte nicht braucht:

- Kamera und Gipfel erkennen (`src/camera/`, `sensors/`, `vision/`, `registration/`, `peaks/`, `search/`)
- Sonne, Mond, Sterne (`src/sky/`)
- Damals und heute (`src/history/`, Daten `public/data/history`)
- Fahrradmodus, Kursführung und Ansagen, Navi-Übergabe (Teile von `src/tour/`, `src/ui/navHandoff.ts`)
- Ansicht am Rechner mit Panorama (`src/desk/`)
- QR-Übergabe (`src/share/`, außer dem Teilen des Films)
- Erklärfilme mit Stimme (`src/film/`); ein kurzer Werbefilm kann später wiederkommen
- Ortsnamen und Ziele (`public/data/places`, `pois`) nur, falls der Tourflug ohne Beschriftung auskommt

Zum Vergleich: In BergFuchs sind heute etwa 37.000 Zeilen TypeScript und CSS ohne Tests. Die Daten in `public/data` sind rund 470 MB groß, davon etwa 240 MB Höhen und 200 MB Landschaft. Die braucht WanderFuchs für Flug und Tasse weiterhin; ob sie kopiert oder gemeinsam bereitgestellt werden, ist offen.

### Die Startseite

Der Entwurf wird möglichst 1:1 übernommen ([`entwurf-startseite/`](entwurf-startseite/README.md): `index.html` und `bilder/`), mit diesen Änderungen:

- Name und Zeichen: WanderFuchs statt BergFuchs. Nach der Regel der Fuchs-Familie („Der Fuchs ist das Haus. Was ihm auf dem Kopf sitzt, ist die App.“, siehe `public/icons/bergfuchs.svg`) braucht der Fuchs ein eigenes Zeichen auf dem Kopf, zum Beispiel einen Wanderhut oder eine kleine Tasse.
- Der Abschnitt „Abstecher“ und die Links „Meine Erinnerungen · QR-Code scannen · Erklärfilme“ entfallen. Wer schon eine Tour hat, sieht oben „Weiter mit deiner Tour“.
- Am Ziel führt „Tasse gestalten“ ins Tassen-Studio. Dessen letzter Schritt ist der gekennzeichnete Partnerlink zu CEWE.

### Partnerlinks zu CEWE

Was wir bisher wissen:

- Beim Netzwerk Awin gibt es ein Partnerprogramm von CEWE. Laut dem Verzeichnis affi.io ist es für Großbritannien eingetragen.
  - Das Profil nennt 30 Tage Cookie-Laufzeit.
  - Bezahlte Suchanzeigen sind nur nach Absprache erlaubt.
  - Gutscheincodes nur, wenn sie über Awin oder CEWE kommen.
- Ob CEWE für Deutschland ein eigenes Programm hat, bei welchem Netzwerk und mit welcher Provision, haben wir nicht gefunden. Das ist die erste Frage, bevor irgendetwas gebaut wird.
- Für Frankreich nennt ein anderes Netzwerk „bis zu 15 %“; das gilt hier nicht.

Was dafür zu tun und zu klären ist:

1. **Anmeldung** beim Netzwerk, über das CEWE in Deutschland Partner aufnimmt (vielleicht Awin), dann Bewerbung beim Programm. Die Links zur Panorama-Tasse und zum Emaille-Becher (heute in `src/mug/mugFormats.ts`) werden durch Partnerlinks ersetzt.
2. **Kennzeichnung:** Werbung muss als solche erkennbar sein. Der Knopf heißt dann zum Beispiel „Bei CEWE bestellen (Werbelink)“, darunter ein Satz wie „Bestellst du über diesen Link, bekommt WanderFuchs eine kleine Provision. Für dich ändert sich der Preis nicht.“
3. **Datenschutz:** In der App selbst kommt kein Tracking dazu. Gezählt wird erst nach dem Klick, auf den Seiten des Partnernetzwerks und von CEWE. Das muss in der Datenschutzerklärung stehen. In den Link kommen keine Daten über die Tour oder die Person.
4. **Erfolg messen:** Klicks und Verkäufe zeigt das Partnernetzwerk im eigenen Bericht. Dafür braucht WanderFuchs keine eigene Statistik.
5. **Nicht mehr privat:** Mit Einnahmen ist WanderFuchs kein rein privates Projekt mehr.
   - Das Impressum muss vollständig sein.
   - Einnahmen sind steuerlich relevant. Ob ein Gewerbe nötig ist und ob die Kleinunternehmerregelung passt, sollte jemand mit Steuerkenntnis klären.
6. **Lizenzen neu prüfen,** weil die Nutzung jetzt kommerziell ist:
   - Ohne Einschränkung bei kommerzieller Nutzung: CC BY 4.0 (Musik, WorldCover), CC0 (Stimme), dl-de/zero (Geobasis NRW).
   - Erlaubt, aber mit Pflichten: ODbL (OpenStreetMap) bei Namensnennung und Weitergabe unter gleichen Bedingungen.
   - Noch offen: die Bedingungen von Mapterhorn und aller übrigen Quellen in `public/lizenz.html`.
7. **Name:** Eine kurze Suche nach „Wanderfuchs“ hat keine gleichnamige App gezeigt; das ersetzt keine Markenprüfung. Mit Einnahmen sollte vor dem Start jemand beim DPMA und EUIPO nachsehen, auch nach der Domain.

## 2. KüstenFuchs (Idee, später)

**Die Idee:** Ein Ableger von BergFuchs für die Küste, vor allem die Nordfriesischen Inseln und das Wattenmeer. Statt Gipfeln geht es um das Relief unter dem Wasser und im Watt: Priele, Rinnen, Sände.

Was sich gegenüber BergFuchs ändert:

- **Höhen unter dem Meeresspiegel:** Das Höhenpaket von BergFuchs deckt das Land ab. Für das Watt und die Priele braucht es Tiefendaten.
  - Ein Kandidat ist EasyGSH-DB der Bundesanstalt für Wasserbau. Es bietet jährliche Geländemodelle der deutschen Nordseeküste im 10-m-Raster für 1996 bis 2016, als Download und als Kartendienst (WMS, WFS, WCS).
  - Die Lizenz der Geodaten haben wir noch nicht gefunden; sie muss im Metadatensatz geprüft werden.
  - Priele wandern. Daten bis 2016 zeigen also nicht das Watt von heute. Das muss die App sagen.
- **Gezeiten:** Ob Wasser über einem Priel steht, hängt von der Tide ab. Eine Quelle für Gezeiten mit passender Lizenz ist noch offen.
- **Sicherheit:** Die App darf nicht den Eindruck erwecken, sie mache eine Wattwanderung sicher. Wattwanderungen nur mit kundiger Führung; das gehört deutlich in die App.
- **Was trägt:** Erkennen funktioniert an der flachen Küste anders als in den Bergen. Statt Gipfeln würden Inseln, Halligen und Leuchttürme benannt. Tourflug, Film und Tasse (eine Wattwanderung oder Inselrunde auf der Tasse) passen genauso.
- **Name:** Auch „KüstenFuchs“ vor dem Start prüfen.

Wie das Repository entsteht (BergFuchs kopieren und zuschneiden oder auf WanderFuchs aufbauen), wird entschieden, wenn es so weit ist.

## Quellen

- CEWE bei Awin: [Programmprofil](https://ui.awin.com/merchant-profile/20449?setLocale=de_DE) · [Programmbedingungen](https://ui.awin.com/merchant-profile-terms/20449) · [affi.io zu CEWE](https://affi.io/m/cewe) (die Seiten von Awin zeigen Einzelheiten erst nach Anmeldung; die Angaben oben stammen aus einer Websuche vom 11. Dezember 2026)
- Name: Suche nach „Wanderfuchs“ ohne Treffer zu einer gleichnamigen App (11. Dezember 2026); Beispiele aus der Suche: [bergfex im App Store](https://apps.apple.com/DE/app/id912776148), [t3n, Wander-Apps](https://t3n.de/news/wandern-apps-wanderwege-komoot-strava-1617847/)
- Wattenmeer: [EasyGSH (Bundesministerium für Verkehr, mFUND)](https://www.bmv.de/SharedDocs/DE/Artikel/mFUND/Projekte/EasyGSH-hochaufgeloeste-maritime-referenzdatensaetze.html) · [Bathymetrie 2007 der Deutschen Bucht aus EasyGSH-DB](https://cloud.csiss.gmu.edu/uddi/dataset/80c702a0-14d7-4e81-93d4-b8bc8dd2eca1) · [ESSD 13, 4053 (2021)](https://essd.copernicus.org/articles/13/4053/2021/index.html)
