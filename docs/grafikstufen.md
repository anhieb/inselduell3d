> Archiv: Anleitungen zu den Grafikstufen 1 bis 1.7 aus der früheren `START.md`, neueste zuerst.
> Der Text ist unverändert und beschreibt den damaligen Stand. Die aktuelle Anleitung steht in
> [START.md](../START.md).

# Inselduell3D 1.7 · Ausrüstung und Küstenflieger

Entpacke die ZIP in einen eigenen Ordner. Öffne dort ein Terminal neben `package.json` und starte mit Node.js 22.12+ oder 24.

    npm ci
    npm run dev

Öffne die angezeigte Adresse im Browser. Wähle **Gegen KI** und starte eine Runde. Mit F und dem Mausrad kannst du deine Figur aus der Nähe ansehen. Über B öffnest du die Waffenauswahl. Wähle 6 für den Luftschlag, verschiebe die Zielmarkierung mit den Pfeiltasten und bestätige mit der Leertaste.

## Was du vergleichen kannst

- Die Bazooka trägt goldgelbe Ringe. Die Zielsuchrakete erkennst du am türkisfarbenen Rohr. Das Funkgerät mit Antenne gehört zum Luftschlag, die blauen Ringe zum Teleporter.
- Der Küstenflieger hat gelbe Tragflächen, eine rote Motorhaube und einen dreiblättrigen Propeller. Die Kamera folgt wie bisher erst dem Flieger und dann den fallenden Bomben.
- Fässer tragen ein Warnzeichen, Minen einen gelben Ring. Versorgungskisten haben verstärkte Ecken. Die Trefferbereiche bleiben gleich.
- Alle acht Handmodelle sind auch bei ausgeschalteten Fliegerfiguren aktiv. Für einen direkten Vergleich mit der alten Ausrüstung öffne Version 1.6 separat.

Die Bilder in `docs/vorschau` zeigen Nahaufnahmen mit manuell gesetzter Testkamera. Die FPS-Anzeige stammt vom Software-Rendering des Testsystems.

## Technik

`src/gear.js` fasst starre Teile eines Modells zu einem gemeinsamen Mesh zusammen. Der Propeller bleibt separat beweglich. `test/gear.test.mjs` prüft die Geometriedaten und den Zeitpunkt des ersten Abwurfs aus beiden Richtungen. Die folgenden Abschnitte dokumentieren frühere Versionen.

---

# Inselduell3D 1.6 · Fliegerfiguren

In einen eigenen Ordner entpacken. Im Ordner mit package.json mit Node.js 22.12+ oder 24 die beiden Befehle nacheinander aufrufen:

    npm ci
    npm run dev

Öffne die Adresse aus dem Terminal. Im Startmenü die Wiese mit zwei Teams und jeweils zwei oder mehr Figuren wählen. Starte die Partie. Mit dem Mausrad zur Figur zoomen und mit F die Kamera auf sie ausrichten.

## Änderungen ansehen

- Unter **Einstellungen → Fliegerfiguren** wechselst du während derselben Partie zwischen dem alten Modell und der neuen Version. Für einen direkten Vergleich bei derselben Insel nutze /?seed=4242&pilots=1 oder /?seed=4242&pilots=0. Die Einstellung gilt für die Sitzung.
- Die Teamfarben erscheinen an Kappe, Kopfhörern und Halstuch. Pro Team gibt es vier kleine Kappenvarianten je nach Position in der Namensliste.
- Halte die Leertaste beim Zielen kurz gedrückt. Die Figur kneift die Augen zusammen. Nach dem Abschuss von Bazooka, Zielsuchrakete oder Schrotflinte nimmt sie den Kopf zurück.
- Beim Springen und bei einer nahen Granate öffnet sich der Mund. Beim Treffer schließen sich die Augen kurz. Überlebende des Siegerteams heben die Hände. Die HUD-Anzeige kann den Jubel teilweise verdecken.
- Bei aktivierter Systemeinstellung für reduzierte Bewegungen entfallen unter anderem Blinzeln im Stand und der zusätzliche Kopfrückstoß.

## Technische Einordnung

src/pilot.js baut die neuen Köpfe und Handschuhe aus einfachen geometrischen Formen. Starre Details werden zusammengefasst. src/worm-view.js setzt die Handpositionen aus dem vorhandenen Waffendrehpunkt und der Blickrichtung zusammen. src/main.js übergibt die Ereignisse. Die Figuren bleiben für die Seitenansicht optimiert. Bei freier Drehung sieht man auch die Rückseite. Die größeren Köpfe und Accessoires ändern den Trefferbereich nicht. Die Zielsuchrakete verwendet vorerst das vorhandene Rohrmodell und der Teleporter die Fernbedienung des Luftschlags. Eigene Ausrüstungsmodelle sind für Stufe 7 vorgesehen.

Die alten Bildvergleiche verwenden die ursprünglichen Modelle. test/pilot.test.mjs prüft Schussrichtung, Hände, Reaktionen und Ausrüstungswechsel. e2e/pilot.spec.js prüft den Umschalter in der laufenden Partie.

---

# Inselduell3D 1.5 · Küste und Beleuchtung

In einen neuen Ordner entpacken und den Ordner mit package.json in VS Code öffnen. Mit Node.js 22.12+ oder 24 im Terminal starten:

    npm ci
    npm run dev

Öffne die angezeigte Adresse und starte eine Partie. Unter **Einstellungen → Brandung und Flachwasser** schaltest du während der Partie zwischen dem Wasser aus 1.4 und den neuen Effekten um. Der Schalter gilt für alle drei Inseltypen. Für einen direkten Vergleich bei identischer Karte nutze /?seed=4242&coast=1 und /?seed=4242&coast=0.

## Grafikprofile

| Auswahl | Auflösung | Schatten und Bewuchs | Brandung | Spiegelung und Bloom |
| ------- | --------- | -------------------- | -------- | -------------------- |
| Sparsam | 75 %      | aus                  | aus      | aus                  |
| Mittel  | 100 %     | an                   | an       | aus                  |
| Hoch    | 100 %     | an                   | an       | an                   |

Beim Start gelten die bisherigen geräteabhängigen Einstellungen mit eingeschalteter Küstendarstellung. Das Menü zeigt dafür „Manuell“. Die Profile setzen mehrere Regler gemeinsam. Du kannst sie danach einzeln anpassen. „Manuell“ übernimmt die aktuellen Werte. Ein Neuladen setzt die Grafikoptionen zurück. Die Bodenstruktur der Wiese und das Panorama bleiben bei allen drei Profilen eingeschaltet.

## Was du im Spiel prüfen kannst

1. Starte die Wiese. Nutze die Übersicht und zoome an den Strand. Schalte die Brandung ein und aus. Die Schaumkante sollte dem Strand folgen.
2. Schieße ins Wasser. Vergleiche die auslaufenden Wellenringe und beobachte bei einer Explosion in Ufernähe den warmen Lichtschein auf dem Wasser.
3. Probiere 15 und 22 Uhr aus. Stelle im Debug-Menü den Wasserstand höher. Schaum und Flachwasser folgen der neuen Küste. Eine neue Partie setzt den Wasserstand zurück.
4. Vergleiche die Profile auf deinem Rechner mit derselben Kameraposition. Eine hohe Auflösung zusammen mit Spiegelungen und Bloom kann deutlich mehr Rechenleistung benötigen.

## Technik

Das Wasser liest die Höhen der spielbaren Insel aus einer gemeinsamen Textur. Der Shader glättet die Werte zwischen vier Rasterpunkten. Er berechnet farbiges Flachwasser, eine bewegte Schaumkante und Lichtmuster. Der Lichtschein verwendet das vorhandene Explosionslicht. Die Ringe verändern die optische Neigung der Oberfläche und verblassen in 2,4 Sekunden Spielzeit. Maximal vier Einschläge werden gleichzeitig dargestellt. Diese Effekte ändern weder den Wasserstand noch die Flug- oder Trefferberechnung. Die entfernten Hintergrundinseln besitzen kein eigenes Höhenfeld für die Brandung.

Der Test in test/coast.test.mjs prüft die Textur, die Anzahl und Dauer der Wellen sowie die Grafikprofile. e2e/coast.spec.js prüft die Oberfläche im Browser. Die beiden älteren Referenzbilder testen weiterhin den Originalmodus. Die folgenden Abschnitte dokumentieren frühere Projektstände.

---

# Inselduell3D 1.4 · Himmel und Inseln

Entpacke das Archiv in einen neuen Ordner. Öffne in VS Code den Ordner mit package.json. Nutze Node.js 22.12+ oder 24 und führe im Terminal nacheinander aus:

    npm ci
    npm run dev

Öffne die Adresse aus dem Terminal. Im Spiel lässt sich **Einstellungen → Himmel und Inseln** jederzeit umschalten. Diese Option gilt für alle drei Welten und wird beim Neuladen zurückgesetzt. Die ältere Anleitung weiter unten bezieht sich auf die vorherigen Entwicklungsstufen.

## Direkter Vergleich mit Version 1.3a

An die URL des lokalen Servers anhängen:

- Neu: /?seed=4242&panorama=1
- Vorher: /?seed=4242&panorama=0

Zum Vergleichen die Wiese mit zwei Teams und je zwei Figuren starten. Im Spiel mit Taste 1 die Seitenansicht wählen, mit 3 die Übersicht. Im Einstellungsmenü 15, 18 und 22 Uhr ausprobieren. Die Blickrichtung bestimmt, ob Mond, Leuchtturm oder Boot im Bild liegen. Der Schalter betrifft auch die zusätzliche Aufhellung bei Nacht.

## Technische Änderungen

- src/archipelago.js baut die Hintergrundinseln und den Leuchtturm als gemeinsame Geometrie auf. Licht, Segelboot und Möwen ergänzen die Szene. Die Bewegung folgt der Zeit, ohne die Spielphysik zu beeinflussen. Bei reduzierter Bewegung im Betriebssystem bleiben Boot und Vögel stehen.
- src/environment.js ergänzt die Himmelsfarben, Mond und Wolken im bisherigen Shader. Die Beleuchtung der Spielinsel wird bei schwachem Licht gestützt.
- src/main.js aktualisiert den Hintergrund vor der Wasserspiegelung. Die Kulisse bewegt sich beim Zoomen und Schwenken gedämpft mit. Alle drei Spielwelten teilen dieselbe Küstenlandschaft.
- test/archipelago.test.mjs prüft die räumliche Trennung und die Bewegungsoption. e2e/graphics.spec.js kontrolliert den Wasserstand und das Umschalten. Die zwei bestehenden Screenshot-Vergleiche laufen mit ausgeschalteten Grafikergänzungen, damit das Original als Vergleich erhalten bleibt.

Spielregeln, Kamerasteuerung, Audio und Waffen sind unverändert. Das Intro bleibt für die letzte Stufe vorgesehen.

---

# Stufe 1 · Technische Basis

In einem neuen Ordner entpacken. Im Ordner mit package.json mit Node 22.12+ oder 24 arbeiten.

    npm ci
    npm run dev

Für reproduzierbare Vergleiche die angezeigte Adresse mit /?seed=4242 öffnen. Wiese, zwei Teams, je zwei Figuren wählen. Mit Taste 1, 2 und 3 die Ansichten wechseln. Dieselbe Insel nach einem Einschlag neu starten. Für Wüste und Winter wiederholen. Auf demselben Rechner Auflösung, Schatten, Bloom und Spiegelungen gleich lassen. Die Bildrate vor dem Schuss, im Flug und beim Einschlag vergleichen.

    npx playwright install chromium
    npm run test:all

Die beiden vorhandenen Vergleichsbilder bleiben erhalten. Ein zusätzlicher Browsertest simuliert fehlendes WebGL 2. Die Fehlermeldung lässt sich per Tastatur bedienen. Zum Zurücksetzen den unveränderten Originalordner verwenden. Keine Abhängigkeiten aktualisiert.

## Stufe 2 · Gelände

Unter Einstellungen → Wiese · Bodendetails zwischen neuem und ursprünglichem Material umschalten. Direkter Vergleich mit /?seed=4242&meadow=0 und /?seed=4242&meadow=1. Der Schalter gilt für diese Sitzung. Wüste und Winter bleiben unverändert. Die alten Bildtests verwenden ausdrücklich das ursprüngliche Material. Der neue Test prüft den Wechsel und das Aktualisieren nach einer Explosion. Die Physik bleibt identisch. Für die optische Kontrolle auch die Nahansicht nutzen.

## Stufe 3a · Bewuchs der Wieseninsel

Unter Einstellungen → Wiese · Bewuchs schaltest du Gras, Blüten, Bäume und Steine gemeinsam aus. Für einen direkten Vergleich der drei Stände mit derselben Karte:

- /?seed=4242&meadow=0&plants=0 (ursprüngliche Darstellung)
- /?seed=4242&meadow=1&plants=0 (neue Oberfläche)
- /?seed=4242&meadow=1&plants=1 (mit Bewuchs, Standard)

Alle neuen Landschaftsobjekte sind Dekoration. Ihr Zufallsgenerator ist vom Spiel getrennt. Nach einem Einschlag wird der Bewuchs mit derselben Verteilung auf dem veränderten Gelände berechnet, verbrannte Bereiche werden ausgespart. Bäume stehen auf der Rückseite der Insel. Bei freier Drehung kann die Kamera hinter einen Baum gelangen. Dann Bewuchs ausschalten oder mit 1 in die Seitenansicht zurückkehren. Die Bäume sind statisch, die Grashalme reagieren auf Wind. Wüste, Winter, Kamera, Figuren und Intro sind noch nicht überarbeitet.

Für einen Test auf GitHub zuerst einen eigenen Branch verwenden. Die vorhandene CI prüft Pull Requests und veröffentlicht nur von main. Im Archiv sind weder node_modules noch das lokale Testbrowserprofil enthalten.
