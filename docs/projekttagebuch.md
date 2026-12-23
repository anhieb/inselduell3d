# Projekttagebuch

Alle Entwicklungsschritte in der Reihenfolge, in der sie entstanden sind: was gebaut wurde, warum,
was dabei schiefging und welche Zahlen die Entscheidungen stützen. Der Einstieg steht in der [README](../README.md).

## Würmer (Schritt 2)

Alle Werte stehen gesammelt in `WORM` am Anfang von `src/worm.js`.

| Regel          | Wert                                                                                      |
| -------------- | ----------------------------------------------------------------------------------------- |
| Laufen         | 3,2 Einheiten/s, Steigungen bis ca. 54° begehbar, steiler blockiert                       |
| Rutschen       | Hänge steiler als ca. 65°: Wurm rutscht bergab                                            |
| Fallschaden    | ab 4,5 Einheiten Fallhöhe, 3 LP pro weiterer Einheit                                      |
| Bazooka        | Radius 4,5, max. 50 Schaden, nimmt bis 1,6 × Radius linear ab, mit Rückstoß               |
| Direkttreffer  | Rakete explodiert am Wurm (Schütze ist die ersten 0,3 s immun)                            |
| Ertrinken      | Wurm unter Wasserlinie ist sofort raus                                                    |
| 0 Lebenspunkte | Wurm explodiert kurz darauf (Radius 2,5, max. 20 Schaden) und hinterlässt einen Grabstein |

Das Gelände hat jetzt eine „Bühne“: Vor der Spiellinie (zur Kamera hin) ist es flach,
dahinter steigt es an. So verdecken keine Hügel im Vordergrund die Würmer.

## Runden (Schritt 3)

| Phase    | Was passiert                                                                    |
| -------- | ------------------------------------------------------------------------------- |
| Zielen   | aktiver Wurm läuft, springt, zielt, lädt auf. Zeitlimit 45 s (einstellbar)      |
| Schuss   | Rakete fliegt, Wind wirkt auf sie. Kamera folgt                                 |
| Rückzug  | 3 s nur noch laufen/springen                                                    |
| Abwarten | bis kein Wurm mehr fliegt, keine Explosion mehr läuft und die Kamera fertig ist |
| Ende     | höchstens ein Team hat noch Würmer: Sieg oder Unentschieden                     |

- Die Teams wechseln sich ab, innerhalb eines Teams kommen die lebenden Würmer reihum dran.
- Jede Runde gibt es neuen Wind (bis ±5). Anzeige oben in der Mitte.
- Wird der aktive Wurm vor dem Schuss verletzt (z. B. Fallschaden), endet seine Runde.
- Kraft: 8 bis 40 Einheiten/s Abschussgeschwindigkeit, volle Kraft nach 1,4 s.
- Modus „Zu zweit“: beide Teams werden abwechselnd an einer Tastatur gespielt.

## KI (Schritt 4)

So plant der Computer einen Schuss:

1. **Grobsuche:** für jede Waffe beide Blickrichtungen × 48 Winkel × 17 Kraftstufen = 1632 simulierte Flüge,
   mit derselben Physik wie im Spiel, inklusive Wind, Abprallern und Treffern auf Würmer.
2. **Bewertung:** erwarteter Schaden an Gegnern minus 1,5 × Schaden am eigenen Team, Bonus für einen Abschuss.
   Wasser zählt als schlechtester Schuss. Ohne Schaden gewinnt der Einschlag, der dem Gegner am nächsten ist.
3. **Feinsuche:** zweimal je 49 Varianten rund um den besten Kandidaten jeder Waffe.
   **Waffenwahl:** Gewinner ist die Waffe mit der besseren _robusten_ Bewertung, also dem Durchschnitt
   über kleine Abweichungen von Winkel und Kraft. So setzt die KI nicht auf einen Granaten-Abpraller,
   der nur mit exakt einem Winkel funktioniert.
4. **Ausführung:** Der Plan bekommt eine zufällige Streuung je nach Stärke. Dann dreht sich der Wurm,
   stellt den Winkel sichtbar ein, lädt auf und feuert, genau wie ein Mensch.

| Stärke | Streuung Winkel / Kraft | Treffer (gemessen, 25 Inseln) | Schaden pro Schuss |
| ------ | ----------------------- | ----------------------------- | ------------------ |
| leicht | 0,16 rad / 0,12         | ca. 45 %                      | ca. 13             |
| mittel | 0,06 rad / 0,05         | ca. 75 %                      | ca. 24             |
| schwer | 0,012 rad / 0,01        | ca. 99 %                      | ca. 42             |

Auf den 25 Testinseln nahm die KI in 72 % der Fälle die Bazooka und in 28 % die Granate.
Eine Planung dauert im Schnitt etwa 50 ms und wird auf mehrere Frames verteilt. Die KI läuft nicht.

## Granate, Sound, Sudden Death (Schritt 5)

|                       | Bazooka              | Granate                                                            |
| --------------------- | -------------------- | ------------------------------------------------------------------ |
| Radius / max. Schaden | 4,5 / 50             | 4 / 45                                                             |
| Geschwindigkeit       | 8 – 40               | 6 – 30                                                             |
| Wind                  | ja                   | nein                                                               |
| Explodiert            | beim Aufprall        | nach 3 s (Countdown über der Granate)                              |
| Besonderheit          | trifft Würmer direkt | prallt ab, rollt Hänge hinunter, versinkt im Wasser ohne Explosion |

Jedes Team behält seine zuletzt gewählte Waffe für die nächste Runde.

**Sound:** Explosion, Abschuss, Wurf, Abpraller, Wasser, Aufladen (Ton steigt mit der Kraft), Treffer,
Sprung, Rundenstart, Ticken in den letzten 5 Sekunden, Sudden-Death-Alarm, Siegfanfare.
Browser spielen Ton erst nach der ersten Taste oder dem ersten Klick ab.

**Sudden Death:** Ab Runde 12 (einstellbar) steigt nach jeder Runde das Wasser um 1,2 Einheiten.
Die nächste Runde beginnt erst, wenn das Wasser oben ist. So endet jede Partie irgendwann.

## Geplante Schritte

1. ✅ Terrain, Wasser, Kamera, Explosion, Test-Schuss
2. ✅ Wurm: Modell, Laufen und Springen auf dem Heightfield (Hangneigung), Fallschaden, Ertrinken
3. ✅ Rundenlogik mit Zeitlimit, Zielen (Winkel + Kraft per Leertaste halten), Wind pro Runde, Siegbedingung
4. ✅ Gegnerisches Team als KI (Winkel und Kraft per Simulation, drei Stärken)
5. ✅ Granate, Sound, Sudden Death
6. ✅ Startmenü, Wind sichtbar, Bloom, Luftschlag, KI läuft zu besseren Positionen (Phasen 2 und 5)

## Versionsverwaltung

```bash
git init
git add .
git commit -m "Schritt 5: Granate, Sound, Sudden Death"
```

## Refactoring (nach Schritt 5)

Reiner Umbau ohne Änderung am Spielverhalten, abgesichert durch alle Tests und einen Browserdurchlauf.

| Vorher                                          | Nachher                                                                                                         |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `main.js` 615 Zeilen, 14 lose Zustandsvariablen | `main.js` 459 Zeilen, Zustand gebündelt in `state`; Waffe, KI-Ablauf, Eingabe und Grabsteine in eigenen Modulen |
| Schwerkraft `18` in 6 Dateien                   | eine Konstante `PHYSICS.gravity` in `physics.js`                                                                |
| Wurm: Physik und 3D-Modell in einer Klasse      | `Worm` (Logik) und `WormView` (Darstellung) getrennt                                                            |
| `main.js` liest `fx._flames` (internes Feld)    | öffentliche Methode `fx.isBusy()`                                                                               |
| Grabstein-Materialien nie freigegeben           | `Graves.clear()` gibt sie frei, Geometrien werden geteilt                                                       |
| `window.game` immer vorhanden                   | nur im Entwicklungsmodus oder mit `?debug`                                                                      |
| 42 Tests                                        | 48 Tests (neu: `launcher.test.mjs` für Aufladen, Feuern, Zielkraft der KI, Waffenwechsel)                       |

## Phase 2: Spielgefühl

| Schritt | Was                                                                                                | Wo                                |
| ------- | -------------------------------------------------------------------------------------------------- | --------------------------------- |
| 4       | Flugbahn-Vorschau, gleiche Startwerte wie der echte Schuss (`launchParams`), Test vergleicht beide | `launcher.js`, `aim.js`           |
| 5       | Wurm hält Bazooka bzw. Granate, Winkel gleicht die Hangneigung aus                                 | `worm-view.js`                    |
| 6       | Startmenü mit Modus, KI-Stärke, Würmern pro Team; Insel dreht sich im Hintergrund                  | `menu.js`, `main.js`              |
| 7       | Pause mit Esc: Simulation und Rundenzeit stehen, Aufladen wird abgebrochen, Hilfe zur Steuerung    | `menu.js`, `main.js` → `simulate` |

## Phase 3: Automatisierung (CI/CD)

### Was die Pipeline tut

`.github/workflows/ci.yml` läuft auf GitHub bei jedem Push und jedem Pull Request:

| Schritt                   | Befehl                                     | Bricht ab, wenn …                                                        |
| ------------------------- | ------------------------------------------ | ------------------------------------------------------------------------ |
| Pakete installieren       | `npm ci`                                   | `package-lock.json` nicht zu `package.json` passt                        |
| Sicherheits-Audit         | `npm run audit`                            | ein Paket eine hohe oder kritische Sicherheitslücke hat                  |
| Logik-Tests mit Abdeckung | `node --test --experimental-test-coverage` | ein Test fehlschlägt                                                     |
| Build + SBOM              | `npm run build`                            | der Code nicht baut oder ein Paket eine nicht erlaubte Lizenz hat        |
| Browser-Tests             | `npm run test:e2e`                         | ein Szenario im Browser fehlschlägt oder Fehler in der Konsole auftreten |
| Veröffentlichen           | GitHub Pages                               | – (nur auf `main`, nur wenn alles davor grün ist)                        |

Bei Fehlern lädt die Pipeline den Playwright-Bericht mit Screenshots als Download hoch.

### Einrichten (sobald das Projekt auf GitHub liegt)

1. Repository anlegen und Code hochladen (Phase 1).
2. Auf GitHub: **Settings → Pages → Build and deployment → Source: „GitHub Actions“**.
3. Einen Push auf `main` machen. Im Reiter **Actions** läuft die Pipeline.
4. Nach dem ersten grünen Durchlauf ist das Spiel erreichbar unter `https://<benutzername>.github.io/<repository>/`.

## Phase 4: Sicherheit (DevSecOps)

| Maßnahme                    | Befehl / Datei                                        | Was sie bringt                                                                                                                                                                                                                        |
| --------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Sicherheits-Audit**       | `npm run audit`                                       | Prüft alle Pakete gegen die Datenbank bekannter Sicherheitslücken. In der CI bricht die Pipeline bei hohen oder kritischen Lücken ab.                                                                                                 |
| **Dependabot**              | `.github/dependabot.yml`                              | Schlägt wöchentlich Updates für npm-Pakete vor (kleine Updates gebündelt) und monatlich für GitHub Actions. Jeder Vorschlag läuft durch die CI.                                                                                       |
| **SBOM**                    | `npm run sbom` (läuft auch bei jedem `npm run build`) | Erzeugt `dist/sbom.cdx.json` im Format CycloneDX 1.5: Liste aller Pakete im ausgelieferten Spiel. Wird mit veröffentlicht und in der CI als Download bereitgestellt.                                                                  |
| **Lizenz-Prüfung**          | Teil von `scripts/sbom.mjs`                           | Erlaubt nur freizügige Lizenzen (MIT, ISC, BSD, Apache-2.0). Ein Paket mit anderer oder unbekannter Lizenz bricht den Build ab.                                                                                                       |
| **Content Security Policy** | `vite.config.js`                                      | Der fertige Build enthält ein CSP-Meta-Tag: nur eigene Skripte, keine Inline-Skripte, kein `eval`, keine Plugins. Ein Browser-Test prüft, dass das normale Spiel keinen Verstoß auslöst und dass eingeschleuster Code blockiert wird. |

Aktueller Stand: 0 bekannte Schwachstellen, 2 Laufzeit-Pakete (three, lil-gui), beide MIT.

Bewusste Ausnahmen in der CSP: `style-src 'unsafe-inline'` (HUD, Menü und lil-gui erzeugen Styles zur Laufzeit)
und `font-src data:` (lil-gui bringt seine Symbol-Schrift im CSS mit). Beides erlaubt keinen fremden Code.
Gefunden hat die Schrift-Ausnahme der CSP-Test selbst: Beim ersten Lauf meldete er genau diesen Verstoß.

Im Entwicklungsmodus (`npm run dev`) ist die CSP absichtlich aus, weil Vite dort eigenen Inline-Code und eine WebSocket-Verbindung braucht.

## Phase 5: Einstellungen, Wind, Leuchteffekt

### Spielwerte anpassen: `settings.json`

Die Datei `public/settings.json` (im fertigen Build: `dist/settings.json`) wird beim Start eingelesen.
Werte ändern, speichern, Seite neu laden. Fehlt ein Wert, gilt der Standard aus dem Code.

Ungültige Einträge (falscher Typ, außerhalb des Bereichs, unbekannter Name) werden **ignoriert**.
Das Spiel startet trotzdem, zeigt im Startmenü einen Hinweis und listet die Details in der Browser-Konsole (F12).
Schlüssel, die mit `_` beginnen, sind Kommentare.

| Wert                                          | Standard     | Erlaubt               | Bedeutung                                          |
| --------------------------------------------- | ------------ | --------------------- | -------------------------------------------------- |
| `physics.gravity`                             | 18           | 2–60                  | Schwerkraft für alles                              |
| `worm.walkSpeed`                              | 3.2          | 0.5–15                | Laufgeschwindigkeit                                |
| `worm.maxHp`                                  | 100          | 1–1000                | Lebenspunkte zu Beginn                             |
| `worm.safeFall`                               | 4.5          | 0–50                  | Fallhöhe ohne Schaden                              |
| `worm.fallDamagePerUnit`                      | 3            | 0–50                  | Schaden pro Einheit darüber                        |
| `worm.jumpHeight` / `jumpDistance`            | 8.5 / 5      | 1–30 / 0–20           | Sprungkraft nach oben / vorne                      |
| `rules.turnTime`                              | 45           | 5–600                 | Sekunden pro Runde                                 |
| `rules.retreatTime`                           | 3            | 0–30                  | Rückzugszeit nach dem Schuss                       |
| `rules.windMax`                               | 5            | 0–20                  | stärkster Wind (0 = windstill)                     |
| `rules.suddenDeathTurn`                       | 12           | 1–1000                | ab dieser Runde steigt das Wasser                  |
| `rules.waterRise`                             | 1.2          | 0–10                  | Anstieg pro Runde                                  |
| `weapons.<waffe>.radius`                      | 4.5 / 4      | 0.5–15                | Kratergröße                                        |
| `weapons.<waffe>.damage`                      | 50 / 45      | 0–500                 | Schaden im Zentrum                                 |
| `weapons.<waffe>.minSpeed` / `maxSpeed`       | 8–40 / 6–30  | 1–100                 | Abschussgeschwindigkeit (min muss ≤ max sein)      |
| `weapons.grenade.fuse`                        | 3            | 0.5–10                | Zünder in Sekunden                                 |
| `weapons.shotgun.damage` / `range`            | 36 / 45      | 0–200 / 5–100         | Schaden (Explosionsformel), Reichweite des Strahls |
| `weapons.dynamite.radius` / `damage` / `ammo` | 6 / 65 / 1   | 0.5–15 / 0–500 / 0–10 | Dynamit                                            |
| `mines.count` / `radius` / `damage`           | 4 / 3.2 / 35 | 0–12 / 0.5–10 / 0–200 | Minen zu Spielbeginn                               |
| `weapons.airstrike.radius` / `damage`         | 2.6 / 24     | 0.5–15 / 0–500        | pro Bombe                                          |
| `weapons.airstrike.ammo`                      | 1            | 0–10, ganze Zahl      | Luftschläge pro Team und Spiel                     |
| `weapons.airstrike.bombs`                     | 5            | 1–10, ganze Zahl      | Bomben pro Luftschlag                              |
| `ai.<stufe>.angleNoise` / `powerNoise`        | je Stufe     | 0–1                   | Streuung der KI (größer = ungenauer)               |

Code: `src/config.js` (Schema, Prüfung, Laden), Tests: `test/config.test.mjs`. Ein Unit-Test stellt sicher,
dass `public/settings.json` und die Standardwerte im Code übereinstimmen.

### Wind sichtbar (`src/wind.js`)

Rund 260 Blätter und Staubflocken treiben mit dem Wind: Richtung und Tempo entsprechen dem aktuellen Wind,
bei Windstille schweben sie nur. Technisch ein einziges `THREE.Points`-Objekt (ein Draw-Call), dessen Teilchen
in einem Kasten um den Blickpunkt der Kamera leben und am Rand auf die andere Seite springen.

### Leuchteffekt (Bloom)

Post-Processing mit `EffectComposer`: Szene in eine HDR-Textur rendern → `UnrealBloomPass` lässt sehr helle
Stellen (Explosionen, Sonne, Flammen) weich leuchten → `OutputPass` macht Tonemapping und sRGB.
Ein/aus im Einstellungs-Panel („Leuchteffekt (Bloom)“). Auf Rechnern ohne Grafikkarte (Software-Rendering,
z. B. die CI) ist Bloom standardmäßig aus; erzwingen mit `?bloom=1` bzw. `?bloom=0` in der Adresse.

Stolperstein Farbraum: Der Wasser-Shader mischt den Nebel am Schluss. Beim direkten Rendern ist das Bild dort
schon sRGB, beim Rendern in eine Textur noch linear. Die Nebelfarbe wird deshalb vor jedem Zeichnen passend
umgerechnet (`onBeforeRender` in `src/water.js`), genau wie three.js es intern für `scene.fog` macht.
Sonst wäre am Horizont eine sichtbare Naht zwischen Wasser und Insel.

### Luftschlag (`src/airstrike.js`)

Dritte Waffe, **1x pro Team und Spiel**. Mit <kbd>Tab</kbd> wählen. Statt zu zielen wird ein Zielpunkt gesetzt:
<kbd>←</kbd> <kbd>→</kbd> bewegen die rote Markierung (der Wurm bleibt stehen), ein Mausklick setzt sie direkt.
Die Kamera folgt der Markierung. <kbd>Leertaste</kbd> fordert den Luftschlag an.

Ein Flugzeug kommt von der Seite des Schützen und wirft 5 Bomben ab. Die Abwurfpunkte werden so berechnet,
dass die Bomben **ohne Wind** gleichmäßig um das Ziel einschlagen (Fallzeit aus der Höhe: h = g/2 · t²).
Wind lenkt die Bomben ab, also muss man ihn beim Zielen einrechnen.

Technik: Jede Bombe nutzt dieselbe Physik-Funktion wie die Rakete (`advance()`). Der Luftschlag verhält sich nach
außen wie ein Geschoss (der Launcher muss nichts Neues lernen außer `strike()` und Teil-Einschlägen über `onBlast`).
Ein Unit-Test prüft, dass Spiel und Vorausberechnung bis auf wenige Zentimeter übereinstimmen.

Munition: `team.ammo` wird bei jedem Spielstart gesetzt. Waffen ohne Munition überspringt der Waffenwechsel,
die Anzeige oben zeigt den Rest („Luftschlag (1x)“).

### Die KI läuft (`planTurnSteps` in `src/ai.js`)

| Schritt                       | Was passiert                                                                                                                               |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| 1. Vom aktuellen Platz planen | wie bisher, für alle Waffen mit Munition (auch Luftschlag: jeder Zielpunkt der Insel wird durchgerechnet)                                  |
| 2. Gut genug?                 | robuste Bewertung ≥ 30: sofort schießen, nicht laufen                                                                                      |
| 3. Erreichbare Plätze suchen  | ein unsichtbarer Probe-Wurm läuft mit der echten Wurm-Physik bis 10 Einheiten nach links und rechts; Stopp an Wänden, Kanten und am Wasser |
| 4. Von jedem Platz planen     | mit gröberem Raster (schneller); Laufweg kostet etwas Punkte                                                                               |
| 5. Entscheidung               | lohnt sich ein Platz deutlich (+8), läuft die KI hin und plant dort neu                                                                    |

Stufe „leicht“ läuft nie, „mittel“ und „schwer“ schon. Den Luftschlag nimmt die KI nur, wenn er klar besser ist
als die anderen Waffen (er ist ja nur einmal da).

Damit die KI auf langsamen Rechnern nicht ewig nachdenkt, bekommt sie pro Bild normalerweise 6 ms Rechenzeit,
bei sehr langsamen Bildern bis zu einem Viertel der Bildzeit.

## Phase 1: GitHub und Code-Qualität

### Code-Prüfung (ESLint) und Formatierung (Prettier)

| Befehl                 | Was er tut                                                                                                    |
| ---------------------- | ------------------------------------------------------------------------------------------------------------- |
| `npm run lint`         | ESLint sucht Fehler und fragwürdige Stellen: unbenutzte Variablen, `==` statt `===`, `let` statt `const` usw. |
| `npm run format`       | Prettier formatiert alle Dateien einheitlich (Einrückung, Anführungszeichen, Zeilenlänge 120)                 |
| `npm run format:check` | prüft nur, ob alles formatiert ist (so läuft es in der CI)                                                    |
| `npm run test:all`     | alles nacheinander: Lint, Format, Unit-Tests, Build, Browser-Tests                                            |

Konfiguration: `eslint.config.js` (empfohlene Regeln + vier eigene), `.prettierrc.json`. `eslint-config-prettier`
schaltet ESLint-Regeln ab, die mit Prettier kollidieren würden: ESLint prüft Logik, Prettier das Aussehen.
Beim ersten Lauf fand ESLint 2 Stellen (`let` statt `const`), Prettier hat 28 Dateien angeglichen.
In der CI laufen beide Prüfungen vor den Tests, ein Verstoß stoppt die Pipeline.

`.gitattributes` legt fest, dass Zeilenenden im Repository immer LF sind. Ohne das würde Git unter Windows
CRLF auschecken und Prettier jede Datei bemängeln.

Kommentare sind jetzt mit echten Umlauten geschrieben (ä, ö, ü, ß). Ausnahme: Kommentare **in** den GLSL-Shadern
(Wasser, Himmel) bleiben ASCII, weil GLSL offiziell nur ASCII-Zeichen im Quelltext erlaubt.

### Auf GitHub hochladen

Die Anleitung steht jetzt in der [README](../README.md#auf-github-hochladen).

## Phase 7: Kisten, Wolken, Typprüfung, Aufräumen, Container

### Kisten (`src/crates.js`, `src/crate-view.js`)

Zwischen den Runden fällt mit 45 % Wahrscheinlichkeit eine Kiste am Fallschirm herunter (höchstens 3 gleichzeitig).
**Lebenspunkte-Kiste:** +25 (höchstens bis zum Maximum). **Munitionskiste:** +1 Luftschlag für das Team.
Wer eine Kiste berührt, sammelt sie ein. Explosionen zerstören Kisten, im Wasser gehen sie unter.
Das Spiel wartet nicht auf die Landung: Die Kiste sinkt weiter, während die nächste Runde schon läuft.
Die erste Fassung hat gewartet. Die Browser-Tests liefen dadurch ins Zeitlimit, und auch beim Spielen
waren 8 Sekunden Warten zwischen den Runden zu lang.

Wie beim Wurm sind Logik (`crates.js`, in Node testbar) und Darstellung (`crate-view.js`) getrennt.
Die KI bezieht Kisten in ihre Platzsuche ein: Eine Kiste auf dem Weg bringt Punkte, Lebenspunkte nur, soweit sie fehlen.
Einstellbar in `settings.json` unter `crates` (Wahrscheinlichkeit, Höchstzahl, Lebenspunkte, Anteil Munition).

### Wolken (`src/environment.js`)

Die Wolken sind kein Bild, sondern werden im Himmels-Shader berechnet: Die Blickrichtung wird auf eine gedachte
Wolkenebene projiziert, dort liefert fraktales Rauschen (5 Lagen Value-Noise) die Dichte. Die Ebene verschiebt sich
jeden Frame, langsam von selbst und zusätzlich mit dem Wind. Die Farbe folgt der Tageszeit (mittags weiß, abends
orange angestrahlt, nachts dunkel). Regler „Bewölkung“ im Einstellungs-Panel.

### Typprüfung (`npm run typecheck`)

TypeScript prüft den JavaScript-Code anhand der JSDoc-Kommentare (`tsconfig.json`: `checkJs`, `noEmit`).
Der Code bleibt reines JavaScript, es gibt keinen Übersetzungsschritt. Läuft auch in der CI.
Beim ersten Lauf: 81 Meldungen, kein Laufzeitfehler. Gefunden wurden falsche oder unvollständige JSDoc-Angaben
(z. B. fehlte bei der Granate der Rückgabetyp „bounce“, bei der KI-Planung die Hälfte der Optionen) und vier Kopien
desselben Aufräum-Codes, jetzt zusammengefasst in `dispose.js`. Der Rest waren fehlende Typangaben, etwa bei `querySelector`.

### main.js aufgeteilt

| Neu                  | Was dorthin gewandert ist                                                                   |
| -------------------- | ------------------------------------------------------------------------------------------- |
| `render-pipeline.js` | Renderer, Bloom-Durchgänge, Software-Grafik-Erkennung, Fenstergröße                         |
| `settings-panel.js`  | Die komplette Einstellungsleiste. Sie ändert nur `params` und ruft übergebene Aktionen auf. |
| `controls.js`        | Was jede Taste bedeutet und wann sie erlaubt ist, Mausklick, KI-Zug pro Frame               |

main.js: 750 → 577 Zeilen.

### Container und Azure

| Datei                          | Zweck                                                                                                                                                              |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Dockerfile`                   | Multi-Stage: Node baut das Spiel, das fertige Image enthält nur nginx und `dist/` (kein Node, kein Quellcode)                                                      |
| `deploy/nginx.conf`            | nginx als normaler Benutzer auf Port 8080, gzip, Caching (Assets 1 Jahr, `index.html` und `settings.json` nie)                                                     |
| `deploy/security-headers.conf` | CSP als echter HTTP-Header inkl. `frame-ancestors 'none'` (Schutz vor Einbetten), `nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy` |
| `infra/main.bicep`             | Azure Container Apps mit Log Analytics. Skaliert ohne Besucher auf 0 Instanzen.                                                                                    |

```
docker build -t inselduell3d .
docker run --rm -p 8080:8080 inselduell3d          # -> http://localhost:8080

az group create -n rg-inselduell3d -l westeurope
az deployment group create -g rg-inselduell3d -f infra/main.bicep -p image=ghcr.io/<name>/inselduell3d:latest
```

**Neuer CI-Job `container`:** Bicep kompilieren und prüfen, Image bauen, mit **Trivy** auf Sicherheitslücken scannen
(bricht bei hohen oder kritischen ab), Container starten und die Sicherheits-Header prüfen. Veröffentlicht wird nur,
wenn auch dieser Job grün ist.

**Warum Trivy als Image 0.69.3 und nicht als `trivy-action`?** Im März 2026 wurden Tags der `trivy-action` und die
Trivy-Versionen 0.69.4 bis 0.69.6 kompromittiert (CVE-2026-33634, Angriff auf die Lieferkette). 0.69.3 ist nicht betroffen.
Noch sicherer: Images per Digest (`@sha256:…`) und GitHub Actions per Commit-SHA festlegen.

**Was hier geprüft wurde und was nicht:** Die nginx-Konfiguration lief lokal mit echtem nginx (Syntax, alle Header,
Caching, gzip, 404). Das Spiel lief darüber ohne CSP-Verstoß, und ein Einbettungsversuch per iframe wurde blockiert.
Die Bicep-Vorlage kompiliert ohne Linter-Warnung. Das Docker-Image selbst konnte hier nicht gebaut werden, weil Docker Hub
aus dieser Umgebung gesperrt ist. Das erledigt der CI-Job, sobald das Projekt auf GitHub liegt.

## Phase 8a: Waffenmenü, Schrotflinte, Dynamit, Minen, Glut

| Waffe            | Bedienung                     | Besonderheit                                                              |
| ---------------- | ----------------------------- | ------------------------------------------------------------------------- |
| Bazooka          | zielen, Leertaste halten      | Wind                                                                      |
| Granate          | zielen, Leertaste halten      | prallt ab, Zünder 3 s                                                     |
| **Schrotflinte** | zielen, Leertaste tippen      | gerader Strahl, **2 Schüsse pro Runde**                                   |
| **Dynamit**      | Leertaste: vor die Füße legen | Zünder 5 s, großer Krater, 1x pro Spiel. Die Rückzugszeit beginnt sofort. |
| Luftschlag       | Ziel setzen, Leertaste        | 1x pro Spiel                                                              |

**Waffenmenü** (`B` oder Rechtsklick ohne Ziehen): alle Waffen mit Symbol, Restmunition und Kurzinfo.
Leere Waffen sind ausgegraut. Nach dem ersten Schrotflinten-Schuss ist die Waffe für diese Runde gesperrt.

**Schrotflinte (`shotgun.js`):** kein Geschoss, sondern ein Strahl („Hitscan“). `traceRay()` tastet die Zielrichtung in
Schritten von 0,1 ab, bis Wurm, Gelände oder Wasser getroffen ist. Spiel und KI benutzen dieselbe Funktion.
Für zwei Schüsse pro Runde kann `TurnManager.shotDone({ again: true })` zurück in die Zielphase schalten,
die Rundenzeit läuft dabei weiter. Die KI plant den zweiten Schuss neu (der erste kann Ziel oder Gelände verändert haben).

**Dynamit:** gleiche Physik wie die Granate (`Grenade` mit anderem Modell und Zünder), deshalb nur ein Eintrag in
`weapons.js`. Die KI benutzt Dynamit noch nicht (`aiUse: false`), das folgt in Schritt 34.

**Minen (`mines.js`):** 4 Stück zu Spielbeginn, nicht neben den Würmern. Ein Wurm in der Nähe löst sie aus
(1 s Piepen), eine Explosion in der Nähe nach 0,2 s: Kettenreaktionen. Sie fallen in Krater und gehen im Wasser unter.
Die Runde wartet, bis eine ausgelöste Mine explodiert ist. Die KI läuft nie über eine Mine: Die Explosion würde
ihren Wurm verletzen, und damit wäre ihre Runde vorbei, bevor sie schießen kann.

**Glut (`terrain.js`):** Jeder Gelände-Punkt hat einen Hitzewert, der in frischen Kratern auf 1 springt und mit
2,5 s Halbwertszeit abkühlt. Statt eines eigenen Shaders wird das Standard-Material über `onBeforeCompile` erweitert:
Der Vertex-Shader reicht das neue Attribut `heat` weiter, der Fragment-Shader addiert ein orange-rotes Leuchten
zur Eigenleuchtkraft. Licht, Schatten und Nebel bleiben unverändert. Die Helligkeit liegt über 1, deshalb leuchtet
die Glut mit Bloom. Brandspuren (Ruß, freigelegte Erde) gab es schon seit Schritt 1.

**Gefundener Fehler:** Der Browser-Test „KI-Zug“ blieb hängen. Ursache: Der Luftschlag zählte nicht als Schuss,
deshalb meldete der Launcher noch einen Schuss übrig, und das Spiel schaltete nach dem Luftschlag zurück in die
Zielphase. Die KI war mit ihrem Zug aber fertig und wartete. Behoben an zwei Stellen: Der Luftschlag zählt jetzt
als Schuss, und zurück in die Zielphase dürfen nur Waffen mit mehreren Schüssen pro Runde. Ein Unit-Test sichert das ab.

## Phase 8b: Ninja-Seil, Wasser-Spiegelung, KI mit Dynamit

### Ninja-Seil (`src/rope.js`, Pendel in `src/worm.js`)

Waffe 6 im Menü. **Leertaste** schießt das Seil in Zielrichtung (Reichweite 20) und hakt am Gelände ein.
**← →** holen Schwung, **↑ ↓** ziehen das Seil ein oder lassen es aus, **Leertaste** lässt los. Das Seil kostet
keinen Schuss: Danach kann man weiter laufen und schießen. Am Rundenende lässt der Wurm automatisch los.

Physik: Der Wurm ist ein Pendel. In jedem Teilschritt (1/120 s) wirken Schwerkraft und Schwung, dann wird der Wurm
auf den Kreis um den Anker zurückgesetzt, falls er weiter weg ist als die Seillänge, und der Teil der Geschwindigkeit,
der vom Anker wegzeigt, fällt weg. Ein Seil zieht nur, es drückt nicht. Ein Unit-Test prüft den Energiesatz:
Nach dem Fallen gilt v² ≈ 2·g·h, und die Seillänge bleibt erhalten. Wird der Anker weggesprengt, reißt das Seil,
eine Explosion schleudert den Wurm vom Seil. Fallschaden zählt erst ab dem Loslassen.

### Wasser-Spiegelung (`renderReflection` in `src/water.js`)

Eine zweite Kamera wird an der Wasseroberfläche gespiegelt und rendert die Szene in halber Auflösung in eine Textur.
Eine schräge Schnittebene (Technik von Eric Lengyel, wie im `Reflector` von three.js) schneidet alles unter Wasser ab.
Der Wasser-Shader rechnet jeden Punkt mit einer Matrix in Textur-Koordinaten der Spiegelkamera um (projektive
Texturierung) und verschiebt die Leseposition mit den Wellen. Wie viel gespiegelt wird, bestimmt weiterhin Fresnel.

Das kostet einen zweiten Durchgang durch die Szene. Deshalb gilt dasselbe wie beim Bloom: an bei echter Grafikkarte,
aus bei Software-Grafik, umschaltbar im Panel („Wasser spiegelt“) oder mit `?reflect=1` / `?reflect=0`.

### KI legt Dynamit

Für Dynamit rechnet die KI die Explosion voraus und sucht dann den besten Fluchtplatz: Ein Probe-Wurm läuft so weit,
wie es die Rückzugszeit erlaubt. Bewertet wird so, als stünde der eigene Wurm beim Knall schon dort. Nach dem Legen
läuft die KI in der Rückzugszeit zum geplanten Platz (neue Phase `escape`). Da es Dynamit nur einmal gibt, nimmt sie
es nur, wenn es deutlich besser ist als die anderen Waffen, typischerweise wenn ein Gegner direkt neben ihr steht.
Das Seil benutzt die KI nicht.

### Browser-Tests: Zufall und Wartezeiten festlegen

Die Browser-Tests liefern dem Spiel ihre eigene `settings.json` (`TEST_SETTINGS` in `e2e/helpers.js`): keine Minen,
keine Kisten, 1 s Rückzugszeit, kein Dynamit für die KI. Ohne Grafikkarte läuft das Spiel in der Testumgebung mit
etwa 1–2 Bildern pro Sekunde, jede Sekunde Spielzeit kostet dann bis zu 20 Sekunden. Zufällige Minen machten
Abläufe außerdem unvorhersehbar. Tests, die Kisten, Spiegelung oder eigene Werte prüfen, schalten das gezielt
wieder ein (`openGame(page, { settings, query })`). Der Test „KI-Zug“ ist als langsam markiert (`test.slow()`),
ein kompletter KI-Zug dauert dort über 3 Minuten.

## Phase 10: Statistik, Balancing, mehr Teams, Barrierefreiheit

### Statistik am Spielende (`src/stats.js`)

Am Ende einer Partie zeigt eine Tabelle je Team: Schaden an Gegnern, erlittener Schaden, ausgeschaltete Würmer,
Treffer pro Schuss und die Lieblingswaffe, dazu den besten Wurm. Schaden zählt für den Wurm, der gerade am Zug ist.
Eigenschaden zählt nicht als Treffer, Schaden durch steigendes Wasser hat keinen Verursacher.
Dabei aufgefallen: `worm.damage(999)` meldete 999 Schaden, obwohl nur 100 Lebenspunkte da waren. Jetzt wird der
tatsächliche Verlust gemeldet.

### Balancing per Simulation (`npm run balance`)

`scripts/match.mjs` spielt eine Partie KI gegen KI ohne Browser, mit denselben Modulen und derselben
`settings.json` wie das Spiel. Eine Partie dauert etwa 1,5 Sekunden. `scripts/balance.mjs` spielt viele Partien
(die Teams fangen abwechselnd an) und wertet je Waffe und Team aus.

```bash
npm run balance                                   # 200 Partien mittel gegen mittel
npm run balance -- --difficulty schwer,mittel     # KI-Stufen vergleichen
npm run balance -- --set airstrike.damage=18      # einen Wert ausprobieren, ohne Dateien zu ändern
```

Was die Simulation gefunden hat (je 100 bis 200 Partien):

| Befund                                                                                                                                                           | Zahlen vorher                                            | Maßnahme                                                                                                    | Zahlen nachher                            |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| **KI schoss sich selbst an.** Bei einem Gegner außer Reichweite bekam ein Schuss vor die eigenen Füße (−2) eine bessere Note als ein harmloser Fehlschuss (−30). | Schrotflinte: 17 % Treffer, 638 Eigenschaden             | Abstand zum Gegner zählt auch bei Eigenschaden (Fehler in `scoreImpacts`, Regressionstest in `ai.test.mjs`) | 71 % Treffer, 62 Eigenschaden             |
| **KI überschätzte ihre Treffsicherheit.** Die Robustheits-Prüfung wich nur ±0,02 rad ab, „mittel“ streut aber mit 0,06 rad.                                      | knappe Schüsse wurden oft gewählt                        | Prüfung mit der eigenen Streuung der Stufe (`spreadFor`)                                                    | KI wählt Schüsse, die sie auch trifft     |
| **Luftschlag zu stark.** Ein Einsatz pro Team lieferte fast die Hälfte des Schadens.                                                                             | 59 Schaden pro Einsatz, 43 % des Schadens                | Schaden pro Bombe 24 → 20                                                                                   | 54 Schaden pro Einsatz, 39 % des Schadens |
| Vorteil für das Team, das anfängt                                                                                                                                | 52–57 % Siege                                            | keine (bei Rundenspielen üblich; gegen die KI fängt der Mensch an)                                          | –                                         |
| KI-Stufen                                                                                                                                                        | schwer gegen mittel 74 : 23, mittel gegen leicht 73 : 25 | keine, die Stufen sind deutlich getrennt                                                                    | –                                         |

Endstand mittel gegen mittel (200 Partien, 9,7 Runden im Schnitt):

| Waffe        | Anteil Einsätze | Treffer | Schaden/Einsatz | Anteil Schaden | Eigenschaden |
| ------------ | --------------: | ------: | --------------: | -------------: | -----------: |
| Bazooka      |            52 % |    72 % |            24,2 |           46 % |          483 |
| Granate      |            21 % |    46 % |            12,1 |            9 % |          349 |
| Schrotflinte |             3 % |    71 % |            14,4 |            2 % |           62 |
| Dynamit      |             4 % |    62 % |            32,3 |            5 % |          452 |
| Luftschlag   |            20 % |    99 % |            53,6 |           39 % |           73 |

Offen: Dynamit verletzt die KI oft selbst (die Flucht reicht nicht immer), die Schrotflinte wird selten gewählt.
Grenzen: ohne Kisten und Minen, und die Zahlen schwanken je nach Inseln um einige Prozentpunkte.

### Mehr Teams (`src/teams.js`)

2 bis 4 Teams, Modi „Gegen KI“ (1 Mensch), „Zu zweit“ (2 Menschen) und „Nur KI“ (zuschauen, gut für eine Vorführung).
Die übrigen Teams spielt die KI. Rundenwechsel und Sieg funktionierten schon für beliebig viele Teams.

### Barrierefreiheit

- Teamfarben nach der Palette von Okabe und Ito, die auch bei Rot-Grün-Schwäche unterscheidbar bleibt, und zusätzlich
  ein Zeichen je Team (● ▲ ■ ◆) an Würmern, Teamliste, Rundenanzeige und Statistik.
- Schrift auf Teamfarbe: dunkel oder weiß, je nach Kontrast nach WCAG (mindestens 4,5 : 1, im Test geprüft).
  Weiß auf dem bisherigen Blau hatte nur etwa 3,3 : 1.
- Einstellungsleiste → Barrierefreiheit: „Große Schrift“ und „Bildschirmwackeln“, im Browser gespeichert.
  Meldet das System „Bewegung reduzieren“, ist das Wackeln von Anfang an aus.
- Noch nicht umgesetzt: frei belegbare Tasten (WASD als zweite Belegung gibt es schon).

## Phase 11: Qualität und Leistung

### Strenge Typprüfung

`tsconfig.json` hat jetzt `"strict": true`. Vorher waren es 222 Meldungen, fast alle der Art „könnte null sein“.
Einen echten Laufzeitfehler gab es darunter nicht, aber viele Stellen, an denen der Code etwas voraussetzte,
ohne es zu prüfen oder anzugeben:

| Ursache                                                                                                                  | Lösung                                                     |
| ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| `state = { tm: null, teams: [] }` in main.js: TypeScript las daraus „immer null“ bzw. „immer leer“ (über 40 Folgefehler) | Typ `GameState` mit JSDoc                                  |
| Felder entstehen in Hilfsfunktionen statt im Konstruktor (worm-view, stats)                                              | im Konstruktor anlegen bzw. Teile zurückgeben              |
| `querySelector` kann null liefern (HUD, Menüs)                                                                           | Hilfsfunktion `$` in `src/dom.js` mit klarer Fehlermeldung |
| `getContext('2d')` kann null liefern                                                                                     | Prüfung mit verständlicher Meldung                         |
| KI: außerhalb der Denkphase gibt es immer einen Plan                                                                     | im Code ausdrücklich geprüft, Typ `AiTurn`                 |

Bewusst noch aus: `noImplicitAny` (457 Stellen, fast nur fehlende `@param`-Typen bei offensichtlichen Zahlen).

### Leistung messen

- Im Spiel: `?perf` in der Adresse oder Einstellungen → Debug → „Leistung anzeigen“. Zeigt die Zeit je Bild für
  Logik, KI/Eingabe und Zeichnen sowie die Zahl der Draw Calls (`src/perf.js`).
- Ohne Browser: `npm run bench` misst Gelände, Physik und KI (Median und p95).

| Messung (Node, ohne Grafik)                |  Median |                                 p95 |
| ------------------------------------------ | ------: | ----------------------------------: |
| Neue Insel erzeugen                        |  ~10 ms |                              ~30 ms |
| Bazooka-Krater (inkl. Normalen und Farben) | ~1,5 ms |                               ~3 ms |
| 16 laufende Würmer, ein Bild               |   ~3 µs |                              ~14 µs |
| Raketenflug vorausberechnen                |  ~35 µs |                              ~55 µs |
| KI: ganzer Zug (mittel, mit Laufen)        |  ~60 ms | ~300 ms (verteilt auf viele Bilder) |

Im Browser (Software-Grafik, 960 × 540): Logik unter 1,5 ms, Zeichenbefehle 3 bis 9 ms pro Bild. Die übrige Zeit
(rund 600 ms pro Bild) rechnet die Software-Grafikkarte an den Pixeln. Die Spiellogik ist also nicht der Engpass.
Die Werte schwanken je nach Rechner um bis zu 50 %.

Dabei gefunden: **Die FPS-Anzeige war falsch.** Sie zählte Bilder pro Spielzeit, und die ist pro Bild auf 0,05 s
gedeckelt. Ein langsamer Rechner zeigte deshalb immer „20 FPS“. Jetzt zählt sie die echte Zeit.

### Schnellere Browser-Tests: 36 → 16 Minuten

| Maßnahme                                                                                 | Bilder pro Sekunde (Software-Grafik) |
| ---------------------------------------------------------------------------------------- | -----------------------------------: |
| vorher (volle Auflösung, Schatten)                                                       |                                  1,7 |
| halbe Render-Auflösung (`?scale=0.5`)                                                    |                                  2,9 |
| zusätzlich ohne Schatten (bei Software-Grafik jetzt Standard, `?shadows=1` erzwingt sie) |                                  3,6 |

Die Render-Auflösung ist auch eine Spieloption für schwache Rechner (Einstellungen → Auflösung). Das Bild wird
kleiner gerechnet und hochskaliert, HUD und Mausklicks bleiben unverändert.

### Visuelle Regressionstests (`e2e/visual.spec.js`)

Zwei Szenen (Insel am Tag, Krater mit Glut bei Nacht) werden mit Referenzbildern verglichen. Damit das Bild bei jedem
Lauf gleich ist: fester Startwert der Insel, feste Tageszeit, Wolken, Wellenzeit und Atem-Animation, Spielschleife
angehalten, HUD ausgeblendet. Lokal sind die Bilder bitgenau gleich.

Geprüft, dass der Test wirkt: Eine leicht geänderte Grasfarbe (im Median 3 von 255 Stufen) fiel mit den Standardwerten
von Playwright **nicht** auf. Mit Farbtoleranz 0,02 und höchstens 0,5 % abweichenden Pixeln fällt sie auf.

```bash
npx playwright test visual                     # vergleichen
npx playwright test visual --update-snapshots  # nach gewollter Grafikänderung neue Referenzbilder
```

Hinweis: Die Referenzbilder sind auf diesem Rechner entstanden. Weicht die Pipeline auf GitHub minimal ab,
dort einmal mit `--update-snapshots` erzeugen und die Bilder übernehmen.

## Phase 12: Neue Inhalte

### Neue Waffen

| Waffe               | Taste im Menü | Was sie macht                                                                          | Technik                                                                             |
| ------------------- | ------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Zielsuchende Rakete | 3             | fliegt erst wie die Bazooka, sucht nach 0,6 s den nächsten Gegner und lenkt auf ihn zu | Lenkfunktion `steer` in `advance()` (projectile.js): Spiel und KI rechnen identisch |
| Teleporter          | 8             | Zielpunkt wählen, der Wurm springt dorthin (nur auf Land, kein Fallschaden)            | gleiche Schnittstelle wie ein Geschoss, `canTarget` lehnt Wasser ab                 |
| Explosive Fässer    | –             | stehen auf der Insel, gehen bei einer Explosion in der Nähe hoch, Ketten möglich       | wie die Minen (`barrels.js`), die KI rechnet sie in ihre Bewertung ein              |

Die Lenkung der Rakete hat zwei Anläufe gebraucht: Eine reine Beschleunigung zum Ziel hin ließ die alte
Geschwindigkeit stehen, die Rakete schoss am Ziel vorbei (ein Test zeigte es). Jetzt wird die Flugrichtung
schrittweise zum Ziel gedreht.

Balancing (200 Partien KI gegen KI): Mit 45 Schaden traf die Rakete zu 93 % und lieferte ein Drittel des gesamten
Schadens, Partien wurden deutlich kürzer (7,3 statt 9,7 Runden). Mit 32 Schaden und Radius 3,5 ist sie treffsicher,
aber nicht stärker als ein guter Bazooka-Treffer (12 % des Schadens).

### Gelände-Themen (`src/themes.js`)

Wiese, Wüste und Winter: andere Farben, Form der Hügel und Wasserfarbe bei derselben Insel-Erzeugung. Ein Thema ist
nur Daten, neue Themen brauchen keinen neuen Code. Auswahl im Startmenü („Insel“).

### Touch-Steuerung (`src/touch.js`)

Auf Handy und Tablet (oder mit `?touch=1`) erscheinen Bildschirmknöpfe. Jeder Knopf drückt eine Taste über
`input.press()`, die Spiellogik merkt keinen Unterschied zur Tastatur. Mehrere Finger gleichzeitig gehen.
Ziel für Luftschlag und Teleporter: auf die Insel tippen. Das Startmenü wird auf niedrigen Bildschirmen kompakter.

### Zeitlupe (`src/slowmo.js`)

Kommt ein Geschoss einem Wurm so nahe, dass ein Einschlag ihn ausschalten würde, läuft das Spiel kurz mit 30 %
Geschwindigkeit (höchstens einmal pro Runde, höchstens 3 Sekunden). Abschaltbar in den Einstellungen.
Bewusst keine echte Wiederholung („Replay“): Dafür müsste der ganze Spielzustand inklusive zerstörtem Gelände
aufgezeichnet und zurückgespult werden.

## Überarbeitung: Spielkern, fester Zeitschritt, feste Testinseln

### Spielkern `World` (`src/world.js`)

Bis Phase 12 stand die Spielschleife zweimal im Code: in `main.js` (Browser) und als Kopie in `scripts/match.mjs`
(Balancing-Simulation). Die Kopie kannte keine Fässer; die Balancing-Zahlen aus Phase 12 galten damit für ein etwas
anderes Spiel. Jetzt gibt es einen Kern ohne Grafik, den beide benutzen:

```
            ┌──────────── main.js ────────────┐        scripts/match.mjs
Eingabe ──► │ controls  →  world.advance(dt)  │ ──►    world.step(STEP)
            │ Ereignisse → Effekte, Klang, HUD│        Ereignisse → Statistik je Waffe
            └─────────────────────────────────┘
```

Der Kern meldet Ereignisse (`explosion`, `wormDamage`, `turnStart`, `fire` …) und weiß nichts von Grafik und Klang.
`main.js` schrumpft von 759 auf rund 600 Zeilen und enthält nur noch Darstellung, Klang, Menüs und Eingabe.

### Fester Zeitschritt

Die Physik rechnet jetzt immer in Schritten von 1/60 s (`world.advance` sammelt die Zeit eines Bildes und rechnet
so viele ganze Schritte wie nötig). Vorher rechnete sie mit der Bildzeit: Bei 20 Bildern pro Sekunde lief ein Wurm
in anderen Schritten als bei 60, während die KI ihre Wege immer mit 1/60 s plante. Ein Test zeigt: 60 und 20 Bilder
pro Sekunde ergeben dieselbe Partie.

### Kleinere Aufräumarbeiten

- Schadensformel (`blastFactor` in `physics.js`) und Schuss-Start (`launchFrom` in `launcher.js`) stehen nur noch einmal
  im Code. Vorher gab es je eine Kopie in `ai.js`; eine Änderung an einer Stelle hätte die KI falsch planen lassen.
- Klang und Meldung beim Auslösen stehen in den Waffendaten (`fireSound`, `fireMessage`) statt in einer Kette von
  `if`-Abfragen in `main.js`.
- `?seed=4242` in der Adresse: jede Insel hat diesen Startwert. Alle Browser-Tests nutzen das.

### Balancing neu gerechnet (200 Partien, mittel gegen mittel)

| Waffe               | Anteil Schaden ohne Extras | mit Kisten, Minen, Fässern | Eigenschaden ohne / mit |
| ------------------- | -------------------------: | -------------------------: | ----------------------: |
| Bazooka             |                       37 % |                       35 % |               287 / 534 |
| Zielsuchende Rakete |                       13 % |                       12 % |                47 / 176 |
| Granate             |                        5 % |                        6 % |                 86 / 56 |
| Dynamit             |                        5 % |                        4 % |               125 / 306 |
| Luftschlag          |                       39 % |                       42 % |                71 / 176 |

Die Verteilung des Schadens bleibt fast gleich. Neu sichtbar: Im echten Spiel verletzen sich die Teams fast doppelt
so oft selbst, weil Fässer und Minen neben eigenen Würmern mit hochgehen. Die KI rechnet Fässer nur eine Stufe weit
(keine Ketten) und Minen gar nicht in ihre Schüsse ein. Das war mit der alten Simulation nicht zu sehen.

## Überarbeitung Paket 2: Pipeline absichern

| Änderung                                                                                 | Warum                                                                                                                                                                                                                                                                |
| ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Zeitlimit des Test-Jobs 30 → 45 Minuten                                                  | Die Browser-Tests brauchen ohne Grafikkarte rund 20 Minuten. Mit Installation und Build war das Limit zu knapp.                                                                                                                                                      |
| Alle GitHub Actions auf den Commit-SHA festgelegt (`actions/checkout@11d5960… # v4.4.0`) | Ein Tag wie `v4` kann nachträglich auf anderen Code zeigen. Genau so liefen die Angriffe auf tj-actions (März 2025) und trivy-action (März 2026). Ein SHA ist unveränderlich. Die Hauptversionen bleiben gleich, damit sich das Verhalten der Pipeline nicht ändert. |
| `npm run pin-images` (neu, `scripts/pin-images.mjs`)                                     | Trägt hinter `node:22-alpine`, `nginx-unprivileged:1.29-alpine` und `aquasec/trivy:0.69.3` den Digest (`@sha256:…`) ein. Docker prüft dann den Inhalt statt nur den Namen. Braucht nur Node, kein Docker. `--check` zeigt nur an.                                    |
| Dependabot auch für Docker                                                               | Schlägt neue Digests der Basis-Images vor, sobald es neue Images gibt (wöchentlich). Für die Actions gab es Dependabot schon (monatlich); er aktualisiert SHA und Versionskommentar zusammen.                                                                        |

**Einmal selbst erledigen:** Docker Hub war aus der Entwicklungsumgebung nicht erreichbar. Deshalb sind die Images
noch nicht per Digest festgelegt. Vor dem Hochladen auf GitHub einmal ausführen und das Ergebnis mit committen:

```
npm run pin-images
```

## Überarbeitung Paket 3: KI ohne Eigentore, Teleporter, Komfort

### Die KI verletzt sich seltener selbst

Gemessen mit `npm run balance` (200 Partien mittel gegen mittel, mit Kisten, Minen und Fässern):

| Schritt                                                               | Eigenschaden gesamt |  Änderung |
| --------------------------------------------------------------------- | ------------------: | --------: |
| Ausgangsstand                                                         |               1.336 |         – |
| Kettenreaktionen und Minen eingerechnet, Flucht nicht über Minen      |               1.220 |      −9 % |
| zusätzlich: eigener Schaden zählt 2,5-fach statt 1,5-fach, Teleporter |                 844 | **−37 %** |

| Waffe               | Treffer vorher → nachher | Eigenschaden vorher → nachher |
| ------------------- | -----------------------: | ----------------------------: |
| Bazooka             |              74 % → 83 % |                     534 → 335 |
| Zielsuchende Rakete |              79 % → 93 % |                      176 → 96 |
| Granate             |              59 % → 73 % |                       56 → 79 |
| Dynamit             |              82 % → 98 % |                     306 → 144 |
| Luftschlag          |            100 % → 100 % |                     176 → 174 |

Was geändert wurde:

- **Kettenreaktionen (`withChain` in `ai.js`):** Die KI rechnet alle Explosionen eines Schusses durch: Fässer und
  Minen in Reichweite gehen mit hoch, deren Explosionen erreichen weitere. Vorher kannte sie nur eine Stufe Fässer
  und gar keine Minen. Die Reichweiten kommen aus `barrels.js` und `mines.js` (`MINE_REACH`), damit KI und Spiel gleich rechnen.
- **Dynamit-Flucht:** Fluchtwege über eine Mine scheiden aus.
- **Gewicht für Eigenschaden 1,5 → 2,5 (`AI_WEIGHTS`):** Die Ketten allein brachten nur 9 %. Die Diagnose zeigte: Der Rest
  kam fast ganz aus Treffern, bei denen die KI Eigenschaden bewusst in Kauf nahm (40 am Gegner, 20 am eigenen Wurm galt
  als lohnend). Je 100 Partien: Gewicht 1,5 → 553 Eigenschaden, 2,5 → 347, 3,5 → 348. Der Schaden am Gegner blieb gleich
  (rund 26.700). Deshalb 2,5.
- **Gefunden dabei:** Lag eine Mine direkt neben der KI, schied jeder Fluchtplatz aus, auch das Stehenbleiben, und die
  Planung stürzte ab. Stehenbleiben ist jetzt immer erlaubt (Regressionstest in `test/paket3.test.mjs`).
- Bewusst unverändert: Die Granate verletzt etwas häufiger (56 → 79), weil sie jetzt öfter gewählt wird. Die Zahlen
  schwanken je nach Inseln um einige Prozentpunkte.

### Die KI benutzt den Teleporter

Als Ausweg: Wenn die KI weder von hier noch von einem erreichbaren Platz etwas Sinnvolles treffen kann, probiert sie bis zu
8 Landplätze auf der Insel aus (nicht an Minen, Fässern oder direkt neben Gegnern) und plant von dort grob den Schuss
für die nächste Runde. Weil der Sprung die Runde kostet, zählt dieser Schuss nur zu 60 %. Ohne Streuung, damit
sie nicht ins Wasser springt. In der Simulation: 5 % aller Züge. Das Ninja-Seil nutzt die KI weiterhin nicht.

### Einstellungen werden gemerkt (`src/prefs.js`)

Modus, Teams, Insel, KI-Stärke und Würmer pro Team stehen nach dem Neuladen wieder im Startmenü. Gespeichert wird im
`localStorage`. Weil der Inhalt von außen kommt, wird jeder Wert beim Laden gegen die erlaubten Werte geprüft; kaputte
oder fremde Werte fallen auf den Standard zurück. Ist der Speicher gesperrt (privates Fenster), läuft alles ohne Merken.

### Bedienung per Tastatur und Screenreader

- Startmenü: Der Fokus liegt auf „Spiel starten“. Mit Tab und Shift+Tab durch die Auswahl, Leertaste wählt aus,
  Enter startet. Jede Zeile ist eine benannte Gruppe, gewählte Knöpfe melden `aria-pressed`.
- Pause: Fokus auf „Weiter“, alle Knöpfe per Tab erreichbar.
- Waffenmenü (`B`): Fokus auf der aktuellen Waffe; Tab und Leertaste wählen, Ziffern wie bisher. Ein Screenreader liest
  Name, Munition und Beschreibung in einem Satz vor.
- Meldungen („Waffe: Granate“, „Ton aus“) und das Spielende stehen in einer `aria-live`-Region und werden vorgelesen.
- Geändert in `input.js`: Hat ein Knopf den Fokus, gehen Tab, Leertaste, Enter und Pfeile an den Knopf statt ans Spiel.
  Wird ein Menü geschlossen, verliert der versteckte Knopf den Fokus, damit die Tasten wieder das Spiel steuern.

Neue Tests: 7 Logik-Tests (`test/paket3.test.mjs`), 2 Browser-Tests (Einstellungen nach dem Neuladen, Menüs nur mit der Tastatur).

## Überarbeitung Paket 4: Kamera, KI-Stärke je Team, Bundle, Aufräumen

### Kamera am Bildschirmrand und mit gedrücktem Mausrad (`input.js`, `controls.js`, `camera.js`)

Steht die Maus 0,25 s im 24 Pixel breiten Randstreifen links oder rechts, fährt die Kamera in diese Richtung.
Die kurze Wartezeit verhindert, dass ein Vorbeiwischen die Kamera bewegt. Abschaltbar unter
Einstellungen → Barrierefreiheit → „Kamera am Bildschirmrand“ (wird gemerkt). Mit gedrücktem Mausrad lässt sich der
Ausschnitt jetzt ebenfalls verschieben (vorher: zoomen, was das Mausrad ohnehin schon tut).
Die Hilfe im Pausenmenü nennt beides.

### KI-Stärke je Team (`assignDifficulty` in `teams.js`, Startmenü)

Bei zwei oder mehr KI-Teams erscheint unter „KI-Stärke“ eine Zeile je KI-Team. „KI-Stärke“ stellt alle gleichzeitig
ein; sind die Stärken gemischt, ist dort nichts markiert. Gemerkt wird das wie die übrigen Einstellungen, jeder
gespeicherte Wert wird beim Laden geprüft.

### Bibliotheken als eigene Datei (`vite.config.js`)

|                      |                vorher |                     nachher |
| -------------------- | --------------------: | --------------------------: |
| Spielcode            | eine Datei mit 961 kB |  149 kB (51 kB komprimiert) |
| three.js und lil-gui |           (enthalten) | 813 kB (204 kB komprimiert) |

Beim ersten Besuch ändert sich wenig, beide Dateien werden parallel geladen (`modulepreload`). Nach einem Update des
Spiels lädt der Browser aber nur noch die kleine Datei neu, die Bibliotheken kommen aus seinem Zwischenspeicher
(nginx liefert `/assets/` mit `immutable` aus). Ein echtes Nachladen von Teilen des Spiels lohnt sich nicht: Schon das
Startmenü zeigt die 3D-Insel und braucht dafür three.js.

### `noImplicitAny`: geprüft, bewusst nicht eingeschaltet

Eingeschaltet wären es 495 Stellen ohne Typangabe. Versuch: die automatische Korrektur von TypeScript
(„Typ aus Verwendung ableiten“) für alle Dateien. Ergebnis: 365 Stellen behoben, aber 130 neue Fehler, viele
unpassende Typen (z. B. `Iterable<any> | null` für eine einfache Liste, `{ (): number; (): number; }` statt
`() => number`) und zwei zerstörte JSDoc-Blöcke. Den Versuch habe ich komplett zurückgenommen. Von Hand wären es
rund 500 Angaben, meist offensichtliche Zahlen, mit wenig Gewinn gegenüber dem schon aktiven Modus `strict`.

### README aufgeteilt

Die README ist jetzt der Einstieg (Starten, Steuerung, Projektstruktur, Werkzeuge, Hochladen). Das Projekttagebuch
(diese Datei) und die Grafikkonzepte stehen in `docs/`.

## Erster Lauf auf GitHub

Beim ersten echten Lauf der Pipeline schlugen 2 von 27 Browser-Tests fehl. Vorher lief alles nur in der
Entwicklungsumgebung.

| Test                         | Ursache                                                                                                                                                                                                                                                               | Lösung                                                                                                      |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Bildvergleich „Insel am Tag“ | Das Wolken-Rauschen im Himmel-Shader beruht auf `fract(sin(x) * 43758)`. `sin()` liefert für große `x` auf verschiedenen Prozessoren leicht andere Werte, der Himmel sah deshalb auf jedem Rechner anders aus. Abseits des Himmels wichen die Bilder nur um 0,1 % ab. | Der Bildvergleich zeichnet ohne Wolken, Referenzbilder neu erzeugt. Geprüft werden Insel, Licht und Wasser. |
| Kamera am Bildschirmrand     | Der Test maß direkt nach der Mausbewegung, ob die Kamera stillsteht. Auf dem GitHub-Rechner bewegte sie sich in diesem Moment noch.                                                                                                                                   | Der Test wartet, bis die Kamera zur Ruhe kommt, und prüft dann, dass sie stehen bleibt.                     |

Dabei gefunden: Die Kamera ließ sich endlos aufs offene Meer schieben. Jetzt endet das seitliche Verschieben am
Inselrand (`rig.panLimit`); der Kamera-Test prüft das mit.

Außerdem meldete `npm audit` vor dem Hochladen zwei neue kritische Lücken in Entwicklungswerkzeugen (`vite`,
`cross-spawn`). `npm audit fix` hat sie innerhalb der erlaubten Versionen behoben.

Im zweiten Lauf waren alle Tests grün, aber der Trivy-Scan stoppte die Pipeline: 77 hohe und kritische Lücken
im Container-Image, alle in Systembibliotheken des Basis-Images (busybox, curl, brotli …), keine im Spielcode.
Ursache: `nginx-unprivileged:1.29-alpine` wird nicht mehr gepflegt. Lösung: Basis-Image `1.31-alpine` und
`apk upgrade` beim Bauen, damit auch Updates ankommen, die nach dem Basis-Image erschienen sind. Genau dafür ist
der Scan da: Ein Image, das gestern sauber war, kann heute bekannte Lücken haben.

### Grafik-Update und ein alter Timing-Fehler

Die Grafik (Küste, Inseln im Hintergrund, Flugzeug, Ausrüstung der Würmer) hat ChatGPT überarbeitet, als eigene Verzweigung `grafik-update` mit eigenen Tests. Die Pipeline war auf der Verzweigung und im Pull Request #12 grün, nach dem Merge auf `main` aber rot: Zwei Browser-Tests sahen nach einem Rundenwechsel noch den alten Wurm als aktiv. Ursache war ein Fehler im Spielkern, den es seit dem Umbau zu `World` gab: Der Rundenwechsel wurde am Ende eines Rechenschritts gesetzt, `world.active` aber erst am Anfang des nächsten. Endete ein Bild genau dazwischen, passte beides für ein Bild nicht zusammen. Mit der neuen Grafik ändert sich das Timing der Bilder, deshalb fiel es jetzt auf. Lösung: Der Spielkern übernimmt den Rundenwechsel sofort im selben Schritt. Ein neuer Unit-Test prüft das ohne Browser und schlägt mit dem alten Code fehl.

## Versionen 1.8 bis 1.20

> Dieser Abschnitt ist am 23.12.2026 nachträglich mit Claude entstanden. Grundlage sind Commits, Code, Tests und
> README. Wo dort kein Grund für eine Entscheidung steht, steht hier auch keiner.

Die Grafikstufen bis 1.7 (Pull Request #12) beschreibt [grafikstufen.md](grafikstufen.md).

### Wer was programmiert hat

Der Einsatz von KI ist in diesem Projekt ausdrücklich vorgesehen. Ich gebe Ziele und Reihenfolge vor,
spiele jede Version selbst und entscheide über die Freigabe. Den Code schreibt die KI.

| Abschnitt             | Werkzeug                                                   |
| --------------------- | ---------------------------------------------------------- |
| Schritt 1 bis Paket 4 | Claude                                                     |
| Grafikstufen bis 1.7  | ChatGPT, der Timing-Fehler danach wurde mit Claude behoben |
| 1.8 bis 1.20          | ChatGPT                                                    |
| 1.21.1 und 1.21.2     | ChatGPT, 1.21.2 vor der Übernahme von Claude geprüft       |
| ab 1.21.3             | Claude                                                     |

### Entwicklung der Tests

Alle Versionen nachträglich ausgeführt (Unit-Tests) bzw. aufgelistet (Browser-Tests).

| Version | Datum  | Pull Request | Unit-Tests | Browser-Tests |
| ------- | ------ | -----------: | ---------: | ------------: |
| 1.7     | 19.12. |          #12 |        156 |            33 |
| 1.8     | 19.12. |          #13 |        159 |            34 |
| 1.9     | 19.12. |          #14 |        163 |            36 |
| 1.9.1   | 19.12. |          #15 |        163 |            37 |
| 1.10    | 19.12. |          #16 |        165 |            38 |
| 1.10.1  | 20.12. |          #17 |        167 |            39 |
| 1.11    | 20.12. |          #18 |        171 |            40 |
| 1.12    | 20.12. |          #19 |        171 |            41 |
| 1.13    | 20.12. |          #20 |        174 |            42 |
| 1.14    | 20.12. |          #21 |        177 |            43 |
| 1.15    | 20.12. |          #22 |        180 |            44 |
| 1.16    | 20.12. |          #23 |        181 |            45 |
| 1.17    | 21.12. |          #24 |        184 |            47 |
| 1.18    | 21.12. |          #25 |        184 |            48 |
| 1.19    | 21.12. |          #26 |        185 |            50 |
| 1.20    | 21.12. |          #27 |        192 |            51 |

### 1.8 – Explosionen und Spezialeffekte (`src/impact.js`)

**Umgesetzt.** Jede Waffe hat ein eigenes optisches Profil mit Farbe, Funkenzahl und Rauch. Dazu kommen
Druckwellenringe, Gischt beim Einschlag ins Wasser und Leuchtspuren hinter Geschossen.

**Entscheidung.** Der Spielkern meldet mit jeder Explosion nur, welche Waffe sie ausgelöst hat. Das Aussehen legt
allein `impact.js` fest, Reichweite und Schaden bleiben im Kern. Alle Funken teilen sich einen festen
Vorrat von 320 Teilchen in einem gemeinsamen Zeichenaufruf. Bei Kettenreaktionen werden die ältesten Plätze
wiederverwendet, so bleibt der Aufwand begrenzt.

**Prüfung.** Der Browser-Test stellt sicher, dass ausklingende Effekte den nächsten Zug nicht aufhalten.

### 1.9 – Dynamische Kamera (`src/camera-framing.js`)

**Umgesetzt.** Die Kamera schaut dem Geschoss in Flugrichtung voraus und passt den Abstand an Geschwindigkeit,
Explosionsgröße und Fensterformat an. Das Wackeln nimmt mit der Entfernung zum Einschlag ab. Zur Wahl stehen
Dynamisch, Klassisch und Ruhig.

**Entscheidung.** Die Berechnung des Bildausschnitts steht als reine Funktionen in einem eigenen Modul und ist ohne
Browser testbar. Meldet das System reduzierte Bewegung, ist Ruhig voreingestellt: keine automatische
Schusskamera, kein Wackeln.

**Prüfung.** Getestet sind Vorausblick, Mindesthöhe über dem Gelände und die Rückgabe der Kontrolle an den Spieler.

### 1.9.1 – Umbenennung in Inselduell3D

**Entscheidung.** Aus „Worms 3D“ wurde Inselduell3D, damit der Name keine fremden Namensrechte berührt.

**Umgesetzt.** Name in Spiel, Repository, Container, Azure-Vorlage und Dokumentation geändert. Einstellungen, die der
Browser noch unter dem alten Namen gespeichert hat, liest das Spiel weiterhin.

**Prüfung.** Ein Browser-Test lädt alte Einstellungen und prüft, dass neue Werte Vorrang haben.

### 1.10 – KI, Waffenbalance und Partiedauer

**Umgesetzt.** Lebenspunkte (100, 150, 200) und Beginn der Flut (Zug 12, 20, 30) sind im Startmenü wählbar. Der
Standard stieg von 100 auf 150 Lebenspunkte und von Zug 12 auf 20. Eine Bombe des Luftschlags richtet höchstens 15 statt
20 Schadenspunkte an.

**Entscheidung.** Die KI spart den Luftschlag in ihren ersten beiden Zügen auf und wertet die zuletzt benutzte Waffe
etwas ab. Beides sind Abzüge in der Bewertung und keine Verbote: Ein klar besserer Treffer gewinnt trotzdem.

**Prüfung.** Der Unit-Test vergleicht die Bewertung mehrerer Waffen vor und nach dem zweiten Zug.

### 1.10.1 – Chorbombe und grafisches Waffenmenü (`src/choir.js`)

**Umgesetzt.** Neue Waffe: Sie haftet an Land, ein Chor setzt ein, nach drei Sekunden explodiert sie. Im Wasser versinkt sie.
Jedes Team hat eine. Das Waffenmenü ist mit Pfeiltasten und Enter bedienbar und überspringt leere Waffen.

**Entscheidung.** Spiel und KI benutzen dieselbe Funktion für die Flugbahn. Die KI trifft deshalb genau den Punkt, den sie
vorausberechnet hat.

**Prüfung.** Der Unit-Test vergleicht den Haftpunkt aus Spiel und Vorausberechnung am Hang.

### 1.11 – Charakteranimationen (`src/motion.js`)

**Umgesetzt.** Schrittwelle, Ausholen beim Wurf, Rückstoß je Waffe, Ducken bei Explosionen und ein gesenkter Kopf
bei null Lebenspunkten.

**Entscheidung.** Die Posen entstehen nur aus Spielzustand und Spielzeit und wirken nicht zurück. Trefferbereiche und
Flugbahnen bleiben gleich. Die Schrittwelle folgt dem zurückgelegten Weg, an einer Wand läuft die Figur also nicht
auf der Stelle.

**Prüfung.** Unit-Tests für Schrittphase, Rückstoß und reduzierte Bewegung, ein Browser-Test für den Wurf.

### 1.12 – Benutzeroberfläche und Hauptmenü (`src/interface.css`)

**Umgesetzt.** Neues Aussehen für Menüs und Anzeige, Summe der Lebenspunkte je Team, Windpfeil. Auf kleinen Bildschirmen
scrollen nur die Einstellungen, der Startknopf bleibt sichtbar.

**Prüfung.** Ein Browser-Test bedient das Menü bei 360 Pixeln Breite nur mit der Tastatur und prüft, dass sich
Teamanzeige und Einstellungsleiste nicht überdecken.

### 1.13 – Sound und Atmosphäre (`src/soundscape.js`)

**Umgesetzt.** Eigene Menümusik, Brandung und Wind je nach Landschaft und Windstärke. Musik, Umgebung und Effekte sind
getrennt regelbar.

**Entscheidung.** Die Musik wird einmal als Klangdaten berechnet und dann als Schleife abgespielt. Dadurch hängt ihr Takt
nicht von der Bildrate ab.

**Prüfung.** Unit-Tests für Pegel, Windverhalten und einen Übergang der Schleife ohne Sprung.

### 1.14 – Landschaften (`src/themes.js`, `src/biomes.js`)

**Umgesetzt.** Tropen, Vulkan und Felsen kommen zu Wiese, Wüste und Winter dazu, außerdem die Wahl „Zufall“.

**Entscheidung.** Die Dekoration nutzt einen eigenen Zufallsgenerator. So verändert sie den Ablauf einer Partie mit festem
Startwert nicht. Sie bietet keine Deckung.

**Prüfung.** Getestet sind trockene, getrennte Startplätze für vier volle Teams auf jeder Landschaft und eine
wiederholbare Zufallswahl.

### 1.15 – Performance und Teststabilität (`src/body.js`)

**Umgesetzt.** Die 14 Kugeln eines Wurmkörpers werden gemeinsam gezeichnet. Nach Explosionen überträgt das Gelände nur die
geänderten Bereiche, und zwar gesammelt.

**Ergebnis.** 160 statt 368 Zeichenaufrufe bei gleicher Zahl an Dreiecken, ein Bazooka-Krater dauert 0,55 statt 1,06 ms.
Messbedingungen und Einschränkungen stehen in der README. Eine feste Steigerung der Bildrate folgt daraus nicht.

**Gefundene Testprobleme.** Der Windtest wertete Teilchen, die am Rand des Feldes umspringen, als falsch bewegt. Er misst jetzt die
kürzeste gerichtete Strecke und verlangt, dass sich alle Teilchen richtig bewegen statt nur 70 Prozent. Die
Bildtests lesen das Bild jetzt direkt nach dem Zeichnen aus. Referenzbilder und Toleranzen blieben gleich.

### 1.16 – Grafischer Feinschliff und Kameraführung

**Problem.** Schon die Auswahl von Luftschlag oder Teleporter bewegte die Kamera zum vorgegebenen Ziel.

**Entscheidung.** `launcher.js` unterscheidet jetzt zwischen vorgegebenem und bewusst gesetztem Ziel. Erst wenn der Spieler
die Markierung verschiebt, folgt die Kamera.

**Umgesetzt.** Außerdem Bodendetails für alle sechs Landschaften und dunkle Namensschilder mit Teamfarbe.

**Prüfung.** Der Browser-Test vergleicht die vollständige Kameraposition vor und nach der Waffenwahl.

### 1.17 – Tutorial, Training und Endstand (`src/practice.js`)

**Umgesetzt.** Tutorial mit drei Aufgaben, Freies Training mit unbegrenzter Munition und Zeit, wählbare Zugzeit,
ausführlicher Endstand. Der höchste Granatenschaden stieg von 45 auf 47.

**Nachbesserung.** Die neuen Knöpfe veränderten die Reihenfolge beim Weiterschalten mit Tab. Der vorhandene Test wurde
dafür in einem eigenen Commit um die beiden Knöpfe ergänzt.

### 1.18 – Geländetexturen (`src/meadow.js`)

**Umgesetzt.** Unregelmäßige Risse ersetzen die waagerechten Bänder am Fels, feine Details verblassen in der Ferne.

**Entscheidung.** Die Struktur entsteht im Shader aus der Position auf der Insel und nicht aus Bilddateien. Deshalb bekommen auch
frisch gesprengte Hänge sofort die passende Oberfläche.

**Prüfung.** Drittes Referenzbild „Felshang“ mit fester Kamera. Die beiden älteren blieben unverändert.

### 1.19 – Intro (`src/intro.js`)

**Umgesetzt.** Kameraflug von rund 20 Sekunden über die Insel bis zum Titel, einmal je Browser-Tab.

**Entscheidung.** Das Intro läuft in der echten Spielszene und nicht als Video. Es startet stumm und entfällt bei reduzierter
Bewegung. Die Explosion darin ist nur ein Effekt.

**Prüfung.** Der Browser-Test stellt sicher, dass Zeit, Lebenspunkte und Gelände durch das Intro unverändert bleiben.

### 1.20 – Qualitätssicherung

**Gefundene Probleme.** Sperrt der Browser den Speicher oder fehlt ein Audiogerät, konnte der Start scheitern. Außerdem speicherte
jede Änderung an der Barrierefreiheit alle Optionen auf einmal, auch die vom System übernommenen.

**Umgesetzt.** Das Spiel startet auch ohne Speicher und Ton. Gespeichert wird nur noch, was der Spieler selbst geändert
hat. Bricht ein Balance-Versuch ab, werden die Waffenwerte zurückgesetzt.

**Prüfung.** Je Landschaft spielt die KI eine vollständige Partie ohne Browser, die innerhalb von 60 Zügen enden muss.

## Versionen ab 1.21

### 1.21.1 – Sicht im Krater

**Problem.** Hinter einem hohen Kraterrand waren teils nur Name und Fadenkreuz zu sehen.

**Entscheidung.** Die Darstellung prüft drei Sichtlinien zum aktiven Wurm. Sind mindestens zwei
verdeckt, lässt der Geländeshader im Vordergrund lokal Pixel aus. Am Rand wird das Raster dichter.

**Warum.** Die Kamera behält ihren Blickwinkel. Das Höhenfeld bleibt für Kollisionen, Zielauswahl
und KI erhalten. Die Spiegelkamera zeichnet weiterhin das vollständige Gelände.

**Prüfung.** Unit-Tests unterscheiden Kraterrand, Ebene und rückwärtigen Hang. Der Browsertest
erzeugt bei Startwert 4242 einen Krater und vergleicht den Bildausschnitt mit und ohne Figur,
jeweils bei ein- und ausgeschalteter Kratersicht.

### 1.21.2 – Sanfte Kratersicht

**Problem.** An einer Kraterkante konnte das Sichtfenster abrupt auf- und zugehen.

**Entscheidung.** Die Darstellung verändert über 0,2 Sekunden den Anteil der ausgelassenen
Pixel im vorhandenen Raster. Bei einem Richtungswechsel bleibt der Zwischenstand erhalten.
Bei reduzierter Bewegung und im Kamerastil „Ruhig“ entfällt der Übergang.

**Warum.** Die Zeit zwischen den Bildern hält die Dauer unabhängig von der Bildrate und
der Zeitlupe. Beim Wechsel der aktiven Figur beginnt die Berechnung von vorn.

**Prüfung.** Unit-Tests prüfen die Dauer und Richtungswechsel. Der Browsertest vergleicht
die Bildpunkte im Krater nach 100 und 200 Millisekunden sowie bei reduzierter Bewegung.

### 1.21.3 – Flackern in der Übersicht

**Problem.** In der Übersicht (Taste 3) verschwand immer wieder für einzelne Bilder die ganze
3D-Szene, nur die Anzeige blieb stehen. Aufgefallen ist es beim Spieltest von 1.21.2, der Fehler
war aber schon in 1.21.1 vorhanden. Ohne Bloom trat er nicht auf.

**Ursache.** Der Wasser-Shader berechnet aus Wellennormale und Blickrichtung ein Skalarprodukt, das
höchstens 1 sein darf. Durch Rundung kann es knapp darüber liegen, wenn die Kamera senkrecht
aufs Wasser schaut. `pow(1.0 - ndv, 5.0)` rechnet dann mit einer negativen Basis, das Ergebnis ist
nicht definiert und kann NaN sein. Bloom zeichnet das Bild mehrfach weich und verteilt einen
solchen Bildpunkt über das ganze Bild.

**Entscheidung.** `clamp(…, 0.0, 1.0)` statt `max(…, 0.0)` im Wasser-Shader.

**Warum.** Die Korrektur sitzt an der Ursache. Bloom abzuschalten hätte den Fehler nur versteckt.
Für gültige Werte ändert sich nichts.

**Prüfung.** Die Software-Grafik der Tests löst den Rundungsfehler nicht zuverlässig aus. Der
Browsertest verlängert deshalb den Blickvektor gezielt um ein Hunderttausendstel und zählt leere
Pixel. Mit dem alten Code ist das ganze Bild leer, mit der Korrektur kein Pixel.

### 1.21.4 – Kein Blick durch den Boden

**Problem.** Im Sichtfenster des Kraters erschien neben der Figur manchmal eine helle Fläche.
Aufgefallen ist sie beim Online-Test von 1.21.2, vorhanden war sie seit 1.21.1.

**Ursache.** Der Ausschnitt endete unten waagerecht auf Höhe der Füße. An einem Hang liegt der Boden
neben der Figur höher. Dort wurde Gelände ausgelassen, hinter dem Erde und kein freier Krater
liegt. Das Gelände ist nur eine Oberfläche ohne Inneres, deshalb sah man durch die Insel
hindurch Meer und Himmel. Bloom ließ helle Stellen zusätzlich leuchten.

**Entscheidung.** `floorLine` bestimmt neun Bodenhöhen neben der Figur und rechnet sie in
Bildschirmkoordinaten um. Der Shader verbindet sie und lässt das Gelände unter dieser Linie stehen.

**Warum.** Ein Sehstrahl, der an der Figur über dem Boden ankommt, trifft danach wieder auf eine
Oberseite des Geländes. Kommt er darunter an, verläuft er in der Erde. Die Alternative, die
Unterseite des Geländes mitzuzeichnen, ergab statt des Lochs eine dunkle Fläche. Eine Begrenzung
des Blickwinkels hätte das Loch in der Seitenansicht nicht behoben.

**Prüfung.** Unit-Tests prüfen die Linie auf ebenem Boden und am Hang. Der Browsertest stellt die Figur
an zwei Kraterwände und zählt Pixel, deren Sehstrahl durch Erde führt. Mit dem alten Code waren es
in der ersten Szene 569, jetzt keiner. Eine einmalige Messung in vier Landschaften mit 94 Szenen
ergab vorher 19.115 solcher Pixel, danach einen.

### 1.21.5 – Quellenangabe für den Chorklang

**Problem.** Die Chorbombe nutzt seit 1.10.1 eine fremde Aufnahme unter CC BY 4.0. Urheber, Lizenz und
Bearbeitung standen weder im Repository noch im Spiel.

**Entscheidung.** Das Pausenmenü bekommt unter der Steuerung den Abschnitt „Quellen“ mit direkten Links,
die README eine Tabelle mit Herkunft und Bearbeitung.

**Warum.** Die Lizenz erlaubt die Nutzung nur mit Namensnennung und Hinweis auf Änderungen. Der Anbieter
bittet außerdem um die Nennung des Chors und einen direkten Link. Im Spiel ist die Angabe auch
für alle sichtbar, die das Repository nicht kennen. Die Links öffnen einen neuen Tab, damit
die laufende Partie erhalten bleibt.

**Dabei angepasst.** Tab und Enter funktionierten im Menü nur bei Knöpfen. Jetzt gilt das auch für Links.

**Prüfung.** Die Angaben sind mit der Originalseite auf Freesound abgeglichen. Der Browsertest prüft Text
und Adressen und erreicht beide Links nur mit der Tastatur.

### Dokumentation aufgeräumt (nach 1.21.5)

**Problem.** `START.md` beschrieb noch Version 1.7, die README nannte alte Testzahlen und 19 Dateien fehlten in der
Projektstruktur. Im Tagebuch fehlten die Versionen 1.8 bis 1.20.

**Entscheidung.** `START.md` ist jetzt eine kurze Anleitung zum aktuellen Stand. Die früheren Anleitungen stehen
unverändert in [grafikstufen.md](grafikstufen.md). Die fehlenden Tagebucheinträge sind als nachträglich gekennzeichnet.

### 1.21.6 – Bewuchs im Sichtfenster

**Problem.** Im Spieltest von 1.21.2 schwebten Steine und Gras im geöffneten Sichtfenster vor der Figur. Sie
sind eigene Objekte, der Ausschnitt galt nur für das Gelände. Nachgerechnet betraf das 43 von 1.730
Kraterszenen, auf der Wiese rund 6 Prozent.

**Entscheidung.** Gelände und Bewuchs setzen denselben Shader-Baustein ein (`addAperture`) und teilen sich dessen Werte.
Form, Bodenlinie und Übergang stimmen dadurch immer überein.

**Warum.** Einzelne Steine auf der CPU auszublenden hätte eine zweite Berechnung des Ausschnitts gebraucht und
keinen weichen Rand erlaubt.

**Worauf zu achten war.** Three.js verwendet Shader mit gleichem Schlüssel gemeinsam. Das Gras hat einen eigenen Shader
für den Wind, deshalb enthält der Schlüssel jetzt den Quelltext der jeweiligen Anpassung. Der Bewuchs wird
nach dem Gelände gezeichnet, weil erst dort feststeht, ob der Ausschnitt für diese Kamera offen ist.
Die Wasserspiegelung zeigt ihn weiterhin vollständig.

**Prüfung.** Zwei Browser-Tests (Wiese, Vulkan) zählen Pixel des Bewuchses vor der Figur: vorher 357 und 315, jetzt keiner,
daneben bleibt er sichtbar. Ein Unit-Test prüft, dass sich nur das Gras im Wind bewegt. Die Referenzbilder sind unverändert.

**Grenze.** Schatten ausgeblendeter Steine bleiben sichtbar, wie beim Gelände.

### 1.21.7 – Schalter für die freie Sicht

**Ziel.** Das Sichtfenster soll abschaltbar sein, zum Beispiel um den Effekt in der Präsentation mit und ohne zu zeigen.

**Entscheidung.** Der Schalter „Freie Sicht im Krater“ steht bei den Kameraeinstellungen und nutzt denselben Speicherweg wie
der Kamerastil. Gespeichert wird er erst, wenn man ihn ändert. Ältere Profile ohne diesen Wert behalten
den Standard „an“.

**Prüfung.** Der Browser-Test startet mit einem älteren Profil, schaltet das Fenster aus und wieder ein, lädt die Seite neu und
prüft, dass die Wahl und die alten Werte erhalten bleiben.

**Beobachtung aus dem Spieltest.** In einer Partie „Nur KI“ blieb die Sicht nach dem Einschalten blockiert, im Training
funktionierte der Schalter. Das Fenster ist geschlossen, solange die Kamera einem Schuss folgt, den Einschlag zeigt
oder zurückfährt. Die KI zielt nur kurz, deshalb ist das vermutlich der Grund. Vollständig nachgemessen ist es nicht.
Das Verhalten bleibt so, gezeigt wird der Effekt im Training.

### 1.21.8 – Seil immer loslassen

**Problem.** Wer am Ninja-Seil hing und mit Tab oder im Waffenmenü die Waffe wechselte, konnte das Seil nicht mehr
loslassen. Die Leertaste blieb ohne Wirkung, bis wieder das Seil gewählt war.

**Ursache.** Die Steuerung fragte, ob das Seil die gewählte Waffe ist. Entscheidend ist aber, ob die Figur am Seil hängt.

**Entscheidung.** Die Bedingung in `controls.js` prüft jetzt beides. Am Seil löst die Leertaste immer zuerst das Seil,
geschossen wird erst wieder vom Boden aus.

**Warum.** Den Waffenwechsel am Seil zu sperren hätte den Fehler auch behoben, aber eine vorhandene Möglichkeit genommen.
Seilphysik, Munition und KI sind unverändert.

**Prüfung.** `controls.js` hat jetzt eigene Unit-Tests: Loslassen mit jeder Waffe ohne Schuss, nach Tab und in der
Rückzugszeit, keine Wirkung im KI-Zug, normales Feuern ohne Seil. Ein Browser-Test wechselt am Seil die Waffe und lässt
los. Mit dem alten Code scheitern die Tests zum Loslassen.

### Bildvergleich wartet auf das erste Bild (nach 1.21.8)

**Problem.** Nach dem Zusammenführen von 1.21.8 scheiterte auf GitHub der Bildvergleich „Insel am Tag“ mit 5.555 abweichenden
Pixeln (1,07 %, erlaubt sind 0,5 %). Im Pull Request war derselbe Code grün. Veröffentlicht wurde dadurch nichts.

**Ursache.** Im Testbericht fehlten Fadenkreuz und Flugbahn, und der Himmel war leicht verschoben. Beides stellt erst die
Spielschleife ein. Der Test hält sie für das Foto an, wartete aber nicht, bis nach dem Start ein Bild gezeichnet war.
Ob das passte, hing vom Tempo des Rechners ab. Die erste Vermutung, eine andere Rundung des Prozessors, war falsch:
Sie erklärt nur wenige Pixel.

**Entscheidung.** Der Test wartet jetzt, bis das neue Spiel mindestens ein Bild gezeichnet hat. Referenzbilder und
Toleranzen sind unverändert, am Spiel selbst wurde nichts geändert.

**Warum.** Eine höhere Toleranz hätte den Fehler verdeckt und echte Grafikfehler durchgelassen.

**Prüfung.** Mit künstlich um 4 Sekunden verzögerten Spielbildern scheiterte beim alten Test genau dieser Vergleich, die beiden
anderen blieben grün. Mit der Korrektur bestehen alle drei.
