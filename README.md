# Inselduell3D

Rundenbasiertes Artilleriespiel in 2.5D/3D mit **three.js** für das Fach *Interaktive Grafikanwendungen*.
Das Gameplay bleibt rundenbasiert und läuft auf einer Linie (X/Y), das Gelände hat aber echte Tiefe (Z),
Licht, Schatten, Wasser-Shader und eine bewegliche Kamera.


## Starten

```bash
npm install
npm run dev      # öffnet http://localhost:5173
npm test         # Logik-Tests (Regeln, Physik, KI, ...)
npm run build    # fertiger Ordner dist/
```

Für die Entwicklung Node.js 22 ab 22.12 oder Node.js 24 verwenden. Mit `npm ci` werden die Versionen aus der Lockdatei installiert.

### Browser-Tests (End-to-End)

Einmalig den Test-Browser installieren, danach laufen die Tests mit einem Befehl:

```bash
npx playwright install chromium   # nur einmal
npm run test:e2e                  # baut das Spiel, startet es und spielt alle Szenarien durch (ca. 20 Minuten)
npm run test:all                  # Logik-Tests + Build + Browser-Tests
```

Playwright startet das fertige Spiel selbst (kein `npm run dev` nötig) und bedient es per Tastatur und Maus.
Weil WebGL dabei per Software läuft (wie später auf dem CI-Server), dauert ein Durchlauf mehrere Minuten.
Schlägt ein Test fehl, liegen Screenshot und Ablaufprotokoll in `test-results/`.


## Steuerung

| Eingabe | Wirkung |
|---|---|
| `←` `→` (oder `A` `D`) | laufen (dreht auch die Blickrichtung) |
| `↑` `↓` (oder `W` `S`) | Zielwinkel ändern |
| Leertaste halten / loslassen | Kraft aufladen / feuern (bei voller Kraft automatisch) |
| `Tab` | nächste Waffe |
| `B` / Rechtsklick | Waffenmenü, Pfeiltasten + Enter, `1`–`9` oder Klick. Esc bricht ab |
| Ninja-Seil | `Leertaste` einhaken/loslassen (loslassen geht mit jeder gewählten Waffe), `←` `→` schwingen, `↑` `↓` Seil einziehen/ausfahren |
| Luftschlag | `←` `→` oder Mausklick = Ziel setzen, `Leertaste` = anfordern (einmal pro Team, Nachschub aus Kisten möglich) |
| `Enter` / `Backspace` | Sprung nach vorne / Salto rückwärts |
| `M` | Ton an/aus |
| `N` | neues Spiel auf neuer Insel |
| `Q` / `E` oder Maus an den Bildschirmrand | Kamera nach links / rechts schieben (Randscrollen abschaltbar unter Einstellungen → Barrierefreiheit) |
| `F` | Kamera zurück zum aktiven Wurm |
| Einstellungen → Kamera | Dynamisch (Vorausblick, adaptiver Zoom), Klassisch (feste Abstände), Ruhig (keine automatische Schusskamera und kein Wackeln); **Freie Sicht im Krater** blendet Gelände vor der aktiven Figur aus |
| Mausrad | zoomen, und zwar dorthin, wo der Mauszeiger steht |
| Maus ziehen | links: Kamera drehen · Mausrad oder rechte Taste gedrückt: verschieben |
| `1` `2` `3` | Seitenansicht und Schrägansicht am aktiven Wurm / Übersicht über die ganze Insel |
| Einstellungen (rechts oben) | Neues Spiel, Modus (gegen KI / zu zweit), KI-Stärke, Würmer pro Team, Rundenzeit, Tageszeit; unter „Debug“: Wasserstand, Kraterradius, Drahtgitter, Klick-Explosion |

Debug-Zugriff in der Browser-Konsole (F12): Bei `npm run dev` oder mit `?debug` in der Adresse gibt es `game`, z. B. `game.terrain.explode(0, 8, 0, 5)`.

Beim Start erscheint ein **Startmenü** (Modus, KI-Stärke, Würmer pro Team). Mit **Esc** öffnet sich im Spiel
die **Pause** mit allen Tasten, Neustart und Rückkehr zum Hauptmenü. Verliert das Fenster den Fokus, pausiert das Spiel automatisch.

Beim Zielen zeigt eine **gepunktete Flugbahn** die ersten Flugmeter (nur Schwerkraft, den Wind muss man selbst einschätzen).
Beim Aufladen wächst sie mit, danach zeigt sie die zuletzt benutzte Kraft. Der aktive Wurm hält seine **Waffe** sichtbar
in Zielrichtung.


## Projektstruktur

| Datei | Aufgabe |
|---|---|
| `src/terrain.js` | Zerstörbares Heightfield: Generierung, Höhenabfrage, Explosion, Raycast, Mesh-Update |
| `src/water.js` | Wasser-Shader (Wellen, Fresnel, Sonnenglanz, Nebel, Spiegelung) + Meeresboden |
| `src/coast.js` | Brandung, Flachwasser und Wellenringe: Höhentextur und Shader-Bausteine für das Wasser |
| `src/environment.js` | Himmel-Shader mit prozeduralen Wolken, Sonne/Mond, Schatten, Nebel, Tageszeit |
| `src/archipelago.js` | Kulisse am Horizont: Inseln, Leuchtturm, Segelboot, Möwen |
| `src/meadow.js` | Geländematerial: Struktur und Farben je Landschaft im Shader |
| `src/planting.js` / `src/biomes.js` | Bewuchs und Steine / landschaftstypische Dekoration (beides ohne Einfluss auf das Spiel) |
| `src/camera.js` | Kamera-Modi: frei, Perspektivwechsel, Verfolgung, Einschlags-Zoom, Wackeln |
| `src/camera-framing.js` | Bildausschnitt, Vorausblick, aspektabhängiger Abstand und Dämpfung |
| `src/crater-view.js` | Freie Sicht im Krater: blendet verdeckendes Gelände vor der aktiven Figur aus |
| `src/intro.js` | Kameraflug zum Spielstart mit Überblendungen und Titel |
| `src/effects.js` | Explosion: Feuer, Lichtblitz, Trümmer (InstancedMesh), Rauch |
| `src/impact.js` | Einschlagseffekte je Waffe (Farbe, Funken, Rauch), ohne Einfluss auf Reichweite und Schaden |
| `src/projectile.js` | Bazooka-Rakete mit eigener Ballistik (Schwerkraft + Wind), Treffer auf Würmer |
| `src/grenade.js` | Granate: Abprallen an der Geländenormale, Rollen, Zünder, kein Wind |
| `src/choir.js` | Chorbombe: Flugbahn, Haften, Zünder |
| `src/weapons.js` | Waffenwerte und je Waffe: echtes Geschoss erzeugen / Flug vorausberechnen |
| `src/sound.js` | Web Audio API mit synthetischen Effekten und lokalem Chorsample |
| `src/soundscape.js` | Menümusik, Wind- und Umgebungsgeräusche, im Code erzeugt |
| `src/worm.js` | Wurm-Logik: Laufen, Springen, Fallen, Hangneigung, Schaden, Rückstoß, Ertrinken, Startplätze |
| `src/worm-view.js` | Wurm-Darstellung: 3D-Modell und Animation (liest nur den Zustand aus worm.js) |
| `src/body.js` / `src/motion.js` | Wurmkörper als Instanzen / Posen der Animation aus Spielzustand und Spielzeit |
| `src/pilot.js` / `src/gear.js` | Kopf, Brille, Kappe und Handschuhe / Handwaffen, Flugzeug und Zubehör als 3D-Modelle |
| `src/physics.js` | Physikalische Konstanten (Schwerkraft, Teilschritt) an einer Stelle |
| `src/launcher.js` | Waffe des aktiven Wurms: Waffenwahl, Aufladen, Abfeuern, fliegendes Geschoss |
| `src/ai-controller.js` | Ablauf eines KI-Zugs über mehrere Frames: denken, zielen, aufladen |
| `src/input.js` | Tastatur und Maus (gehaltene Tasten und einzelne Tastendrücke) |
| `src/menu.js` | Startmenü und Pausenmenü (HTML-Overlay), per Tastatur bedienbar |
| `src/interface.css` | Aussehen von Menüs, Anzeige und Übungsmodus |
| `src/prefs.js` | Einstellungen des Startmenüs im Browser merken (geprüft beim Laden) |
| `src/graves.js` | Grabsteine (fallen mit, werden beim Neustart freigegeben) |
| `src/hud.js` | HTML-Overlay: Namensschilder, Schadenszahlen, Team-Leisten, Meldungen |
| `src/game.js` | Rundenlogik ohne Grafik: Phasen, Teamwechsel, Zeitlimit, Wind, Sieg |
| `src/practice.js` | Tutorial und Freies Training: Aufgaben, Versuche, Rücksetzen |
| `src/aim.js` | Fadenkreuz und Kraftbalken |
| `src/ai.js` | Computergegner: Schussplanung per Simulation, Bewertung, Streuung |
| `src/config.js` | Liest `settings.json`, prüft jeden Wert gegen das Schema und übernimmt die gültigen |
| `src/wind.js` | Sichtbarer Wind: treibende Teilchen in Windrichtung |
| `src/airstrike.js` | Luftschlag: Abwurfberechnung, Flugzeug und Bomben, Vorausberechnung für die KI, Zielmarkierung |
| `public/settings.json` | Spielwerte zum Anpassen von Hand |
| `src/crates.js` / `src/crate-view.js` | Kisten: Abwurf, Fallschirm, Aufsammeln, Zerstörung / Darstellung |
| `src/render-pipeline.js` | Renderer, Post-Processing (Bloom), Fenstergröße |
| `src/graphics-start.js` | Renderer anlegen, verständliche Meldung bei fehlendem WebGL 2 |
| `src/quality.js` | Grafikprofile Sparsam, Mittel, Hoch |
| `src/settings-panel.js` | Einstellungsleiste (lil-gui), meldet Änderungen über Aktionen |
| `src/controls.js` | Steuerung des aktiven Wurms: Tasten und Maus des Menschen bzw. KI |
| `src/dispose.js` | Grafikspeicher freigeben (gemeinsam für alle Objekte) |
| `src/shotgun.js` | Schrotflinte: Strahl-Treffer (`traceRay`) für Spiel und KI, Leuchtspur |
| `src/mines.js` / `src/mine-view.js` | Minen: Verteilen, Auslösen, Kettenreaktion / Darstellung |
| `src/weapon-menu.js` | Waffenmenü (HTML-Overlay) mit Munition und Erklärung |
| `src/rope.js` / `src/rope-view.js` | Ninja-Seil: Abschießen, Werte / Darstellung (die Pendelphysik steht in `worm.js`) |
| `src/stats.js` | Spielstatistik ohne Grafik: Schaden, Treffer, Ausgeschaltete, Lieblingswaffe je Team |
| `src/perf.js` | Leistungsmessung im Spiel: Zeit je Abschnitt (Logik, KI, Zeichnen), Spitzenwerte |
| `src/dom.js` | Hilfsfunktion für HTML-Elemente mit klarer Fehlermeldung |
| `src/globals.d.ts` | Ergänzungen für die Typprüfung |
| `src/homing.js` / `src/teleport.js` | Zielsuchende Rakete (Lenkung, Vorausberechnung) / Teleporter |
| `src/barrels.js` / `src/barrel-view.js` | Explosive Fässer: Auslösen, Kettenreaktion / Darstellung |
| `src/themes.js` | Geländeprofile, Farben und reproduzierbare Inselwahl |
| `src/touch.js` | Bildschirmknöpfe für Handy und Tablet |
| `src/slowmo.js` | Zeitlupe bei tödlichen Treffern |
| `src/teams.js` | Teams je Modus und Anzahl (2–4), Farben und Zeichen, Kontrastberechnung nach WCAG |
| `src/world.js` | Spielkern ohne Grafik: Teams, Würmer, Runden, Waffen, KI, Kisten, Minen, Fässer, Statistik; fester Zeitschritt; Ereignisse für die Darstellung |
| `src/main.js` | Verbindet Kern mit Bild, Klang und Eingabe: Ereignisse in Effekte übersetzen, Bildschleife, Einstellungen |
| `e2e/*.spec.js` | Browser-Tests mit Playwright (Menü, Schuss, Pause, KI-Zug, Granate, Spielende, Debug-Zugriff, CSP, settings.json, Bloom und Wind, Luftschlag, Kamera, Landschaften, Übungsmodus, Intro, Kratersicht, Bildvergleiche) |
| `playwright.config.js` | Einstellungen der Browser-Tests (startet das gebaute Spiel automatisch) |
| `.github/workflows/ci.yml` | CI/CD-Pipeline für GitHub Actions |
| `.github/dependabot.yml` | Wöchentliche Update-Vorschläge für Pakete und Actions |
| `scripts/sbom.mjs` | SBOM erzeugen (CycloneDX) und Lizenzen prüfen |
| `scripts/bench.mjs` | Leistung der Spiellogik ohne Browser messen (`npm run bench`) |
| `scripts/match.mjs` / `scripts/balance.mjs` | Partie KI gegen KI ohne Browser / Balancing-Simulation mit Bericht (`npm run balance`) |
| `test/*.test.mjs` | Automatische Tests der Spiellogik (204 Tests, Stand 1.21.8) |


## Qualität und Werkzeuge

| Befehl | Was es prüft oder macht |
|---|---|
| `npm run lint` | ESLint: Fehlerquellen und fragwürdige Stellen |
| `npm run format:check` | Prettier: einheitliches Format |
| `npm run typecheck` | TypeScript prüft die JSDoc-Typen (Modus `strict`) |
| `npm test` | 204 Logik-Tests ohne Browser, wenige Sekunden (Stand 1.21.8) |
| `npm run test:e2e` | 60 Browser-Tests mit Playwright inklusive Bildvergleich (Stand 1.21.8) |
| `npm run balance` | 200 Partien KI gegen KI, Auswertung je Waffe |
| `npm run bench` | Leistung von Gelände, Physik und KI messen |
| `npm run pin-images` | Docker-Images auf ihren Digest festlegen (vor dem ersten Hochladen einmal ausführen) |
| `npm run test:all` | alles nacheinander, wie in der Pipeline |

## Auf GitHub hochladen

0. **Einmal vorher:** `npm run pin-images` trägt die Prüfsummen der Docker-Images in `Dockerfile` und Pipeline ein.
   Die geänderten Dateien mit committen (`git add -A`, `git commit -m "Docker-Images per Digest"`).
1. **Git installieren** (einmalig): <https://git-scm.com/download/win>, alle Voreinstellungen übernehmen.
   Danach in einem neuen Terminal: `git --version`.
2. **Name und E-Mail für eigene Commits** (einmalig):
   ```
   git config --global user.name "Dein Name"
   git config --global user.email "deine@mail.de"
   ```
3. **Leeres Repository auf GitHub anlegen**: <https://github.com/new>, Name z. B. `inselduell3d`,
   Sichtbarkeit **Public** (GitHub Pages ist bei kostenlosen Konten nur für öffentliche Repositories frei),
   **kein** README, keine .gitignore, keine Lizenz hinzufügen (sonst gibt es beim ersten Push einen Konflikt).
4. **Hochladen** im Projektordner:
   ```
   cd C:\Users\AnHieb\Desktop\inselduell3d
   git remote add origin https://github.com/anhieb/inselduell3d.git
   git push -u origin main
   ```
   Beim ersten Push öffnet sich ein Browserfenster zur Anmeldung bei GitHub.
5. **GitHub Pages einschalten**: im Repository *Settings → Pages → Build and deployment → Source: „GitHub Actions“*.
6. **Pipeline beobachten**: Reiter *Actions*. Beim nächsten Push (oder *Run workflow*) laufen Audit, Lint, Format,
   Tests, Build, Browser-Tests und das Veröffentlichen. Das Spiel liegt dann unter
   `https://anhieb.github.io/inselduell3d/`.

Danach ist der Alltag: ändern → `git add -A` → `git commit -m "Was geändert wurde"` → `git push`.


## Dokumentation

| Datei | Inhalt |
|---|---|
| [START.md](START.md) | Schnellstart: spielen, lokal starten, prüfen |
| [docs/projekttagebuch.md](docs/projekttagebuch.md) | Alle Entwicklungsschritte und Phasen mit Entscheidungen, Messwerten und gefundenen Fehlern |
| [docs/grafik-und-entscheidungen.md](docs/grafik-und-entscheidungen.md) | Grafikkonzepte für die Präsentation, Entscheidungen und bewusste Grenzen |
| [docs/grafikstufen.md](docs/grafikstufen.md) | Archiv: frühere Anleitungen zu den Grafikstufen bis 1.7 |
| Begleit-PDF zur Softwareentwicklung | ausführliche Erklärung des ganzen Projekts (separat geliefert) |

## 1.10 – Gefechtsdauer und KI

Im Startmenü gelten beide Einstellungen für alle Teams. Für kurze Partien bieten sich 100 Lebenspunkte und Flut ab Zug 12 an. Standard sind 150 und Zug 20. Für längere Duelle stehen 200 und Zug 30 zur Wahl. Beide Werte sind unabhängig einstellbar. Ein Zug zählt jeweils für ein Team. Ab dem gewählten Zug steigt das Wasser nach jedem Zug. Wer ins Wasser fällt, scheidet weiterhin sofort aus.

Die KI bewertet die erwartete Wirkung jeder Waffe. In den ersten beiden eigenen Zügen spart sie den Luftschlag bevorzugt auf. Ein klar besserer Treffer darf eine Waffenwiederholung rechtfertigen. Die letzte Angriffswaffe wird pro Team gespeichert und bei einer neuen Partie zurückgesetzt. Luftschläge verursachen für alle Teams bis zu 15 direkte Schadenspunkte pro Bombe.

Zum Vergleich der Waffenwahl dient `npm run balance -- --games 24 --seed 1`. Die Simulation misst Züge, keine Spielminuten.

## 1.10.1 – Chorbombe und Waffenwahl

Mit B oder Rechtsklick öffnet sich die Auswahl. Die Pfeiltasten überspringen gesperrte Waffen. Enter bestätigt, Esc schließt ohne Wechsel. Die Rundenzeit läuft weiter. Unten rechts stehen die aktuelle Waffe und die verbleibende Munition.

Mit B und 9 wählst du die Chorbombe. Halte die Leertaste für die Wurfstärke und lass sie zum Werfen los. Der Wurf ist windunabhängig. An Land haftet die Bombe und der Chor setzt ein. Nach drei Spielsekunden explodiert sie. Im Wasser versinkt sie. Jedes Team hat eine pro Partie. Die KI kann sie ab ihrem vierten Zug wählen. Das Chorsample liegt in `public/halleluja.wav`.

## 1.11 – Charakteranimationen

Die Schrittwelle richtet sich nach dem zurückgelegten Weg. Die Figuren strecken sich beim Absprung und federn beim Aufsetzen abhängig von der Fallgeschwindigkeit ab. Beim Aufladen von Granate und Chorbombe holen sie aus. Nach dem Wurf schwingt die Hand nach vorn. Bazooka, Zielsuchrakete und Schrotflinte haben unterschiedlich starken Rückstoß.

In der Nähe einer Explosion ducken sich die Figuren. Bei null Lebenspunkten lassen sie vor dem Ausscheiden den Kopf hängen. Überlebende des Siegerteams jubeln. Die Systemeinstellung für reduzierte Bewegung unterdrückt unter anderem Jubelsprünge und Rückstoß.

`src/motion.js` berechnet die Posen pro Figur aus dem Spielzustand und der verstrichenen Spielzeit. Die Animationen verändern weder Trefferbereiche noch Flugbahnen.

## Oberfläche ab Version 1.12

Im Hauptmenü wechselt **Tab** zwischen den Knöpfen. **← / →** ändern die Auswahl innerhalb
einer Zeile, die **Leertaste** wählt den fokussierten Wert und **Enter** startet die Partie.
Auf kleinen Bildschirmen lassen sich die Einstellungen unabhängig vom Startknopf scrollen.
Die Zahlen neben den Teams zeigen die verbleibenden Lebenspunkte aller lebenden Würmer des Teams.
Der Windpfeil zeigt die Windrichtung. **Esc** öffnet die Pause mit der vollständigen Steuerung.

## Sound und Atmosphäre ab Version 1.13

Ein Klick auf eine Menüoption oder eine Taste aktiviert Web Audio. Die eigene
Melodie läuft im Hauptmenü und klingt beim Spielstart aus. Wer sofort startet,
hört direkt die Spielkulisse. **M** schaltet den gesamten Ton ein und aus.
Unter **Einstellungen → Ton** lassen sich Menümusik, Umgebung und Spieleffekte
getrennt regeln. Diese drei Werte speichert das Spiel lokal im Browser.

Die Brandung schwillt in Wellen an. Windstärke und Inselthema verändern den
Klang, auf der Wiese rufen gelegentlich Möwen. Beim Luftschlag folgen
Stereoposition und Tonhöhe dem Flugzeug. Die Pause dämpft die Umgebung,
ein ausgeblendeter Tab setzt den Audiokontext aus.
Die neuen Klänge entstehen in Web Audio. Die Chorbombe verwendet weiterhin
die lokale Datei `halleluja.wav`.

## 1.14 – Landschaften und Kartenvielfalt

Unter **Insel** stehen Wiese, Wüste, Winter, Tropen, Vulkan und Felsen zur Wahl.
Die Wiese bleibt unverändert. Die übrigen Karten kombinieren eigene Höhenprofile
und Buchten mit Dünen und Kakteen, verschneiten Tannen, Palmen, Basaltsäulen
oder Felsplateaus. Wasserfarbe, Brandung und Windklang passen zur Umgebung.

**Zufall** wählt die Landschaft aus dem Startwert der Insel. Ein Neustart behält
die Karte, mit **N** wird neu ausgewürfelt. Ein fester URL-Startwert wie
`?seed=4242` hält auch die Zufallsauswahl konstant.

Die Dekoration in `src/biomes.js` nutzt Instanzen und einen eigenen Zufallsstrom.
Sie bietet keine Deckung und wird nach Einschlägen an das Gelände angepasst.
Über **Inseldekoration** lässt sie sich abschalten.

## 1.15 – Performance und Teststabilität

Die 14 Kugeln eines Wurmkörpers werden in `src/body.js` gemeinsam als Instanzen
gezeichnet. Beim Entfernen einer Figur werden auch die Instanzpuffer freigegeben.
Die Zielhilfe behält die letzte Flugbahn, solange sich die Schussbedingungen
nicht ändern. Die Rundenanzeige schreibt nur geänderte Texte ins Dokument.

Das Gelände überträgt nach Einschlägen geänderte Pufferbereiche gesammelt.
Die beim Erzeugen bestimmte Hüllkugel umfasst auch den Meeresboden. Solange
Krater und abrutschende Hänge die Oberfläche nur absenken, bleibt sie gültig.

### Messungen

Lokaler Vergleich mit Node 24.24.0 und Three.js r187. Die ersten beiden Werte
sind Mediane aus `npm run bench`. Laufzeiten hängen von Hardware und Last ab.

| Messung | 1.14 | 1.15 |
|---|---:|---:|
| Bazooka-Krater, 200 Durchläufe | 1,06 ms | 0,55 ms |
| Dynamit-Krater, 100 Durchläufe | 1,64 ms | 0,92 ms |
| Zeichenaufrufe der Übersicht | 368 | 160 |
| Gezeichnete Dreiecke | 435.119 | 435.119 |

Die Übersicht wurde mit 16 Würmern, Seed 4242 und fester Kamera in Chromium
mit SwiftShader gemessen. Gezählt wurde ein direkter Renderdurchgang ohne
Schatten, Spiegelung oder Bloom. Daraus lässt sich keine feste FPS-Steigerung
ableiten. Der Test `e2e/render-cost.spec.js` prüft das Zeichenbudget und
die Anzahl der Geometrien und Texturen bei wiederholten Neustarts.

Die Bildtests lesen die Pixel im selben Frame aus dem Canvas. Referenzbilder
und Toleranzen bleiben gleich. Der Windtest berücksichtigt den Übergang von
einem Rand des Partikelfeldes zum anderen.

## 1.16 – Grafik und Kameraführung

Beim Auswählen von Luftschlag oder Teleporter bleibt der Bildausschnitt
erhalten. Erst beim Verschieben der Markierung mit den Pfeiltasten oder
per Klick folgt die Kamera dem Ziel. Liegt die Markierung außerhalb des
Bildes, hilft auch die Übersicht mit `3`. Der Kameraabstand bleibt beim
Schwenken gleich. Flugzeug, Projektile und Einschläge behalten ihre eigenen
Kamerafahrten. Die Drehung des Hauptmenüs endet beim Spielstart.

Die Option „Bodendetails“ steuert die Oberflächen aller sechs Landschaften.
Dünen zeigen Windrillen, Felsen Gesteinsschichten und Schnee kühle Farbtöne.
An der Küste treffen nasser Sand und bewegte Schaumkanten aufeinander.
Die Einstellung „Himmel und Inseln“ ergänzt bei Tageslicht wärmere
Sonnenflächen und kühlere Schatten. Namensschilder haben einen dunklen
Hintergrund mit einem Streifen in Teamfarbe.

Die Messung aus 1.15 ergab erneut 160 Zeichenaufrufe und 435.119 Dreiecke.
Der zusätzliche Rechenaufwand der Shader ist in diesen Zahlen nicht enthalten.

## 1.17 – Spielerlebnis und Bedienkomfort

Im Hauptmenü stehen unter „Spiel starten“ zwei Übungsmodi bereit.
Beide verwenden die ausgewählte Landschaft und verändern die gespeicherten
Partieeinstellungen nicht.

- **Tutorial** führt durch drei Aufgaben. Mit ↑ oder ↓ den Winkel ändern,
  mit B und 2 die Granate wählen und mit der Leertaste aufladen und werfen.
  Nach dem Wurf geht es direkt ins freie Training.
- **Freies Training** bietet alle neun Waffen, unbegrenzte Munition und
  unbegrenzte Zielzeit. Ein Ziel mit 150 LP steht auf einer windstillen Insel
  ohne Minen, Fässer oder Kisten. Nach jedem Zug zeigt das Spiel den
  verursachten Gegnerschaden und stellt Gelände und Figuren wieder her.
  Die Waffe bleibt ausgewählt. R setzt den Versuch zurück, N erzeugt eine
  neue Insel und Esc öffnet die Pause mit dem Weg zurück ins Hauptmenü.
- **Zugzeit** lässt sich vor der Partie auf 30, 45, 60 oder 90 Sekunden
  einstellen. Der Standard bleibt bei 45 Sekunden. Ein abweichender
  Startwert aus settings.json erscheint als zusätzliche Auswahl.
- **Endstand** zeigt bei einer Einzelpartie Sieg oder Niederlage sowie
  je Team den Eigenschaden und den durchschnittlichen Gegnerschaden pro
  Schuss. Der Wert umfasst auch Folgeschäden, die das Spiel dem Team
  zurechnet. Über Revanche, Neue Insel oder Hauptmenü geht es weiter.
- **Balance** erhöht den maximalen Granatenschaden von 45 auf 47.
  Hat die KI mehr Luftschläge als zu Beginn, setzt sie den Vorrat
  eher ein. Die Zurückhaltung in den ersten zwei Zügen bleibt erhalten.

## 1.18 – Landschaftsgrafik und Geländetexturen

Die Felsfarbe geht jetzt auch an steilen Hängen kontinuierlich ineinander
über. Unregelmäßige Risse mit hellen Kanten ersetzen die waagerechten
Bänder. Aus der Entfernung verblassen feine Details, damit sie beim
Zoomen weniger flimmern. Auf der Wiese gehen Gras, Erde und Sand weicher
ineinander über.

Die Struktur entsteht im vorhandenen Material aus der Position auf der
Insel. Dadurch bekommen auch frisch gesprengte Hänge die passende Textur.
Höhenfeld, Kollisionen und Spielregeln bleiben unverändert.

Der Bildtest „Felshang und Strand im Nahbild“ prüft das aktive
Geländematerial bei festem Kamerawinkel und Seed 4242. Die bisherigen
Referenzbilder für Tag und Nacht bleiben unverändert.

## 1.19 – Intro und Spielpräsentation

Beim ersten Öffnen im Tab fliegt die Kamera in rund 20 Sekunden vom Meer
über die Küste zu einer Spielfigur und zum Titel. Die Partie bleibt pausiert.
Die Explosion ist ein reiner Grafikeffekt. Sie verändert weder das Gelände
noch die Lebenspunkte. Das Intro nutzt die vorhandene Three.js-Szene.

- **Ton an** oder **M** aktiviert Meeresrauschen und die eigene, mit Web Audio
  erzeugte Musik. Beim automatischen Start bleibt der Ton bis zur Freigabe aus.
- **Überspringen** oder **Esc** führt direkt zum Menü. **Intro** neben
  „Freies Training“ spielt den Kameraflug erneut ab.
- Die Systemeinstellung für reduzierte Bewegung und der Kamerastil „Ruhig“
  deaktivieren den automatischen Kameraflug. Ohne Sitzungsspeicher kann
  das Intro nach dem Neuladen erneut starten.
- Für Vorführungen erzwingt `?intro=1` das Intro. Mit `?intro=0` oder
  `?debug` öffnet sich direkt das Menü.

## 1.20 – Qualitätssicherung

- Das Hauptmenü funktioniert auch dann, wenn der Browser schon den Zugriff
  auf den Speicher verweigert. Ohne Audiogerät kann die Partie stumm starten.
- Bei einem neuen Profil übernimmt das Spiel die Systemvorgabe für reduzierte
  Bewegung bei jedem Laden. Wer etwa nur die Schrift vergrößert, legt damit
  den Kamerastil nicht fest. Bereits gespeicherte Einstellungen bleiben gültig.
- `node --test test/balance.test.mjs` simuliert mit dem Spielkern eine Partie
  je Landschaft (Startwert 4242, drei KI-Stärken, zwei Würmer je Team).
  Die Tests prüfen das Spielende innerhalb von 60 Zügen, die Trefferquote
  und die Schadenswerte. Ein eigener Test bricht eine Waffenanpassung ab
  und prüft, ob der nächste Versuch wieder mit dem ursprünglichen Schaden startet.
- `npm run test:all` prüft Code, Formatierung, Typen, Spiellogik, Build und
  Browserabläufe. Für den Browserteil einmalig Chromium installieren (siehe oben).
  `npm run audit` prüft separat die Abhängigkeiten.

## 1.21.1 – Sicht im Krater

Wenn ein Kraterrand den aktiven Wurm beim Zielen oder beim Rückzug verdeckt,
öffnet sich vor ihm ein kleines Sichtfenster. Das gilt auch für KI-Züge.
Das Gelände bleibt fest. Ein Schuss kann weiterhin den sichtdurchlässigen
Rand treffen. In der Übersicht (Taste 3) bleibt das Gelände geschlossen.

## 1.21.2 – Sanfte Kratersicht

Das Sichtfenster blendet beim Wechsel zwischen verdeckter und freier Sicht
in rund 0,2 Sekunden ein oder aus. Wechselt die Sicht währenddessen erneut,
läuft der Übergang vom aktuellen Stand aus zurück. Bei reduzierter Bewegung
im Betriebssystem oder im Kamerastil „Ruhig“ wechselt die Sicht sofort.

## 1.21.3 – Kein Flackern in der Übersicht

Beim Blick von oben aufs Wasser konnte bei aktivem Leuchteffekt (Bloom) kurz das
ganze 3D-Bild verschwinden. Der Wasser-Shader begrenzt den Blickwinkelwert jetzt
auf den gültigen Bereich. Das Aussehen des Wassers bleibt gleich.

## 1.21.4 – Kein Blick durch den Boden

Steht die Figur im Krater an einem Hang, folgt die Unterkante des Sichtfensters jetzt
dem Boden. Vorher war sie gerade, und neben der Figur konnte man durch die Erde
hindurch Meer oder Himmel sehen, teils als helle Fläche.

## Quellen und Lizenzen

| Datei | Herkunft |
|---|---|
| `public/halleluja.wav` (Chorbombe) | [„choir HALLELUJAH.wav“](https://freesound.org/people/klankbeeld/sounds/189961/), Chor Capella Ducis, Aufnahme klankbeeld / Freesound.org, Lizenz [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Bearbeitet: von 10,3 auf 6,5 Sekunden gekürzt und in 22,05 kHz, 16 Bit, Mono umgewandelt. |

Im Spiel steht die Angabe im Pausenmenü (**Esc**) unter „Quellen“ (seit Version 1.21.5).
Die Laufzeit-Pakete `three` und `lil-gui` (beide MIT) listet die SBOM `sbom.cdx.json` im fertigen Build.

## 1.21.6 – Bewuchs im Sichtfenster

Gras, Steine und Dekoration vor der Figur weichen jetzt demselben Sichtfenster wie
das Gelände, auf allen sechs Landschaften. Daneben bleiben sie stehen. Das Fenster
öffnet sich weiterhin nur, wenn Gelände die aktive Figur verdeckt.

## 1.21.7 – Schalter für die freie Sicht

Unter **Einstellungen → Kamera** lässt sich **Freie Sicht im Krater** abschalten.
Standard ist an. Der Browser merkt sich eine geänderte Einstellung.

## 1.21.8 – Seil immer loslassen

Hängt die Figur am Ninja-Seil, löst die Leertaste das Seil jetzt auch dann, wenn
inzwischen eine andere Waffe gewählt ist. Dabei fällt kein Schuss.
