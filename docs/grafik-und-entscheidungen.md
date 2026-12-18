# Grafikkonzepte und Entscheidungen

Ausgelagert aus der README. Für die Präsentation im Fach _Interaktive Grafikanwendungen_.

## Grafikkonzepte (für die Präsentation)

| Konzept                                                                        | Wo                                   |
| ------------------------------------------------------------------------------ | ------------------------------------ |
| Dynamisches Mesh (BufferGeometry, nur betroffene Region wird aktualisiert)     | `terrain.js` → `explode`, `_refresh` |
| Vertex-Farben aus Höhe, Steigung und Ruß                                       | `terrain.js` → `_colorFor`           |
| Eigene Normalen per zentralen Differenzen                                      | `terrain.js` → `_refresh`            |
| Ray-Marching + Bisektion statt `THREE.Raycaster`                               | `terrain.js` → `raycast`             |
| Böschungswinkel (Distanztransformation, 2 Durchläufe)                          | `terrain.js` → `_collapse`           |
| Eigene GLSL-Shader: Wasser und Himmel                                          | `water.js`, `environment.js`         |
| Schatten-Maps, Tonemapping, Nebel                                              | `environment.js`, `main.js`          |
| Instanced Rendering (500 Trümmer in einem Draw-Call)                           | `effects.js`                         |
| Partikel-Pools, additives Blending                                             | `effects.js`                         |
| Framerate-unabhängige Kamera-Glättung (`1 - exp(-rate·dt)`)                    | `camera.js`                          |
| Zeitschritt-Teilung gegen Tunneln schneller Objekte                            | `projectile.js`, `worm.js`           |
| Hierarchische Modelle (Gruppen: Position → Neigung → Blickrichtung)            | `worm.js` → `_createMesh`            |
| Prozedurale Animation (Wellenbewegung der Körpersegmente)                      | `worm.js` → `_syncMesh`              |
| Projektion 3D → Bildschirm für das HTML-HUD                                    | `hud.js` → `_toScreen`               |
| Kamera-Tracking mit erhaltenem Blickwinkel                                     | `camera.js` → `_updateTracking`      |
| Bildschirmfeste Sprites (`sizeAttenuation: false`), Ausrichtung per Quaternion | `aim.js`                             |
| Zustandsautomat für den Spielablauf, getrennt von der Grafik                   | `game.js`                            |
| KI-Suche als Generator, über mehrere Frames verteilt (max. 6 ms pro Frame)     | `ai.js`, `main.js` → `updateAi`      |
| Gleiche Physik für Spiel und Vorausberechnung (`advance`, `advanceGrenade`)    | `projectile.js`, `grenade.js`        |
| Reflexion an der Oberflächennormale (Abprallen mit Elastizität und Reibung)    | `grenade.js`                         |
| Klangsynthese: Oszillatoren, Rauschen, Filter, Hüllkurven                      | `sound.js`                           |

## Entscheidungen und Grenzen

- **Heightfield statt Voxel:** Pro Rasterpunkt gibt es genau eine Höhe. Das ist schnell und leicht zu verstehen,
  kennt aber **keine Höhlen oder Überhänge**. Eine Explosion trägt deshalb immer die ganze Spalte ab.
- **Böschungswinkel:** Damit auf Hängen keine senkrechten Schächte entstehen, rutscht Gelände nach, das neben einem
  frischen Krater steiler als `MAX_SLOPE` (63°) ist. Wert in `terrain.js`; kleiner = flachere, größere Schalen.
- **Eigene Physik:** Ballistik ist ein Zweizeiler (`v += (wind, -g)·dt`, `p += v·dt`) und gut erklärbar.
- **Kartengröße:** 160 × 44 Einheiten, Rasterweite 0,5. Gespielt wird auf der Linie `z = 0`.
  Ein Wurm ist etwa 1,8 Einheiten hoch.
