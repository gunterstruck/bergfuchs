# Entwurf: Startseite als Weg von Punkt zu Punkt

Stand 11. Dezember 2026, Prototyp 0.84. **Ein Entwurf, nicht die App:** In BergFuchs ist davon nichts umgesetzt, und das bleibt so. Der Entwurf ist die Vorlage für die Startseite von **WanderFuchs**, einem eigenen Repository, das es noch nicht gibt ([Plan](../PLAN-WANDERFUCHS-KUESTENFUCHS.md)). Begründung und offene Fragen: [`../EINSCHAETZUNG-PRODUKT.md`](../EINSCHAETZUNG-PRODUKT.md), Abschnitt 6.

![Der Entwurf in vier Bildschirmen](tafel.jpg)

## Was hier liegt

| Datei | Inhalt |
|---|---|
| `tafel.jpg` | Der Entwurf in vier Bildschirmen |
| `ganze-seite.jpg` | Der ganze Entwurf als ein langes Bild (Handy, 390 Pixel breit, doppelt aufgelöst) |
| `index.html` | Der Entwurf als Seite zum Durchscrollen. Knöpfe tun nichts; die Linie, der Fuchs und die Anzeige „Punkt 2 von 4“ folgen dem Scrollen |
| `bilder/` | Die Bilder des Entwurfs |

`index.html` braucht einen kleinen Webserver, weil die Höhenlinien im Hintergrund als Maske geladen werden (direkt aus dem Dateisystem lässt Chrome das nicht zu). Zum Beispiel im Ordner `docs/entwurf-startseite`:

```sh
python3 -m http.server 4321 --bind 127.0.0.1
```

und dann `http://127.0.0.1:4321/` mit der Handy-Ansicht der Entwicklerwerkzeuge öffnen.

## Übernahme nach WanderFuchs

Der Ordner ist in sich geschlossen: `index.html` und `bilder/` lassen sich 1:1 kopieren; es gibt keine Verweise nach außen und keine Bibliotheken. Für WanderFuchs dann abspecken:

- Name und Zeichen: „BergFuchs“ und `bilder/bergfuchs.svg` durch WanderFuchs ersetzen (Titel, Kopf, Fuchs auf der Linie, Widmung prüfen).
- Den Abschnitt `#abstecher` samt gepunktetem Abzweig (`#weg-abzweig` und das Stück in `bauen()`) und die Links darunter löschen.
- Am Ziel: „Tasse gestalten“ führt ins Tassen-Studio, dessen letzter Schritt der gekennzeichnete Partnerlink zu CEWE ist (siehe Plan, Abschnitt „Partnerlinks“).
- Die Bilder stammen aus BergFuchs und gehören mit ihren Quellen (unten) mit.

## Wie die Bilder entstanden

Alle Bilder kommen aus BergFuchs selbst, mit der Beispieltour Baldeneysee (`public/data/demo/baldeneysee/`):

- `held-flug.jpg` und `flug.jpg`: Standbilder aus dem Tourflug mit der Lichtstimmung „Goldene Stunde“, ohne Bedienelemente, aufgenommen im Browser mit Playwright.
- `tasse.jpg`: die 3D-Tasse aus dem Tassen-Studio mit Kartengrund „Landschaft“.
- `film.webp`: das Vorschaubild des Beispielfilms (`public/images/einstieg-baldeneysee-film.webp`).
- `foto-*.jpg`: die drei KI-Illustrationen der Beispieltour, verkleinert.
- Der Umriss der Tour bei Punkt 1 ist aus `abendrunde.gpx` berechnet und vereinfacht.
- `bergfuchs.svg` und `hoehenlinien.svg` sind Kopien aus `public/`.

Die Bildschirmfotos zeigen den Entwurf mit den aktuellen KI-generierten Beispielbildern.

## Bildquellen

- Tourflug: © [OpenStreetMap-Mitwirkende](https://www.openstreetmap.org/copyright) (ODbL), Höhen von [© Mapterhorn](https://mapterhorn.com/attribution) u. a., Luftbild und 3D-Mesh © Geobasis NRW ([dl-de/zero-2-0](https://www.govdata.de/dl-de/zero-2-0)).
- Tourlinie: mit BRouter auf Wegen von © OpenStreetMap-Mitwirkende berechnet (ODbL).
- Die drei KI-generierten Illustrationen zu Schloss Baldeney, Kampmannbrücke und Zeche Pörtingsiepen wurden für BergFuchs mit OpenAI erstellt. Sie zeigen frei gestaltete Szenen. Der Hinweis „KI-generiert“ ist auch in den Vorschaubildern und im Beispielfilm sichtbar.
- Die Tasse zeigt dieselbe Landschaft und Tour.
