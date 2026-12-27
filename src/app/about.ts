import { FILM_CREDITS_HTML } from '../film/film';
import './about.css';
import { initThemeSwitch } from './theme';
import { AREA_NAMES, IN_AREA } from '../terrain/coverageArea';

export const APP_VERSION = 'Prototyp 0.87';
export const CONTACT_EMAIL = 'gstruck@online.de';
const ISSUES_URL = 'https://github.com/gunterstruck/bergfuchs/issues';
const SOURCE_URL = 'https://github.com/gunterstruck/bergfuchs';

/** ⓘ drawn instead of the character, which is thin and small on many systems. */
export const INFO_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9.5"/><path d="M12 11v6"/><circle cx="12" cy="7.4" r="0.6" fill="currentColor"/></svg>';

const link = (href: string, text: string): string => `<a href="${href}" target="_blank" rel="noreferrer">${text}</a>`;

const faq = (question: string, ...answers: string[]): string =>
  `<details><summary>${question}</summary>${answers.map((answer) => `<p>${answer}</p>`).join('')}</details>`;

/** The info window: what BergFuchs is, how it works, privacy questions, imprint, sources. */
export const ABOUT_MARKUP = `
  <dialog class="about" id="about" aria-labelledby="about-title">
    <header class="about-head">
      <img src="/icons/bergfuchs.svg" alt="" />
      <div><h2 id="about-title">BergFuchs</h2><p>${APP_VERSION} · Welcher Berg ist das?</p></div>
      <button type="button" class="about-close" id="about-close">Schließen</button>
    </header>
    <div class="about-body">
      <button type="button" class="primary about-film" id="about-film" aria-haspopup="dialog"><span aria-hidden="true">🎬</span> Filme ansehen</button>
      <p>BergFuchs legt eine Gratlinie aus dem Höhenmodell über das Kamerabild und beschriftet die Gipfel, Türme und Burgen, die du von deinem Standort aus wirklich sehen kannst. Für ${AREA_NAMES}, ohne Konto und ohne Werbung.</p>
      <p class="about-note"><b>Privates, nicht-kommerzielles Projekt.</b> Nutzung auf eigene Gefahr, ohne Gewähr und ohne Haftung. BergFuchs ist eine <b>Orientierungshilfe, kein Sicherheitswerkzeug</b>: Plane Touren mit Karte und Wetterbericht und verlass dich im Gelände nicht allein auf die App.</p>
      <div class="about-setting" role="group" aria-labelledby="about-theme">
        <p><b id="about-theme">🎨 Farbwelt</b><br /><span>Sand ist der Standard, Mint der frühere helle Stil, Nacht der dunkle. Auch ein Tipp auf den Fuchs oben links auf der Startseite wechselt sie. Die Kameraansicht bleibt immer dunkel.</span></p>
        <div class="segmented">
          <button type="button" data-theme-choice="sand" aria-pressed="true"><span class="swatch swatch-sand" aria-hidden="true"></span> Sand</button>
          <button type="button" data-theme-choice="mint" aria-pressed="false"><span class="swatch swatch-mint" aria-hidden="true"></span> Mint</button>
          <button type="button" data-theme-choice="nacht" aria-pressed="false"><span class="swatch swatch-nacht" aria-hidden="true"></span> Nacht</button>
        </div>
      </div>
      <p><b>💬 Feedback und Ideen:</b> Fehler gefunden oder einen Wunsch? ${link(ISSUES_URL, 'Auf GitHub melden')} · <a href="mailto:${CONTACT_EMAIL}?subject=BergFuchs%20Feedback">E-Mail schreiben</a></p>
      <p><b>🦊 Fuchs-Familie:</b> Allein am Berg unterwegs? ${link('https://gunterstruck.github.io/begleitfuchs/', 'BegleitFuchs still mitnehmen')} · ${link('https://wanderfuchs.vercel.app/', 'WanderFuchs (3D-Film)')} · ${link('https://gunterstruck.github.io/#projekte', 'Alle Füchse')}</p>

      <section aria-labelledby="about-how">
        <h3 id="about-how">🧭 So funktioniert’s</h3>
        ${faq('Wie erkennt BergFuchs die Berge?',
          'Ohne Bilderkennung im Internet. BergFuchs rechnet aus deinem Standort und einem Höhenmodell, welche Gratlinie du sehen musst, mit Erdkrümmung und Lichtbrechung. Kompass und Bewegungssensor sagen, wohin das Handy zeigt. Beschriftet wird nur, was nicht hinter einem näheren Hang verschwindet.',
          'Hältst du das Handy ruhig, vergleicht BergFuchs die berechnete Linie mit der Silhouette im Kamerabild und rastet ein. Dann ist die Linie durchgezogen, vorher gestrichelt („ungefähr“). Das Bild wird dafür nur auf dem Gerät ausgewertet. Vorgeführt in einer Minute: 🎬 Filme, „Berge erkennen“.')}
        ${faq('Die Linie liegt daneben. Was tun?',
          'Kompasse irren gern um einige Grad, besonders neben Autos, Geländern oder Hochspannungsleitungen. Schwenke das Handy einmal in einer liegenden Acht, das kalibriert den Kompass.',
          'Von Hand: Ziehen verschiebt die Linie, zwei Finger ändern Sichtfeld und Neigung. Am genauesten ist ein Anker: Namen antippen, „Im Bild ausrichten“ wählen und dann die echte Spitze im Bild antippen. BergFuchs merkt sich die Korrektur für dein Gerät. Unter ⚙ setzt „Ausrichtung zurücksetzen“ sie zurück.')}
        ${faq('Ein Gipfel fehlt oder hat keinen Namen.',
          'BergFuchs zeigt nur, was von deinem Standort aus sichtbar ist. Im Flachland verdecken oft Bäume und Häuser, die das Höhenmodell nicht kennt. Die Namen stammen aus Wikidata, um Garmisch zusätzlich aus OpenStreetMap; kleine Kuppen fehlen dort manchmal.',
          'Stehen zwei Gipfel fast in derselben Richtung, bekommt nur der wichtigere einen Namen, damit keine Linie durch ein anderes Schild läuft. Dreh das Handy ein wenig oder such den Gipfel mit der Lupe.',
          'Fehlt dir etwas, leg es selbst an: Lupe, Namen eingeben, „selbst anlegen“ und die Kuppe im Bild antippen. Eigene Ziele haben einen Stern.')}
        ${faq('Sieht man heute die Alpen?',
          'BergFuchs rechnet mit dem Gelände, nicht mit dem Wetter. „Frei sichtbar“ im Info-Blatt heißt: Kein Hang steht davor. Ob Dunst, Hochnebel oder Wolken den Blick nehmen oder der Gipfel in Wolken steckt, weiß BergFuchs nicht.',
          'Darum steht im Info-Blatt jedes Ziels der Link „Sicht und Wolken beim DWD“. Er führt zur Seite des Deutschen Wetterdienstes mit Vorhersage, Satellitenbild und Wetterkameras. Er öffnet sich erst, wenn du ihn antippst, und nimmt weder deinen Standort noch das Ziel mit.')}
        ${faq('Einen Berg suchen und hinfinden',
          'Die Lupe durchsucht alle Ziele im Umkreis von 100 km. Du kannst auch über das Mikrofon deiner Tastatur sprechen, ganze Sätze und ungefähre Aussprache sind kein Problem.',
          'Tippst du einen Treffer an, zeigt ein Pfeil am Bildrand, wohin du dich drehen musst. Unter Android vibriert das Handy, sobald das Ziel im Bild ist.')}
        ${faq('Was zeigt die Karte?',
          'Legst du das Handy flach hin, wird aus dem Kamerabild eine Reliefkarte in deiner Blickrichtung: Gelände, Ziele, Ortsnamen, die Linie zu deinem Ziel und deine Tour. Zwei Finger zoomen. Der Knopf unten rechts schaltet auch von Hand um. Straßen und Wege zeigt die Karte nicht.')}
        ${faq('Eine Tour ansehen (GPX)',
          'Auf der Startseite „GPX-Datei laden“ oder unterwegs oben der Knopf mit der Wegelinie. Aus Komoot: Tour öffnen, „⋯“ → „GPX-Datei herunterladen“. Liegt BergFuchs auf dem Android-Startbildschirm, geht auch „Teilen“ → BergFuchs in der Dateien-App. Von einem anderen Gerät kommt sie per QR-Code (siehe unten).',
          'Die Reliefkarte zeigt die Tour mit Start und Ziel, das schon gelaufene Stück blasser. Im Kamerabild liegt sie als Linie auf dem Gelände: durchgezogen, wo du sie sehen kannst, gestrichelt, wo ein Hang oder Grat davor liegt. Die Leiste oben sagt, wie viele Kilometer und Höhenmeter noch vor dir liegen; antippen öffnet das Höhenprofil mit „Du bist hier“. BergFuchs plant keine Wege, er zeigt deine Tour in der Landschaft. Die Touren bleiben auf dem Gerät. Vorgeführt in gut einer Minute: 🎬 Filme, „Tour laden und ansehen“.')}
        ${faq('Auf der Tour bleiben',
          'Ist eine Tour aktiv, zeigt ein Pfeil in der Leiste oben, wo es weitergeht: im Kamerabild von deiner Blickrichtung aus, in der Karte nach oben. Bist du mehr als 40 m neben der Tour, wird die Leiste gelb („60 m neben der Tour“) und der Pfeil zeigt zurück. Vor einem deutlichen Richtungswechsel steht dort „In 40 m links“, am Ende „Am Ziel“. Thorsten sagt das an und das Handy vibriert; beides lässt sich im Tourblatt unter „Auf Kurs bleiben“ ausschalten, die Stimme auch mit 🔊 im Fahrradmodus. Vorgeführt in anderthalb Minuten: 🎬 Filme, „Auf Kurs bleiben“.',
          'Ehrlich gesagt: Eine GPX-Datei enthält nur die Linie, keine Kreuzungen. Abbiegehinweise wie im Auto gehen darum nicht. BergFuchs meldet sich, wo die Linie deutlich abknickt; geht die Tour an einer Abzweigung geradeaus, sagt er nichts. Auf einer verschlungenen Strecke kommen die Hinweise oft, auf einem sanften Bogen gar nicht.',
          'Das alles geht nur, solange BergFuchs offen ist und der Bildschirm an bleibt: Bei gesperrtem Bildschirm bekommt eine Web-App kein GPS. In Kamera und Karte bleibt der Bildschirm von selbst an. Vibration kann Safari auf dem iPhone nicht. Auf dem Rad gehört das Handy in eine Halterung; in der Hand halten ist auch dort verboten.')}
        ${faq('Mit einer Navi-App hinfahren',
          'Zum Start einer Tour: auf der Tourkarte der Startseite oder im Tourblatt „Mit Navi-App zum Start“. Zu einem Gipfel, Ort oder eigenen Ziel: im Info-Blatt „Mit Navi-App“. Du wählst „Mit dem Rad“ oder „Zu Fuß“, dann öffnet ein Tipp Apple Karten (iPhone), die Auswahl deiner Karten-Apps wie Organic Maps oder OsmAnd (Android) oder Google Maps. „Koordinaten kopieren“ hilft bei jeder anderen App, die Koordinaten versteht.',
          'BergFuchs gibt dabei nur das Ziel weiter, nicht deinen Standort. Den Weg und deine Position bestimmt die Navi-App, nach ihren eigenen Regeln. Einen eigenen Routenplaner hat BergFuchs bewusst nicht: Dafür gibt es gute Navi-Apps, auch kostenlose, die offline funktionieren.')}
        ${faq('Eine Tour am Rechner ansehen',
          'Die GPX-Datei einfach auf die Startseite ziehen, oder auf der Startseite „GPX-Datei laden“ und dann auf der Tourkarte „Karte & Profil“. Auf der Karte kannst du zwischen „Mit Landschaft“ und „Nur Relief“ wechseln, sie verschieben und zoomen. Mit Landschaft siehst du beim Hineinzoomen auch kleine Wege. Fährst du mit der Maus übers Höhenprofil, wandert der Punkt auf der Karte mit.',
          'Ein Klick ins Profil, auf die Tour, einen Gipfel oder irgendeinen Punkt der Karte zeigt, was man von dort sieht – etwa vom Gipfel. Das Panorama rechnet BergFuchs aus dem Geländemodell, bis 150 km weit, mit Erdkrümmung; Bäume und Häuser kennt es nicht. Die Tour liegt darin rosa, gestrichelt, wo ein Hang sie verdeckt. Ziehen dreht den Blick, der Rundblick darunter wählt die Richtung. Fehlen der Datei Höhen, nimmt BergFuchs sie aus dem Geländemodell. „Aufs Handy · QR-Code“ (auf der Startseite „Aufs Handy (QR)“) bringt die Tour danach aufs Handy.')}
        ${faq('Wann verschwindet die Sonne hinter dem Berg?',
          'Unter ⚙ „☀️ Sonne & Mond“ einschalten. Dann zeigt das Kamerabild Sonne und Mond mit ihrer Bahn über den Tag und den vollen Stunden, auch den Mond in seiner Phase. Die Leiste unten sagt, wann die Sonne hinter welchem Grat verschwindet oder hervorkommt, etwa „Die Sonne verschwindet um 15:00 hinter dem Grat bei Höllentalspitzen (10,7 km)“, und wie lange sie heute über dem Grat steht, verglichen mit dem flachen Land.',
          'Die Leiste ist zuerst schmal: nur ☀️ und der Regler, damit das Bild frei bleibt. Ein Tipp auf ☀️ oder nach oben wischen zeigt die Sätze, nach unten wischen blendet sie wieder aus; BergFuchs merkt sich das. Ganz ausschalten: ☀ oben oder × in der offenen Leiste. Mit dem Regler schiebst du die Uhrzeit und siehst, wo Sonne und Mond dann stehen; „Jetzt“ führt zurück. In der Karte liegt die Sonnenbahn als Kreis um dich: am Rand tief, zur Mitte hoch, dazu die Zeiten von Auf- und Untergang. Gerechnet wird mit dem Geländemodell, Bäume und Häuser kennt es nicht. Gipfelnamen liegen immer obenauf. Vorgeführt in 50 Sekunden: 🎬 Filme, „Sonne und Mond“.')}
        ${faq('Welcher Stern ist das?',
          'Ab der Dämmerung zeigt das Kamerabild die hellen Sterne mit Namen, die Linien der Sternbilder und die Planeten, etwa „Venus“ oder „Jupiter“. Großer Wagen, Sommerdreieck und Wintersechseck sind eigens benannt. Unter ⚙ „✨ Sterne“ wählst du Aus, Ab Dämmerung oder Immer; bei Tag zeigt „Immer“ nur die hellen Sterne mit dunklem Rand.',
          'Wo steht um 22 Uhr der Große Wagen? Schalte „☀️ Sonne & Mond“ ein und schieb den Regler auf 22 Uhr: Die Sterne drehen mit, die Leiste nennt die Planeten in Sicht. Gipfelnamen gehen auch hier vor, Sternnamen weichen ihnen aus. „🔴 Rotes Nachtlicht“ färbt alles rot und dunkel, damit sich die Augen nicht ans helle Display gewöhnen. Am Schreibtisch wird der gemalte Himmel dabei dunkel. Vorgeführt in 55 Sekunden: 🎬 Filme, „Sterne in der Nacht“.')}
        ${faq('Nachts ausrichten',
          'Im Dunkeln sieht die Kamera keinen Grat, das Einrasten fällt aus. Dann hilft der Himmel: Tippe auf den Mond, einen Planeten oder einen hellen Stern, so wie BergFuchs ihn zeichnet. Danach tippe dorthin, wo du ihn im Kamerabild wirklich siehst. Ein Anker korrigiert Richtung und Neigung, ein zweiter auch die Schräglage.',
          'Das geht nur mit dem Regler auf „Jetzt“. Viele Handykameras zeigen nachts nur den Mond und die hellsten Planeten; mit bloßem Auge hinter dem Handy vorbei geht es auch.')}
        ${faq('Mit dem Fahrrad unterwegs',
          'Im Tourblatt „Fahrradmodus“ wählen. Dann bleibt die Karte, auch wenn das Handy am Lenker kippt, die Kamera ist aus und der Bildschirm bleibt an. Unten stehen groß der Rest der Tour, die Höhenmeter und deine Geschwindigkeit, dazu ein großer Pfeil zum Weiterweg und vor Kurven „In 40 m links“. 🔊 schaltet Thorstens Ansagen aus und ein. Das Handy gehört in eine Halterung.',
          '„Mit Landschaft“ zeigt Straßen, Radwege und kleinere Wege aus OpenStreetMap. Mit zwei Fingern kannst du näher heranzoomen. „Nur Relief“ blendet die zusätzlichen Kartendetails aus. BergFuchs merkt sich deine Auswahl. Die GPX-Linie bleibt in beiden Ansichten sichtbar, auch wenn keine Kartenkacheln verfügbar sind.',
          'Sobald GPS eine Fahrtrichtung erkennt, dreht sich die Karte mit der Fahrt. Im Stand folgt sie dem Kompass, sofern dein Gerät die Richtung freigibt. Ohne Kompass bleibt die Karte auf Nord, bis du fährst. „Beenden“ führt zurück.')}
        ${faq('Eine Fahrt aufzeichnen',
          'Starte auf der Startseite „Freie Fahrt“ oder lade eine Tour und wähle „Mit Führung fahren“. Tippe in der Kartenansicht auf „Fahrt aufzeichnen“. Die türkis gestrichelte Linie zeigt die aufgezeichnete Strecke. BergFuchs speichert die Fahrt laufend auf deinem Gerät.',
          '„GPS bereit · Losfahren“ zeigt, dass die Aufnahme auf Bewegung wartet. Beim Sperren des Displays oder beim App-Wechsel pausiert sie. Kehre auf die Karte zurück und tippe auf „Fortsetzen“. Die Tour behält an Pausen getrennte Abschnitte. Strecke und Höhenmeter zählen nur die aufgezeichneten Teile. Nach „Fahrt speichern“ kannst du den Tourflug ansehen oder die GPX-Datei mit den Aufnahmezeiten sichern.')}
        ${faq('Touren und Ziele aufs andere Handy bringen',
          'Im Tourblatt „Weitergeben · QR-Code“ antippen, für eigene Ziele in der Suche unten „Weitergeben“. Dann erscheint ein QR-Code, den das andere Handy scannt. Plane am Rechner und übertrage so aufs Handy: Tour auf der Startseite laden, „Aufs Handy (QR)“. Statt des Codes geht auch ein Link per Nachricht oder eine Datei. Vorgeführt in 50 Sekunden: 🎬 Filme, „Teilen per QR-Code“.',
          'Für den Code wird die Tour vereinfacht, auf wenige Meter genau. Sehr lange Touren passen nicht in einen Code; sie gehen als Link oder als GPX-Datei mit allen Punkten. Doppelte Ziele werden beim Empfang übersprungen.',
          'Auf dem iPhone hat BergFuchs vom Home-Bildschirm einen eigenen Speicher. Ein Code, den die normale Kamera liest, öffnet sich dagegen in Safari. Darum dort in BergFuchs scannen: auf der Startseite „QR-Code“, unterwegs Touren → „QR-Code scannen“, oder in der Suche „Empfangen“. Ein Link aus einer Nachricht lässt sich dort auch einfügen.')}
        ${faq('Ohne Netz unterwegs',
          'Mit Tour: im Tourblatt oder auf der Startseite „Tour offline speichern“ tippen. Dann liegen Höhen, Ziele und Ortsnamen entlang der ganzen Tour auf dem Gerät, mit der vollen Fernsicht von jedem Punkt; für eine Tagestour meist 10 bis 20 MB. Ohne Tour: unter ⚙ „Umgebung offline speichern“ für die Gegend, in der du gerade bist.',
          'BergFuchs bittet den Browser dabei, die Daten nicht von selbst zu löschen, wenn der Speicher knapp wird.',
          'Auf dem iPhone BergFuchs über „Teilen“ → „Zum Home-Bildschirm“ hinzufügen. Sonst löscht Safari gespeicherte Daten nach sieben Tagen ohne Besuch.')}
        ${faq('Wie spart BergFuchs Akku?',
          'Die Kamera läuft nur, wenn ihr Bild gebraucht wird. Liegt das Handy flach und zeigt die Karte, geht sie nach gut zwei Sekunden aus, im Fahrradmodus sofort. Wechselst du in eine andere App, ebenfalls. Hältst du das Handy zwei Minuten völlig still, bleibt das letzte Bild stehen und die Kamera pausiert; eine Bewegung oder ein Tipp weckt sie wieder. Das schont Akku und hält das Handy kühler.',
          'In Kamera und Karte bleibt der Bildschirm an, etwa am Fahrradlenker mit Ladekabel. Auf der Startseite geht er wie gewohnt aus. Im Energiesparmodus kann das Handy das Wachhalten verweigern, dann sagt BergFuchs Bescheid.')}
        ${faq('Ausprobieren ohne Berge',
          '„Weitere Beispiele ohne Standort“ auf der Startseite enthält das Panorama vom Wank zur Zugspitze, weitere Orte, den Partnachklamm-Tourflug und den Baldeneysee damals und heute. Rundgänge mit Erklärungen zeigen die Filme unter 🎬 Filme.')}
        ${faq('Der Tourflug in 3D (Vorschau)',
          'Mit geladener Tour öffnet „Eigene Tour in 3D fliegen“ auf der Startseite (in der Ansicht am Rechner „🏔 Tourflug in 3D“) die Landschaft um deine Tour. Die Tour liegt als pinke Linie auf dem Gelände, Start und Ziel sind markiert; was ein Hügel verdeckt, ist gestrichelt. Erst kommt die Übersicht, dann folgt die Kamera der Tour wie eine Drohne, von hinten und von oben, und steigt vor Bergen so weit, dass sie nicht hineinfliegt und die Tour sichtbar bleibt. Vorgeführt in gut einer Minute, mit Fotos, Video und Erinnerung: 🎬 Filme, „Tourflug und Erinnerungsfilm“.',
          'Ziehen dreht, zwei Finger (oder Mausrad) zoomen, auch während des Flugs. Im Querformat stehen die Bedienelemente rechts. Ein Tipp auf die Landschaft schaltet zur freien Ansicht mit dem Schieber für die Tourposition. Erneut tippen oder „Steuerung“ wählen, um die Knöpfe einzublenden. „Tour in 3D erleben“ startet den Baldeneysee-Flug mit Fotos. „Eigene GPX laden“ öffnet die Dateiauswahl und startet nach dem Import deinen eigenen Flug. Unter „Weitere Beispiele ohne Standort“ liegt der Partnachklamm-Flug bei Garmisch.',
          '„Vollbild“ oben rechts nutzt den Vollbildmodus des Browsers, sofern er verfügbar ist. Der Schieber bleibt dabei sichtbar. Über denselben Knopf beendest du das Vollbild.',
          'Die Landschaft rechnet dein Gerät selbst aus dem Höhenmodell (etwa 26 m Raster), um kurze Touren mit 30 m Gitter, um lange gröber, nach außen bis rund 45 km. Luftbilder gibt es darin nicht; die Farben folgen Höhe und Steilheit, und schmale Schluchten wie die Partnachklamm sind darin kaum zu sehen. Der 3D-Teil wird erst beim Öffnen geladen und danach gespeichert, ebenso die Höhen der Landschaft. Ohne Netz geht der Tourflug daher für Touren, deren Flug schon einmal mit Netz geöffnet war.',
          '„Mit Landschaft“ zeigt bundesweit Landbedeckung aus ESA WorldCover und Wege, Häuser, Gewässer und Brücken aus OpenStreetMap.',
          '„Detailliert“ zeigt für Touren in Nordrhein-Westfalen das fotorealistische 3D-Mesh von Geobasis NRW. Das Mesh bildet Gebäude und Vegetation aus Luftbildern ab. BergFuchs bereitet die 3D-Kacheln entlang der Tour vor und hält die für den jeweiligen Blick benötigten Kacheln im Grafikspeicher. Beide Filmformate verwenden die gewählte Landschaft. „Baldeneysee in 3D“ zeigt rund 9 km mit Abendlicht am Südufer, vom Schloss Baldeney über die Kampmannbrücke bis Haus Scheppen.',
          'Dazu läuft die Musik aus dem Film; ♫ oben schaltet sie aus und ein. Am Ziel blendet sie aus, und ein kurzer Abspann nennt Musik, Höhendaten, mit Landschaft deren Quellen und bei der Beispieltour den Weg. Ohne Netz bleibt der Flug still.',
          '„Messwerte“ zeigt Bilder pro Sekunde und Größe der Landschaft; das hilft beim Testen auf verschiedenen Handys.')}
        ${faq('Baldeneysee damals und heute',
          'Unter „Weitere Beispiele ohne Standort“ oder im Baldeneysee-Tourflug unter „Mehr“ öffnet „Damals und heute“ zwei Luftbilder desselben Ausschnitts: links 1952, rechts 2024, darüber rosa die Beispieltour. Die Trennlinie ziehst du am Griff oder mit dem Regler darunter, das Bild verschiebst du mit dem Finger, + und − zoomen.',
          'Beide Bilder stammen vom Dienst „Historische DOP“ von Geobasis NRW und liegen zugeschnitten auf dem BergFuchs-Server; beim Ansehen geht keine Anfrage an das Land. 1952 steht unter der Datenlizenz Deutschland – Namensnennung 2.0 (Hansa Luftbild AG, Landesarchiv NRW, Bestand RW 0230), 2024 unter Datenlizenz Deutschland – Zero. Der Quellenvermerk steht unter den Bildern. Weitere Orte kommen nur dazu, wenn ihre Lizenz im Dienst des Landes geprüft ist. Vorgeführt in 45 Sekunden: 🎬 Filme, „Damals und heute“.')}
        ${faq('Tourzeit und Wetter im Tourflug',
          '„Start“, „Mitte“ und „Ziel“ springen direkt an diese Stellen. Im Querformat stehen die drei Sprungmarken unter „Etappen“. Bei Touren mit GPX-Zeit und in der Baldeneysee-Demo zeigen sie Ortszeit, den berechneten Sonnenstand und verfügbares Archivwetter. Im Film erscheinen dieselben Etappen. Am Baldeneysee sind die Uhrzeiten eine Vorschau, die Wetterwerte stammen aus dem regionalen Modellarchiv.',
          'Bei aufgezeichneten GPX-Touren folgt das Licht der Aufnahmezeit an der jeweiligen Stelle. Über die Sonnenanzeige am Schieber kannst du das Licht umschalten oder für eine Route ohne Aufnahmezeit Datum und Uhrzeit für die Sonnenvorschau wählen.',
          'Bei aufgezeichneten Touren lädt BergFuchs Archivwetter automatisch, soweit Daten vorliegen. Unter „Wetter & Tourzeit“ kannst du das abstellen oder sonniges Licht für Flug und Film wählen. Gespeicherte Erinnerungen behalten die geladenen Wetterwerte auf dem Gerät.')}
        ${faq('Fotos im Tourflug',
          'Über 📷 oben im Tourflug kannst du bis zu fünf JPG- oder JPEG-Fotos importieren. BergFuchs liest die Aufnahmezeit und den GPS-Ort aus der Datei. Fehlt die Aufnahmezeit, kann BergFuchs sie aus einem Kameradateinamen wie „20260510_093508.jpg“ schätzen. Neben jedem Foto steht, wie sicher die Zuordnung ist. Was zu prüfen ist, ist gelb markiert.',
          'Zieh den Schieber an die gewünschte Stelle und tippe beim Foto auf „Hierher“. Am Ziel bleibt der Aufnahmeort eines GPS-Fotos erhalten. „Als Schlussfoto“ setzt ein GPS-Foto direkt hinter die Tour, und die Kamera fliegt von dort zum Aufnahmeort. Bei aufgezeichneten Touren zeigt das Blatt die Uhrzeit an der gewählten Stelle.',
          'Im Flug bremst die Kamera an jedem Foto, das Foto erscheint knapp drei Sekunden, dann geht es weiter. Zum Vergleichen gibt es zwei Übergänge: „Ins Bild fliegen“ (das Foto steht als Karte in der Landschaft, die Kamera fliegt hinein) und „Überblenden“ (die Landschaft wird weich, das Foto blendet ein). Sag gern, welcher dir besser gefällt.',
          'Manche Foto-Apps geben eine Kopie ohne Aufnahmezeit oder GPS-Ort weiter. Android kann den GPS-Ort bei der Auswahl ausblenden. Wenn Angaben fehlen, packe die Original-JPGs in eine ZIP-Datei und öffne sie über „Dateien / ZIP“. Bei mehr Fotos als freien Plätzen öffnet sich die Auswahl. „Vorschlag wählen“ verteilt Bilder über die Strecke und berücksichtigt ein späteres Schlussfoto. Mit „Erinnerung speichern“ bleiben die Bildkopien und ihre Stellen auf der Tour auf diesem Gerät.')}
        ${faq('Den Tourflug als Video speichern',
          '🎬 in der Leiste des Tourflugs macht daraus ein Video, im Hochformat (720 × 1280) fürs Handy oder im Querformat (1280 × 720) für Fernseher und Rechner. Für den Erinnerungsfilm kannst du 30 oder 60 Sekunden wählen. „Ganzer Tourflug“ zeigt die gesamte Strecke. Beim Blick wählst du „Von schräg oben“ oder „Wie eine Drohne“: Die Drohne fliegt tief hinter der Strecke, der Horizont liegt etwa in der Bildmitte. In engen Schluchten und hinter Kuppen ist der Weg dabei kurz verdeckt, seine Linie läuft gestrichelt weiter. Im 30-Sekunden-Film einer langen Bergtour muss die Drohne öfter über Grate steigen und schaut dann steiler nach unten. Die Schlusskarte mit Fuchs, Tourname und Kennzahlen steht im Hochformat oberhalb der Bildmitte, im Querformat links. Bei gewähltem „Detailliert“ verwendet das Video die vorbereiteten 3D-Kacheln.',
          'Wählbar sind außerdem Musik, der Tourname im Bild und „Start und Ziel verbergen“: Dann beginnt und endet die Linie erst 400 m davon entfernt, ohne Markierung, denn Start und Ziel sind oft die eigene Haustür. Bei eigenen Touren ist das vorgewählt. Bei sehr kurzen Touren geht es nicht, weil kaum etwas übrig bliebe; dann sagt BergFuchs, dass Start und Ziel zu sehen sind.',
          'Das Video entsteht nur auf deinem Gerät, Bild für Bild, und dauert etwa so lange wie das Video, auf schnellen Handys kürzer. Danach siehst du es dir an; erst dann gehen „Speichern“ und „Teilen“. Die Datei heißt immer bergfuchs-film.mp4 oder bergfuchs-tourflug.mp4 und enthält weder Ort noch Datum noch Gerät. BergFuchs lädt nichts hoch.',
          'Die Musik darf im Video bleiben, auch auf YouTube oder TikTok: Ihr Urheber erlaubt Videos ausdrücklich und nennt die Namensnennung, die am Ende im Bild steht. Melde das Video aber nicht bei YouTube Content ID oder ähnlichen Systemen an; das verbietet er.',
          'Hast du Fotos zur Tour gewählt, kommen sie mit „Mit deinen Fotos“ und dem gewählten Übergang ins Video. Bei GPX-Touren mit Uhrzeiten folgen sie der Aufnahmezeit. Fotos von nach der Aufzeichnung erscheinen im Abschnitt „Nach der Tour“. Liegt ihr GPS-Ort im geladenen Gelände, fliegt die Kamera dorthin. Der Erinnerungsfilm behält die gewählte Länge. Bei verborgenem Start und Ziel bleiben spätere Fotos mit unbekanntem Ort oder einem Ort in einer Privatzone ausgeblendet.',
          'Den Knopf gibt es nur, wenn der Browser Videos selbst kodieren kann (WebCodecs mit H.264). Geprüft ist es bisher nur mit Chromium am Rechner. Ein Testvideo der Beispieltour lief vorher auf einem Android-Handy und einem iPhone, mit Ton, und ließ sich vom Android-Handy an WhatsApp weiterleiten. Das Video aus dem Tourflug selbst ist auf Handys noch nicht ausprobiert.')}
        ${faq('Die Tour auf eine Tasse bringen',
          '„Tour als Tasse“ auf der Tourkarte der Startseite öffnet das Tassen-Studio. Die Tasse erscheint in 3D mit dem Druckbild der Tour: Linie über ausgedachten Höhenlinien, Höhenprofil, Länge, Höhenmeter und Datum, dazu der BergFuchs-Stempel oder ein eigenes Foto. Ziehen dreht sie, „Druckbogen“ zeigt das flache Bild mit dem Sicherheitsrand. Der Knopf oben rechts zeigt die Tasse im Vollbild; dort holen „＋“, zwei Finger oder das Mausrad das Druckbild näher heran.',
          'Zwei Formate: Panorama-Keramiktasse (19 × 8 cm, rundum, 2244 × 945 Pixel) und Emaille-Becher (9,6 × 8 cm, eine Seite, 1134 × 945 Pixel), beide mit 300 DPI. Titel, Untertitel, Notiz, Hintergrund und Linienfarbe sind wählbar. Das Datum unter dem Titel kommt aus der ersten Zeitangabe der Tourdatei; das Studio sagt das unter dem Feld, denn bei einer vorab geplanten Route kann es der Tag der Planung sein. Unter der Route liegen ausgedachte Höhenlinien oder, für Touren ' + IN_AREA + ', die echte Landschaft von oben wie im Tourflug: am Tag, zur goldenen Stunde oder im Mondlicht. Ihre Quellen stehen klein darunter. Den höchsten Punkt mit Koordinaten gibt es nur auf Wunsch; Start und Ziel stehen nicht als Koordinaten auf der Tasse.',
          '„Druckvorlage speichern“ legt eine PNG-Datei ab. Der zweite Knopf öffnet die passende Seite bei CEWE; dort wählst du die Tasse und lädst das Bild im Editor selbst hoch. BergFuchs verkauft nichts und bekommt nichts dafür. Die Maße folgen der bedruckbaren Fläche, die CEWE angibt: 19 × 8 cm für die Panorama-Tasse. Für den Emaille-Becher nennt CEWE keine Fläche; die Vorlage hat die Größe der einseitigen Fototasse (9,6 × 8 cm). Ob das Bild genau sitzt, zeigt der Editor des Shops.')}
      </section>

      <section aria-labelledby="about-privacy">
        <h3 id="about-privacy">🔒 Datenschutz – häufige Fragen</h3>
        <p>Local first: Kamerabild, Standort und Sensordaten werden auf deinem Gerät verarbeitet und verlassen es nicht.</p>
        ${faq('Was verlässt mein Gerät?',
          'Kamerabild, genaue GPS-Koordinaten und Sensordaten bleiben auf deinem Gerät. Höhen-, Gipfel- und Ortsdaten kommen vom BergFuchs-Server. „Mit Landschaft“ und die Landschaft auf der Tasse laden bei Bedarf OSM-Kacheln von VersaTiles. In der Tourübersicht und im Fahrradmodus richten sich die Kachelanfragen nach dem sichtbaren Kartenbereich. „Detailliert“ lädt in NRW Luftbilder und 3D-Daten von Geobasis NRW. Für automatisches Archivwetter erhält Open-Meteo die grobe Tourregion und die Tourtage. Du kannst den Abruf unter „Wetter & Tourzeit“ ausschalten. Die Tourdatei und Fotos bleiben auf deinem Gerät.',
          'Eine GPX-Datei, die du auswählst oder auf die Seite ziehst, liest BergFuchs im Browser. Hochgeladen wird sie nicht. Das Bild für die Tasse entsteht ebenfalls im Browser.',
          'Andere Dienste spricht BergFuchs von sich aus nicht an.')}
        ${faq('Was steht in einem QR-Code oder Link von BergFuchs?',
          'Nur die Tour (Name, Linie, Höhen) oder die Namen und Orte deiner eigenen Ziele, und zwar im Link selbst, hinter dem „#“. Diesen Teil schickt kein Browser an einen Server, auch nicht an BergFuchs. Weitergegeben wird er nur, wohin du ihn schickst oder wem du den Code zeigst.',
          'Der Scanner nutzt die Kamera nur, solange er offen ist. Das Bild wird auf dem Gerät nach dem Code durchsucht und weder gespeichert noch übertragen.')}
        ${faq('Was speichert BergFuchs auf meinem Gerät?',
          'Deine eigenen Ziele, deine geladenen Touren, die Korrektur der Ausrichtung, die gewählte Farbwelt (Sand, Mint oder Nacht) und dass der Fuchs dir den Farbwechsel schon gezeigt hat, ob Sonne und Mond eingeblendet sind, die Wahl für Sterne und rotes Nachtlicht, ob Ansagen und Vibration auf der Tour an sind und welche Figur zuletzt in der Startszene lief, im Speicher des Browsers. Dazu die App selbst und die geladenen Daten, damit es auch offline geht. Ein Konto gibt es nicht. Löschst du die Websitedaten im Browser, ist alles weg.')}
        ${faq('Gibt es Cookies, Werbung oder eine Zählung?',
          'Nein. Keine Cookies, keine Analyse, keine Werbung, keine Nutzungszählung.')}
        ${faq('Hört BergFuchs mit, wenn ich diktiere?',
          'Nein. Diktieren übernimmt die Tastatur deines Handys, nach den Regeln ihres Anbieters (etwa Apple, Google oder Samsung). BergFuchs bekommt nur den fertigen Text. Die Spracherkennung des Browsers nutzt BergFuchs bewusst nicht, weil sie die Aufnahme an Google oder Apple schickt.')}
        ${faq('Welche Knöpfe führen zu anderen Diensten?',
          'Über Links öffnest du Wikipedia, OpenStreetMap, den Deutschen Wetterdienst, Quellenangaben, GitHub und E-Mail. „Mit Navi-App“ öffnet auf deinen Tipp eine Karten-App mit dem Ziel, ohne deinen Standort. Im Tassen-Studio führt ein Link zu CEWE, ohne Tour und ohne Bild. Die regionalen Wetterwerte im Tourflug stammen von Open-Meteo. Für diese Dienste gelten die Regeln des jeweiligen Anbieters.',
          '„Weitergeben“ und „Messpunkt speichern“ erzeugen QR-Codes, Links und Dateien, die nur dorthin gehen, wohin du sie schickst. Ein Messpunkt enthält Standort, Sensorwerte und ein Kamerabild.')}
        <p class="about-more"><a href="/datenschutz.html" target="_blank">Vollständige Datenschutzerklärung</a></p>
      </section>

      <section id="about-imprint-section" aria-labelledby="about-imprint">
        <h3 id="about-imprint">Impressum</h3>
        <p>Angaben gemäß § 5 DDG und § 18 MStV:<br />Günter Struck · Lönsberg 8 · 45136 Essen<br />E-Mail: <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a></p>
      </section>

      <section aria-labelledby="about-sources">
        <h3 id="about-sources">Daten und Lizenzen</h3>
        <ul>
          <li>Gipfel, Ziele und Ortsnamen: Wikidata (CC0); Gipfel um Garmisch: ${link('https://www.openstreetmap.org/copyright', '© OpenStreetMap-Mitwirkende')} (ODbL)</li>
          <li>Höhen: ${link('https://mapterhorn.com/attribution', '© Mapterhorn')} und 45 Quellen, darunter die Vermessungsverwaltungen der Länder und Copernicus GLO-30</li>
          <li>Missweisung: World Magnetic Model 2025 (NOAA NCEI / BGS, gemeinfrei)</li>
          <li>Sterne: ${link('https://codeberg.org/astronexus/hyg', 'HYG-Datenbank v4.4')}, David Nash (CC BY-SA 4.0, Auszug); Sternbilder: ${link('https://github.com/ofrohn/d3-celestial', 'd3-celestial')}, © 2015 Olaf Frohn (BSD-3-Clause); Planeten: Bahnelemente von E. M. Standish, JPL</li>
          <li>Film: ${FILM_CREDITS_HTML}</li>
          <li>Ansagen auf der Tour: Stimme ${link('https://github.com/thorstenMueller/Thorsten-Voice', 'Thorsten-Voice')} (CC0), mit Piper künstlich erzeugt</li>
        </ul>
        <p class="about-more"><a href="/datenschutz.html" target="_blank">Datenschutzerklärung</a> · <a href="/lizenz.html" target="_blank">Lizenz und Rechtliches</a> · ${link(SOURCE_URL, 'Quellcode')}</p>
      </section>
    </div>
  </dialog>
`;

/** Opens and closes the info window; „Filme ansehen“ closes it and opens the film list. */
export function initAbout(openFilms: () => void): void {
  const dialog = document.querySelector<HTMLDialogElement>('#about');
  if (!dialog) return;
  const body = dialog.querySelector<HTMLElement>('.about-body');
  const close = (): void => {
    if (dialog.open) dialog.close();
  };
  // #info-open opens at the top, [data-about] buttons (Impressum in the footer) open at their section.
  const openAt = (sectionId?: string): void => {
    if (!dialog.open) dialog.showModal();
    if (!body) return;
    body.scrollTop = 0;
    const section = sectionId ? dialog.querySelector<HTMLElement>(`#${sectionId}`) : null;
    if (section) body.scrollTop = section.getBoundingClientRect().top - body.getBoundingClientRect().top - 12;
  };
  document.querySelector('#info-open')?.addEventListener('click', () => openAt());
  for (const button of document.querySelectorAll<HTMLElement>('[data-about]')) {
    button.addEventListener('click', () => openAt(button.dataset.about));
  }
  initThemeSwitch(dialog);
  dialog.querySelector('#about-close')?.addEventListener('click', close);
  // A tap on the dimmed backdrop closes, a tap inside does not.
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) close();
  });
  dialog.querySelector('#about-film')?.addEventListener('click', () => {
    close();
    openFilms();
  });
}
