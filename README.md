# 🦊 BergFuchs

**Welcher Berg ist das?** BergFuchs ist ein installierbarer Local-first-PWA-Prototyp. Er legt eine sehr transparente Gratlinie aus dem Höhenmodell über das Kamerabild. Sichtbare Gipfel, Hügel, Türme und Burgen bekommen ihr Namensschild genau an ihrer Spitze. Die Ausrichtung lässt sich von Hand korrigieren. Bei klarer Sicht rastet die Linie automatisch an der echten Silhouette ein. Auf Wunsch zeigt BergFuchs auch Sonne und Mond und sagt, wann die Sonne hinter welchem Grat verschwindet. Ab der Dämmerung kommen die hellen Sterne, die Sternbilder und die Planeten dazu.

> Prototyp 0.30: eine Orientierungshilfe zum Erkunden, kein Sicherheitswerkzeug.

## Abdeckung

BergFuchs funktioniert in ganz Deutschland und bis 20 km hinter der Grenze. Die Fernsicht reicht bis 180 km über die Grenze, zum Beispiel von München in die Alpen.

| Daten | Umfang |
|---|---|
| Höhen | Amtliche Geländemodelle aller 16 Bundesländer und der Nachbarländer (meist 1 m, zusammengeführt von Mapterhorn), außerhalb Copernicus GLO-30. Drei Stufen: ≈ 26 m bis 20 km über die Grenze, ≈ 100 m bis 100 km, ≈ 400 m bis 180 km. 13 316 Kacheln, 222 MB |
| Beschriftete Ziele | Gipfel, Hügel, Aussichtstürme, Sender, Hochhäuser und Burgen aus Wikidata, um Garmisch zusätzlich aus OpenStreetMap. In 1°-Kacheln, die App lädt nur die Umgebung |
| Missweisung | Weltmagnetfeldmodell WMM2025, für den aktuellen Standort berechnet |

Pro neuem Standort lädt die App etwa 6–8 MB, danach liegen die Daten im Cache. „Umgebung offline speichern“ im Messpanel lädt alles für 150 km Fernsicht vorab, „Tour offline speichern“ dasselbe entlang einer ganzen Tour. Außerhalb der Abdeckung erscheint ein Hinweis. Warum die Daten im Repository liegen, steht in [`docs/PLAN-DEUTSCHLAND.md`](docs/PLAN-DEUTSCHLAND.md).

## So funktioniert es

1. **Horizont aus dem Gelände:** Ein Web Worker lädt die nötigen Höhenkacheln vom eigenen Server und berechnet für den Standort per Ray-Casting den 360°-Horizont in 0,1°-Schritten. Erdkrümmung und Refraktion (k = 0,13) sind eingerechnet, ebenso innere Grate vor der Skyline. Ein eigener Strahl pro Ziel prüft, ob es wirklich sichtbar ist. Ziele, die klar unter der berechneten Skyline liegen, fallen vorher heraus.
2. **Kamera-Pose:** Die volle Rotationsmatrix der Device Orientation plus Missweisung aus dem WMM2025. Die Kamera folgt dem Gyroskop (Android: relatives `deviceorientation`, iOS: `alpha`). Der Kompass (Android: `deviceorientationabsolute`, iOS: `webkitCompassHeading`) korrigiert nur langsam dessen Drift. Ein One-Euro-Filter glättet den Rest. So bleibt die Anzeige ruhig, obwohl Magnetometer um einige Grad rauschen.
3. **Projektion:** Lochkamera mit Heading/Pitch/Roll. Das Sichtfeld bezieht sich auf die lange Seite des Videobilds, deshalb gilt ein Wert für Hoch- und Querformat.
4. **Manuell ausrichten:** Ziehen verschiebt die Linie. Zwei Finger ändern das Sichtfeld (Pinch) und den Rollwinkel (Drehen). Ein Anker entsteht so: Label antippen, im Info-Blatt „Im Bild ausrichten“ wählen, danach die echte Spitze im Bild antippen. Ein Anker korrigiert Richtung und Neigung, zwei korrigieren zusätzlich den Rollwinkel. Die Werte werden pro Bildschirmausrichtung auf dem Gerät gespeichert.
5. **Automatisch einrasten:** Bei ruhig gehaltenem Gerät analysiert ein zweiter Worker höchstens zweimal pro Sekunde ein auf 320 px verkleinertes Bild. Er erkennt die Bild-Skyline (Sobel-Kanten plus Himmel-Prior plus Dynamic Programming) und richtet die DEM-Linie daran aus (Kurs ±20°, Pitch, Roll). Eingerastet wird nur, wenn alle Gates halten: Abdeckung ≥ 40 %, eindeutiges Minimum, keine flache Kostenkurve, gute Residuen, und drei übereinstimmende Treffer in Folge. Danach ist die Linie durchgezogen. Vorher ist sie gestrichelt („ungefähr“).

6. **Ruhige Labels:** Schon sichtbare Labels behalten ihre Zeile und werden nur von deutlich wichtigeren verdrängt. Sie blenden weich ein und aus. Eine Hinweislinie läuft nie durch ein anderes Label, und kein Label liegt auf einer fremden Linie: Von Gipfeln fast in derselben Richtung bekommt nur der wichtigere einen Namen.

**Info-Blatt:** Ein Tipp auf ein Label zeigt:
- Höhe, Entfernung, Richtung und den Höhenunterschied zu dir
- ob das Ziel frei, knapp oder gar nicht sichtbar ist, dazu einen Geländeschnitt mit der Sichtlinie
- Links zu Wikipedia (deutscher Artikel, falls vorhanden) und OpenStreetMap
- „Sicht und Wolken beim DWD“: Dunst, Nebel und Wolken kennt das Höhenmodell nicht. Der Link führt zur Wetterseite des Deutschen Wetterdienstes (Vorhersage, Satellitenbild, Wetterkameras). Er öffnet sich nur auf Tipp, immer dieselbe Seite, ohne Standort und ohne Ziel. BergFuchs fragt selbst kein Wetter ab.

**Suche und Zielführung:** Die Lupe durchsucht alle Ziele im Umkreis von 100 km.
- Diktieren geht über die Mikrofontaste der Tastatur. Ganze Sätze („Ich möchte gerne die Zugspitze sehen“), Klangähnlichkeit (Kölner Phonetik) und Tippfehler sind kein Problem.
- Ein Treffer startet die Zielführung: Ein Pfeil am Bildrand zeigt die Richtung, und das Handy vibriert, sobald das Ziel im Bild ist (nur Android; Safari kennt keine Vibration).

**Eigene Ziele:** Fehlt eine Kuppe, legt man sie selbst an. Die Schaltfläche dafür steht in der Suche unter den Treffern und übernimmt den gesuchten Namen.
- Ein Tipp ins Bild auf die Kuppe genügt. BergFuchs verfolgt die Sichtlinie durchs Höhenmodell bis zum Gelände, folgt der Silhouette zur höchsten Stelle und rastet dort ein. Liegt der Tipp knapp über dem Hügel, wird er bis zu 1° abgesenkt; ein höherer Berg weit dahinter wird nicht genommen.
- Alternativ „Mein Standort“, wenn man oben steht.
- Eigene Ziele haben einen Stern, bekommen bis 100 km ein Label und lassen sich suchen, umbenennen und löschen. Sie liegen nur im Speicher des Browsers auf diesem Gerät.
- **Übertragen:** Unten in der Suche zeigt „Weitergeben“ alle eigenen Ziele als QR-Code und bietet sie als Link oder als kleine Datei an (siehe „Weitergeben“ unten). Auf dem anderen Gerät öffnet „Empfangen“ den Scanner, der auch Dateien annimmt. Ziele, die schon da sind (gleiche Kennung, oder gleicher Name auf höchstens 50 m), werden übersprungen.

**Karte, wenn das Handy flach liegt:** Neigt man das Handy mehr als etwa 45° nach vorn (Kamera zeigt zu Boden), zeigt BergFuchs statt des Kamerabilds eine Reliefkarte. Hebt man es wieder an, kommt die Kamera zurück. Die Schwelle hat eine Hysterese: Karte ab 50°, Kamera ab 40°, damit es an der Grenze nicht flackert.
- Die Karte ist in Blickrichtung gedreht (oben ist, wohin die Oberkante des Handys zeigt) und zeigt den Standort, Entfernungsringe, einen Nordpfeil und die Ziele der Umgebung. Von hier sichtbare Ziele sind weiß gefüllt, verdeckte nur umrandet. Eigene Ziele haben einen Stern.
- Bei aktiver Zielführung führt eine Linie zum Ziel, oben steht „geradeaus“ oder wie weit man sich drehen muss. Liegt das Ziel außerhalb der Karte, zeigt ein Schild am Rand Richtung und Entfernung.
- Zwei Finger zoomen (300 m bis 40 km), ein Tipp auf ein Ziel öffnet das Info-Blatt. Beim Anlegen eines eigenen Ziels kann man die Kuppe auch auf der Karte antippen.
- Die Karte entsteht im Worker aus denselben Höhendaten wie der Horizont: Höhenstufen in Farbe, Schummerung, Höhenlinien. Sie braucht also keinen Kartendienst und funktioniert auch offline. Das Licht fällt immer von links oben auf dem Bildschirm ein; dreht man sich weit, wird die Karte neu berechnet, damit das Relief nicht umgekehrt wirkt. Straßen enthält sie nicht.
- Ortsnamen stehen als Schrift auf der Karte, je nach Zoom (Radius auf einem Handy im Hochformat): Großstädte immer, Städte bis etwa 30 km, Dörfer und Ortsteile bis etwa 9 km, Wohnviertel bis etwa 2,5 km, Weiler und Wohnplätze bis etwa 1,5 km. Städte bekommen ihren Platz vor den Zielen, Dörfer danach und nie über einer Zielmarke. Die Namen stammen aus Wikidata und kommen vom eigenen Server: alle Städte aus einer kleinen Datei, Dörfer und Weiler in Kacheln, die erst beim Hineinzoomen geladen werden.
- Die Richtung kommt aus Kamera-Achse plus Bildschirm-Oberkante. Anders als die Kamerarichtung bleibt sie stabil, wenn das Handy flach liegt. Dieselbe Richtung nutzt jetzt auch die Kopplung von Gyroskop und Kompass.
- Der Knopf unten rechts schaltet von Hand zwischen Karte und Kamera um, etwa in der Demo am Schreibtisch. Die Wahl gilt, bis man das Handy über die Schwelle kippt.

**Startszene:** Oben auf der Startseite erzählt eine kleine Szene in vier Sekunden, was BergFuchs macht (`src/app/heroScene.ts`, `src/app/heroScene.css`).
- Eine Wanderfigur mit Fuchs kommt von rechts und hebt das Handy zum Gipfel, das Display leuchtet auf. Die Gratlinie zeichnet sich, dann erscheint „▲ Zugspitze · 2962 m“. Danach weht nur noch der Schal, Wolken ziehen, der Fuchs wedelt.
- Zwei Figuren wechseln sich von Besuch zu Besuch ab: ein Mann in Kapuzenjacke und eine Frau mit langen dunklen Haaren, langem blauviolettem Mantel und weiter, heller Hose mit feinen Streifen. Sie laufen und zeigen gleich. Damit es abwechselt, merkt sich der Browser in `localStorage` (`bergfuchs.figur.v1`) nur, welche zuletzt kam; beim ersten Besuch entscheidet der Zufall.
- Die Figur steht in Rückansicht, als schaue man ihr über die Schulter. Sie hat natürliche Proportionen, Licht von links oben und Schatten (Verläufe, helle Lichtkante, Schatten am Boden), eine Kapuzenjacke und eine Hose mit Seitenstreifen. Der Arm hebt sich in zwei Gelenken, Schulter und Ellbogen. Landschaft und Fuchs bleiben flach gezeichnet.
- Eine Vektorgrafik im Code, ohne Bilddateien und ohne fremde Server. Bei „Bewegung reduzieren“ steht gleich das Schlussbild da.
- Der Himmel folgt dem Sonnenstand: Morgen, Tag, Abend, Nacht mit Sternen, Stirnlampe, hell leuchtendem Handy und dem Mond in seiner echten Phase. Im Winter und in der Übergangszeit trägt der Mann Mütze und Schal, im Sommer eine Kappe; die Frau trägt Mütze und Schal nur im Winter.
- Oben rechts: Gruß nach Tageszeit, Mondphase und, wenn der Standort schon erlaubt ist, Sonnenauf- oder -untergang. Die Startseite fragt nie nach dem Standort; ohne Freigabe nimmt sie die Mitte Deutschlands. Sonne und Mond rechnet `src/sky/` auf dem Gerät aus (NOAA-Formeln für die Sonne, Meeus für den Mond, siehe unten).

**Touren (GPX):** BergFuchs zeigt eine geplante Tour in der Landschaft; Wege plant er nicht (`src/tour/`).
- Laden: auf der Startseite „Tour aus GPX-Datei laden“, unterwegs der Knopf mit der Wegelinie oben. Gelesen werden Track oder Route samt Höhen und Namen (Komoot, Outdooractive, Garmin und andere); Wegpunkte bleiben außen vor. Unter Android nimmt das installierte BergFuchs GPX-Dateien auch über „Teilen“ an: Das System schickt sie an `/teilen`, der Service Worker (`public/share-target-sw.js`) legt sie in einen eigenen Cache und öffnet die Startseite, die sie dort abholt. Die Datei erreicht nie den Server.
- Speicher: Die Strecke wird vereinfacht (Douglas–Peucker, 2 m quer und 6 m in der Höhe, höchstens 6 000 Punkte) und in `localStorage` abgelegt, Koordinaten auf etwa 1 m und Höhen auf 1 dm, als Differenzen. Bis zu 30 Touren; eine ist aktiv. Fehlende Höhen werden entlang der Strecke ergänzt.
- Reliefkarte: Der Weg vor dir in Pink mit kleinen Pfeilen in Laufrichtung, das gelaufene Stück blass, Start grün, Ziel mit Zielflagge. Liegt die Tour ganz außerhalb, zeigt ein Schild am Rand Richtung und Entfernung.
- Leiste oben: auf der Tour (bis 75 m daneben) „noch 4,2 km · ↑ 320 m · ↓ 610 m“, sonst „350 m neben der Tour“ oder ab 2 km „Tourstart 12 km · SW“. Wo eine Tour dieselbe Stelle zweimal berührt (hin und zurück, Achten), gilt der Durchgang, der zur letzten Position passt; bei gleich nahen Durchgängen zählt ein Schritt voran halb so viel wie einer zurück, so geht es am Wendepunkt einer Hin-und-zurück-Tour mit dem Rückweg weiter.
- Tourblatt (Leiste oder Knopf antippen): Länge, bergauf, bergab, höchster Punkt, Höhenprofil mit „Du bist hier“, die Liste der gespeicherten Touren zum Wechseln und Löschen, „Tour ausblenden“.
- Höhenmeter zählen mit 3 m Hysterese, damit GPS-Rauschen nicht mitzählt; die Werte können darum um wenige Prozent von Komoot abweichen.
- Kamerabild: Die Tour liegt als Linie auf dem Gelände, vorn breiter, hinten schmaler. Durchgezogen, wo sie von hier zu sehen ist, gestrichelt, wo ein Hang oder Grat davor liegt; das gelaufene Stück blass. Dafür wählt `src/tour/tourSight.ts` Punkte bis 30 km Entfernung, nah alle 8 m, fern im Abstand von 1,2 % der Entfernung (höchstens 2 500). Der Horizont-Worker legt jeden auf die Geländehöhe und prüft per Sichtstrahl, ob eine 2 m große Person dort zu sehen wäre (`src/terrain/pathSight.ts`, etwa 10 ms). Gerechnet wird von deinem aktuellen Standort aus, neu nach 15 m Weg, damit die Linie an deinen Füßen beginnt. Gezeichnet wird in `src/render/tourCamera.ts`.
- Offline: „Tour offline speichern“ im Tourblatt oder auf der Startseite legt alle 1 km einen Punkt auf die Tour und speichert für jeden, was der Horizont dort braucht: Höhenkacheln mit 150 km Fernsicht (feinste Stufe bis 30 km, mit 1 km Rand), Gipfel bis 100 km, Ortsnamen bis 30 km, jede Datei nur einmal (`src/app/offline.ts`). Eine Tagestour sind etwa 250–400 Dateien und 10–20 MB, 500 km durch Deutschland gut 1 200 Höhenkacheln. Passt eine Tour nicht unter 2 000 Höhenkacheln (der Cache hält 2 500), reicht die Fernsicht nur 60 km; passt auch das nicht, schlägt BergFuchs Etappen vor. Beim Öffnen des Tourblatts zählt es, wie viele Dateien schon im Cache liegen. Vorher bittet es den Browser um dauerhaften Speicher (`navigator.storage.persist`).
- Auf Kurs bleiben (`src/tour/course.ts`): Ein Pfeil in der Leiste zeigt den Weiterweg, gedreht gegen die Blickrichtung (Kamera: wohin das Handy zeigt; Karte: nach oben). Er zielt auf der Tour 25 m voraus (beim Fahren bis 60 m), neben der Tour auf die nächste Stelle der Linie, ab 2 km auf den Start. Der erste Punkt im Umkreis von 25 m (bei ungenauem GPS bis 35 m) macht dich „auf der Tour“.
  - Neben der Tour: mehr als 40 m (bei ungenauem GPS das 1,5-Fache der Genauigkeit) für 4 s. Die Leiste wird gelb, „60 m neben der Tour“, der Pfeil zeigt zurück. Wieder auf der Tour: 2 s innerhalb von 25 m. Ein einzelner GPS-Sprung warnt nicht.
  - Richtungswechsel: Alle 5 m vergleicht `findTurns` die Richtung der 30 m davor mit der der 30 m danach; wo das auf 45° oder mehr gipfelt, ist eine Kurve (halb ab 45°, links/rechts ab 70°, scharf ab 120°, „umkehren“ bei 150° und mehr, wenn die Linie auf sich selbst zurückläuft). Bei einer langgezogenen Kurve zählt der ganze Winkel aus den Stücken davor und danach. Kleine Zacken und sanfte Bögen bleiben still. Angesagt wird etwa 8 s vorher (25 bis 100 m, Tempo aus dem Fortschritt entlang der Tour), in der Leiste „In 40 m links · noch 3,2 km“, kurz davor „Jetzt links“.
  - Falsche Richtung: 50 m entlang der Tour zurück vom weitesten Punkt, ohne voranzukommen. Ziel: in den letzten 40 m, wenn auf diesem Besuch mindestens 100 m der Tour hinter dir liegen (wer gleich am Ziel startet, bekommt keine Ankunft). Danach warnt das Weggehen nicht mehr.
  - Ansagen (`src/tour/courseVoice.ts`): zwölf feste Sätze von Thorsten (`src/tour/courseLines.ts`), etwa „Gleich halb links.“ oder „Achtung, du bist neben der Tour.“, als MP3 in `public/audio/kurs/` (zusammen gut 150 KB, der Service Worker hält sie von Anfang an für offline bereit). Dazu Vibrationsmuster: kurz für eine Kurve, lang für eine Warnung, eine kleine Melodie am Ziel. Beides lässt sich im Tourblatt unter „Auf Kurs bleiben“ ausschalten, die Stimme auch mit 🔊 im Fahrradmodus; die Wahl liegt in `localStorage` (`bergfuchs.kurs.v1`). Damit iOS später ohne Tippen sprechen darf, spielt der Start der Live-Ansicht (oder der Fahrradmodus, oder ein Tipp) eine stille Datei. In Safari ab iOS 16.4 setzt BergFuchs `navigator.audioSession.type = 'transient'`: Musik aus einer anderen App soll dann nur leiser werden statt zu stoppen. In der Demo wird nichts gesagt.
  - Grenzen: Eine GPX-Datei enthält nur die Linie, keine Kreuzungen. Abbiegehinweise wie im Auto gehen darum nicht; wo die Tour an einer Abzweigung geradeaus geht, sagt BergFuchs nichts. Eine Web-App bekommt bei gesperrtem Bildschirm kein GPS: Führung nur mit eingeschaltetem Bildschirm (er bleibt in Kamera und Karte an). Vibration kann Safari auf dem iPhone nicht. Auf dem Rad gehört das Handy in eine Halterung.
- Fahrradmodus (Knopf im Tourblatt, `src/tour/bike.ts`): Die Karte bleibt unabhängig von der Neigung, die Kamera geht sofort aus, der Bildschirm bleibt an. Karte und Schrift sind um 30 % größer, unten steht groß „noch 12,4 km“ (vor einer Kurve „In 40 m links“) mit einem großen Pfeil zum Weiterweg, darunter die Höhenmeter, die Geschwindigkeit, 🔊 für die Ansagen und „Beenden“. Ab 2,5 m/s (9 km/h) dreht sich die Karte mit der Fahrtrichtung aus dem GPS, sonst mit dem Kompass (`src/sensors/course.ts`). Kurs und Tempo kommen vom Gerät oder aus den Positionen der letzten 12 s; Fixes ungenauer als 50 m zählen nicht.
- Weitergeben: siehe nächster Abschnitt.
- GPS-Aussetzer (Tunnel, Wald) nach dem ersten Fix zeigen nur einen Hinweis; die Standortsuche läuft weiter. Vorher blieb die Fehlerkarte stehen, bis man neu startete.

**Weitergeben per QR-Code, Link oder Datei** (`src/share/`): Eine Tour oder die eigenen Ziele gehen so aufs andere Handy, und eine am Rechner geladene Tour aufs eigene.
- Wo: im Tourblatt „Weitergeben · QR-Code“, auf der Startseite bei geladener Tour „Aufs Handy · QR-Code“, in der Suche „Weitergeben“ für eigene Ziele. Empfangen: „QR-Code scannen“ im Tourblatt und auf der Startseite, „Empfangen“ in der Suche.
- Format (`src/share/shareLink.ts`): Der Inhalt steckt im Link hinter dem `#` (`#tour=…`, `#ziele=…`), den Browser nie an einen Server schicken. Ein kleiner Binärsatz (Version, Name, Punktzahl, Differenzen benachbarter Punkte als Varints mit Zickzack) wird in Base32 mit Ziffern und Großbuchstaben geschrieben. Ein QR-Code speichert diese im dichten Alphanumerik-Modus, die Adresse davor im Byte-Modus. Touren in Einheiten von 2·10⁻⁵° (etwa 2 m) und ganzen Metern Höhe, eigene Ziele auf 10⁻⁵°. Abgeschnittene oder veränderte Links werden erkannt und abgelehnt.
- Vereinfachung: Für den QR-Code so viel, wie in QR-Version 20 mit Fehlerkorrektur L passt (`qrBytes`, aus der Länge der Adresse genau berechnet, hinter `bergfuchs.vercel.app` etwa 750 Bytes), für den Link 4 000 Bytes. BergFuchs nimmt die feinste Stufe, die passt: 3, 4, 6, 8, 11, 15 oder 20 m. Eine Tagestour mit 15–30 km passt in den Code, im Link bleibt sie meist auf 3 m genau. Was auch mit 20 m nicht passt, geht als GPX-Datei mit allen Punkten (`writeGpx` in `src/tour/gpx.ts`); eigene Ziele als JSON-Datei wie bisher.
- QR-Code: erzeugt mit `qrcode` (MIT), gezeichnet in ganzen Pixeln je Modul, schwarz auf weiß mit Ruhezone, auch im dunklen Design (`src/share/qr.ts`).
- Scanner: eigene Kamera mit hoher Auflösung und Dauer-Autofokus. Gelesen wird mit dem `BarcodeDetector` des Browsers, wo es ihn gibt (Chrome auf Android), sonst mit `jsQR` (Apache 2.0), abwechselnd auf dem ganzen Bild und der Mitte. Ein Bildschirmfoto des Codes oder ein eingefügter Link gehen auch. Die Live-Kamera gibt die Kamera sofort ab und nimmt sie danach zurück. Beide Bibliotheken werden erst bei Bedarf geladen, vom eigenen Server.
- Warum ein Scanner in der App: Auf dem iPhone hat BergFuchs vom Home-Bildschirm einen eigenen Speicher. Ein Code, den die normale Kamera liest, öffnet sich in Safari, und die Tour landete dort. Wird ein Link in Safari auf dem iPhone geöffnet, sagt BergFuchs das beim Übernehmen.
- Empfang: BergFuchs zeigt Name, Länge, Höhenmeter und Profil (bei Zielen die Namen) und fragt, ob übernommen werden soll. Danach entfernt es den Teil hinter dem `#` aus der Adresse.

**Tour am Rechner ansehen** (`src/desk/`): Große Reliefkarte, Höhenprofil und ein gezeichnetes Panorama von jedem Punkt der Tour („Was sehe ich vom Gipfel?“).
- Öffnen: eine GPX-Datei irgendwo auf die Seite ziehen (eine JSON-Datei mit eigenen Zielen wird übernommen), oder auf der Startseite „Tour aus GPX-Datei laden“ und dann „Ansehen: Karte, Profil, Panorama“. Die Adresse bekommt `#ansicht`; „←“ und die Zurück-Taste des Browsers führen zur Startseite, Neuladen öffnet die Ansicht wieder. Eine weitere Datei, auf die Ansicht gezogen, wechselt die Tour; die Auswahl oben wechselt zwischen gespeicherten. Läuft die Live-Kamera, bleibt sie, wo sie ist.
- Karte: Ziehen verschiebt, Mausrad (am Touchscreen zwei Finger) zoomt um den Zeiger, Doppelklick zoomt hinein. Das Relief rechnet der Worker für den sichtbaren Ausschnitt (Anfrage `area`, bis 1 800 px, Licht von Nordwesten). Er lädt dafür eigene Kacheln in der Stufe, die zur Pixelgröße passt, und weicht ab 160 Kacheln auf eine gröbere aus (`loadArea` in `src/terrain/tileSource.ts`); die Kacheln des gerade berechneten Panoramas bleiben dabei im Speicher. Gipfel, Ortsnamen und Tour wie auf dem Handy, dazu ein Maßstab; Standort und Entfernungsringe fehlen (`scene.self = false` in `src/render/mapView.ts`).
- Profil (`src/desk/deskProfile.ts`): SVG in der echten Größe des Kastens, mit Kilometer- und Höhenachse und dem höchsten Punkt. Die Maus über dem Profil zeigt den Punkt auf der Karte und umgekehrt, wenn sie nahe an der Tour ist. Klick oder Pfeiltasten wählen den Punkt fürs Panorama. Hat die Datei keine Höhen, holt die Anfrage `heights` sie aus dem Geländemodell.
- Panorama (`src/desk/panorama.ts`): zuerst vom höchsten Punkt der Tour, danach von jedem Punkt, den man im Profil, auf der Tour, an einem Gipfel oder irgendwo auf der Karte anklickt. Der Worker rechnet Horizont, innere Grate und sichtbare Ziele wie auf dem Handy (360° in 0,1°-Schritten, bis 150 km, Ziele bis 100 km samt eigenen) und prüft die Sicht auf die Tour (`pathSight`). Gezeichnet wird zylindrisch mit gleich vielen Pixeln je Grad quer und hoch. Je Bildspalte liegen die Silhouetten von hinten nach vorn übereinander, je ferner, desto heller und blauer (logarithmisch von 1 bis 150 km). Wo ein Grat für ein paar Zehntelgrad aus den Daten fällt oder aus der Horizontlinie auftaucht, verbindet `ridgeBridges` die Enden bis 1°, sonst schiene die fernere Farbe als heller Streifen durch.
- Beschriftung in drei Reihen ohne Überlappung, die wichtigsten zuerst (höchstens 36), Hinweislinien kreuzen keine andere Beschriftung. Ein Klick auf einen Namen markiert den Gipfel auf der Karte. Die Tour liegt rosa im Gelände, gestrichelt wo sie verdeckt ist. Unten Kompassleiste, darunter der 360°-Rundblick mit Norden am linken Rand; ein Klick dort wählt die Richtung. Ziehen dreht, „+“/„−“ und auf breiten Bildschirmen das Mausrad zoomen, Pfeiltasten drehen. Die erste Blickrichtung zeigt dorthin, wo die wichtigsten Gipfel stehen (`bestHeading`).
- Die Ansicht hat einen eigenen Worker. Er endet beim Verlassen, und mit ihm geben die geladenen Höhen ihren Speicher frei. Bis 900 px Breite stehen Karte, Profil und Panorama untereinander.

**Sonne und Mond** (`src/sky/`, Schalter „☀️ Sonne & Mond“ unter ⚙): Wo Sonne und Mond stehen, wann sie hinter welchem Grat verschwinden oder hervorkommen, und ihre Bahn über den Tag.
- Rechnung (`sun.ts`, `moon.ts`): Sonne nach den NOAA-Formeln, Mond nach Meeus (Kapitel 47, gekürzt auf die größten Glieder) mit Parallaxe für den Standort (Kapitel 40), beide mit Refraktion nach Sæmundsson. Genau auf wenige Hundertstel Grad; die Mondphase kommt aus dem wahren Winkel zwischen Mond und Sonne. Keine Tabellen, keine Daten vom Server.
- Hinter dem Grat (`skyEvents.ts`): Verglichen wird der obere Rand von Sonne oder Mond mit der Horizontlinie, die der Worker ohnehin rechnet (mit Erdkrümmung). Abgetastet wird alle 2 Minuten, dann auf 5 Sekunden eingegrenzt. Den Gipfel am Grat sucht `crossingPlace` unter den sichtbaren Gipfeln und Hügeln: höchstens 2° daneben (bei nahen Graten bis 5°) und etwa gleich weit weg; sonst heißt es „im Südwesten (12 km)“. Liegt die Linie unter 0,4° oder die Zeit keine 4 Minuten neben der fürs flache Land, heißt es schlicht „geht auf“ oder „geht unter“.
- Texte (`skyText.ts`): „Die Sonne verschwindet um 15:00 hinter dem Grat bei Höllentalspitzen (10,7 km).“, darunter „Über dem Grat 08:58–15:00 · im Flachland 07:46–16:25“; für den Mond der nächste Auf- oder Untergang und die Phase („Abnehmende Sichel · 11 % beleuchtet“). Zeiten in der Zeitzone des Geräts.
- Kamerabild (`src/render/skyLayer.ts`): Sonne als heller Kreis mit Schein, mindestens 10 px groß, Mond mit Phase, die helle Seite zur Sonne gedreht. Die Bahnen über den Tag gepunktet, wo der Grat sie verdeckt blasser, auf der Sonnenbahn die vollen Stunden. Verdeckt gezeichnete Sonne und Mond gestrichelt. Gezeichnet wird unter Gratlinie, Tour und Beschriftung: Gipfelnamen gehen vor.
- Karte: ein Sonnenbahn-Diagramm um den Standort. Der Ring ist der Horizont, die Mitte senkrecht oben, gedreht wie die Karte. Dazu Stunden, „↑ 08:58“ und „↓ 15:00“ am Ring, wo die Sonne über dem Grat erscheint und verschwindet, und eine Linie vom Standort zur Sonne. Mit eingeschalteter Leiste rückt der Standort etwas nach oben.
- Leiste mit Zeitregler (`skyBar.ts`): heute von 0 bis 24 Uhr in 5-Minuten-Schritten; „Jetzt“ führt zurück, „×“ schaltet aus. Im Fahrradmodus, beim Anlegen eines Ziels und im Film bleibt sie weg. Die Wahl liegt in `localStorage` (`bergfuchs.himmel.v1`).
- Rechenaufwand (`skyModel.ts`): Positionen alle 5 Sekunden, Texte jede Minute, Bahnen und Tageszeiten einmal am Tag und für jeden neuen Horizont, jeweils wenige Millisekunden.

**Sterne und Sternbilder** (Schalter „✨ Sterne“ unter ⚙: Aus, Ab Dämmerung, Immer): die hellen Sterne mit ihren Namen, die Linien der Sternbilder, die fünf hellen Planeten und Großer Wagen, Sommerdreieck und Wintersechseck.
- Daten (`public/data/sky.json`, 50 KB, gzip 19 KB, liegt im Offline-Paket): 1346 Sterne bis 5,0 mag nördlich von −45° aus der HYG-Datenbank, 56 Eigennamen in deutscher Schreibweise, die Linien von 70 Sternbildern aus d3-celestial. Gebaut mit `scripts/build_stars.py`, geladen erst, wenn Sterne zu zeigen sind.
- Rechnung (`stars.ts`, `planets.ts`, `nightSky.ts`): Positionen J2000, Präzession zum Datum (IAU 1976), mit der Sternzeit in den Horizont gedreht, Refraktion wie bei der Sonne. Planeten aus den JPL-Bahnelementen (Standish) mit Lichtlaufzeit, Helligkeit aus Abstand und Phasenwinkel, beim Saturn mit den Ringen. Ohne Nutation und Aberration; das bleibt unter einem Zehntelgrad. Alle 2 Sekunden neu, hinter dem Grat Verdecktes wird nicht gezeichnet.
- Wann (`starStyle`): „Ab Dämmerung“ blendet die Sterne mit dem Sonnenstand ein: ab 1° unter dem Horizont erst Venus und Jupiter, bei −6° die Sterne bis 2 mag, ab −12° alle bis 5 mag. „Immer“ zeigt bei Tag die Sterne bis 3,5 mag. Ist das Kamerabild hell (Sonne über −4°), bekommen Sterne, Linien und Namen einen dunklen Rand.
- Zeitregler: Die Sterne folgen der Uhrzeit der Himmelsleiste („Wo steht um 22 Uhr der Große Wagen?“). Die Leiste nennt dann die Planeten in Sicht: „Saturn im Südwesten, 39° hoch“.
- Kamerabild (`src/render/starLayer.ts`): Sterne in sieben Farbstufen nach dem B−V-Index, Planeten mit Ring und Namen. Gezeichnet ganz unten: Sonne, Mond, Gratlinie, Tour und Gipfelnamen liegen darüber. Die Gipfelnamen werden zuerst gesetzt; Namen am Himmel weichen ihnen aus, sonst bleiben sie weg. Reihenfolge der Namen: Planeten, Figuren, helle Sterne, Sternbilder.
- Nachts ausrichten: Im Dunkeln findet die Kamera den Grat nicht. Ein Tipp auf Mond, Planet oder einen hellen Stern (bis 1,5 mag) wählt ihn als Anker, der nächste Tipp auf seine echte Stelle im Bild korrigiert Richtung und Neigung; ein zweiter Anker auch den Rollwinkel. Das geht nur mit dem Zeitregler auf „Jetzt“. Beim ersten dunklen Himmel kommt dazu einmal ein Hinweis.
- 🔴 Rotes Nachtlicht: Eine rote Ebene über allem (`mix-blend-mode: multiply`) lässt nur Rot durch und dunkelt ab, damit sich die Augen nicht ans helle Display gewöhnen.
- Die Wahl liegt in `localStorage` (`bergfuchs.sterne.v1`, `bergfuchs.nachtlicht.v1`).

**Film „BergFuchs in zwei Minuten“:** Der Knopf 🎬 Film oben rechts auf der Startseite startet eine geführte Vorführung. Sie ist keine Videodatei: Ein Geister-Cursor bedient die echte App in der Schreibtisch-Demo Garmisch.
- Ablauf: Gipfel im Bild, Drehen, Info-Blatt mit Geländeschnitt, Suche (Wank), eigenes Ziel, Zielpfeil, Reliefkarte mit Zoom, Datenschutz.
- Sprechblasen erklären jeden Schritt. Die Stimme Thorsten liest sie vor (künstlich erzeugt mit Piper, Thorsten-Voice, CC0). Leise Musik läuft darunter und wird beim Sprechen leiser.
- In der Leiste: 🗣 Thorsten aus/ein, ♫ Musik aus/ein, Pause und Beenden (auch Escape). Die Sprechblasen bleiben immer sichtbar, auch ohne Ton.
- Ein Tipp ins Bild hält an und fragt: „Selbst ausprobieren“ lässt die Demo offen, „Weiter ansehen“ setzt fort. Ohne Antwort geht es nach 8 Sekunden weiter. Beim Wechsel des Tabs pausiert der Film.
- Ton und Stimme kommen vom eigenen Server, als feste MP3-Dateien. Es gibt keinen Sprachdienst. Die Dateien gehören nicht zum Offline-Paket der App und werden erst beim Start des Films geladen (Musik 5,3 MB, Stimme 0,5 MB).
- Drehbuch und Sätze: `src/film/film.ts` und `src/film/lines.ts`.

**Tourflug in 3D (Vorschau):** Die Kamera fliegt wie eine Drohne über die Landschaft um eine Tour, die Tour als pinke Linie auf dem Gelände. Mit geladener Tour öffnet ihn „🏔 Tourflug in 3D“ auf der Startseite (bei den Touraktionen) und in der Ansicht am Rechner. Ohne eigene Tour zeigt „🏔 Tourflug Partnachklamm“ unter „Weitere Orte und Tourflug“ die Beispieltour Partnachklamm und Graseck bei Garmisch (6,3 km, eine aus OpenStreetMap-Wegen berechnete Runde, siehe unten). Adressen: `#tourflug` (Beispiel) und `#tourflug=<Tour>`; „Zurück“ im Browser schließt ihn wieder. Eine Tour außerhalb des Gebiets meldet BergFuchs vorher.
- Ablauf: Ankunft über der ganzen Tour (3,5 s), kurz Luft holen, dann hinab zum Start und los. Der Flug dauert je nach Länge 25 bis 80 s (Beispieltour 34 s), mit sanftem Anfahren und Bremsen. Am Ziel steigt die Kamera wieder zur Übersicht.
- Steuerung: „⏸ Pause“ / „▶ Weiter“, „↺ Neustart“, „⤢ Übersicht“ und ein Schieber, der an jede Stelle der Tour springt (mit Kilometeranzeige). Ziehen dreht und neigt, zwei Finger oder Mausrad zoomen, auch während des Flugs: Das wirkt dann zusätzlich zur Flugkamera, bis „Neustart“ oder „Übersicht“. Verschieben (zwei Finger, rechte Maustaste) hält den Flug an. Am Rechner gehen auch Leertaste, Pfeiltasten und +/−, wenn das Bild den Fokus hat.
- Linie (`src/flight/drape.ts`, `src/scene3d/tourLine.ts`): Die Tour wird auf die gezeichnete Geländeoberfläche gelegt, mit Punkten im Abstand von höchstens einem Viertel der Maschenweite (beim 30-m-Gitter 7,5 m). Ihre Höhen kommen aus dem Gelände, nicht aus der GPX-Datei, damit sie weder schwebt noch versinkt. Gezeichnet wird ein Band fester Bildschirmbreite mit weißem Rand; was ein Hügel verdeckt, erscheint blass und gestrichelt wie im Kamerabild. Start (grün) und Ziel (rot) haben eine Marke und ein Schild, bei Rundtouren „Start und Ziel“. Die Marke der aktuellen Stelle liegt immer obenauf.
- Flug (`src/flight/flightPath.ts`): Die Kamera schaut von hinten und von oben auf die Tour, Abstand je nach Länge 650 bis 3000 m, im Hochformat bis 1,8-mal weiter. Die Richtung folgt dem Verlauf der Tour, geglättet, damit Serpentinen nicht wackeln. Vor Bergen neigt sie sich steiler (bis 80°), bis sie rund 80 m über dem Gelände steht und freie Sicht auf die Tour hat, und zwar rechtzeitig vorher. Tests über einem künstlichen Gebirge prüfen an 2000 Stellen, dass die Kamera über dem Gelände bleibt, und an jedem Planpunkt die freie Sicht. Unabhängig davon hält die Ansicht die Kamera immer mindestens 60 m über dem Boden, auch wenn du drehst oder zoomst.
- Gelände (`src/flight/tourFrame.ts`, `src/flight/terrainMesh.ts`): ein Gitter um die Tour, im Kern mindestens 13 × 13 km mit 30 m Maschenweite, nach außen stufenlos gröber bis mindestens 45 km. Lange Touren bekommen einen größeren Kern mit gröberen Maschen (eine 47-km-Fahrt: 90 m), damit das Gitter unter 600.000 Punkten bleibt. Der Hinweis unten im Bild nennt die Maschenweite. Die Übersicht schaut zu den Bergen hin. Farben nur aus Höhe und Steilheit, Licht von Westsüdwest, Dunst und Erdkrümmung wie im Panorama. Keine Luftbilder, keine Bäume, Häuser oder Wege.
- Beispieltour: 23 Kacheln, rund 514.000 Punkte und 1,03 Millionen Dreiecke, Linie mit 929 Punkten.
- Laden: three.js (MIT) und die 3D-Teile stecken in eigenen Dateien, die alle mit `scene3d-` beginnen: three.js mit dem Aufbau der Szene und den Video-Bausteinen (`scene3d-flightClip-*.js`, 566 KB, gepackt 143 KB), die Ansicht mit „Als Video“ und Fotos (34 KB) und das Videolabor (16 KB); three.js mit Szene, Video- und Fotobausteinen 572 KB (gepackt 145 KB). Das Hauptbundle enthält davon nichts. Sie werden erst beim Öffnen geladen, nicht bei der Installation, und danach im Service Worker gespeichert (`bergfuchs-3d-v1`), die Höhen ebenso, die Beispieltour unter `bergfuchs-demo-v1`. Ohne Netz geht ein Tourflug, der einmal mit Netz geöffnet war; sonst kommt ein Hinweis. Gezeichnet wird nur, solange sich etwas bewegt. Beim Schließen gibt die Ansicht Grafikspeicher, Worker und Zeitgeber frei.
- Musik: Mit dem Anflug läuft „Tropical Island House 2024“ von Sascha Ende (CC BY 4.0), dieselbe Datei wie im Film, aber lauter (35 %), weil keine Stimme darüber liegt. Sie hält mit dem Flug an und läuft mit „Weiter“ weiter; ♫ oben schaltet sie aus und ein. Öffnet man den Flug ohne Tippen (etwa über eine Adresse), kann der Browser die Musik blockieren; dann ist ♫ durchgestrichen, und ein Tipp darauf startet sie. Die Datei (5,3 MB) kommt vom eigenen Server und erst beim Öffnen; ohne Netz bleibt der Flug still.
- Abspann: Am Ziel blendet die Musik über 6 s aus, und für etwa 10 s erscheint über den Knöpfen ein kleiner Abspann: Tourname und Länge, die Musik mit Lizenz, „Höhen: © Mapterhorn u. a.“, bei der Beispieltour der Weg (© OpenStreetMap-Mitwirkende, ODbL; bei ihr steht das auch unten im Bild), „Tourflug mit BergFuchs“ und ein Link auf alle Quellen.
- „Messwerte“ zeigt Bilder pro Sekunde, Auflösung, Punkte und Dreiecke (gezeichnet), Lade- und Rechenzeit, Tourlänge, Flugdauer, Maschenweite, Linienpunkte und die WebGL-Version, für Tests auf echten Handys. Ohne WebGL 2 oder wenn das System die Grafik beendet, erklärt ein Hinweis, was passiert ist.
- Nicht im Tourblatt der Live-Ansicht: Dort laufen schon Kamera und Sensoren, zusammen mit 3D wäre das zu viel für Akku und Speicher. Von unterwegs geht es über die Startseite.
- Noch nicht dabei: Fotos, die sich selbst zuordnen (aus Aufnahmezeit oder GPS), gespeicherte Erinnerungen und Erinnerungsfilme mit Regie. Das ist Phase 4 in [`docs/PLAN-3D-ERINNERUNG.md`](docs/PLAN-3D-ERINNERUNG.md).

**Fotos im Tourflug (seit 0.28, Phase 3 als Versuch):** 📷 oben im Tourflug öffnet ein Blatt links unter dem Kopf (`src/scene3d/photoPanel.ts`). Es lässt Schieber und Landschaft frei, damit man beim Zuordnen sieht, wo man ist.
- Fotos wählen: bis zu drei, über die Dateiauswahl des Geräts (`accept="image/*"`, keine Berechtigungsabfrage). Jedes wird auf dem Gerät dekodiert, so gedreht, wie das Foto es angibt (`imageOrientation: 'from-image'`; mit gedrehten Handyfotos noch nicht geprüft), und als Kopie mit höchstens 1600 Pixeln Kantenlänge in einen Canvas gezeichnet (`src/scene3d/photos.ts`). Gezeigt werden nur diese Pixel; das Original bleibt unverändert. Zeit und Ort aus dem Foto werden seit 0.30 gelesen, um es einzuordnen (siehe unten), und gehen nirgendwohin. Vorschaubilder sind ebenfalls Canvas, keine Bildadressen; die CSP bleibt unverändert. HEIC, das der Browser nicht öffnet, meldet BergFuchs mit der Bitte, das Foto als JPEG zu exportieren.
- Selbst einordnen (seit 0.30, Phase 4 Schritt 1):
  - **Zeiten der Tour:** `parseGpx` liest `<time>` jedes Punkts (UTC; Wiederholungen am selben Ort zählen als Rast). Weil das Vereinfachen der Strecke Punkte wegwirft, an denen man stand, entsteht beim Laden ein eigenes Zeitprofil: Meter entlang der gespeicherten Tour gegen Zeit, auf 8 m genau, höchstens 2000 Stützpunkte (`src/tour/timeProfile.ts`). Es wird mit der Tour im Browser gespeichert (Feld `t`, ganzzahlige Differenzen; ältere Touren ohne `t` bleiben lesbar). In Link, QR-Code und weitergegebene GPX-Dateien kommt es nicht; ein Test prüft das.
  - **Zeit und Ort des Fotos:** ein eigener kleiner EXIF-Leser für JPEG (`src/flight/exif.ts`, statt einer Bibliothek): `DateTimeOriginal`, `OffsetTimeOriginal`, GPS-Position und GPS-Uhr (UTC), aus den ersten 256 KB der Datei. Die Zeitzone kommt aus dem Foto, sonst aus der GPS-Uhr (in Viertelstunden), sonst gilt deutsche Zeit (`Europe/Berlin`, mit Sommerzeit). Geprüft mit selbst gebauten Bytes in beiden Byte-Reihenfolgen, mit abgeschnittenen und verdorbenen Dateien und mit Fotos, die Pillow geschrieben hat.
  - **Regeln** (`src/flight/photoPlace.ts`): Zeit und Ort passen zusammen (höchstens 300 m entlang der Tour auseinander, Foto höchstens 100 m neben der Linie): **sicher**, an der Stelle des Orts. Nur der Ort, die Tour kommt dort einmal vorbei: sicher; mehrmals (hin und zurück), oder 100–300 m neben der Linie: **unsicher**. Mit Zeit entscheidet sie, welcher Durchgang es war. Nur die Zeit, mit Zeitzone aus dem Foto: sicher; geschätzte Zone, oder bis 15 Minuten vor dem Start oder nach dem Ende: unsicher. Widersprechen sich Zeit und Ort, gilt der Ort, unsicher. Sonst **keine** Zuordnung, mit Grund („Aufgenommen außerhalb der Tourzeit“, „5 km von der Tour entfernt aufgenommen“, „Foto ohne Zeit und Ort“).
  - **Im Blatt:** Fotos stehen in der Reihenfolge der Tour, jedes mit Stelle, Aufnahmezeit und „sicher: …“, „bitte prüfen: …“ oder „nicht zugeordnet: …“; Unsicheres und nicht Zugeordnetes ist gelb markiert. Ein Satz sagt, was die Fotos ergeben haben. Bei Touren mit Zeiten nennt „Stelle jetzt“ auch die Uhrzeit an dieser Stelle. Touren ohne Zeiten (Planungen, oder vor 0.30 geladen) sagen das oben im Blatt.
- Von Hand korrigieren: Fotos ohne Zuordnung werden gleichmäßig über die Tour verteilt. „Hierher“ setzt ein Foto an die Stelle, an der der Flug gerade steht (Schieber), und es heißt dann „von Hand gesetzt“. Jedes Foto hat eine kleine gelbe Marke an der Linie (`src/scene3d/photoLayer.ts`). Steht der Flug an einem Foto, zeigt er es gleich.
- Im Flug (`src/flight/photoTimeline.ts`, mit Tests): An jedem Foto bremst die Kamera 1,6 s lang sanft ab, hält 2,8 s und fährt 1,6 s wieder an; jedes Foto verlängert den Flug um 4,4 s. Liegen Fotos dicht beieinander, bekommt jedes seinen eigenen Halt. Der Schieber und „Weiter“ funktionieren wie vorher.
- Zwei Übergänge zum Vergleichen, wählbar im Blatt:
  - „Ins Bild fliegen“ (`src/flight/photoPose.ts`, mit Tests): Das Foto steht als Karte mit weißem Rand in der Landschaft, quer zur Blickrichtung zwischen Kamera und Tour. Die Kamera fliegt geradeaus darauf zu, bis das Foto 90 % der Bildbreite oder -höhe füllt, und kriecht beim Halten noch etwas näher. Weil sie auf ihrer eigenen Sichtlinie bleibt, die der Flug schon frei von Bergen geplant hat, stößt sie nirgends an. Die Karte liegt immer obenauf, kein Hügel schneidet sie.
  - „Überblenden“ (`src/scene3d/photoFade.ts`): Die Landschaft wird weich (klein und wieder groß gezeichnet, das geht in jedem Browser) und dunkler, mit leichter Vignette. Das Foto blendet mit weißem Rand ein und wächst langsam.
- Gespeichert wird nichts: Schließt man den Tourflug, sind die Fotos weg, mit ihnen Zeit und Ort, die nur im Arbeitsspeicher lagen (Entscheidung E7). Dauerhaft erst mit „Meine Erinnerungen“ in Phase 4.
- Im Video: „Mit deinen Fotos“ (an, wenn Fotos gewählt sind) nimmt sie mit dem gewählten Übergang auf. Fotos in der Zone um Start und Ziel fallen weg, die Karte sagt wie viele. Vor dem Teilen erinnert der Hinweis daran, dass Fotos Gesichter, Hausnummern oder Kennzeichen zeigen können.
- Geprüft in der Arbeitsumgebung (Headless-Chromium mit Software-Grafik, als Galaxy S24 und am Rechner; Testbilder aus ffmpeg, keine echten Fotos): Bild 2400 × 1800 auf 1600 × 1200 verkleinert, Hochformat, eine kaputte `.heic`-Datei mit Hinweis, ein viertes Foto abgewiesen, „Hierher“, Entfernen, beide Übergänge im Flug und im Video. Beispieltour mit zwei Fotos: 1287 Bilder, 42,9 s, 22,8 MB („Ins Bild fliegen“) und 22,6 MB („Überblenden“); ffmpeg dekodiert beide fehlerfrei.

**Tourflug als Video (seit 0.27):** 🎬 in der Leiste des Tourflugs (auf schmalen Handys nur das Bild, Name „Als Video speichern“) öffnet eine Karte (`src/scene3d/flightVideo.ts`). Daraus entsteht auf dem Gerät eine MP4-Datei des Flugs, mit Weg A des Videolabors: Bild für Bild gezeichnet und mit WebCodecs kodiert, eigener MP4-Schreiber, keine fremde Bibliothek.
- Format: 720 × 1280 (Hochformat), 30 Bilder pro Sekunde, Ziel 5 Mbit/s, H.264 mit AAC (sonst Opus). Länge wie der Flug ohne Anflug, 25 bis 80 s (Beispieltour 34 s, etwa 20 MB). Am Anfang drei Sekunden Titel, am Ende die Quellen: Musik mit „gekürzt, ein- und ausgeblendet“, Höhen, bei der Beispieltour der Weg, „Tourflug mit BergFuchs“ und `bergfuchs.vercel.app/lizenz.html`.
- Wahl vor dem Erzeugen:
  - „Mit Musik“ (an): der Anfang des Stücks, auf die Länge gekürzt, 0,6 s ein- und 1,5 s ausgeblendet.
  - „Tourname im Bild“ (an): Titel ist der Tourname, darüber „Tourflug · 6,3 km“. Aus: „Tourflug“ mit „BergFuchs · 6,3 km“.
  - „Start und Ziel verbergen“ (bei eigenen Touren an, bei der Beispieltour aus): Die Linie beginnt erst, wo die Tour einen Kreis von 400 m um den Start zum ersten Mal verlässt, und endet, wo sie den Kreis um das Ziel zum letzten Mal betritt. Die Schnittstellen sind genau berechnet, nicht auf Linienpunkte gerundet. Start- und Zielmarke fehlen, und die Kamera fliegt nur dieses Stück. Führt die Tour unterwegs durch einen der Kreise, bleibt das Stück sichtbar. Bleiben weniger als 300 m oder weniger als 30 % der Tour übrig, ist der Schalter gesperrt und sagt, dass Start und Ziel zu sehen sind (`src/flight/privateZone.ts`, mit Tests).
- Erzeugen: Fortschritt in Bildern, „Abbrechen“ (auch Escape). Der Bildschirm bleibt so lange an. Die Landschaft wird nicht neu geladen; das Video zeichnet dieselbe Welt wie die Ansicht, mit eigenem Zeichenkontext. Der Flug auf dem Bildschirm hält so lange an.
- Danach Pflicht-Vorschau: Das Video steht zur Ansicht da. „Speichern“ und „Teilen“ gehen erst, wenn es gestartet wurde. Darüber steht, ob es Start und Ziel zeigt. „Teilen“ gibt es nur, wo der Browser Videodateien teilen kann; geht es schief, wird die Datei heruntergeladen.
- Datei: immer `bergfuchs-tourflug.mp4`, ohne Ort, Datum oder Tourname. Erstellungs- und Änderungszeit 0, keine `udta`- oder `meta`-Felder. Nichts wird hochgeladen.
- Den Knopf gibt es nur, wenn der Browser einen H.264-Encoder für dieses Format hat. Weg B (Aufnahme in Echtzeit) gibt es hier nicht; ohne WebCodecs bleibt der Knopf weg.
- Geprüft in der Arbeitsumgebung (Headless-Chromium mit Software-Grafik, als Handy und am Rechner): Beispieltour 1023 Bilder, 34,1 s, 19,9 MB in 62 s; dieselbe Linie als eigene Tour mit verborgenem Start und Ziel 958 Bilder, 32 s, 18,5 MB; ohne Musik ohne Tonspur. ffprobe und ffmpeg lesen und dekodieren die Dateien fehlerfrei. In Einzelbildern beginnt die Linie ohne Startmarke rund 400 m vom Start. Nach dem Schließen zeigt die Ansicht wieder die ganze Tour mit Marken. Eine echte 0,9-km-Runde liegt fast ganz im 400-m-Kreis: Dort ist das Verbergen gesperrt.

**Videolabor (Test für den Videoexport, Phase 2):** Unter [`/?labor=video`](https://bergfuchs.vercel.app/?labor=video), nicht im Menü. Es prüft, ob ein Gerät den Tourflug als Videodatei speichern kann, und erzeugt dafür ein Testvideo der Beispieltour Partnachklamm (`src/scene3d/videoLab.ts`, `src/video/`). Den fertigen Export für jede Tour gibt es seit 0.27 im Tourflug (siehe oben); das Labor bleibt für Gerätetests.
- Fähigkeiten: 3D-Grafik, H.264-Encoder in drei Profilen (mit Angabe, ob die Hardware hilft), Ton als AAC oder Opus, die Formate der Bildschirmaufnahme (MediaRecorder), ob das Teilen eine Videodatei annimmt und ob die App installiert ist.
- Länge: 5 Sekunden oder der ganze Flug (Beispieltour 34,1 s), wahlweise mit Musik. Bild 720 × 1280 (Hochformat), 30 Bilder pro Sekunde, Ziel 5 Mbit/s. Im Bild stehen am Anfang Tourname und „Tourflug · Testvideo“, in den letzten Sekunden die Quellen: Musik mit Lizenz und dem Hinweis „gekürzt, ein- und ausgeblendet“, Höhen, Weg und der Link auf alle Quellen.
- Weg A, Bild für Bild (`src/video/encode.ts`, `src/scene3d/flightClip.ts`): Jedes Bild wird für seinen eigenen Zeitpunkt gezeichnet und sofort mit WebCodecs kodiert (H.264, erst Baseline 3.1, sonst Main oder High). Die Rechenzeit ändert also das Video nicht. Die Musik wird auf dem Gerät gemischt (OfflineAudioContext, 48 kHz Stereo, 0,6 s ein- und 1,5 s ausgeblendet) und als AAC kodiert, wo das Gerät es kann, sonst als Opus. Daraus schreibt ein eigener kleiner MP4-Schreiber (`src/video/mp4.ts`, keine fremde Bibliothek) die Datei, das Inhaltsverzeichnis vorn. Was Encoder uneinheitlich liefern, gleicht er aus (`src/video/aac.ts`): Die AAC-Kennung kommt nackt in die Datei, auch wenn Safari sie in Apples Hülle liefert (WebKit-Fehler 302253). ADTS-Köpfe werden entfernt, jedes AAC-Paket zählt 1024 Samples, leere Pakete fallen weg. Wechselt der H.264-Encoder unterwegs seine Parameter, stehen die neuen vor dem Schlüsselbild.
- Weg B, Echtzeit-Aufnahme (`src/video/record.ts`): Der Browser nimmt das Bild in Echtzeit mit MediaRecorder auf, die Musik direkt in die Aufnahme, nicht über den Lautsprecher. Format und Qualität bestimmt der Browser, bevorzugt MP4, sonst WebM. Wenn das Gerät zu langsam ist, fehlen Bilder.
- Ergebnis: Das Video steht zuerst zur Ansicht da, dann folgen „Speichern“ und „Teilen“. Gezeigt werden Format, Größe, Bitrate, Bilder, Rechenzeit, grob der JS-Speicher (nur Chrome), was die Datei über sich verrät (Erstellungszeit, Zusatzfelder) und ob der eigene Abspieler sie abspielt. Bei Weg A zusätzlich (`src/video/describe.ts`):
  - „Bildspur“ und „Tonspur“ (im Bericht als „Spuren“). Bild: Bilder, Schlüsselbilder, Bildabstände und ob der Encoder seine Parameter wechselte. Ton: Pakete, Länge und woher die AAC-Kennung stammt (vom Encoder, aus Apples Hülle ausgepackt oder selbst gebildet).
  - „Tonprobe“: Das Gerät dekodiert die Tonspur mit der Kennung, die in der Datei steht, und meldet die lauteste Stelle. „Stumm“ oder ein Fehler zeigt, dass die Datei keinen hörbaren Ton hat.
- Dateiname neutral, ohne Ort, Datum oder Tourname: `bergfuchs-videotest-a.mp4`, bei Weg B mit der Endung des wirklichen Formats (`.mp4`, `.webm`, `.mkv`). Eine WebM-Datei heißt nie `.mp4`.
- Keine Metadaten bei Weg A: Der MP4-Schreiber setzt Erstellungs- und Änderungszeit auf 0 und schreibt keine `udta`- oder `meta`-Felder, also weder Ort noch Gerät. Weg B schreibt, was der Browser schreibt. Chrome setzt dort die Erstellungszeit, das Labor zeigt sie an.
- Bericht: Er nennt Browser und Gerätetyp laut Browser, die Fähigkeiten und die Ergebnisse, ohne Standort und ohne persönliche Daten. „Bericht kopieren“ legt ihn in die Zwischenablage; ob er weitergegeben wird, entscheidet der Nutzer. Nichts wird hochgeladen.
- Gemessen in der Arbeitsumgebung (Headless-Chromium mit Software-Grafik, kein echtes Handy): Weg A, 5 s: 150 Bilder in 9,4 s, 2,5 MB, H.264 mit Opus, weil dieses Chromium kein AAC kodiert. Ganzer Flug: 1029 Bilder in 64,5 s, 19,9 MB. Weg B: MP4 mit H.264 und Opus, aber nur 266 von 1029 Bildern, weil die Software-Grafik zu langsam ist. ffprobe und ffmpeg lesen und dekodieren beide Dateien fehlerfrei.
- Erste Tests auf Handys (Labor 0.24, vom Nutzer; Galaxy S24 als installierte App, iPhone mit Chrome unter iOS 26.3.1). Beide haben H.264-Encoder mit Hardware und AAC. Weg A braucht dort für den ganzen Flug (34,3 s) nur 6 bis 10,5 s, ist also 3- bis 5-mal schneller als Echtzeit, und schreibt keine Metadaten. Weg B läuft auf beiden, schreibt aber die Erstellungszeit in die Datei.
- Zwei Fehler bei Weg A in 0.24:
  - Auf dem iPhone fehlte der Ton. Ursache: die verpackte AAC-Kennung von Safari. Nachgestellt: Mit ihr las ffprobe die alte Datei als „22050 Hz, 0 Kanäle“. Behoben in 0.25.
  - Auf dem S24 brach ein Weg-A-Video beim Weiterleiten an WhatsApp nach etwa 3 s ab, Weg B nicht.
- Zweite Tests auf denselben Handys (Labor ab 0.25, vom Nutzer):
  - iPhone: Weg A hat jetzt Ton.
  - S24, Weiterleiten an WhatsApp: Weg A geht, auch schneller. Jetzt bricht Weg B nach etwa 3 s ab. Das ist umgekehrt zur Meldung von 0.24. Weg B ist seitdem unverändert; ob 0.25 Weg A repariert hat oder die erste Meldung die Wege vertauscht hat, lässt sich nicht mehr klären.
  - Vermutung zu Weg B, nicht geprüft: Chrome schreibt bei der Aufnahme ein fragmentiertes MP4. Im Kopf steht als Gesamtlänge 0, das Video folgt in Stücken (in der Arbeitsumgebung nachgesehen). WhatsApp liest davon womöglich nur das erste Stück. Weg A schreibt eine gewöhnliche MP4 mit vollständigem Inhaltsverzeichnis vorn.
  - Damit ist Weg A der Weg für einen späteren Export: schnell, mit Ton auf beiden Handys, ohne Metadaten, und WhatsApp nimmt ihn auf dem S24 an. Empfehlung: Weg B nicht weiterverfolgen und nur zum Vergleich im Labor lassen.

**Strom sparen (Kamera und Bildschirm):** Die Kamera läuft nur, wenn ihr Bild gebraucht wird (`src/camera/cameraPower.ts`).
- Reliefkarte: Nach 2,5 s flach geht die Kamera aus. Kurzes Kippen schaltet so nicht hin und her. Beim Aufrichten startet sie neu.
- Hintergrund: Wechselt man die App, geht die Kamera aus; bis sie zurück ist, bleibt das letzte Bild stehen.
- Ruhe: Zwei Minuten ohne Drehung über 1,5° und ohne Tipp frieren das Bild ein und schalten die Kamera ab. Eine Bewegung oder ein Tipp weckt sie.
- Die Bildauswertung zum Einrasten pausiert mit. Die Beschriftung bleibt, weil die Geometrie des letzten Kamerabilds gilt.
- Bildschirm: In Kamera und Karte hält BergFuchs ihn an (Screen Wake Lock, `src/app/screenWake.ts`), etwa am Fahrradlenker mit Ladekabel. Nach einem App-Wechsel fordert es die Sperre neu an. Verweigert das Handy sie (Energiesparmodus), kommt einmal ein Hinweis. Das Messpanel (⚙) zeigt unter „Kamera“ den Zustand.

**Info, Datenschutz und Impressum:** Der Knopf ⓘ neben dem Film öffnet ein Info-Fenster (`src/app/about.ts`).
- Oben: Film ansehen, kurze Beschreibung, Hinweis auf das private Projekt ohne Gewähr, Feedback über GitHub oder E-Mail.
- „So funktioniert’s“: achtzehn kurze Antworten, etwa wie BergFuchs die Berge erkennt, was bei einer schiefen Linie hilft, ob man heute die Alpen sieht, wie man sucht, eine Tour lädt, auf ihr bleibt und sie am Rechner ansieht, wann die Sonne hinter dem Berg verschwindet, wo welche Sterne stehen, wie man nachts ausrichtet, mit dem Fahrrad fährt, Touren und Ziele per QR-Code weitergibt, offline unterwegs ist, Akku spart und wie der Tourflug in 3D geht.
- „🎨 Darstellung“: Automatisch (folgt dem Handy), ☀️ Hell oder 🌙 Dunkel. `public/theme-boot.js` setzt die Wahl vor dem ersten Bild, auch auf den Rechtsseiten; `src/app/theme.ts` speichert sie.
- „Datenschutz – häufige Fragen“: was das Gerät verlässt, was in einem QR-Code oder Link steht, was gespeichert wird, Diktat, Links zu anderen Diensten.
- Impressum (§ 5 DDG und § 18 MStV), Daten und Lizenzen, Links auf `/datenschutz.html` und `/lizenz.html`. Die Fußzeile der Startseite verlinkt Impressum, Datenschutz und Lizenz ebenfalls.
- Die beiden Rechtsseiten sind eigenständige HTML-Seiten, nur mit dem kleinen Skript für Hell und Dunkel. Der Service Worker liefert sie offline aus und biegt sie nicht auf die App um.

Begründungen: [`docs/PLAN-RUHE-INFO-SUCHE.md`](docs/PLAN-RUHE-INFO-SUCHE.md).

Kamerabild, Standort und Sensordaten verlassen das Gerät nicht. Die App nutzt keine Spracherkennung im Browser, weil die Web Speech API die Aufnahme an Google oder Apple schickt. Zur Laufzeit kontaktiert die App keine fremden Server: Höhen- und Gipfeldaten kommen vom eigenen Origin, also verrät auch kein Kachelabruf den Standort an Dritte.

## iPhone und iPad

BergFuchs läuft in Safari ab iOS 16.4. Am besten über „Teilen → Zum Home-Bildschirm“ starten: Dann bleiben offline geladene Gegenden erhalten, die Safari bei Websites nach sieben Tagen ohne Besuch löscht. Für die Labels braucht BergFuchs den genauen Standort (Einstellungen → Datenschutz & Sicherheit → Ortungsdienste → Safari-Websites → „Genauer Standort“). Was auf iOS anders ist und wie BergFuchs damit umgeht: [`docs/IOS.md`](docs/IOS.md).

## Lokal starten

```bash
pnpm install
pnpm dev
```

Für Kamera und Sensoren braucht ein echtes Smartphone HTTPS, am einfachsten über ein Vercel Preview Deployment.

**Schreibtisch-Demo:** „Demo ohne Standort“ auf der Startseite öffnet mit einem Tipp den Blick vom Wank, „Weitere Orte und Tourflug“ darunter die übrigen Orte. Beide zeichnen die Landschaft aus dem Höhenmodell, ohne Kamera und ohne Berechtigungen. Direktlinks: `/?demo=garmisch`, `wank`, `muenchen`, `feldberg`, `brocken`, `essen`, `hattingen`, `velbert`. Im Debug-Panel simuliert „Kompassfehler simulieren“ einen Fehler von +6°/+1°. Daran lässt sich Einrasten und manuelles Ausrichten prüfen.

## Messmodus (Phase 0)

`?debug=1` öffnet das Messpanel. Es zeigt GPS samt Genauigkeit, Missweisung, DEM-Standorthöhe, Sensor-Heading, Quelle samt Kompassgenauigkeit, Pitch/Roll, Rohwerte α/β/γ, manuelle und automatische Korrektur, Einrast-Status, Horizontrechenzeit und FPS. Die erkannte Bild-Skyline lässt sich rot einblenden.

**Messanleitung:**

1. An einem bekannten Standort (z. B. Garmisch Ortsmitte, Wank, Kreuzeck, Eibsee; im Ruhrgebiet Isenberg, Neue Isenburg, Velbert) `?debug=1` öffnen.
2. Handy ruhig auf einen markanten Gipfel oder Turm richten.
3. „Messpunkt speichern“ drücken. Das JSON mit Pose, Rohwerten, Korrekturen und einem Kamerabild wird nur lokal geteilt oder heruntergeladen.
4. Danach per Anker ausrichten und erneut speichern. Die Differenz der Korrekturen ergibt Kompass- und Neigungsfehler; mehrere Standorte ergeben den FOV-Fehler.

## Tests und Build

```bash
pnpm test     # Vitest: Geometrie, Terrain (inkl. Golden Tests gegen das echte Paket), WMM, Registrierung
pnpm build
```

Das App-Symbol ist das Familienzeichen von TourFuchs und SoundFuchs: derselbe Fuchskopf, bei BergFuchs mit einem Berg auf dem Kopf. Quellen sind `public/icons/bergfuchs.svg` und `icon-maskable.svg`; `node scripts/build_icons.cjs` erzeugt daraus alle PNG-Größen (braucht Playwright mit Chromium).

Die Tests des MP4-Schreibers (`src/video/mp4.test.ts`) bauen Dateien aus echten H.264-, Opus- und AAC-Proben (`src/video/testdata/samples.json`: ein Testbild und ein Sinuston; neu erzeugen mit `node scripts/build_video_testdata.cjs`, braucht Playwright und ffmpeg). Wo ffprobe und ffmpeg installiert sind, lesen und dekodieren diese die Dateien zusätzlich. Gleiche Eingaben in anderer Form müssen Byte für Byte dieselbe Datei ergeben: AAC-Kennung in Apples Hülle oder fehlend, Pakete mit ADTS-Kopf, Längen 0, leere Pakete. `src/video/aac.test.ts` prüft das Auspacken und Bilden der Kennung.

Ausgewählte Tests: Golden Test Garmisch (Alpspitze von der Ortsmitte, Zugspitze und Alpspitze vom Wank, jeweils Azimut und Elevation ±0,2°). Zugspitze von München in 93 km sichtbar. Feldberg und Brocken auf ±5 m. WMM gegen die zwölf NOAA-Testwerte. Der Sichtbarkeits-Vorfilter versteckt in einem Raster von 14 641 Punkten keinen einzigen sichtbaren. Synthetischer Skyline-Abgleich: Kurs ±8°, Pitch/Roll ±1°, 20 % verdeckt, mit Rauschen; Ergebnis Median 0,10°, Maximum 0,17°. Zusätzlich darf das Verfahren in schwierigem Gelände nie mehr als 1° daneben einrasten und meldet bei Nebel oder vollständiger Verdeckung keine Konfidenz.

## Datenpakete bauen

Höhen (einmalige Extraktion aus Mapterhorn, danach selbst gehostet; setzt nach Abbruch fort):

```bash
python3 scripts/build_terrain_pack.py --area scripts/data/germany.geojson --name de \
  --level 12:20 --level 10:100 --level 8:180                     # ≈ 1 h, 222 MB
python3 scripts/build_terrain_pack.py --point 47.49,11.10 --name test --level 12:10   # kleines Testpaket
```

Ziele (Wikidata samt Titeln der deutschen Wikipedia-Artikel; Abfragen werden in `.cache/wikidata` zwischengespeichert, `--cached-only` baut nur aus dem Cache; Gipfel werden auf das Höhenpaket gerückt):

```bash
python3 scripts/build_pois.py --area scripts/data/germany.geojson --name de --merge-osm scripts/data/garmisch-osm.json \
  --extra scripts/data/extra-pois.json   # von Hand ergänzte Kuppen
```

Ortsnamen für die Karte (Wikidata; Cache in `.cache/wikidata-places`, gut eine Stunde beim ersten Lauf):

```bash
python3 scripts/build_places.py --area scripts/data/germany.geojson --name de
```

Sterne und Sternbilder (aus einmal von Hand geladenen Dateien: `hyg_v44.csv.gz` von codeberg.org/astronexus/hyg, `constellations.lines.json` und `constellations.json` aus d3-celestial; nur Python-Standardbibliothek):

```bash
python3 scripts/build_stars.py --src /pfad/zu/den/downloads
```

Beispieltour des Tourflugs (aus einem einmal über die OSM-API geladenen Ausschnitt, `api/0.6/map?bbox=11.104,47.455,11.134,47.487`; nur Python-Standardbibliothek). Das Skript sucht über die begehbaren OSM-Wege den kürzesten Weg zwischen Skistadion, Kasse der Klamm, Stausee, Graseck und Klammhaus:

```bash
python3 scripts/build_demo_tour.py area.osm public/data/demo/partnachklamm-osm.gpx
```

Die Skripte brauchen Python 3.10+, Pillow, NumPy, Shapely und mapbox-vector-tile. Formate: [`public/data/README.md`](public/data/README.md).

Stimme für den Film und die Ansagen auf der Tour (Piper mit dem Modell `de_DE-thorsten-high`, offline; Einrichtung und Prüfsummen in [`docs/licenses/thorsten-voice.md`](docs/licenses/thorsten-voice.md)):

```sh
PIPER_PYTHON=.piper/bin/python PIPER_MODEL=thorsten.onnx node scripts/build_speech.mjs
```

## Datenquellen und Lizenzen

- Ziele und Ortsnamen: Wikidata (CC0); Gipfel um Garmisch: © OpenStreetMap-Mitwirkende, ODbL
- Beispieltour des Tourflugs: aus Wegen von OpenStreetMap berechnet, © OpenStreetMap-Mitwirkende, ODbL (die Linie ebenfalls)
- Höhen: © Mapterhorn und 45 Quellen, darunter die Vermessungsverwaltungen aller 16 Bundesländer (überwiegend CC BY 4.0 oder Datenlizenz Deutschland), die Nachbarländer und Copernicus GLO-30 (© DLR e.V. 2010–2014 und © Airbus Defence and Space GmbH 2014–2018, bereitgestellt unter COPERNICUS von der Europäischen Union und der ESA)
- Missweisung: World Magnetic Model 2025 (NOAA NCEI / BGS, gemeinfrei)
- Sterne: HYG-Datenbank v4.4, David Nash (astronexus), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.de). Der Auszug `public/data/sky.json` steht ebenfalls unter CC BY-SA 4.0.
- Sternbilder (Linien und deutsche Namen): [d3-celestial](https://github.com/ofrohn/d3-celestial), © 2015 Olaf Frohn, BSD-3-Clause; Lizenztext auf `/lizenz.html`
- Planeten: Bahnelemente von E. M. Standish, JPL Solar System Dynamics
- Landesgrenze für den Kachelzuschnitt: Natural Earth (gemeinfrei)
- Musik im Film, im Tourflug, in dessen Video und im Testvideo des Videolabors: „Tropical Island House 2024“ von Sascha Ende – ende.app, Lizenz [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.de) ([ende.app/standard-license](https://ende.app/de/standard-license)). Abgespielt leiser und mit Ein- und Ausblenden, im Film in Schleife; die Datei ist unverändert. In Videos gekürzt und ein- und ausgeblendet; der Urheber erlaubt das auch für veröffentlichte Videos, nur nicht die Anmeldung bei Content-ID-Systemen (geprüft am gesicherten Text vom 25.09.2026). Belege: [`docs/licenses/tropical-island-house-2024/`](docs/licenses/tropical-island-house-2024/README.md)
- Stimme im Film und bei den Ansagen auf der Tour: Thorsten-Voice von Thorsten Müller (CC0 1.0), mit Piper künstlich erzeugt. Herkunft: [`docs/licenses/thorsten-voice.md`](docs/licenses/thorsten-voice.md)
- Software im Bundle: Workbox (MIT, Google), vite-plugin-pwa (MIT, Anthony Fu), qrcode (MIT, Ryan Day) mit dijkstrajs (MIT, Wyatt Baldwin), jsQR (Apache 2.0, Cosmo Wolfe, Jefff Nelson und Mitwirkende), three.js (MIT, three.js authors; nur in der 3D-Landschaft). Die vollständigen Lizenztexte liefert die App unter [`/lizenzen-software.txt`](public/lizenzen-software.txt) mit.

Die Namensnennung für Musik und Stimme steht in der Fußzeile der Startseite und auf der Abschlusskarte des Films, die für die Musik auch im Abspann des Tourflugs. In der Kameraansicht steht die Attribution dauerhaft unten. Ein Tipp darauf zeigt die vollständigen Quellangaben der Kacheln, die für den Standort geladen sind. Die Liste im Manifest entsteht beim Bau automatisch aus der Abdeckungskarte von Mapterhorn. Details: [`public/data/README.md`](public/data/README.md).

## Grenzen

- **Flachland und Mittelgebirge:** Die Landes-DGMs sind reine Geländemodelle. Die sichtbare Skyline besteht dort oft aus Bäumen und Häusern, die bis zu einige Grad über der DEM-Linie liegen. Der Aligner gewichtet Bild-Skyline oberhalb des Geländes schwächer, rastet bei sehr gleichförmiger Skyline aber bewusst nicht ein. Im Flachland sind die Labels der Hauptnutzen.
- Ziele kommen außerhalb von Garmisch nur aus Wikidata. Dort fehlen manche kleine Kuppen, die in OpenStreetMap stehen.
- Das WMM2025 gilt bis Ende 2029.
- Die Genauigkeit von Kompass, Pitch/Roll und FOV auf echten Geräten ist noch nicht gemessen; dafür ist der Messmodus da.
- Wolken, Nebel und Gegenlicht verhindern das Einrasten. Die Linie bleibt dann gestrichelt.
- Sterne und Planeten stimmen auf wenige Bogenminuten. Wie gut sie im Bild sitzen, hängt aber an der Ausrichtung: Nachts hilft nur ein Anker am Mond, an einem Planeten oder einem hellen Stern. Viele Handykameras zeigen nachts nur Mond, Venus und Jupiter.
- Die Karte zeigt Gelände, Ziele und Ortsnamen, aber keine Straßen oder Wege. Zum Navigieren taugt sie nicht. Wo Wikidata einen Ortsteil nicht kennt, fehlt sein Name.
- „Als Video“ im Tourflug ist bisher nur in der Arbeitsumgebung geprüft (Chromium mit Software-Grafik), noch nicht auf einem Handy. Das Testvideo des Labors, mit derselben Technik, geht auf einem S24 und einem iPhone schnell und mit Ton, auf dem S24 auch das Weiterleiten an WhatsApp. Nicht geprüft sind WhatsApp auf dem iPhone, der WhatsApp-Status, Safari selbst und schwächere Handys. Browser ohne H.264 in WebCodecs bekommen keinen Videoknopf.
- Fotos im Tourflug sind ein Versuch: höchstens drei, nur für die Sitzung. Seit 0.30 ordnen sie sich nach Zeit und Ort selbst ein; geprüft ist das nur mit Testfotos und einer selbst aufgezeichneten Runde, noch nicht mit echten Handyfotos. Offen: Ob die Fotoauswahl von iPhone und Android den Aufnahmeort mitgibt oder entfernt; HEIC-Fotos (auch wenn Safari sie öffnet) und PNG ordnen sich nicht selbst ein; eine falsch gehende Kamerauhr wird nicht erkannt; Touren von vor 0.30 haben keine Zeiten, bis man die GPX-Datei neu lädt. Beim Ausprobieren von 0.28 (noch von Hand zugeordnet) hat alles funktioniert, auch auf dem iPhone (dort ohne HEIC-Hinweis), Hochkantfotos stehen offenbar richtig. Als Übergang hat „Ins Bild fliegen“ am meisten überzeugt und bleibt die Vorgabe; „Überblenden“ bleibt wählbar. Nicht geprüft: große Fotos auf schwachen Handys.
- Die Privatzone ist ein Kreis von 400 m um Start und Ziel. Sie verbirgt die Haustür, nicht die Gegend: Landschaft, Linie und Tourname können sie verraten. Bei sehr kurzen Touren lässt sie sich nicht nutzen.
- Der Tourflug in 3D ist eine Vorschau. Wie flüssig er auf Handys läuft, ist noch nicht gemessen: Erstes Testgerät ist ein Samsung Galaxy S24, schwächere Android-Handys und das iPhone sind noch offen. Seine Farben sind aus Höhe und Steilheit geraten, nicht aus Luftbildern: Wo Wald und Wiese wirklich liegen, zeigt er nicht. Schmale Schluchten wie die Partnachklamm sind im Höhenmodell (etwa 26 m) kaum zu sehen; die Linie läuft dort teils gestrichelt, weil der Hang daneben sie verdeckt.

## Dokumentation

- [`docs/PLAN-3D-ERINNERUNG.md`](docs/PLAN-3D-ERINNERUNG.md): Entscheidungsvorlage für Tourflug in 3D, Videoexport und persönliche Erinnerungsfilme; umgesetzt sind Phase 1 (Tourflug in 3D als Vorschau), der Versuch von Phase 2 (Videolabor) der Videoexport des Tourflugs (0.27) und Fotos im Tourflug als Versuch von Phase 3 (0.28)
- [`docs/PLAN-WEITERENTWICKLUNG.md`](docs/PLAN-WEITERENTWICKLUNG.md): Plan nach 0.9 (Hell/Dunkel, Strom sparen, GPX-Touren, QR-Übergabe, Sonne, Mond und Sterne)
- [`docs/IOS.md`](docs/IOS.md): Prüfung auf iPhone und iPad, Einschätzung zur Apple Watch
- [`docs/PLAN-RUHE-INFO-SUCHE.md`](docs/PLAN-RUHE-INFO-SUCHE.md): ruhige Anzeige, Info-Blatt, Suche und Zielführung (0.4)
- [`docs/PLAN-DEUTSCHLAND.md`](docs/PLAN-DEUTSCHLAND.md): Ausbau auf ganz Deutschland, Hosting-Entscheidung
- [`docs/PLAN-GRATLINIE.md`](docs/PLAN-GRATLINIE.md): Plan, PO-Entscheidungen, Status
- [`docs/TECHNISCHE-UNTERSUCHUNG.md`](docs/TECHNISCHE-UNTERSUCHUNG.md): Browser-, Lizenz- und Risikoanalyse von 0.1

## Lizenz

Code: MIT. Die aus OpenStreetMap abgeleiteten Gipfeldaten bleiben unter ODbL; die Höhendaten unter den oben genannten Lizenzen. Die Filmmusik steht unter CC BY 4.0, nicht unter der MIT-Lizenz.
