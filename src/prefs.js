// ---------------------------------------------------------------------------
// Einstellungen aus dem Startmenü im Browser merken (Modus, Teams, Insel, KI-Stärke, Würmer).
//
// Gespeichert wird im localStorage. Der Inhalt kommt also von außen und kann alt, verändert oder
// kaputt sein: Jeder Wert wird gegen die erlaubten Werte geprüft, sonst gilt der Standard.
// Ist der Speicher gesperrt (privates Fenster, Einstellungen des Browsers), läuft alles normal weiter,
// nur ohne Merken.
// ---------------------------------------------------------------------------

import { MODES, MAX_TEAMS } from './teams.js';
import { THEME_OPTIONS } from './themes.js';

export const MENU_KEY = 'inselduell3d-menu';

/** Erlaubte Werte je Einstellung (auch die Knöpfe im Startmenü kommen von hier). */
export const MENU_OPTIONS = {
  mode: MODES,
  teams: Array.from({ length: MAX_TEAMS - 1 }, (_, i) => i + 2),
  theme: THEME_OPTIONS,
  difficulty: ['leicht', 'mittel', 'schwer'],
  turnTime: [30, 45, 60, 90],
  maxHp: [100, 150, 200],
  suddenDeathTurn: [12, 20, 30],
  wormsPerTeam: [1, 2, 3, 4],
};

/**
 * @typedef {{mode: string, teams: number, theme: string, difficulty: string, wormsPerTeam: number, turnTime?: number, maxHp?: number, suddenDeathTurn?: number, aiLevels?: string[]}} MenuSettings
 */

/**
 * Gemerkte Einstellungen laden. Unbekannte oder ungültige Werte werden ignoriert.
 * @param {MenuSettings} defaults
 * @param {Pick<Storage, 'getItem'> | null} [storage]
 * @returns {MenuSettings}
 */
export function loadMenuSettings(defaults, storage) {
  const out = { ...defaults };
  try {
    if (storage === undefined) storage = globalThis.localStorage;
    const saved = JSON.parse(storage?.getItem(MENU_KEY) ?? storage?.getItem('worms3d-menu') ?? '{}');
    if (!saved || typeof saved !== 'object') return out;
    for (const [key, allowed] of Object.entries(MENU_OPTIONS)) {
      if (/** @type {any[]} */ (allowed).includes(saved[key])) out[key] = saved[key];
    }
    // Stärke je KI-Team: nur übernehmen, wenn jede einzelne gültig ist
    const levels = saved.aiLevels;
    if (
      Array.isArray(levels) &&
      levels.length <= MAX_TEAMS &&
      levels.every((l) => MENU_OPTIONS.difficulty.includes(l))
    ) {
      out.aiLevels = [...levels];
    }
  } catch {
    /* kaputter Inhalt oder kein Zugriff: Standardwerte */
  }
  return out;
}

/**
 * Einstellungen merken. Gibt false zurück, wenn der Speicher nicht verfügbar ist.
 * @param {MenuSettings} settings
 * @param {Pick<Storage, 'setItem'> | null} [storage]
 */
export function saveMenuSettings(settings, storage) {
  try {
    if (storage === undefined) storage = globalThis.localStorage;
    if (!storage) return false;
    const data = Object.fromEntries(Object.keys(MENU_OPTIONS).map((k) => [k, settings[k]]));
    if (settings.aiLevels) data.aiLevels = settings.aiLevels;
    storage.setItem(MENU_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}
