// ---------------------------------------------------------------------------
// Gelände-Themen: dieselbe Insel-Erzeugung, andere Farben, Form und Wasserfarbe.
//
// Ein Thema ist nur Daten. terrain.js liest die Farben (palette) und die Form (shape),
// water.js die Wasserfarben. Neue Themen brauchen keinen neuen Code.
//   shape.amp    Höhe der Hügel (1 = wie bisher)
//   shape.rough  wie unruhig die Oberfläche ist (Rauschen)
//   deep         Meeresboden in der Tiefe; sollte zur Wasserfarbe passen, sonst sieht man eine Kante
// ---------------------------------------------------------------------------

export const THEMES = {
  Wiese: {
    palette: {
      grassA: '#5da64a',
      grassB: '#7cbb57',
      sand: '#d9c48a',
      seabed: '#8a8a6a',
      rock: '#8a6f50',
      dirt: '#6b4a2f',
      soot: '#1c1714',
      deep: '#0e4a63',
    },
    shape: { amp: 1, rough: 1 },
    water: { deep: '#0b4a6e', shallow: '#2aa6b4' },
  },
  Wüste: {
    palette: {
      grassA: '#d8a85e', // Dünen statt Gras
      grassB: '#e6bf7a',
      sand: '#f0dca6',
      seabed: '#b49a6a',
      rock: '#a8613d', // rötlicher Sandstein
      dirt: '#7a4a2a',
      soot: '#24160f',
      deep: '#0f5a66',
    },
    shape: { amp: 0.8, rough: 1.6 },
    water: { deep: '#0f5a66', shallow: '#3cc3b8' },
  },
  Winter: {
    palette: {
      grassA: '#e9eff6', // Schnee
      grassB: '#ffffff',
      sand: '#c6d3de', // vereister Strand
      seabed: '#6f7f8c',
      rock: '#6f7c8c',
      dirt: '#4e4a46',
      soot: '#1a1a1d',
      deep: '#0b2c44',
    },
    shape: { amp: 1.2, rough: 0.8 },
    water: { deep: '#0b2c44', shallow: '#3f7f9e' },
  },
};

export const THEME_NAMES = Object.keys(THEMES);

/**
 * Thema nach Name, unbekannte Namen ergeben "Wiese".
 * @param {string} name
 */
export function themeFor(name) {
  return THEMES[/** @type {keyof typeof THEMES} */ (name)] ?? THEMES.Wiese;
}
