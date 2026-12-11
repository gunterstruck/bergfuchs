# Plan: Weiterentwicklung nach 0.9

Stand: 5. Dezember 2026 · Rolle: Product Owner · Vorgänger: [`PLAN-RUHE-INFO-SUCHE.md`](PLAN-RUHE-INFO-SUCHE.md)

**Leitidee:** BergFuchs erklärt dir, was du draußen siehst: Berge, Himmel und deine Tour. Ein zweites Komoot soll es nicht werden. „Komoot plant, BergFuchs zeigt dir die Tour in der Landschaft.“

## Grundregeln für alle Schritte

- **Strom sparen:** Die Kamera läuft nur, wenn ihr Bild gebraucht wird. In der Reliefkarte ist sie aus, ebenso wenn BergFuchs im Hintergrund liegt. Akku und Wärme des Handys gehen vor.
- **Bildschirm:** Er bleibt in Kamera- und Kartenansicht an, etwa am Fahrradlenker mit Ladekabel. Auf der Startseite geht er wie gewohnt aus.
- **Alles bleibt lokal:** keine fremden Server zur Laufzeit. Links zu anderen Diensten öffnen sich nur auf Tipp.
- **Vorrang:** Gipfelnamen gehen vor allen anderen Einblendungen (Sonne, Mond, Sterne, Tour).
- **Neue Daten** nur mit geprüfter Lizenz und Nachweis, wie bei Musik und Stimme.
- **Jeder Schritt** bekommt Tests, eine Prüfung im Browser, README, Antworten im Info-Fenster und einen eigenen PR. Gemergt wird erst nach Freigabe.

## Schritt 1: Hell/Dunkel und Strom sparen (klein)

**Status:** umgesetzt in Prototyp 0.10.

- **Darstellung:** Automatisch, ☀️ Hell oder 🌙 Dunkel, wählbar im Info-Fenster wie bei TourFuchs. Kein Aufflackern beim Start. Die Rechtsseiten folgen der Wahl.
- **Kamera aus in der Reliefkarte:** Nach etwa 2,5 Sekunden flach schaltet BergFuchs die Kamera ab, die Kamera-Anzeige des Handys erlischt. Die Verzögerung verhindert, dass kurzes Kippen ständig schaltet. Beim Aufrichten startet sie wieder; bis das Bild da ist, bleibt das letzte Bild stehen. Die Bildauswertung zum Einrasten pausiert mit.
- **Kamera aus im Hintergrund:** Wechselt man in eine andere App, geht die Kamera aus und kommt beim Zurückkehren wieder.
- **Standbild-Pause:** Liegt das Handy im Kamerabild etwa zwei Minuten völlig still, friert BergFuchs das Bild ein und schaltet die Kamera ab. Die Beschriftung bleibt. Eine Bewegung oder ein Tipp weckt die Kamera wieder.
- **Bildschirm wach halten** in Kamera und Karte (Screen Wake Lock). Verweigert das Handy es, etwa im Energiesparmodus, gibt es einen kurzen Hinweis.

## Schritt 1b: Startszene mit Wow-Effekt (klein bis mittel)

Angeregt von der Wetter-App auf dem Samsung-Handy: Statt des statischen Symbols erzählt eine kleine Szene in vier Sekunden, was BergFuchs macht.

**Status:** umgesetzt in Prototyp 0.11.

- Eine Wanderin mit Fuchs kommt von rechts ins Bild, hebt das Handy Richtung Gipfel, über dem Berg zeichnet sich die Gratlinie, dann erscheint das Schild „▲ Zugspitze · 2962 m“.
- Danach eine ruhige Schleife: Haare und Schal wehen, Wolken ziehen, der Fuchs wedelt.
- Eigene Figur im flachen, naiven Stil als Vektorgrafik im Code, ohne fremde Server, klein und offline. Die Grafik lässt sich später gegen eine beauftragte Illustration tauschen.
- **Passend zum Moment, ohne Daten aus dem Netz:** Himmel nach Sonnenstand (Morgen, Tag, Abend, Nacht mit Sternen, Mond in seiner echten Phase, Stirnlampe), Kleidung nach Jahreszeit.
- **Kleine Infos im Bild:** Gruß nach Tageszeit, Mondphase, und Sonnenauf- oder -untergang, wenn der Standort bereits erlaubt ist (lokal berechnet, nichts wird gespeichert oder gesendet). Auf der Startseite fragt BergFuchs nicht nach dem Standort.
- Startknopf sofort sichtbar; bei „Bewegung reduzieren“ nur das Schlussbild; die Szene spielt einmal pro Besuch.

## Schritt 2: GPX-Touren ansehen (mittel bis groß)

**Status:** umgesetzt. Teil 2a in Prototyp 0.12: Import per Datei und Android-Teilen, mehrere Touren mit einer aktiven, Tourlinie auf der Reliefkarte mit gelaufenem Teil, Tourleiste, Höhenprofil mit „Du bist hier“, neue Wortwahl. Teil 2b in Prototyp 0.13: Tour im Kamerabild (sichtbar durchgezogen, verdeckt gestrichelt), „Tour offline speichern“ mit Höhen, Zielen und Ortsnamen entlang der Tour, Fahrradmodus mit Fahrtrichtung aus dem GPS.

- **Import:** per Datei, auf Android auch über „Teilen → BergFuchs“ (z. B. aus Komoot). Mehrere Touren speichern, eine ist aktiv.
- **Reliefkarte:** Tourlinie mit Start und Ziel, eigener Standort, der zurückgelegte Teil in anderer Farbe.
- **Kamerabild:** Die Tour liegt auf dem Gelände, verdeckte Stücke sind gestrichelt.
- **Höhenprofil** mit „Du bist hier“, restlichen Kilometern und Höhenmetern.
- **Offline:** Höhen und Ziele entlang der Tour speichern.
- **Fahrradmodus:** Die Karte bleibt fest, egal wie das Handy am Lenker kippt. Kamera aus, Bildschirm an, große Schrift.
- **Wortwahl:** In den Hinweistexten heißt BergFuchs künftig „Orientierungshilfe“, nicht mehr „kein Navigationswerkzeug“.

Hinweis zu Komoot: Eigene geplante Touren lassen sich als GPX herunterladen (App: Profil → Geplant → ⋯ → „GPX-Datei herunterladen“; Web: „Für GPS-Gerät herunterladen“), allerdings nur in freigeschalteten Regionen. Eine direkte Anbindung gibt es nicht und ist nicht geplant.

## Schritt 3: Am Rechner vorbereiten, per QR aufs Handy (mittel)

- **Ansicht am Rechner:** GPX hineinziehen, große Karte, Höhenprofil und eine **Panorama-Vorschau von jedem Punkt der Tour** („Was sehe ich vom Gipfel?“). Die Schreibtisch-Demo kann das technisch schon für jeden Ort.
- **QR-Übergabe wie bei TourFuchs:** Die Tour wird vereinfacht (einige hundert Punkte, wenige Meter genau) und steckt im Link hinter dem `#`. Dieser Teil geht nie an einen Server. Eigene Ziele lassen sich genauso übertragen.
- **QR-Scanner in BergFuchs selbst:** Auf dem iPhone hat die App vom Home-Bildschirm einen eigenen Speicher. Ein QR über die normale Kamera landet sonst in Safari statt in der App.
- **Sehr lange Touren** gehen als Datei weiter, wie heute beim Export der eigenen Ziele.

**Status:** Teil 3a umgesetzt in Prototyp 0.14: „Weitergeben“ als QR-Code, Link oder Datei (GPX für Touren, JSON für eigene Ziele), Empfang über den Link mit Rückfrage, Scanner in der App (Kamera, Bild mit Code, eingefügter Link, Datei). Der QR-Code bleibt bis Version 20; eine Tagestour passt auf wenige Meter genau hinein, im Link meist auf 3 m. Teil 3b umgesetzt in Prototyp 0.15: GPX auf die Startseite ziehen öffnet die Ansicht am Rechner (`#ansicht`) mit großer Reliefkarte, Höhenprofil (fehlende Höhen aus dem Geländemodell) und einem gezeichneten Panorama von jedem Punkt der Tour oder der Karte, mit Beschriftung, Tour im Gelände und Rundblick; von dort „Aufs Handy · QR-Code“.

## Schritt 4: Himmel, Stufe 1: Sonne und Mond (mittel)

- Sonne und Mond im Kamerabild und in der Karte, mit Tagesbahn und Mondphase.
- **Auf- und Untergang hinter dem echten Grat** mit Uhrzeit, z. B. „Sonne verschwindet um 16:42 hinter dem Kramer“.
- **Zeitregler:** auf eine Uhrzeit schieben und sehen, wo Sonne und Mond dann stehen.
- Schalter „☀️ Sonne & Mond“ unter ⚙. Funktioniert auch in der Schreibtisch-Demo.

**Status:** umgesetzt in Prototyp 0.16: Sonne und Mond (mit Phase) im Kamerabild und als Sonnenbahn-Diagramm in der Karte, Bahnen über den Tag mit vollen Stunden, Auf- und Untergang hinter dem Grat mit Uhrzeit und Gipfelnamen („Die Sonne verschwindet um 15:00 hinter dem Grat bei Höllentalspitzen (10,7 km)“), Vergleich mit dem flachen Land, Zeitregler für den ganzen Tag. Mond jetzt nach Meeus statt mittlerem Mondmonat.

## Schritt 5: Himmel, Stufe 2: Sterne und Sternbilder (mittel)

- Die hellsten Sterne, Planeten (Venus, Jupiter …), Sternbild-Linien mit Namen.
- **Schalter „✨ Sterne“:** Aus, Ab Dämmerung (Standard) oder Immer, also auch bei Tag. Tagsüber zurückhaltend gezeichnet, mit dunklem Rand.
- Der Zeitregler gilt auch hier: „Wo steht um 22 Uhr der Große Wagen?“
- **Nachts ausrichten:** Mond oder ein heller Planet dient als Anker, weil die Kamera den Grat im Dunkeln nicht mehr erkennt.
- **Roter Nachtmodus,** damit sich die Augen nicht ans helle Display gewöhnen.
- Vorher wird die Lizenz der Sterndaten geprüft (Sternkatalog und Sternbild-Linien).

**Status:** umgesetzt in Prototyp 0.17: 1346 Sterne bis 5,0 mag mit deutschen Namen, Linien und Namen von 70 Sternbildern, Großer Wagen, Sommerdreieck und Wintersechseck, die fünf hellen Planeten mit Helligkeit. Schalter „✨ Sterne“ (Aus, Ab Dämmerung, Immer), bei hellem Kamerabild mit dunklem Rand, Zeitregler gilt mit. Nachts ausrichten an Mond, Planet oder hellem Stern (zwei Tipps), rotes Nachtlicht. Lizenzen geprüft: Sterne aus der HYG-Datenbank (CC BY-SA 4.0, der Auszug ebenso), Sternbild-Linien aus d3-celestial (BSD-3-Clause, Lizenztext auf der Lizenzseite), Planeten aus den JPL-Bahnelementen. Die Linien aus Stellarium wurden nicht genommen: dort steht keine ausdrückliche Datenlizenz, das Programm selbst ist GPL.

## Schritt 6: GPX-Touren, auf Kurs bleiben (mittel)

- Pfeil zum Weiterweg, Warnung beim Verlassen der Tour („40 m neben der Tour“), Hinweise bei deutlichen Richtungswechseln und bei der Ankunft.
- **Ansagen von Thorsten,** vorab aufgenommen und abschaltbar, dazu Vibration.
- **Ehrliche Grenzen:** Echte Abbiegehinweise wie im Auto gehen nicht, weil eine GPX-Datei nur die Linie enthält und keine Kreuzungen kennt. Eine Web-App bekommt bei gesperrtem Bildschirm kein GPS, Führung klappt also nur mit eingeschaltetem Bildschirm (siehe Schritt 1).
- Auf dem Rad gehört das Handy in eine Halterung; in der Hand halten ist auch auf dem Fahrrad verboten.

**Status:** umgesetzt in Prototyp 0.18: Pfeil zum Weiterweg in der Tourleiste und groß im Fahrradmodus, gedreht gegen Blick- oder Fahrtrichtung. Warnung ab 40 m neben der Tour (mit Rücksicht auf die GPS-Genauigkeit, erst nach 4 s), „Wieder auf der Tour“, Hinweise vor deutlichen Knicken der Linie (halb, normal, scharf, umkehren; etwa 8 s vorher), falsche Richtung, Ankunft. Zwölf Ansagen von Thorsten, vorab mit Piper aufgenommen und offline vorgehalten, dazu Vibrationsmuster; beides im Tourblatt abschaltbar, die Stimme auch im Fahrradmodus. Die Grenzen stehen im Tourblatt und im Info-Fenster. Nebenbei: Am Wendepunkt einer Hin-und-zurück-Tour geht es jetzt mit dem Rückweg weiter.

## Schritt 7: Fernsicht (mittel, Grundsatzentscheidung nötig)

Die Wetterangabe, die für BergFuchs wirklich zählt: „Heute bis etwa 40 km Sicht, die Alpen sind zu sehen“ oder „Gipfel in Wolken“.

- **Daten:** Vorhersage des Deutschen Wetterdienstes (Open Data, u. a. Sichtweite und Bewölkung), frei nutzbar mit Quellenangabe „Deutscher Wetterdienst“.
- **Weg:** über eine Funktion auf unserem eigenen Server mit grob gerundetem Standort (etwa 10 km), zwischengespeichert. Der Wetterdienst sieht weder IP-Adresse noch genauen Standort.
- **Anzeige:** in der Startszene (Dunst oder klare Sicht im Bild) und in der Kameraansicht, z. B. ferne Gipfel blasser, wenn die Sicht nicht reicht.
- **Entscheidung vorher:** Das ist die erste Abfrage, die BergFuchs zur Laufzeit an einen Dienst stellt, der Daten mit dem Standort berechnet. Datenschutzerklärung und Grundregeln werden dafür angepasst. Ohne Netz oder ohne Standort entfällt die Angabe einfach.

**Entscheidung:** nur als Link. BergFuchs fragt kein Wetter ab, die Grundregel „Alles bleibt lokal“ bleibt, wie sie ist.

**Status:** umgesetzt in Prototyp 0.19, als Link: Im Info-Blatt jedes Ziels steht unter der Sichtprüfung „Dunst, Nebel und Wolken kennt das Höhenmodell nicht“ und der Link „Sicht und Wolken beim DWD“. Er führt immer auf dieselbe Seite des Deutschen Wetterdienstes (Vorhersage, Satellitenbild, Wetterkameras), öffnet sich nur auf Tipp und nimmt weder Standort noch Ziel mit. Dazu eine Antwort im Info-Fenster („Sieht man heute die Alpen?“) und die Datenschutzerklärung. Eine Wetterangabe in der App, Dunst in der Startszene und blassere ferne Gipfel entfallen damit.

## Später, oder nur als Link

- **„Route in Komoot planen“** im Info-Blatt eines Ziels, nur auf Tipp.
- **Eigene Routenberechnung:** nicht geplant. Das Wegenetz für ganz Deutschland ist offline im Browser zu groß, ein eigener Routing-Server ist teuer und wartungsintensiv, ein fremder Dienst würde den Standort erfahren. Neu bewertet in [`POSITIONIERUNG.md`](POSITIONIERUNG.md): weiterhin vorerst nicht; stattdessen übergibt BergFuchs das Ziel auf Tipp an eine Navi-App.
- **Optional:** Pumptracks und Bikeparks als Ziele (stehen in OpenStreetMap).

## Wie es weitergeht

Die nächste Entwicklungsstufe (Tourflug in 3D, Videoexport, Fotos und persönliche Erinnerungsfilme) steht als Entscheidungsvorlage in [`PLAN-3D-ERINNERUNG.md`](PLAN-3D-ERINNERUNG.md).
