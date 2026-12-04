# Plan: Ganz Deutschland statt zweier Regionen

Stand: 3. Dezember 2026 · Rolle: Product Owner · Vorgänger: [`PLAN-GRATLINIE.md`](PLAN-GRATLINIE.md)

## Ziel

BergFuchs funktioniert überall in Deutschland und bis 20 km hinter der Grenze, nicht nur in Garmisch und im Essener Süden. Die Fernsicht reicht über die Grenze hinaus, zum Beispiel von München in die Alpen. Rechenweg, Bedienung und Datenschutz bleiben unverändert.

## Entscheidung: Wo liegen die Daten?

**Im Repository und damit auf Vercels CDN unter der eigenen Domain**, wie bisher die Regionspakete. Dafür ist das Kachelformat jetzt etwa 30 % kleiner.

| Option | Bewertung |
|---|---|
| **Repo + Vercel-CDN (gewählt)** | Kein neuer Anbieter, kein neues Konto, kein Schlüssel. Gleiche Domain, deshalb kein CORS und unverändertes Service-Worker-Caching. Der Hobby-Tarif deckt 100 GB Datentransfer im Monat ab. Nachteil: Das Repo wächst um 222 MB. Jede Neuberechnung legt nur die geänderten Kacheln zusätzlich ab, weil Git gleiche Dateien nur einmal speichert. |
| Vercel Blob | Im Hobby-Tarif nur 2 000 Uploads, 10 000 Cache-Fehlzugriffe und 10 GB Transfer im Monat. Bei Überschreitung sperrt Vercel den Speicher bis zu 30 Tage. Allein der Upload der 13 316 Kacheln würde das Limit sprengen. Das wäre nur mit Bündeln und im Pro-Tarif sinnvoll. |
| Cloudflare R2 | Technisch sehr gut: 10 GB frei, kein Entgelt für Datenverkehr. Aber ein zusätzlicher Anbieter würde die Kachelabrufe sehen, und aus denen lässt sich der Standort ablesen. Dazu kämen ein neues Konto, Schlüssel und eine eigene Domain. Das wäre der Weg, falls das Repo zu groß wird. Die App müsste dafür nur die Basis-URL in `regions.json` ändern. |

Diese Entscheidung revidiert meine erste Einschätzung („gehört nicht mehr ins Repo“). Den Ausschlag gaben die Blob-Limits und der kleinere Codec.

## Umsetzung

| Baustein | Stand | Nachweis |
|---|---|---|
| Kachelformat v2: planare Vorhersage, Zickzack-Varint, gzip | fertig | Roundtrip und Python→TS-Test; 30 % kleiner als v1 (Stichprobe aus 14 Gegenden) |
| Höhenpaket `de`: z12 bis 20 km über die Grenze, z10 bis 100 km, z8 bis 180 km | fertig | 13 316 Kacheln, 222 MB, 45 Quellen; Abdeckung als Zeilen-Runs im Manifest |
| Quellenangaben automatisch aus der Abdeckungskarte von Mapterhorn | fertig | alle 16 Bundesländer und die Nachbarländer im Randgebiet, mit Lizenz |
| Laden nach Bedarf: jede Stufe nur bis zur Entfernung, ab der der Sampler sie nutzt; alte Kacheln werden verworfen | fertig | ≈ 200–230 Kacheln und 5,6–7,7 MB pro neuem Standort, danach Cache |
| Missweisung aus dem WMM2025 statt Konstante pro Region | fertig | trifft die zwölf NOAA-Testwerte auf 0,006° genau; Deutschland Ende 2026: +3,1° (Aachen) bis +5,4° (Görlitz) |
| Ziele deutschlandweit, gekachelt (z8) | fertig | 46 082 Ziele in 76 Kacheln, 8,2 MB (seit 0.4 mit Wikipedia-Titeln 8,6 MB); 1–2 MB pro Standort. Wikidata (CC0) plus 15 OSM-Gipfel um Garmisch; Gipfel auf den DEM-Gipfelpunkt gerückt, Geländemaß „Relief“ (Höhe über dem tiefsten Punkt im 2-km-Umkreis) |
| Beschriftungsweite nach Relief, Rang nach Relief, Höhe, Bekanntheit (Wikipedia-Sprachversionen) und log. Entfernung | fertig | Zugspitze steht von München aus (93 km) vor allen nahen Karwendelgipfeln |
| Vorfilter der Sichtbarkeit über die 360°-Skyline | fertig | versteckt nachweislich keinen sichtbaren Punkt; Garmisch 2,6 s → 0,02 s für 14 641 Testpunkte |
| „Umgebung offline speichern“ (Messpanel) | fertig | lädt alle Kacheln des Standorts in den Service-Worker-Cache |
| Demo-Orte Feldberg, Brocken, München | fertig | Golden Tests: Feldberg 1 493 m, Brocken 1 141 m ±5 m; Zugspitze von München sichtbar |
| Abnahme auf echten Geräten | **offen** | Messkampagne mit `?debug=1` |

## Bewusst offen

- Overpass und Geofabrik waren beim Bau nicht erreichbar. OSM-Gipfel gibt es deshalb nur um Garmisch, alles andere kommt aus Wikidata. Wikidata ist vollständig genug, die Koordinaten sind aber teils gerundet. Darum rückt das Skript Gipfel auf den höchsten DEM-Punkt im Umkreis von 200 m.
- Das Geländemodell kennt weder Wald noch Gebäude. Im Flachland bilden beide die sichtbare Skyline, dort sind die Labels der Hauptnutzen.
- Die WMM-Daten gelten bis Ende 2029. Für 2030 muss das Nachfolgemodell eingebaut werden.
