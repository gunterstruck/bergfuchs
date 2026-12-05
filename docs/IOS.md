# iPhone und iPad

Stand: 4. Dezember 2026 · Prüfung von BergFuchs 0.4 auf iOS. Grundlage sind der WebKit-Quelltext und die Apple-Dokumentation; ein echtes iPhone stand nicht zur Verfügung.

## Kurzfassung

BergFuchs läuft in Safari ab **iOS 16.4**: Kamera, Standort, Kompass, Gyroskop und die Höhendaten funktionieren dort alle. Die Prüfung fand einen echten Fehler im Querformat und vier Stellen, an denen iOS anders tickt als Android. Alle sind behoben oder abgefangen.

## Gefunden und behoben

| Problem | Ursache | Lösung |
|---|---|---|
| **Querformat: Blickrichtung um 180° falsch**, sobald die Kamera über den Horizont zeigt | Safari zerlegt die Lage in Euler-Winkel. Liegt das Handy quer und schaut die Kamera nach oben, springt β auf ±180° und α um 180°. Die bisherige Umrechnung `α = 360° − webkitCompassHeading` gilt aber nur, solange das nicht passiert. | `iosAbsoluteAlpha` (`src/sensors/devicePose.ts`) rechnet den Kurs direkt im Raum aus: über die Oberkante des Geräts, wenn sie waagerecht liegt (Bezug von `CLHeading`), sonst über die Blickrichtung der Kamera. Im Zweifel gewinnt die Deutung, die zum bisherigen Versatz passt. Getestet mit einer Nachbildung der WebKit-Zerlegung für Hoch- und beide Querformate (`orientation.test.ts`, alle Fälle < 0,5°). |
| **Erlaubnis für Bewegungssensoren** wurde womöglich nie abgefragt | iOS fragt nur, wenn `DeviceOrientationEvent.requestPermission()` direkt im Tipp aufgerufen wird. BergFuchs rief sie erst nach dem Laden der Regionsdaten auf. | Die Abfrage läuft jetzt als Erstes im Tipp auf „Berge ansehen“. Bei „Ablehnen“ erklärt BergFuchs, wie man neu fragt (Safari ganz schließen; iOS fragt pro Sitzung nur einmal). |
| **„Genauer Standort“ aus** | Unter iOS kann man Websites nur den ungefähren Standort geben, dann liegt die Genauigkeit bei einigen Kilometern. Der Horizont wird erst ab ± 250 m berechnet, BergFuchs wartete also stumm. | Bleibt die Genauigkeit 12 s lang schlechter als 1 km, nennt ein Hinweis den Weg: Einstellungen → Datenschutz & Sicherheit → Ortungsdienste → Safari-Websites → „Genauer Standort“. |
| **Zu altes iOS** | Die Höhenkacheln werden mit `DecompressionStream` entpackt, das gibt es in Safari erst ab 16.4. | Klare Meldung mit dem Weg zum Softwareupdate statt eines Fehlers beim Laden. |
| **Offline-Daten verschwinden** | Safari löscht den Speicher von Websites, die sieben Tage nicht besucht wurden. Für Web-Apps auf dem Home-Bildschirm gilt das nicht. | Auf iPhone und iPad zeigt die Startseite in Safari den Tipp „Teilen → Zum Home-Bildschirm“. Als App gestartet, verschwindet er. |

## Geprüft, passt

- Kamera: `playsinline` und `muted` sind gesetzt, ohne sie zeigt iOS das Video im Vollbildplayer.
- Notch und Home-Indikator: `viewport-fit=cover` und `env(safe-area-inset-*)`.
- Home-Bildschirm-Symbol: `apple-touch-icon.png` mit 180 × 180 Pixeln, randlos und ohne Transparenz. iOS rundet die Ecken selbst und füllt durchsichtige Ecken schwarz. Das frühere Symbol hatte weiße Ecken und 192 Pixel. Manifest mit `display: standalone`.
- Unschärfe-Effekte: `backdrop-filter` bekommt beim Build das Präfix `-webkit-`.
- iPad: iPadOS meldet sich als Mac; BergFuchs erkennt es an der Touch-Unterstützung.

## Unterschiede, die bleiben

- **Keine Vibration:** Safari kennt `navigator.vibrate` nicht. Bei der Zielführung leuchtet das Label, aber das Handy vibriert nicht.
- **Kamera-Frage:** Als Home-Bildschirm-App fragt iOS je nach Version bei jedem Start erneut nach der Kamera. Dauerhaft erlauben lässt sie sich unter Einstellungen → Safari → Kamera (ab iOS 18: Einstellungen → Apps → Safari → Kamera).
- **Getrennter Speicher:** BergFuchs vom Home-Bildschirm und BergFuchs in Safari teilen keinen Speicher. Ein QR-Code, den die normale Kamera liest, öffnet sich immer in Safari. Darum hat BergFuchs einen eigenen Scanner (Touren → „QR-Code scannen“, Suche → „Empfangen“), in dem sich auch ein Link aus einer Nachricht einfügen lässt. Öffnet Safari auf dem iPhone einen Tour-Link, weist BergFuchs beim Übernehmen darauf hin. Safari hat keinen `BarcodeDetector`; gelesen wird dort mit jsQR.
- **Abnahme:** Das Verhalten der Sensoren lässt sich nur auf einem echten iPhone prüfen. Im Messpanel steht dann „ios compass + Gyro“.

## Apple Watch

Eine Web-App lässt sich auf der Apple Watch nicht installieren: watchOS hat keinen Browser für Web-Apps, und die Uhr hat keine Kamera. Möglich wäre nur eine eigene watchOS-App (Swift/SwiftUI). Sinnvoll wäre dort ein **Gipfelkompass** statt eines Kamerabilds:

- Ring mit den Namen der sichtbaren Gipfel nach Himmelsrichtung, gedreht nach dem Kompass der Uhr (ab Apple Watch Series 5 / SE)
- Zielführung mit Pfeil und Taptic-Feedback, wenn man in Richtung des Ziels schaut
- Liste der nächsten Gipfel, Komplikation „nächster Gipfel“

Die Sichtbarkeit würde vorab auf dem iPhone oder beim Bau berechnet; Höhen- und Gipfeldaten ließen sich wiederverwenden. Voraussetzungen: ein Mac mit Xcode, das Apple Developer Program (99 € im Jahr) und eine iPhone-App, die die Uhr-App mitbringt oder als eigenständige Uhr-App über den App Store verteilt wird.
