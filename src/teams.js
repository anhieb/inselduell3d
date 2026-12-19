// ---------------------------------------------------------------------------
// Teams für eine Partie: 2 bis 4, Mensch oder KI.
//
// Farben: angelehnt an die Palette von Okabe und Ito, die auch bei Rot-Grün-Schwäche
// unterscheidbar bleibt. Zusätzlich hat jedes Team ein eigenes Zeichen (● ▲ ■ ◆),
// damit die Zuordnung nie nur an der Farbe hängt.
// ---------------------------------------------------------------------------

export const TEAM_STYLES = [
  { color: '#3d8bff', symbol: '●', names: ['Bert', 'Kurt', 'Fritz', 'Heinz'] }, // Blau
  { color: '#ff6a3d', symbol: '▲', names: ['Bit', 'Byte', 'Pixel', 'Kernel'] }, // Zinnoberrot
  { color: '#f0e442', symbol: '■', names: ['Ada', 'Grace', 'Linus', 'Alan'] }, // Gelb
  { color: '#d98cc4', symbol: '◆', names: ['Zuse', 'Hopper', 'Turing', 'Knuth'] }, // Rosa-Violett
];

/**
 * Ein Team einer Partie. weapon und ammo ändern sich während des Spiels.
 * @typedef {object} Team
 * @property {string} name
 * @property {string} color
 * @property {string} symbol
 * @property {boolean} ai
 * @property {string[]} names Namen der Würmer
 * @property {number} [turnsPlayed] Begonnene Züge dieses Teams
 * @property {string} [lastAttack] Letzte tatsächlich abgefeuerte Angriffswaffe
 * @property {string} weapon zuletzt gewählte Waffe (wird zu Beginn jeder Runde wieder ausgewählt)
 * @property {Record<string, number>} ammo Restmunition je Waffe (Infinity = unbegrenzt)
 * @property {string} [difficulty] KI-Stärke (nur KI-Teams; sonst gilt die Vorgabe des Spielkerns)
 */

export const MODES = ['Gegen KI', 'Zu zweit', 'Nur KI'];
export const MAX_TEAMS = TEAM_STYLES.length;

/**
 * Wie viele Teams spielt ein Mensch? (Der Rest ist KI.)
 * @param {string} mode
 */
export function humanCount(mode) {
  return mode === 'Zu zweit' ? 2 : mode === 'Nur KI' ? 0 : 1;
}

/**
 * Teams für Modus und Anzahl. Menschen-Teams kommen zuerst und fangen damit an.
 * @param {string} mode 'Gegen KI' | 'Zu zweit' | 'Nur KI'
 * @param {number} count 2..4
 * @returns {Team[]}
 */
export function buildTeams(mode, count) {
  const n = Math.max(2, Math.min(MAX_TEAMS, Math.round(count) || 2));
  const humans = Math.min(humanCount(mode), n);
  const ais = n - humans;
  return TEAM_STYLES.slice(0, n).map((style, i) => {
    const ai = i >= humans;
    let name;
    if (!ai) name = humans === 1 ? 'Spieler' : `Spieler ${i + 1}`;
    else name = ais === 1 ? 'KI' : `KI ${i - humans + 1}`;
    return { name, color: style.color, symbol: style.symbol, ai, names: [...style.names], weapon: 'bazooka', ammo: {} };
  });
}

/**
 * Relative Helligkeit einer Farbe nach WCAG 2 (0 = schwarz, 1 = weiß).
 * @param {string} hex z. B. '#3d8bff'
 */
export function luminance(hex) {
  const v = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(v.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Kontrastverhältnis zweier Farben nach WCAG (1 bis 21). */
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Schriftfarbe für Text auf einer Teamfarbe: dunkel oder weiß, je nachdem, was besser lesbar ist.
 * @param {string} background
 */
export function textOn(background) {
  const dark = '#111820';
  return contrast(background, dark) >= contrast(background, '#ffffff') ? dark : '#ffffff';
}

/**
 * KI-Stärke auf die KI-Teams verteilen: das k-te KI-Team bekommt aiLevels[k], sonst die gemeinsame Stärke.
 * Menschen-Teams bleiben ohne Stärke.
 * @param {Team[]} teams
 * @param {string} difficulty gemeinsame Stärke (Standard für alle KI-Teams)
 * @param {string[]} [aiLevels] Stärke je KI-Team in der Reihenfolge der KI-Teams
 */
export function assignDifficulty(teams, difficulty, aiLevels = []) {
  let k = 0;
  for (const t of teams) {
    if (!t.ai) continue;
    t.difficulty = aiLevels[k] ?? difficulty;
    k++;
  }
  return teams;
}
