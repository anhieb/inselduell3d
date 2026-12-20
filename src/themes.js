// ---------------------------------------------------------------------------
// Gelände-Themen: dieselbe Insel-Erzeugung, andere Farben, Form und Wasserfarbe.
//
// Ein Thema ist nur Daten. terrain.js liest die Farben (palette) und die Form (shape),
// water.js die Wasserfarben. Das Relief ergänzt die Grundform.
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
    shape: { amp: 1, rough: 1, profile: 'meadow' },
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
    shape: { amp: 0.72, rough: 0.45, profile: 'dunes' },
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
    shape: { amp: 1.12, rough: 0.7, profile: 'snow' },
    water: { deep: '#0b2c44', shallow: '#3f7f9e' },
  },
  Tropen: {
    palette: {
      grassA: '#309552',
      grassB: '#90ce47',
      sand: '#ffe7ac',
      seabed: '#a5b990',
      rock: '#966345',
      dirt: '#70432b',
      soot: '#24160f',
      deep: '#05698b',
    },
    shape: { amp: 0.65, rough: 0.55, profile: 'lagoon' },
    water: { deep: '#05698b', shallow: '#16d8be' },
  },
  Vulkan: {
    palette: {
      grassA: '#574753',
      grassB: '#786366',
      sand: '#a67b60',
      seabed: '#483842',
      rock: '#403646',
      dirt: '#522f31',
      soot: '#17111d',
      deep: '#202942',
    },
    shape: { amp: 0.91, rough: 0.85, profile: 'caldera' },
    water: { deep: '#202942', shallow: '#677886' },
  },
  Felsen: {
    palette: {
      grassA: '#859646',
      grassB: '#b2b968',
      sand: '#c4ad85',
      seabed: '#747272',
      rock: '#706879',
      dirt: '#584c48',
      soot: '#221b21',
      deep: '#133752',
    },
    shape: { amp: 1.04, rough: 0.64, profile: 'mesa' },
    water: { deep: '#133752', shallow: '#488e92' },
  },
};

export const THEME_NAMES = Object.keys(THEMES);
export const THEME_OPTIONS = [...THEME_NAMES, 'Zufall'];

// Eigene Seed-Mischung, damit die Wahl weder Wind noch Startplätze beeinflusst.
export function resolveTheme(choice, seed) {
  if (choice !== 'Zufall') return THEME_NAMES.includes(choice) ? choice : 'Wiese';
  const mixed = Math.imul(seed ^ 0x71a1, 0x9e3779b1) >>> 0;
  return THEME_NAMES[Math.floor((mixed / 4294967296) * THEME_NAMES.length)];
}

/**
 * Thema nach Name, unbekannte Namen ergeben "Wiese".
 * @param {string} name
 */
export function themeFor(name) {
  return THEMES[/** @type {keyof typeof THEMES} */ (name)] ?? THEMES.Wiese;
}
