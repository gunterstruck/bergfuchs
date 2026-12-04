# Plan 0.4: Ruhige Anzeige, Info-Blatt, Suche

Stand: 4. Dezember 2026 · Rolle: Product Owner · Vorgänger: [`PLAN-DEUTSCHLAND.md`](PLAN-DEUTSCHLAND.md)

## Ausgangslage

Der erste Test auf dem Handy (im Ruhrgebiet, drinnen) brachte drei Wünsche:

1. Die Anzeige ist „zappelig“, sobald man das Handy etwas bewegt.
2. Ein Tipp auf einen Berg soll mehr über ihn verraten.
3. Gezielt nach einem Berg suchen, am besten per Diktat („Ich möchte gerne den Pollen …“).

## 1. Ruhe: Woher das Zappeln kam und was dagegen hilft

Drei Ursachen:

- **Rauschen:** Die Blickrichtung kam allein aus dem Magnetometer, mit einer leichten Glättung (EMA, k = 0,3). Magnetometer rauschen um einige Grad, und 1° sind im Hochformat rund 27 Pixel. Jeder Ausschlag verschob also alle Labels sichtbar.
- **Neu-Anordnung:** Die Label-Anordnung wurde in jedem Frame neu berechnet. Gleich wichtige Labels tauschten dadurch bei kleinsten Bewegungen ihre Zeile oder verdrängten sich gegenseitig.
- **Harte Übergänge:** Labels erschienen und verschwanden schlagartig.

Umsetzung:

| Baustein | Wirkung | Nachweis |
|---|---|---|
| **Gyro-Kompass-Fusion** (`src/sensors/fusion.ts`, Komplementärfilter) | Die Kamera folgt dem Gyroskop: Android `deviceorientation` (relativ), iOS `alpha`. Der Kompass verschiebt nur langsam den Versatz zwischen beiden (τ = 2 s, bei > 4° Abweichung τ/3). Sprünge über 15° gelten zuerst als Störung, z. B. durch Metall in der Nähe. Erst wenn sie 0,7 s anhalten, springt der Versatz. | Test: ±3° Kompassrauschen → Restfehler < 0,6° RMS, Unruhe < 0,08° pro Frame. Eine Drehung mit 180°/s läuft mit < 1,5° Fehler mit. |
| **One-Euro-Filter** für Kurs, Neigung, Rollwinkel | Im Ruhezustand stark geglättet, bei schneller Bewegung kaum Verzögerung. Ohne Gyroskop stärker eingestellt. | Nur Kompass: ±2° Rauschen → 0,3°, bei 30°/s rund 1° Nachlauf |
| **Stabile Label-Anordnung** | Labels, die schon zu sehen sind, bekommen einen Bonus (150 Punkte) und behalten ihre Zeile. Ein Neuling verdrängt sie nur, wenn er klar wichtiger ist. | 5 Unit-Tests. Im Browser: 30 Schritte à 0,1° → 0 bis 1 Wechsel. |
| **Ein- und Ausblenden** | Labels blenden in 0,2 s ein und aus, statt zu springen. | Sichtprüfung |

Fehlt das Gyroskop oder liefert der Browser keine relativen Werte, arbeitet BergFuchs wie bisher nur mit dem Kompass, dann mit dem stärkeren Filter. Das Messpanel zeigt die Quelle („… + Gyro“).

## 2. Info-Blatt: Was beim Antippen sinnvoll ist

Die Leitfrage: **Was will ich draußen über einen Berg wissen, den ich gerade sehe?** Lexikonwissen gehört nicht dazu. Das liefert Wikipedia besser, und es würde die Datenpakete aufblähen. BergFuchs kennt dafür etwas, was keine Karte zeigt: die Sichtlinie von genau diesem Standort.

Inhalt, von oben nach unten:

1. **Art und Himmelsrichtung, Name**, z. B. „Gipfel · im Südwesten · Zugspitze“
2. **Vier Kennzahlen:** Höhe, Entfernung, Richtung (Himmelsrichtung und Grad), Höhenunterschied zu dir
3. **Sichtbarkeit in Klartext:** „Frei sichtbar, 0,6° über dem Gelände davor“, „Knapp sichtbar …“ oder „Verdeckt: Das Gelände davor ragt 1,2° darüber“
4. **Geländeschnitt** von dir zum Ziel, mit Erdkrümmung und Refraktion. Die Sichtlinie ist gestrichelt, Gelände über der Sichtlinie ist rot markiert. Daran sieht man, *warum* ein Berg sichtbar ist oder nicht.
5. **Einordnung:** wie weit der Gipfel über seine Umgebung ragt. Bei Türmen der Hinweis, dass die Höhe die Spitze meint, und wo eine Höhe nur aus dem Geländemodell stammt.
6. **Aktionen:**
   - **Hinführen:** startet die Zielführung (siehe 3).
   - **Im Bild ausrichten:** Danach tippt man die echte Spitze an, und BergFuchs korrigiert seine Ausrichtung. Das ersetzt den bisherigen versteckten Ablauf „Label antippen, dann Spitze antippen“. Der funktionierte auf dem Handy ohnehin nicht, weil der Label-Knopf das Antippen schluckte.
   - **Wikipedia** (deutscher Artikel, falls vorhanden) und **Karte** (OpenStreetMap)
7. **Quelle:** Wikidata-Eintrag oder OSM-Knoten, Herkunft der Höhe

**Entscheidung Wikipedia-Link:** Beim Bau wird der Titel des deutschen Artikels aus Wikidata übernommen; 14 557 der 46 082 Ziele haben einen. Die Alternative wäre ein Umleitungslink über Wikidata (`Special:GoToLinkedPage`). Der landet bei fehlendem Artikel aber auf einer Formularseite statt auf einer Fehlermeldung. Deshalb gibt es den Link nur, wenn ein Artikel existiert. Die Kacheln wachsen dadurch von 8,2 auf 8,6 MB.

**Datenschutz:** Wikipedia und OpenStreetMap öffnen sich nur auf ausdrücklichen Tipp in einem neuen Tab. Die App selbst lädt weiterhin nichts von Dritten.

## 3. Suche und Zielführung

**Entscheidung Diktat:** Die App selbst spricht kein Mikrofon an. Diktiert wird über die Mikrofontaste der Handytastatur, und die Suche ist tolerant genug, dass das gut funktioniert. Die Alternative wäre die Web Speech API gewesen. Die schickt die Audioaufnahme bei Chrome an Google und bei Safari an Apple. Das widerspricht dem Versprechen „Kamera, Standort und Sensordaten verlassen das Gerät nicht“, und Firefox kennt die API gar nicht. Die Tastatur-Diktierfunktion wählt die Nutzerin oder der Nutzer dagegen selbst, und sie ist mit ihren Datenschutzeinstellungen auf jedem Handy vorhanden.

Was die Suche verzeiht (`src/search/fuzzy.ts`):

- **Ganze Sätze:** Füllwörter wie „ich möchte gerne den … sehen“ oder „zeig mir“ fallen weg.
- **Schreibweise:** Umlaute und ß sind gleichwertig mit ihrer ausgeschriebenen Form, Satzzeichen zählen nicht.
- **Klang:** Die Kölner Phonetik macht „Pollen“, „Bollen“ und „Böllenberg“ gleich. Zusätzlich muss die Schreibweise grob passen. Sonst klängen auch „Blom-Berg“ und „Blankenstein“ für den Algorithmus wie „Pollen“.
- **Zusammensetzungen:** „Bollenberg“ zählt wie „Bollen-Berg“.
- **Tippfehler:** über die Editierdistanz

Gesucht wird unter allen Zielen im Umkreis von 100 km, auch unter den verdeckten. Die Rangfolge ergibt sich aus der Trefferqualität, dann aus Entfernung, Bekanntheit und Relief. Jeder Treffer zeigt „sichtbar“ oder „verdeckt“; das berechnet der Horizont-Worker mit demselben Sichtstrahl wie die Labels. Ohne Eingabe listet die Suche, was von hier gut zu sehen ist.

**Zielführung:** Ein Treffer startet die Führung.

- Oben steht ein Chip mit Name, Entfernung und Hinweis, z. B. „Zugspitze · 93 km · 103° nach links“.
- Am Bildrand zeigt ein Pfeil in die richtige Richtung.
- Sobald das Ziel im Bild ist, vibriert das Handy kurz, und das Label leuchtet türkis mit pulsierendem Punkt. Das Label erscheint auch, wenn das Ziel verdeckt oder zu weit für ein normales Label ist; dann steht „verdeckt“ dabei.
- Ein Tipp auf den Chip öffnet das Info-Blatt, „×“ beendet die Führung.

Die Zurück-Taste unter Android schließt offene Blätter, statt die App zu verlassen.

## Ergebnis

| Baustein | Stand | Nachweis |
|---|---|---|
| Gyro-Kompass-Fusion, One-Euro-Filter | fertig | 5 Unit-Tests (`fusion.test.ts`) |
| Stabile Label-Anordnung, Ein- und Ausblenden | fertig | 5 Unit-Tests (`labels.test.ts`), Browser |
| Info-Blatt mit Geländeschnitt | fertig | Browser: München (Zugspitze, Hochwanner), Essen (Fernsehturm), Hoch- und Querformat |
| Deutsche Wikipedia-Titel in den Zielen | fertig | 14 557 Ziele; Stichproben Zugspitze, Brocken, Feldberg (Schwarzwald) |
| Suche mit Klang- und Tippfehler-Toleranz | fertig | 7 Unit-Tests (`fuzzy.test.ts`); „ich möchte gerne die zugspitze sehen“ → Zugspitze |
| Zielführung mit Pfeil, Chip, Vibration | fertig | Browser: 120° weggedreht → Pfeil „103° nach links“; zugewandt → „im Bild“ |
| Abnahme auf echten Geräten | **offen** | Gyro-Fusion braucht echte Sensoren |

## Bewusst offen

- **Lokal bekannte Kuppen ohne Eintrag:** Der „Pollen“ zwischen Essen-Kupferdreh und Velbert fehlte, weil weder Wikidata noch OpenStreetMap ihn als Berg führen. In OSM steht der Name nur an einer Haltestelle, am Gut Pollen und am Bach Pollenbeeke.
  - Lösung: eine kleine, gepflegte Liste `scripts/data/extra-pois.json`. Der Gipfel wird darin im Höhenmodell gesucht: 243 m, 155 m Relief.
  - In der App heißt die Quelle „von Hand ergänzt“, mit Begründung im Info-Blatt.
  - Sichtbar ist der Pollen etwa vom Demo-Standort Essen-Süd (7,3 km, 0,2° frei). Von nördlich der Ruhr und aus dem Ruhrtal bei Kupferdreh verdecken ihn die Höhen am Südufer knapp.
  - Seit 0.5 lassen sich solche Punkte in der App selbst anlegen: Tipp ins Bild oder „Mein Standort“, gespeichert nur auf dem Gerät (`src/peaks/ownTargets.ts`, Suche des Gipfels in `src/terrain/locate.ts`).
- Höhe über NN des Standorts kommt aus dem Geländemodell, nicht aus dem GPS. Auf Türmen und in oberen Stockwerken liegt BergFuchs deshalb zu tief.
- Seit 0.6 lassen sich eigene Ziele als Datei exportieren und auf einem anderen Gerät importieren (`serializeOwnTargets`, `parseOwnTargets`, `OwnTargetStore.merge`). Liegt das Handy flach, zeigt BergFuchs eine Reliefkarte in Blickrichtung (`src/terrain/reliefMap.ts`, `src/render/mapView.ts`).
- Mögliche nächste Schritte: Ortsnamen auf der Karte (Städte und Dörfer aus OpenStreetMap, als eigenes kleines Paket), Sonnenauf- und -untergang über einem Gipfel, Teilen eines Ausblicks als Bild mit Labels
