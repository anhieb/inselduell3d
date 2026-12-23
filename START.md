# Inselduell3D – Schnellstart

Stand: Version 1.21.7

## Sofort spielen

Das Spiel läuft ohne Installation im Browser: <https://anhieb.github.io/inselduell3d/>

Nötig ist WebGL 2, also eine eingeschaltete Grafikbeschleunigung im Browser.

## Lokal starten

Voraussetzung ist Node.js 22 ab 22.12 oder Node.js 24. Im Projektordner (neben `package.json`):

```bash
npm ci
npm run dev
```

Danach die angezeigte Adresse öffnen, normalerweise <http://localhost:5173>. Beenden mit Strg + C.

## Erste Partie

1. Im Hauptmenü **Tutorial** wählen (drei kurze Aufgaben) oder gleich **Spiel starten**.
2. Mit `←` `→` laufen, mit `↑` `↓` zielen.
3. Leertaste halten lädt die Kraft auf, loslassen feuert.
4. `B` öffnet das Waffenmenü, `1` `2` `3` wechseln die Ansicht, `F` holt die Kamera zum aktiven Wurm.
5. `Esc` öffnet die Pause mit der vollständigen Steuerung und den Quellenangaben.

Im **Freien Training** gibt es unbegrenzt Zeit und Munition, `R` setzt den Versuch zurück.

## Prüfen

```bash
npx playwright install chromium   # nur einmal
npm run test:all                  # Lint, Format, Typen, Unit-Tests, Build und Browser-Tests
```

Der vollständige Lauf dauert etwa 20 Minuten, weil die Browser-Tests die Grafik per Software berechnen.
Nur die Unit-Tests: `npm test`, das dauert wenige Sekunden.

## Zum Nachstellen einer Szene

| Zusatz an der Adresse | Wirkung                                                     |
| --------------------- | ----------------------------------------------------------- |
| `?seed=4242`          | dieselbe Insel, wenn auch die Landschaft gleich gewählt ist |
| `?debug`              | Zugriff auf `game` in der Browser-Konsole, auch im Build    |

## Weiterlesen

- [README.md](README.md): Steuerung, Projektstruktur, Funktionen je Version, Quellen und Lizenzen
- [docs/projekttagebuch.md](docs/projekttagebuch.md): Entwicklung mit Entscheidungen, Fehlern und Messwerten
- [docs/grafik-und-entscheidungen.md](docs/grafik-und-entscheidungen.md): Grafikkonzepte, Architektur und Grenzen
- [docs/grafikstufen.md](docs/grafikstufen.md): frühere Anleitungen zu den Grafikstufen bis 1.7
