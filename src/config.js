import { PHYSICS } from './physics.js';
import { WORM } from './worm.js';
import { RULES } from './game.js';
import { WEAPONS } from './weapons.js';
import { GRENADE } from './grenade.js';
import { DIFFICULTY } from './ai.js';
import { AIRSTRIKE } from './airstrike.js';
import { CRATES } from './crates.js';
import { MINES } from './mines.js';
import { BARRELS } from './barrels.js';

// ---------------------------------------------------------------------------
// Externe Konfiguration: public/settings.json
//
// Die Datei wird beim Start eingelesen und überschreibt die Standardwerte im Code.
// Grundsätze:
//   - Die Standardwerte bleiben im Code. Fehlt die Datei oder ist sie kaputt,
//     startet das Spiel trotzdem (mit Standardwerten).
//   - Jeder Wert wird geprüft (Zahl? im erlaubten Bereich?). Ungültige Werte
//     werden ignoriert und als Warnung gemeldet. Ein Tippfehler legt also nie das
//     ganze Spiel lahm.
//   - Nur Zahlen gehören in die Datei. Verhalten (z.B. wie eine Waffe fliegt)
//     bleibt im Code.
//   - Schlüssel, die mit "_" beginnen, sind Kommentare (JSON kennt keine Kommentare).
//
// Technik: Die Werte werden direkt in die bestehenden Konstanten-Objekte (WORM, RULES, ...)
// geschrieben. Alle Module lesen weiterhin dieselben Objekte, nichts muss umgebaut werden.
// ---------------------------------------------------------------------------

/**
 * Erlaubte Einstellungen: Pfad -> [Zielobjekt, Schlüssel, Minimum, Maximum, nur ganze Zahlen?]
 * @type {Record<string, [Record<string, any>, string, number, number, boolean?]>}
 */
const SCHEMA = {
  'physics.gravity': [PHYSICS, 'gravity', 2, 60],

  'worm.walkSpeed': [WORM, 'walkSpeed', 0.5, 15],
  'worm.maxHp': [WORM, 'maxHp', 1, 1000],
  'worm.safeFall': [WORM, 'safeFall', 0, 50],
  'worm.fallDamagePerUnit': [WORM, 'fallDamagePerUnit', 0, 50],
  'worm.jumpHeight': [WORM.jump, 'vy', 1, 30],
  'worm.jumpDistance': [WORM.jump, 'vx', 0, 20],

  'rules.turnTime': [RULES, 'turnTime', 5, 600],
  'rules.retreatTime': [RULES, 'retreatTime', 0, 30],
  'rules.windMax': [RULES, 'windMax', 0, 20],
  'rules.suddenDeathTurn': [RULES, 'suddenDeathTurn', 1, 1000],
  'rules.waterRise': [RULES, 'waterRise', 0, 10],

  'weapons.bazooka.radius': [WEAPONS.bazooka, 'radius', 0.5, 15],
  'weapons.bazooka.damage': [WEAPONS.bazooka, 'damage', 0, 500],
  'weapons.bazooka.minSpeed': [WEAPONS.bazooka, 'minSpeed', 1, 100],
  'weapons.bazooka.maxSpeed': [WEAPONS.bazooka, 'maxSpeed', 1, 100],
  'weapons.grenade.radius': [WEAPONS.grenade, 'radius', 0.5, 15],
  'weapons.grenade.damage': [WEAPONS.grenade, 'damage', 0, 500],
  'weapons.grenade.minSpeed': [WEAPONS.grenade, 'minSpeed', 1, 100],
  'weapons.grenade.maxSpeed': [WEAPONS.grenade, 'maxSpeed', 1, 100],
  'weapons.grenade.fuse': [GRENADE, 'fuse', 0.5, 10],
  'weapons.airstrike.radius': [WEAPONS.airstrike, 'radius', 0.5, 15],
  'weapons.airstrike.damage': [WEAPONS.airstrike, 'damage', 0, 500],
  'weapons.airstrike.ammo': [WEAPONS.airstrike, 'ammo', 0, 10, true],
  'weapons.airstrike.bombs': [AIRSTRIKE, 'bombs', 1, 10, true],

  'crates.chance': [CRATES, 'chance', 0, 1],
  'crates.maxOnMap': [CRATES, 'maxOnMap', 0, 10, true],
  'crates.health': [CRATES, 'health', 0, 500],
  'crates.ammoShare': [CRATES, 'ammoShare', 0, 1],

  'mines.count': [MINES, 'count', 0, 12, true],
  'mines.radius': [MINES, 'radius', 0.5, 10],
  'mines.damage': [MINES, 'damage', 0, 200],
  'barrels.count': [BARRELS, 'count', 0, 12, true],
  'barrels.radius': [BARRELS, 'radius', 0.5, 10],
  'barrels.damage': [BARRELS, 'damage', 0, 200],

  'weapons.shotgun.damage': [WEAPONS.shotgun, 'damage', 0, 200],
  'weapons.shotgun.range': [WEAPONS.shotgun, 'range', 5, 100],
  'weapons.dynamite.radius': [WEAPONS.dynamite, 'radius', 0.5, 15],
  'weapons.dynamite.damage': [WEAPONS.dynamite, 'damage', 0, 500],
  'weapons.dynamite.ammo': [WEAPONS.dynamite, 'ammo', 0, 10, true],

  'ai.leicht.angleNoise': [DIFFICULTY.leicht, 'angleNoise', 0, 1],
  'ai.leicht.powerNoise': [DIFFICULTY.leicht, 'powerNoise', 0, 1],
  'ai.mittel.angleNoise': [DIFFICULTY.mittel, 'angleNoise', 0, 1],
  'ai.mittel.powerNoise': [DIFFICULTY.mittel, 'powerNoise', 0, 1],
  'ai.schwer.angleNoise': [DIFFICULTY.schwer, 'angleNoise', 0, 1],
  'ai.schwer.powerNoise': [DIFFICULTY.schwer, 'powerNoise', 0, 1],
};

// Standardwerte beim Laden des Moduls merken (für resetSettings, z.B. in Tests)
const DEFAULTS = Object.fromEntries(Object.entries(SCHEMA).map(([path, [obj, key]]) => [path, obj[key]]));

/** Alle Werte auf die Standardwerte aus dem Code zurücksetzen. */
export function resetSettings() {
  for (const [path, [obj, key]] of Object.entries(SCHEMA)) obj[key] = DEFAULTS[path];
  syncDerived();
}

/** Werte, die von anderen abgeleitet sind, nachziehen. */
function syncDerived() {
  WORM.gravity = PHYSICS.gravity; // der Wurm fällt mit derselben Schwerkraft wie die Geschosse
  WEAPONS.grenade.fuse = GRENADE.fuse;
}

/** Verschachteltes Objekt in Pfade zerlegen: {a:{b:1}} -> [['a.b', 1]] (Kommentare "_..." werden übersprungen). */
function flatten(obj, prefix = '') {
  const out = [];
  for (const [k, v] of Object.entries(obj)) {
    if (k.startsWith('_')) continue;
    const path = prefix ? `${prefix}.${k}` : k;
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) out.push(...flatten(v, path));
    else out.push([path, v]);
  }
  return out;
}

/**
 * Einstellungen prüfen und übernehmen.
 * @param {unknown} json bereits geparstes JSON
 * @returns {{applied: string[], warnings: string[]}}
 */
export function applySettings(json) {
  const applied = [];
  const warnings = [];
  if (json === null || typeof json !== 'object' || Array.isArray(json)) {
    return { applied, warnings: ['settings.json muss ein Objekt { ... } enthalten. Es gelten die Standardwerte.'] };
  }
  for (const [path, value] of flatten(json)) {
    const rule = SCHEMA[path];
    if (!rule) {
      warnings.push(`"${path}" ist keine bekannte Einstellung und wird ignoriert.`);
      continue;
    }
    const [obj, key, min, max, integer] = rule;
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      warnings.push(
        `"${path}" muss eine Zahl sein (ist: ${JSON.stringify(value)}). Es gilt der Standardwert ${obj[key]}.`,
      );
      continue;
    }
    if (integer && !Number.isInteger(value)) {
      warnings.push(`"${path}" muss eine ganze Zahl sein (ist: ${value}). Es gilt der Standardwert ${obj[key]}.`);
      continue;
    }
    if (value < min || value > max) {
      warnings.push(
        `"${path}" = ${value} liegt außerhalb von ${min} bis ${max}. Es gilt der Standardwert ${obj[key]}.`,
      );
      continue;
    }
    obj[key] = value;
    applied.push(path);
  }
  // Querprüfung: Mindestgeschwindigkeit darf nicht größer als die Höchstgeschwindigkeit sein
  for (const id of ['bazooka', 'grenade']) {
    const w = WEAPONS[id];
    if (w.minSpeed > w.maxSpeed) {
      warnings.push(
        `weapons.${id}: minSpeed (${w.minSpeed}) ist größer als maxSpeed (${w.maxSpeed}). Beide auf Standard zurückgesetzt.`,
      );
      w.minSpeed = DEFAULTS[`weapons.${id}.minSpeed`];
      w.maxSpeed = DEFAULTS[`weapons.${id}.maxSpeed`];
    }
  }
  syncDerived();
  return { applied, warnings };
}

/**
 * settings.json laden und anwenden. Wirft nie: Fehler werden als Warnung zurückgegeben.
 * @param {string} [url]
 */
export async function loadSettings(url = './settings.json') {
  let json;
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok)
      return { applied: [], warnings: [`${url} nicht gefunden (HTTP ${res.status}). Es gelten die Standardwerte.`] };
    json = await res.json();
  } catch (e) {
    return {
      applied: [],
      warnings: [
        `${url} konnte nicht gelesen werden (${e instanceof Error ? e.message : e}). Es gelten die Standardwerte.`,
      ],
    };
  }
  return applySettings(json);
}

/** Liste aller erlaubten Einstellungen mit Bereich (z.B. für Doku oder Tests). */
export function describeSettings() {
  return Object.entries(SCHEMA).map(([path, [obj, key, min, max]]) => ({ path, value: obj[key], min, max }));
}
