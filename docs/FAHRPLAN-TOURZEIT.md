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

## 3. Geplante Startzeit mit Vorhersage

In der GPX-Übersicht eine geplante Abfahrtszeit und die voraussichtliche Fahr- oder Gehzeit wählen. Die Zeitangaben für Start, Mitte und Ziel aktualisieren sich. Pro Abschnitt genügt ein passender Hinweis wie Regenfenster, Windböen oder Sonnenuntergang. Die geplante Zeit bleibt als Schätzung erkennbar. Ein passender amtlicher DWD-Hinweis kann später mit Quelle, betroffenem Abschnitt und Gültigkeitszeit erscheinen. Am Lenker hat die Führung Vorrang. [Open-Meteo-Vorhersage](https://open-meteo.com/en/docs) · [Amtliche DWD-Warnmeldungen](https://opendata.dwd.de/weather/alerts/cap/)

**Abnahme:** Eine geänderte Abfahrt aktualisiert die Durchfahrtszeiten. Ausfall und veraltete Daten sind erkennbar. Kartenführung und Aufzeichnung bleiben bedienbar.

## 4. Belag und markierte Wege im GPX-Profil

Nach eindeutiger Zuordnung zum Weg zeigt das Profil Asphalt, Schotter, weitere bekannte Beläge, Steigung und ausgeschilderte Radrouten. Bei Lücken steht „Belag unbekannt“. Strava und Komoot bieten eigene Heatmaps an. Für die Anzeige von Aktivitätsdaten gelten Stravas API-Bedingungen, und Komoots API ist ausgewählten Partnern vorbehalten. Eine spätere lokale Auswertung „Meine Spuren“ kann aus eigenen GPX-Touren einen Jahresrückblick bilden. [OSM-Belag](https://wiki.openstreetmap.org/wiki/Key:surface) · [OSM-Radrouten](https://wiki.openstreetmap.org/wiki/Tag:route%3Dbicycle) · [Strava API](https://www.strava.com/legal/api) · [Komoot API](https://support.komoot.com/hc/en-us/articles/10805168381210-komoot-API-for-partners)

## 5. Baldeneysee damals und heute

Pilot mit zwei verifizierten Luftbildern für denselben Ausschnitt. Die rosa Linie bleibt beim Wechsel stehen. Die Aufnahmejahre 1952 und 2024 sind für den geprüften Ausschnitt verfügbar. Für 1952 nennt der Dienst Geobasis NRW, Hansa Luftbild AG, Landesarchiv NRW und den Bestand RW 0230 als Quellenvermerk unter DL-DE BY 2.0. Für 2024 gilt laut Dienst DL-DE Zero 2.0. Erst die Kartenansicht vergleichen, danach einen kurzen historischen Moment im Film testen. [Geobasis NRW – Jahrgänge und Nutzungsrechte](https://www.wms.nrw.de/geobasis/wms_nw_hist_dop?SERVICE=WMS&REQUEST=GetCapabilities)

## Produktvergleich

Komoot bietet Tourenplanung, Wegtypen, Belag, Wetter im Premium-Planer und 3D-Flyover mit Fotos. Strava bietet auch ohne Abo eine globale Heatmap, mit Konto für Straßendetails. WetterOnline zeigt eine klare Hierarchie mit Karte, Orts- und Zeitbezug. Für BergFuchs liegt die Chance in der Verbindung von eigener GPS-Tour, Kamerapanorama, 3D-Licht und persönlichen Fotos. [Komoot-Routenplaner](https://support.komoot.com/hc/en-us/articles/10194270667034-Plan-routes-on-the-website) · [Komoot Flyover](https://support.komoot.com/hc/en-us/articles/11256103293850-Create-a-Flyover-video-of-your-activity) · [Strava Heatmap](https://www.strava.com/maps/global-heatmap) · [WetterOnline-App](https://apps.apple.com/de/app/wetteronline/id545993260)
