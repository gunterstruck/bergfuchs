# BergFuchs · Positionierung und App-Frage (Entscheidungsvorlage)

Stand 11. Dezember 2026, Version 0.69. Eine Einschätzung aus Sicht der Produktverantwortung: wo BergFuchs neben Komoot und Co. steht, was daraus für Navigation folgt und ob aus der Web-App eine App für Android und iOS werden sollte. Preise und Regeln der Stores sind aus öffentlichen Quellen (Liste am Ende) und können sich ändern.

Nachtrag vom 11. Dezember 2026 (Prototyp 0.84): Eine Einschätzung aus Produktsicht mit Marktvergleich, Risiken und einem Entwurf für die Startseite steht in [`EINSCHAETZUNG-PRODUKT.md`](EINSCHAETZUNG-PRODUKT.md).

## Kurzfassung

- **Nicht breiter, sondern schärfer.** BergFuchs ist der Begleiter neben dem Navi: Er sagt dir, welcher Berg das ist, und macht aus deiner GPX-Tour und deinen Fotos einen Film. Kostenlos, ohne Konto, die Daten bleiben bei dir.
- **Kein zweites Komoot:** keine eigene Tourenplanung, keine Aufzeichnung, keine Abbiege-Navigation, kein soziales Netzwerk. Das steht schon in der Vision von [`PLAN-3D-ERINNERUNG.md`](PLAN-3D-ERINNERUNG.md) und gilt weiter.
- **Navigation:** Übergabe an eine Navi-App ja, eigene Wegberechnung vorerst nein.
- **App:** Keine Neuentwicklung in Swift oder Kotlin. Entschieden am 11. Dezember 2026: keine Veröffentlichung in den App Stores; BergFuchs bleibt ein privates Web-Projekt (Abschnitt 4 hält die Prüfung fest).

## 1. Wo BergFuchs im Markt steht

| Aufgabe | Wer das schon gut macht | Modell |
|---|---|---|
| Tour planen, navigieren, aufzeichnen | Komoot, bergfex, Organic Maps, OsmAnd | Abo oder kostenlos |
| Gipfel im Kamerabild benennen | PeakFinder, PeakVisor | einmalig etwa 5 $ (PeakFinder, US-Store) bzw. Abo (PeakVisor, im deutschen Store 9,99 € im Monat) |
| Tour als 3D-Video | Relive, Komoot Flyover | Abo (Relive Plus) bzw. Teil von Komoot |

**Die Lücke:** beides in einer App, die Landschaft benennen und die eigene Tour als Film mit eigenen Fotos. Dazu kostenlos, ohne Konto und mit Fokus auf Deutschland, auch Mittelgebirge und Seen wie den Baldeneysee, nicht nur Alpen. Diese Verbindung haben wir bei keinem der genannten Anbieter gefunden.

**Rückenwind:** Komoot gehört seit März 2025 Bending Spoons. Laut BikeRadar wurde danach ein großer Teil des Teams entlassen; die Bezahlschranke war schon vorher erweitert worden. Manche suchen deshalb Werkzeuge ohne Abo und Konto. Das ist eine Chance, kein Grund, Komoot nachzubauen.

**Typischer Ablauf (unverändert):** Tour mit Komoot oder einer anderen App planen und aufzeichnen, Fotos machen, die GPX-Datei in BergFuchs laden, Fotos dazu, Film speichern oder teilen. Unterwegs benennt BergFuchs die Gipfel und zeigt den eigenen Weg im Bild.

## 2. Was daraus für die Navigation folgt

- **Übergabe an eine Navi-App: ja.** Ein Knopf öffnet eine Karten-App mit dem Ziel (Tourstart, Gipfel, Ort, eigenes Ziel); den Weg rechnet die App. Klein, sofort nützlich, und BergFuchs selbst schickt nichts ab. Status: umgesetzt in Prototyp 0.70 („Mit Navi-App zum Start“ bei Touren, „Mit Navi-App“ im Info-Blatt eines Ziels), auf echten Handys noch nicht geprüft.
- **Eigene Wegberechnung: vorerst nein.** Ein offline gerechneter Weg „zum Start“ oder „zurück zur Tour“ wäre technisch machbar, mit dem Wegenetz aus OpenStreetMap in Kacheln wie heute Höhen und Landschaft. Der Aufwand läge etwa beim Tourflug, und er stärkt nicht den Kern. Organic Maps und OsmAnd leisten das kostenlos und offline. Wieder prüfen, wenn Nutzer genau daran scheitern.
- **Grenze bleibt:** Eine Web-App bekommt bei gesperrtem Bildschirm kein GPS. Die vorhandene Führung entlang einer GPX-Tour klappt nur mit eingeschaltetem Bildschirm.

**Zum Fahrplan Tourzeit** ([`FAHRPLAN-TOURZEIT.md`](FAHRPLAN-TOURZEIT.md)): Die Punkte 3 (geplante Startzeit mit Vorhersage) und 4 (Belag und markierte Wege) sind gestrichen, weil beides Planung ist und damit Komoot-Gebiet. Punkt 5 (Baldeneysee damals und heute) bleibt, er passt zum Erinnern. Entschieden am 11. Dezember 2026.

## 3. Was Vorrang hätte

1. **Auf echten Handys prüfen.** Das größte Risiko sind nicht fehlende Funktionen, sondern Ungeprüftes: wie flüssig der Tourflug läuft, wie schnell die Landschaft lädt, ob das Video in Safari klappt, schwächere Android-Geräte (siehe „Grenzen“ in der README). Dazu der kurze Nutzertest, der im Fahrplan als Abnahme steht.
2. **Den Weg der GPX-Datei in die App erleichtern.** Auf Android lässt sich eine Datei aus Komoot oder Garmin direkt an BergFuchs teilen. Auf dem iPhone nicht: Safari kann kein Teilen-Ziel sein, man geht über „Dateien“. Für den Kernablauf ist das die größte Hürde auf dem iPhone. Kurzfristig helfen knappe Anleitungen je Dienst.
3. **Den Film als Werbeträger nutzen.** Den Film sehen auch Menschen, die BergFuchs nicht kennen. Am Ende sollte erkennbar sein, wo es BergFuchs gibt.
4. **Weniger zeigen statt mehr bauen.** Sterne, Fahrradmodus und Ansicht am Rechner sind gut, aber die Startseite bleibt bei den zwei Versprechen: Berge erkennen, Tour in 3D erleben.

## 4. Eine App für Android und iOS?

**Was eine App brächte:**

| Vorteil | Gewicht für BergFuchs |
|---|---|
| Auffindbarkeit: Leute suchen „Gipfel erkennen“ im Store, nicht im Web | hoch |
| iPhone: GPX aus anderen Apps über „Teilen“ empfangen | hoch |
| GPS bei gesperrtem Bildschirm | gering, nur für Navigation und Aufzeichnung, die BergFuchs bewusst nicht macht |
| Vibration auf dem iPhone, kein Löschen des Speichers nach sieben Tagen | gering; das Löschen verhindert schon „Zum Home-Bildschirm“ |

**Was es kostet:**

- **Android:** einmalig 25 $ für das Entwicklerkonto. Neue Privatkonten müssen vor der Veröffentlichung einen geschlossenen Test mit mindestens 12 Testern über 14 Tage machen. Die vorhandene Web-App lässt sich als Trusted Web Activity fast unverändert in den Play Store bringen: derselbe Code, kein zweites Projekt.
- **iPhone:** 99 € im Jahr für das Apple Developer Program und ein Mac mit Xcode. Apple lehnt nach Richtlinie 4.2 („Minimum Functionality“) regelmäßig Apps ab, die nur eine verpackte Website sind. Mit Kamera, Sensoren und Offline-Daten hätte BergFuchs bessere Chancen, eine Zusage gibt es nicht.
- **Pflege:** Jede Version ginge zusätzlich durch die Prüfung der Stores.

**Empfehlung:**

1. **Kein Neubau in Swift oder Kotlin.** Höhen, Horizont, 3D und Video sind Web-Technik und müssten doppelt gebaut werden.
2. **Android zuerst, als Trusted Web Activity im Play Store.** Günstig und mit wenig Pflege. Die 12 Tester über 14 Tage sind zugleich der Gerätetest aus Abschnitt 3.
3. **iPhone-App erst bei Bedarf,** etwa wenn Tester am GPX-Import scheitern. Dann als Hülle um dieselbe Web-App (zum Beispiel mit Capacitor) mit dem Teilen-Ziel als erstem nativen Baustein.
4. **Vor jedem Store-Eintrag den Namen prüfen.** „BergFuchs“ klingt sehr nah an „bergfex“, einer großen Outdoor-Marke mit Apps in beiden Stores. Eine App namens BergFuchs haben wir in den Stores nicht gefunden. Ob der Name sicher nutzbar ist, sollte jemand mit Kenntnis im Markenrecht prüfen (DPMA, EUIPO).

## Entscheidungen (11. Dezember 2026)

- **Keine Veröffentlichung in den App Stores.** BergFuchs bleibt eine Web-App und ein privates, nicht-kommerzielles Projekt. Die Prüfung in Abschnitt 4 bleibt als Grundlage stehen, falls sich das ändert.
- **Der Name bleibt.** Eine Markenprüfung wird nicht beauftragt: BergFuchs ist privat, ohne Werbung und ohne Verkauf. Sollte es Einwände geben, wird der Name geändert.
- **Fahrplan Tourzeit:** Punkte 3 und 4 gestrichen, Punkt 5 bleibt.
- **Nachtrag, ebenfalls 11. Dezember 2026:** BergFuchs bleibt, wie es ist (0.84). Die Geschichte „Tour → Film → Tasse“ bekommt ein eigenes Repository, WanderFuchs, mit Partnerlinks zu CEWE als Versuch, damit etwas zu verdienen; BergFuchs selbst bleibt nicht kommerziell. Später vielleicht KüstenFuchs für das Wattenmeer. Plan: [`PLAN-WANDERFUCHS-KUESTENFUCHS.md`](PLAN-WANDERFUCHS-KUESTENFUCHS.md).

## Quellen

- Komoot: [BikeRadar, Übernahme](https://www.bikeradar.com/news/komoot-acquisition) · [BikeRadar, Redesign 2025](https://www.bikeradar.com/news/komoot-redesign-2025) · [Cycling Weekly, Paywall und Verkauf](https://cyclingweekly.com/news/route-planning-app-komoot-sold-after-it-expands-paywall-job-losses-could-follow) · [DC Rainmaker, Komoot Team Says Goodbye](https://www.dcrainmaker.com/2025/05/komoot-team-goodbye.html)
- Gipfel-Apps: [PeakVisor im App Store (DE)](https://apps.apple.com/DE/app/id1187259191) · [PeakFinder im App Store (US)](https://apps.apple.com/US/app/id357421934)
- Relive: [Analyse Mai 2026](https://marlvel.ai/intel-report/health-fitness/relive-hike-ride-memories) · [Paywall-Archiv (Adapty)](https://adapty.io/paywall-library/relive/)
- Web-Apps auf iOS: [firt.dev, iOS-PWA-Kompatibilität](https://firt.dev/notes/pwa-ios/) · [WebKit-Fehler 194593, Web Share Target](https://bugs.webkit.org/show_bug.cgi?id=194593) · [MDN, share_target](https://developer.mozilla.org/en-US/docs/Web/Manifest/Reference/share_target)
- Apple: [App Review Guidelines](https://developer.apple.com/support/downloads/terms/app-review-guidelines/App-Review-Guidelines-English-UK.pdf) · [Entwicklerforum, Ablehnung nach 4.2](https://developer.apple.com/forums/thread/812889) · [MobiLoud, PWA im App Store](https://www.mobiloud.com/blog/publishing-pwa-app-store)
- Google Play: [Testpflicht für neue Privatkonten](https://support.google.com/googleplay/android-developer/answer/14151465)
- Name: [bergfex im App Store](https://apps.apple.com/DE/app/id912776148)
