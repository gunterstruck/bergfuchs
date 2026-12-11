# BergFuchs · Produktfahrplan für Tourzeit und Erinnerungen

Stand 9. Dezember 2026. Beschlossen nach dem Vergleich mit Komoot, Strava und WetterOnline. BergFuchs macht zwei Dinge schon beim Öffnen verständlich: Gipfel im Kamerabild erkennen und eine eigene GPX-Tour als 3D-Erinnerung erleben. Die Tourzeit verbindet die Vorschau, die Fahrt und den fertigen Film.

## 1. Einstieg und Beispiel am Baldeneysee

**Status:** erster Umsetzungsschritt für Version 0.59. Die Startseite bietet „Berge erkennen“ und „Tour in 3D erleben“ direkt nebeneinander an. Die Gipfelansicht zeigt die Zugspitze vom ersten Bild an. Die Tourvorschau zeigt eine echte Aufnahme aus dem BergFuchs-Tourflug mit rosa Spur und einem Foto aus derselben Beispieltour. Die Knöpfe öffnen die Kamera beziehungsweise die vorhandene Baldeneysee-Tour mit ihren drei Fotos. „Eigene GPX-Tour laden“ führt direkt zum Import. Die Partnachklamm bleibt unter den weiteren Beispielen erreichbar.

**Abnahme:** Beide Einstiege sind bei 320 CSS-Pixeln Breite ohne seitliches Scrollen bedienbar. Die Beispieltour lässt sich ohne Standortfreigabe öffnen. Die Vorschaubilder sind bei reduzierter Bewegung weiterhin aussagekräftig. Im kurzen Nutzertest sollen vier von fünf Personen nach fünf Sekunden erkennen, dass die App Gipfel mit der Kamera benennt und aus einer eigenen GPX-Datei einen Flug mit Fotos macht.

## 2. Wetter und Licht an drei Stellen erzählen

**Status:** umgesetzt für Version 0.60. In der Baldeneysee-Demo und bei GPX-Touren mit Zeitprofil springen „Start“, „Mitte“ und „Ziel“ direkt an die Strecke. Die Demo zeigt eine Zeitvorschau von 18:45 bis 21:15 Uhr, passend zur regionalen Open-Meteo-Modellreihe vom 12. Juli 2026. Die vier Modellstunden liegen bei der Demo und können auch ohne laufenden Abruf abgespielt werden. Der Erinnerungsfilm übernimmt die Etappennamen, Uhrzeiten und Datenart. Eine Mehrpunkt-Abfrage für lange Touren ist ein späterer Ausbau.

Zuerst die vorhandene Baldeneysee-Demo als kurze, verständliche Vorschau an Start, Mitte und Ziel ausbauen. Ortszeit, Sonnenstand und je ein relevanter Wetterwert reichen. Der Erinnerungsfilm greift dieselben Orte und Uhrzeiten auf. Der GPX-Zeitstempel liefert die Zeit einer aufgezeichneten Tour. Die Tourzeit der Baldeneysee-Demo ist eine Vorschau.

BergFuchs nutzt bereits stündliches Open-Meteo-Archivwetter für einen gerundeten Punkt und berechnet die Sonne auf dem Gerät. Bei einer kurzen Runde kann derselbe Rasterpunkt für alle drei Stellen gelten. Für längere Touren werden repräsentative Abschnitte geprüft. Regionale Modellwerte, eigene Aufnahmezeit und gemessene Stationswerte werden als solche angezeigt. Fehlende Zeit oder Wetterwerte bleiben sichtbar als unbekannt. Für die kostenlose gehostete Open-Meteo-API gelten die Bedingungen für nichtkommerzielle Nutzung. [Archiv-API](https://open-meteo.com/en/docs/historical-weather-api) · [Nutzungsbedingungen](https://open-meteo.com/en/terms) · [DWD Open Data](https://www.dwd.de/DE/leistungen/opendata/opendata.html)

**Abnahme:** Beim Verschieben zu einem der drei Punkte stimmen Ort und Ortszeit überein. Das Filmoverlay zeigt dieselbe Uhrzeit und Datenart. Der Film mit Fotos bleibt bei fehlenden Wetterdaten nutzbar.

## 3. Geplante Startzeit mit Vorhersage (gestrichen)

**Entscheidung 11. Dezember 2026:** gestrichen. Eine geplante Abfahrt mit Wettervorhersage ist Tourenplanung und gehört zu Komoot und Co. (siehe [`POSITIONIERUNG.md`](POSITIONIERUNG.md)).

## 4. Belag und markierte Wege im GPX-Profil (gestrichen)

**Entscheidung 11. Dezember 2026:** gestrichen. Belag und ausgeschilderte Radrouten dienen der Planung und verlangen eine Zuordnung jeder Tour zum Wegenetz; das bleibt den Planungs-Apps überlassen.

## 5. Baldeneysee damals und heute

Pilot mit zwei verifizierten Luftbildern für denselben Ausschnitt. Die rosa Linie bleibt beim Wechsel stehen. Die Aufnahmejahre 1952 und 2024 sind für den geprüften Ausschnitt verfügbar. Für 1952 nennt der Dienst Geobasis NRW, Hansa Luftbild AG, Landesarchiv NRW und den Bestand RW 0230 als Quellenvermerk unter DL-DE BY 2.0. Für 2024 gilt laut Dienst DL-DE Zero 2.0. Erst die Kartenansicht vergleichen, danach einen kurzen historischen Moment im Film testen. [Geobasis NRW – Jahrgänge und Nutzungsrechte](https://www.wms.nrw.de/geobasis/wms_nw_hist_dop?SERVICE=WMS&REQUEST=GetCapabilities)

**Bleibt im Fahrplan** (Entscheidung 11. Dezember 2026). Weg (a), selbst abgelegte Ausschnitte, ist gewählt.

**Status:** Kartenvergleich umgesetzt für Version 0.71 (`src/history/`). „Baldeneysee damals und heute“ unter „Weitere Beispiele ohne Standort“ und im Baldeneysee-Tourflug unter „Mehr“ zeigt 1952 links und 2024 rechts einer verschiebbaren Trennlinie, die Beispieltour rosa darüber. Die Bilder (2 m je Pixel, zusammen etwa 1,3 MB) liegen auf dem BergFuchs-Server; `scripts/build_history.py` liest vor dem Bau den Lizenzsatz im Dienst und bricht ab, wenn er sich geändert hat. Prüfung und Quellenvermerk siehe [`public/data/README.md`](../public/data/README.md#history). Offen: der kurze historische Moment im Film, weitere Orte und eigene Touren.

**Quellenlage außerhalb des Baldeneysees** (Stand 11. Dezember 2026). Luftbilder sind Sache der Länder; es gibt keinen bundesweiten Dienst für alte Luftbilder.

| Land | Jahrgänge | Lizenz | Geprüft |
|---|---|---|---|
| Nordrhein-Westfalen | jährlich 1951 bis 2024 (73 Jahrgänge) | 1951–1969 DL-DE BY 2.0 mit Quellenvermerk „Geobasis NRW, Hansa Luftbild AG, Landesarchiv NRW, Bestand RW 0230“; ab 1970 DL-DE Zero 2.0 | im Dienst selbst gelesen |
| Bayern | ab 2003 (Farbe) | CC BY 4.0, kostenfrei | im Dienst selbst gelesen; ältere Luftbilder als offener Dienst nicht gefunden |
| Hessen | 1952–1967 | DL-DE Zero 2.0 | nur laut Geodatenkatalog |
| Berlin | 1953 (1928 uneinheitlich angegeben) | 1953: DL-DE Zero 2.0 | nur laut Geodatenkatalog |
| Sachsen | historische Orthophotos, Jahrgänge offen | DL-DE BY 2.0 | nur laut Katalog und OSM-Wiki |
| übrige Länder | unklar | unklar | nicht gefunden oder nicht eindeutig |

**So werden Bilder und Lizenzen geprüft** (seit 0.71 für den Baldeneysee angewandt):
1. Den amtlichen Dienst des Landes suchen (Geoportal des Landes, [Geodatenkatalog der GDI-DE](https://gdk.gdi-de.org/), GovData).
2. Die Lizenz aus dem Dienst selbst lesen (WMS-Felder `Fees` und `AccessConstraints`) und mit dem Katalogeintrag vergleichen. Widersprechen sie sich, wird der Jahrgang nicht verwendet, bis das Land es klärt.
3. Prüfen, dass die Lizenz alles erlaubt, was BergFuchs damit tut: anzeigen, auf dem eigenen Server ablegen, zuschneiden, überblenden und im geteilten Film zeigen. DL-DE Zero, DL-DE BY 2.0 und CC BY 4.0 erlauben das; bei BY mit Quellenvermerk.
4. Festhalten in `public/data/README.md` und auf der Lizenzseite: Dienst, Jahrgang, Lizenz, wörtlicher Quellenvermerk, Prüfdatum. Der Quellenvermerk steht auch in der App unter dem Bild; im Abspann eines Films, sobald ein Film das Bild zeigt (noch nicht gebaut).
5. `scripts/build_history.py --check` liest die Angaben der Dienste neu und meldet Änderungen; ein Test verlangt für jede Quelle Lizenz, Quellenvermerk und Prüfdatum. Von selbst in festen Abständen läuft die Prüfung noch nicht, sie wird bei jedem Bau und von Hand angestoßen.

**Wie die Bilder in die App kommen** (entschieden am 11. Dezember 2026: zuerst (a); (b) später höchstens als bewusst einzuschaltende Option): (a) ausgewählte Orte vorab zuschneiden und vom eigenen Server liefern, ganz lokal, aber nur für diese Orte; (b) für eigene Touren auf Tipp direkt beim Dienst des Landes laden, überall dort, wo ein Land einen offenen Dienst hat, wobei der Server des Landes den Kartenausschnitt erfährt; (c) nur ein Link zum Kartenportal des Landes.

## Produktvergleich

Komoot bietet Tourenplanung, Wegtypen, Belag, Wetter im Premium-Planer und 3D-Flyover mit Fotos. Strava bietet auch ohne Abo eine globale Heatmap, mit Konto für Straßendetails. WetterOnline zeigt eine klare Hierarchie mit Karte, Orts- und Zeitbezug. Für BergFuchs liegt die Chance in der Verbindung von eigener GPS-Tour, Kamerapanorama, 3D-Licht und persönlichen Fotos. [Komoot-Routenplaner](https://support.komoot.com/hc/en-us/articles/10194270667034-Plan-routes-on-the-website) · [Komoot Flyover](https://support.komoot.com/hc/en-us/articles/11256103293850-Create-a-Flyover-video-of-your-activity) · [Strava Heatmap](https://www.strava.com/maps/global-heatmap) · [WetterOnline-App](https://apps.apple.com/de/app/wetteronline/id545993260)
