// Gemeinsame Hilfsfunktionen für die End-to-End-Tests.
import { expect } from '@playwright/test';

/**
 * Einstellungen für die Browser-Tests: weniger Zufall, kürzere Wartezeiten.
 * Ohne Grafikkarte läuft das Spiel hier mit etwa 2-4 Bildern pro Sekunde (halbe Auflösung). Jede Sekunde Spielzeit
 * kostet dann 5 bis 10 Sekunden echte Zeit, und zufällige Minen oder Kisten machen Abläufe
 * unvorhersehbar. Tests, die eine dieser Funktionen prüfen, schalten sie gezielt wieder ein.
 */
export const TEST_SETTINGS = {
  rules: { retreatTime: 1 },
  mines: { count: 0 },
  barrels: { count: 0 },
  crates: { chance: 0 },
  weapons: { dynamite: { ammo: 0 } }, // KI würde sonst manchmal 5 s Zünder abwarten
};

/** Zwei Einstellungs-Objekte verschachtelt zusammenführen (b gewinnt). */
function merge(a, b) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) {
    out[k] = v && typeof v === 'object' && !Array.isArray(v) ? merge(a[k] ?? {}, v) : v;
  }
  return out;
}

/** Startwert der Insel in allen Browser-Tests (?seed=…, siehe main.js). */
export const TEST_SEED = 4242;

/**
 * Seite mit Debug-Zugriff (window.game) öffnen und Fehler in der Konsole mitschreiben.
 * Statt der echten settings.json bekommt das Spiel TEST_SETTINGS (plus eigene Werte des Tests).
 * @param {import('@playwright/test').Page} page
 * Standard für Tests: halbe Render-Auflösung (Software-Grafik ist dann 1,7-mal schneller, gemessen in
 * Phase 11). Schatten sind bei Software-Grafik ohnehin aus. Ein Test kann mit query: '&scale=1' überschreiben.
 * @param {{settings?: object, query?: string}} [o] settings: zusätzliche Werte, query: z. B. '&reflect=1'
 * @returns {Promise<string[]>} Liste, in die alle Fehler laufen
 */
export async function openGame(page, { settings = {}, query = '' } = {}) {
  if (!query.includes('scale=')) query += '&scale=0.5';
  // Feste Insel für alle Tests: Auf Zufallsinseln fand ein Test manchmal keinen passenden Platz
  // (der Seil-Test ist so zweimal gescheitert). Ein Test kann mit query: '&seed=…' eine andere wählen.
  if (!query.includes('seed=')) query += `&seed=${TEST_SEED}`;
  const body = JSON.stringify(merge(TEST_SETTINGS, settings));
  await page.route('**/settings.json', (route) => route.fulfill({ contentType: 'application/json', body }));
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  await page.goto(`/?debug${query}`);
  await page.waitForFunction(() => window.game && window.game.menu.open);
  return errors;
}

/** Im Startmenü Optionen wählen und das Spiel starten. Danach ist der erste Wurm am Zug. */
export async function startFromMenu(page, { mode = 'Gegen KI', difficulty = 'mittel', worms = 2, teams = 2 } = {}) {
  const menu = page.locator('#menu');
  // Jede Zeile einzeln ansprechen: "2" gibt es bei Teams und bei Würmern pro Team
  const pick = (key, name) => menu.locator(`[data-key="${key}"]`).getByRole('button', { name, exact: true }).click();
  await pick('mode', mode);
  await pick('teams', String(teams));
  if (mode !== 'Zu zweit' || teams > 2) await pick('difficulty', difficulty);
  await pick('wormsPerTeam', String(worms));
  await menu.getByRole('button', { name: 'Spiel starten' }).click();
  await page.waitForFunction(() => !game.menu.open && game.tm.phase === 'aim' && !!game.active);
}

/** Rundenzeit sehr lang machen, damit langsame Test-Rechner nicht in ein Zeitlimit laufen. */
export async function freezeTurnTimer(page) {
  await page.evaluate(() => {
    game.tm.rules.turnTime = 9999;
    game.tm.timeLeft = 9999;
  });
}

/** Aktuelle Runde sofort beenden lassen (Zeit ablaufen) und warten, bis die nächste beginnt. */
export async function skipTurn(page) {
  const n = await page.evaluate(() => game.tm.turnNumber);
  await page.evaluate(() => (game.tm.timeLeft = 0.05));
  await page.waitForFunction((n) => game.tm.turnNumber > n || game.tm.phase === 'over', n);
}

/** Schuss per Tastatur: Leertaste halten, bis die Kraft erreicht ist, dann loslassen. */
export async function shoot(page, power = 0.5) {
  await page.keyboard.down('Space');
  await page.waitForFunction((p) => game.launcher.power >= p, power);
  await page.keyboard.up('Space');
  await page.waitForFunction(() => !!game.launcher.shot);
}

/** Lebenspunkte aller Würmer als Summe (zum Vergleichen vorher/nachher). */
export function totalHp(page) {
  return page.evaluate(() => game.worms.reduce((sum, w) => sum + w.hp, 0));
}

export function expectNoErrors(errors) {
  expect(errors, `Fehler in der Browser-Konsole:\n${errors.join('\n')}`).toEqual([]);
}
