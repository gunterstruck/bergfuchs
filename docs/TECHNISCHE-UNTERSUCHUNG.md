# BergFuchs – technische Untersuchung für Prototyp 0.1

Stand: 1. September 2026

## Ergebnis

Der Grundansatz ist in einer PWA technisch testbar. Kamera und hochgenaue Standortabfrage sind auf modernen Smartphones über HTTPS gut verfügbar. Der kritische Teil ist ein belastbarer geografischer Heading-Wert: Sensor-API, Berechtigungsfluss und Genauigkeit unterscheiden sich nach Gerät, Browser, Einbaulage und Kalibrierung. Prototyp 0.1 behandelt die Beschriftung deshalb ausdrücklich als Näherung und zeigt Quelle, Genauigkeit, FOV und Korrekturwert im Debugmodus.

## Browser- und Berechtigungsfluss

- `getUserMedia`, Geolocation und Device Orientation verlangen einen sicheren Kontext. Produktion muss über HTTPS laufen; `localhost` ist für Entwicklung privilegiert.
- Kamera und Standort verlangen Nutzerzustimmung. `watchPosition` liefert laufende Positionswerte und wird beim Verlassen der Kameraansicht beendet.
- Auf iOS muss `DeviceOrientationEvent.requestPermission()` aus einer direkten Benutzeraktion aufgerufen werden. BergFuchs startet diese Anfrage deshalb im selben Klick wie Kamera und Standort.
- Auf iOS wird `webkitCompassHeading` bevorzugt, sofern vorhanden. Auf anderen Browsern wird ein absolutes Orientation-Ereignis bevorzugt. Relative Orientation ist als Warnzustand sichtbar, da sie keinen verlässlichen geografischen Norden garantiert.
- `deviceorientationabsolute` und die statische Permission-Methode sind nicht in allen Browsern gleich verfügbar. Alle Sensorpfade werden deshalb über Feature Detection aktiviert.
- Android Firefox bleibt ein Prüfziel, aber kein garantierter Referenzbrowser für absolutes Heading. Die App bleibt dort mit Debugwerten und erklärter Einschränkung benutzbar.
- Eine installierte iOS-PWA muss noch auf realer Hardware geprüft werden. Insbesondere nach Hintergrundwechsel, Displaydrehung und erneutem Start können erneute Sensorinitialisierung oder Permission-Hinweise nötig sein.

### Erwartete MVP-Pfade nach aktuellem MDN-Kompatibilitätsstand

| Umgebung | Kamera / GPS | Richtungswert | Bewertung für 0.1 |
| --- | --- | --- | --- |
| Android Chrome | über HTTPS verfügbar | `deviceorientationabsolute` ist der bevorzugte Pfad; Standard-`deviceorientation` ist seit Chrome 50 relativ | primärer Android-Testbrowser |
| Android Firefox | über HTTPS verfügbar | Interface und absolutes Event sind laut MDN-Kompatibilitätsdaten vorhanden; tatsächlicher geografischer Heading-Wert bleibt geräteabhängig | testen, nicht als garantiert bewerben |
| iOS Safari | über HTTPS verfügbar | eigener Permission-Dialog aus Nutzerklick; bevorzugt `webkitCompassHeading` | primärer iOS-Testpfad |
| installierte iOS-PWA | gleiche WebKit-Grundlage | Permission- und Wiederaufnahmeverhalten im Standalone-Modus separat prüfen | Hardware-Abnahme erforderlich |

Die Tabelle beschreibt API-Verfügbarkeit, nicht Messqualität. Ein vorhandenes Event beweist noch keinen korrekt kalibrierten geografischen Norden.

## Heading und Kamera

`webkitCompassHeading` liefert auf unterstützten Apple-Geräten unmittelbar einen Kompasswert. Für standardisierte Orientation-Ereignisse verwendet der Prototyp zunächst `360 - alpha`, korrigiert um die Bildschirmdrehung. Das ist absichtlich keine behauptete vollständige Sensorfusion. Bei geneigtem Gerät und aufrechter Kamerahaltung können Eulerwinkel, Sensorkalibrierung und magnetische Störungen zusätzliche Fehler erzeugen.

Die standardisierten `MediaTrackSettings` enthalten keine portable Brennweite und kein verlässliches horizontales Kamera-FOV. Version 0.1 nimmt daher 60 Grad an und bietet 35 bis 90 Grad sowie einen Heading-Offset von ±30 Grad als Debugregler an. Eine spätere Einmal-Kalibrierung oder Skyline-Korrektur ist sinnvoller als eine gerätespezifische Liste hart codierter Kamerawerte.

## Wiederverwendung aus der Fuchs-Familie

Von TourFuchs und SoundFuchs wurden nur bewährte Muster übernommen: Vite, TypeScript, `vite-plugin-pwa`, Workbox-App-Shell, Fuchs-Farbwelt, lokale Verarbeitung, Vercel-Header und einfache Installation. Fachlogik wurde neu und klein aufgebaut; BergFuchs bleibt ein eigenes Repository.

## Gipfeldaten und Lizenz

Die Testdatei enthält eine kleine Auswahl von `natural=peak`-Knoten rund um Garmisch-Partenkirchen. Sie wurde einmalig aus OpenStreetMap abgeleitet und wird statisch ausgeliefert. In der Oberfläche steht dauerhaft „© OpenStreetMap-Mitwirkende, ODbL“ mit Lizenzlink. Ein späterer Build-Prozess muss Attribution, Quellzeitpunkt und ODbL-Pflichten für abgeleitete regionale Dateien weiter sichtbar halten. Die öffentliche Overpass-API darf nicht Teil jedes Kamerastarts werden.

Da ein Test in Essen erwartungsgemäß keinen der Garmischer Gipfel findet, enthält der Prototyp zusätzlich zehn Stadtmittelpunkte im Ruhrgebiet. Liegt kein Testgipfel, aber ein solcher Orientierungspunkt im 50-km-Umkreis, bietet die Kameraansicht ausdrücklich „Städte zeigen“ an. Diese türkis markierten Ziele prüfen Entfernung, Bearing und Bewegung im Kamerabild, werden aber weder als Berg bezeichnet noch automatisch eingeblendet.

## Terrain und Meshtastic Site Planner

Die AWS Terrain Tiles sind global als offene Daten verfügbar; die konkrete Attribution hängt von den jeweiligen Quelldatensätzen ab und muss bei einer Integration mitgeführt werden. Eine europäische S3-Replik ist vorhanden. Für BergFuchs sollten zunächst 90-m-Daten getestet und nur lokale Kacheln gespeichert werden.

Der Meshtastic Site Planner bestätigt die Browserarchitektur: Cache API für binäre Terrain-Kacheln, Dekompression und Umformung im Client, begrenzte Parallelität nach Gerätespeicher sowie Worker für rechenintensive Sichtlinien. Sein Quellcode ist GPL-3.0. In das MIT-lizenzierte BergFuchs wird daher kein Code daraus kopiert; übernommen wird ausschließlich das unabhängig neu umzusetzende Architekturprinzip.

## Datenschutz und Datenfluss

- Kamera: ausschließlich `MediaStream` im lokalen `<video>`; keine Aufnahme und kein Upload.
- Standort: nur Arbeitsspeicher der laufenden Ansicht; keine Speicherung.
- Orientierung: nur Arbeitsspeicher; keine Speicherung.
- Netzwerk in 0.1: statische App-Dateien und die mitgelieferte Gipfeldatei vom eigenen Host.
- Keine Anmeldung, keine Analyse-SDKs, kein Backend und keine KI-API.

Vercel erhält eine restriktive Permissions Policy für Kamera, Geolocation, Accelerometer, Gyroscope und Magnetometer sowie eine Content Security Policy ohne fremde Datenquellen.

## Nächster echter Gerätetest

1. Android Chrome über die HTTPS-Vorschau öffnen, drei Berechtigungen erteilen und Heading beim Drehen beobachten.
2. Telefon hochkant auf eine bekannte Landschaft richten; Offset und FOV kalibrieren.
3. Dasselbe in der installierten PWA wiederholen, danach Hintergrundwechsel und Neustart prüfen.
4. iOS Safari und installierte iOS-PWA separat testen; Permission-Erneuerung, `webkitCompassHeading`, Displaydrehung und Kamerawiederaufnahme protokollieren.
5. Android Firefox als Kompatibilitätstest verwenden und klar erfassen, ob nur relatives oder absolutes Heading geliefert wird.

## Quellen

- MDN: [MediaDevices.getUserMedia](https://developer.mozilla.org/docs/Web/API/MediaDevices/getUserMedia), [Geolocation watchPosition](https://developer.mozilla.org/docs/Web/API/Geolocation/watchPosition), [DeviceOrientationEvent](https://developer.mozilla.org/docs/Web/API/DeviceOrientationEvent), [requestPermission](https://developer.mozilla.org/docs/Web/API/DeviceOrientationEvent/requestPermission_static), [MediaTrackSettings](https://developer.mozilla.org/docs/Web/API/MediaTrackSettings), [ScreenOrientation.angle](https://developer.mozilla.org/docs/Web/API/ScreenOrientation/angle)
- OpenStreetMap: [natural=peak](https://wiki.openstreetmap.org/wiki/Tag:natural%3Dpeak) und [Copyright/Lizenz](https://www.openstreetmap.org/copyright)
- AWS Open Data Registry: [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/)
- Meshtastic: [Site Planner](https://github.com/meshtastic/meshtastic-site-planner), Architektur und GPL-3.0
