# BergFuchs · Einschätzung aus Produktsicht

Stand 11. Dezember 2026, Prototyp 0.84. Ein Schritt zurück: Ist BergFuchs gut, was hat es, was andere nicht haben, und hat es in ein bis zwei Jahren noch Bestand? Geschrieben aus Sicht der Produktverantwortung. Verfasst mit Claude Code, das große Teile der App mitgebaut hat; das Urteil ist also nicht neutral. Preise und Angaben zu anderen Apps stammen aus öffentlichen Quellen (Liste am Ende); manche sind nur von Dritten berichtet und als solche gekennzeichnet.

Die Positionierung von 0.69 steht in [`POSITIONIERUNG.md`](POSITIONIERUNG.md). Dieses Papier baut darauf auf und schlägt eine neue Startseite vor ([Entwurf](entwurf-startseite/README.md)).

**Entschieden am selben Tag:** BergFuchs bleibt, wie es ist. Der Entwurf wird nicht hier gebaut, sondern ist die Vorlage für ein eigenes Repository WanderFuchs, das nur die Geschichte von der Tour zur Tasse trägt, mit Partnerlinks zu CEWE. Später kommt vielleicht KüstenFuchs für das Wattenmeer dazu. Einzelheiten: [`PLAN-WANDERFUCHS-KUESTENFUCHS.md`](PLAN-WANDERFUCHS-KUESTENFUCHS.md).

## Kurzfassung

- **Ja, die App ist cool, aber nicht überall.** Am stärksten ist alles, was *nach* der Tour passiert: der Tourflug mit eigenen Fotos, der Erinnerungsfilm und die Tasse. Dass Tassen damit schon bestellt wurden, sagt mehr als jede Marktanalyse.
- **Das Eigene ist die Kette, nicht ein einzelnes Teil:** GPX und Fotos → Flug → Film → Tasse. Kostenlos, ohne Konto, die Daten bleiben auf dem Gerät, mit Blick auf ganz Deutschland samt Mittelgebirge. Diese Verbindung haben wir bei keinem Anbieter gefunden. Jedes Teil für sich gibt es aber schon, und eine Kombination lässt sich nachbauen.
- **In ein bis zwei Jahren:** Für die eigenen Leute wird BergFuchs sehr wahrscheinlich noch da sein, denn eine Web-App ohne eigenen Server ist billig am Leben zu halten. Als Produkt, das viele Fremde nutzen, eher nicht. Das ist nach der Entscheidung vom 11. Dezember 2026 („privat, nicht kommerziell“) auch nicht das Ziel.
- **Wichtigster nächster Schritt:** eine Geschichte erzählen statt neue Funktionen bauen. Die Startseite sollte zeigen, was am Ende herauskommt: Film und Tasse ([Entwurf „Der Weg“](entwurf-startseite/README.md)).

## 1. Vergleich mit dem Markt

**Gipfel erkennen:** Hier ist BergFuchs nicht besser als die etablierten Apps.
- PeakFinder kostet einmalig etwa 5 $, kennt über eine Million Gipfel und läuft offline. Ein automatisch erstellter Bericht nennt die App „im Wartungsmodus“; das ist nicht bestätigt.
- PeakVisor ist ein Abo mit 3D-Ansicht und Lawinenlage.
- Beide sind ausgereift und auf echten Handys erprobt. BergFuchs hat dagegen Mittelgebirge, eigene Ziele und die eigene Tour im Kamerabild, kostenlos.

**Tour als 3D-Film:** Hier ist es eng.
- Relive macht ein Video pro Aktivität kostenlos; das Abo kostet laut einem Verzeichnis etwa 6,99 € im Monat oder 38,99 € im Jahr (nicht beim Anbieter geprüft).
- Den Flyover von Strava gibt es nur für zahlende Mitglieder.
- Dazu kommt ein Schwarm kleiner Werkzeuge: AvoMap (fünf Videos für 9 $), SkyGlide (iPad, Guthaben), GPXExplore, Flowline, TrekReel. PicTrek ist kostenlos und ohne Käufe, allerdings nur für das iPhone.
- BergFuchs hebt sich ab: läuft im Browser, kein Konto, Fotos werden über ihre Zeit an die richtige Stelle gesetzt, Start und Ziel sind geschützt.

**Tour als Druck oder Tasse:** Das ist die originellste Ecke.
- Poster-Werkzeuge gibt es: Route Posters macht ein PDF mit 300 dpi, druckt aber nicht. Über Beeline geht es zu The English Cyclist; auf Etsy gibt es Drucke ab etwa 14 $.
- Für Tassen gibt es nur allgemeine Druckdienste (Zazzle, Fourthwall) und Einzelstücke von Bastlern, etwa eine Tasse mit dem Höhenprofil des John Muir Trail.
- Einen Dienst, der aus einer GPX-Datei eine Tasse mit Landschaft von oben, Profil und Eckdaten im Maß eines Fotodienstes macht, haben wir nicht gefunden.

**Komoot:** Seit dem Verkauf an Bending Spoons im März 2025 gibt es mehr Bezahlschranke, Premium kostet 59,99 € im Jahr, und vom ursprünglichen Team ist laut BikeRadar wenig übrig. Das ist Rückenwind für „ohne Abo, ohne Konto“. Wer Komoot verlässt, sucht aber Planung und Navigation, nicht Filme und Tassen. An der Linie aus [`POSITIONIERUNG.md`](POSITIONIERUNG.md) ändert das nichts: kein zweites Komoot.

## 2. Andere, die so etwas mit KI bauen („Vibe Coding“)

Einen Reddit-Faden mit genau dieser Kombination haben wir nicht gefunden. Die Suche hat Reddit selbst aber kaum erfasst, das heißt also nicht, dass es keinen gibt.

Gefunden haben wir:
- Einen GPX-Viewer mit HealthKit-Export, gebaut mit Claude Code (objectgraph).
- Ein Animationswerkzeug für GPX-Spuren, gebaut mit OpenCode; laut eigenem Bericht hat es nur teilweise geklappt.
- gpxtrack.xyz aus einem Hackathon.
- TrailSplits und Trailmap Viewer auf Product Hunt.
- Den Forumsfaden „What cycling things have you vibe-coded?“ bei TrainerRoad.

Das Muster: Die meisten bleiben bei Kartenansicht oder Animation, gebaut an einem Wochenende.

BergFuchs liegt in einer anderen Größenordnung:
- 224 Commits seit dem 1. September 2026
- etwa 37.000 Zeilen TypeScript und CSS ohne Tests
- über 700 Tests
- ein eigenes Videoformat (MP4) und ein eigenes Auslesen der Foto-Zeiten
- Höhen- und Landschaftsdaten für ganz Deutschland

Das ist mehr als ein Spielzeug. Genau darin liegt aber auch das größte Risiko (Abschnitt 3, Punkt 5).

## 3. Schwächen und Risiken

1. **Zu viel auf einmal.** Dazu gehören:
   - Gipfel im Kamerabild, Sonne, Mond, Sterne
   - Fahrradmodus, Kursführung, Karte, QR-Codes, „Damals und heute“
   - Tourflug, Film, Tasse und die Werbefilme

   Die Positionierung sagt „weniger zeigen statt mehr bauen“; die letzten Wochen haben eher gebaut. Wer BergFuchs zum ersten Mal sieht, versteht nicht in zehn Sekunden, was das ist. Die heutige Startseite zeigt zwei Versprechen und darunter sieben gleich laute Kacheln; die Tasse taucht erst auf, wenn schon eine GPX-Datei geladen ist.
2. **Kaum mit fremden Menschen auf echten Handys erprobt.** Vieles, zuletzt Vollbild und Zoom der Tasse, ist nur im simulierten Browser geprüft.
3. **Niemand findet BergFuchs zufällig.** Es gibt keinen Store-Eintrag und keine Werbung. Das ist bewusst so entschieden; Wachstum kommt dann nur über Weitergeben, also über Film und Tasse.
4. **Die Hürde vor allem anderen ist die GPX-Datei.** Die meisten Wanderer haben keine griffbereit, und auf dem iPhone geht es nur über „Dateien“.
5. **Pflege durch eine Person.** 37.000 Zeilen, die größtenteils eine KI geschrieben hat, dazu freie Datenquellen, das Hosting und Browser, die sich bei Kamera, Sensoren und Video weiter ändern.

## 4. Bestand in ein bis zwei Jahren

- **Was trägt:** BergFuchs ist eine statische Web-App ohne eigenen Server; Kosten pro Nutzer gibt es kaum. Der Kern, eine Tour als Film und Tasse, hängt an keinem Trend.
- **Was brechen kann:** Kamera, Sensoren und Videoaufnahme im Browser (vor allem Safari), freie Datendienste, an denen Karte, Wetter und Luftbilder hängen.
- **Wer es gern nutzt:** Die eine Person in der Wandergruppe, die die GPX-Datei hat und für alle den Film oder die Tasse macht. Die anderen sind die dankbaren Empfänger, und das ist der stärkste Moment der App.
- **Würde es neugierig machen?** Ja, wenn man den Film geschickt oder die Tasse geschenkt bekommt; dann ist die erste Frage „Womit hast du das gemacht?“. Zufällig im Netz gefunden, würde man für Gipfel eher zu PeakFinder greifen und nur bleiben, wenn die Startseite in fünf Sekunden sagt: „Mach aus deiner Tour einen Film und eine Tasse.“

## 5. Empfehlungen

1. **Eine Geschichte erzählen:** „Deine Tour als Film und Tasse“. Gipfel und Himmel bleiben als Zugabe. Die Startseite wird danach geordnet; Vorschlag: [Entwurf „Der Weg“](entwurf-startseite/README.md).
2. **Pause bei neuen Funktionen, dafür ein echter Test mit 5–10 Leuten** aus der Wandergruppe: Schaffen sie GPX und Fotos ohne Hilfe bis zum Film? Wo hängen sie fest?
3. **Film und Tasse tragen BergFuchs nach außen:** Beide sollten erkennbar sagen, woher sie kommen.
4. **Pflegen statt ausbauen:** Ältere Teile wie Sterne und Fahrradmodus nur noch erhalten.

## 6. Die Startseite als Weg (Entwurf)

Der Vorschlag macht aus der Startseite selbst eine Tour. Bilder und eine Seite zum Durchscrollen liegen in [`entwurf-startseite/`](entwurf-startseite/README.md); das ist ein Entwurf, **in der App ist nichts davon umgesetzt**. Nach der Entscheidung vom 11. Dezember 2026 bleibt das in BergFuchs so; der Entwurf wird die Startseite von WanderFuchs ([Plan](PLAN-WANDERFUCHS-KUESTENFUCHS.md)).

![Übersicht: heutige Startseite und der Entwurf in vier Bildschirmen](entwurf-startseite/tafel.jpg)

- **Ankommen:** Der Tourflug ist die Bühne, als echtes Bild über den ganzen Bildschirm. Ein Satz sagt, was BergFuchs ist: „Deine Tour. Als Film. Auf der Tasse.“ Die Tourlinie aus dem Flugbild läuft unten aus dem Bild heraus in die Seite.
- **Von Punkt zu Punkt:** Darunter folgt die Linie vier Punkten und einem Ziel wie Wegmarken (Deine Tour → Fotos dazu → Abheben → 30 Sekunden Film → Ziel: auf die Tasse). Jeder Punkt zeigt ein Ergebnis, keine Bedienungsanleitung. Beim Scrollen springt der Fuchs von Punkt zu Punkt; der gegangene Weg wird durchgezogen, der Rest bleibt gepunktet.
- **Immer erreichbar:** Unten steht dauerhaft „GPX-Datei laden“ und daneben, wo man gerade ist (Start, Punkt 2 von 4, Ziel).
- **Abstecher statt Kacheln:** Gipfel erkennen, Sonne/Mond/Sterne, Damals und heute und das Rad zweigen am Ziel als „Abstecher“ ab. Meine Erinnerungen, QR-Code und Erklärfilme werden zu Links.
- **Wer schon eine Tour hat,** sieht oben „Weiter mit deiner Tour“ statt der Einladung (im Entwurf nicht gezeichnet).
- **Bleibt:** Datenschutz und Widmung, nur kürzer. Die drei Farbwelten würden die Seite genauso einfärben wie heute; der Entwurf zeigt nur „Sand“.

Offene Fragen vor einer Umsetzung:
- Ein Video statt des Standbilds oben kostet Datenvolumen; das heutige Startvideo wird erst bei Bedarf geladen, das sollte so bleiben.
- „Berge erkennen“ verliert seinen Platz ganz oben. Wer BergFuchs nur dafür nutzt, braucht einen kurzen Weg dorthin, zum Beispiel einen eigenen Knopf in der Kopfzeile.
- Bewegung nur, wenn das Gerät nicht „Bewegung reduzieren“ verlangt.

## Quellen

- Gipfel-Apps: [marlvel.ai zu PeakFinder](https://marlvel.ai/apps/peakfinder) · [iTechGuides zu PeakFinder](https://www.itechguides.com/products/peakfinder/)
- Relive und Strava: [europeanpurpose.com zu Relive](https://europeanpurpose.com/tool/relive) · [road.cc, Strava Flyover](https://www.road.cc/content/tech-news/strava-introduces-flyover-3d-video-maps-305103) · [Marathon Handbook, Strava Flyover](https://marathonhandbook.com/strava-flyover/)
- Andere Flug-Werkzeuge: [AvoMap](https://avomap.com/strava-flyover-alternative) · [PicTrek](https://apps.apple.com/app/pictrek/id6759259261) · [SkyGlide](https://apps.apple.com/us/app/id6758352711) · [GPXExplore](https://apps.apple.com/app/id6745435014) · [Flowline](https://apps.apple.com/app/id6818207688) · [TrekReel](https://alternativeto.net/software/trekreel/about/)
- Drucke und Tassen: [Route Posters](https://route-posters.pages.dev/hiking-poster) · [Beeline](https://beeline.co/pages/bring-the-journey-home) · [Etsy](https://www.etsy.com/listing/1259302151) · [Zazzle](https://www.zazzle.com/activity_runner_mug_gpx_data_plaque-256273476169721148) · [Fourthwall](https://fourthwall.com/make-your-own/urban-climbing-collective-mugs) · [Backpacking Light, JMT-Tasse](https://backpackinglight.com/forums/topic/i-designed-a-coffee-mug-with-an-elevation-profile-of-the-jmt)
- Komoot: [BikeRadar](https://www.bikeradar.com/news/komoot-redesign-2025) · [Cycling Weekly](https://cyclingweekly.com/news/route-planning-app-komoot-sold-after-it-expands-paywall-job-losses-could-follow) · [DC Rainmaker](https://dcrainmaker.com/2025/03/komoot-acquired-history-says-this-wont-end-well.html) · [netzpolitik.org](https://netzpolitik.org/2025/komoot-wie-kapital-die-community-in-die-irre-fuehrt/) · [bikepacking.com](https://bikepacking.com/plog/when-we-get-komooted/)
- Vibe Coding: [objectgraph, GPX mit Claude Code](https://objectgraph.com/blog/vibe-coding-claude-code-gpx-viewer-exporter-healthkit/) · [Level Up Coding, GPX-Animation](https://levelup.gitconnected.com/how-i-vibe-coded-a-custom-gpx-animation-tool-using-opencode-245182e908af) · [gpxtrack.xyz (dev.to)](https://dev.to/mkasberg/vibe-coding-in-the-worlds-largest-hackathon-building-gpxtrackxyz-2g05) · [TrailSplits](https://www.producthunt.com/products/trailsplits) · [Trailmap Viewer](https://www.producthunt.com/p/trailmap-viewer/trailmap-viewer) · [TrainerRoad-Forum](https://www.trainerroad.com/forum/t/what-cycling-things-have-you-vibe-coded/114719) · [Nolan Lawson](https://nolanlawson.com/2025/12/28/an-experiment-in-vibe-coding/)
