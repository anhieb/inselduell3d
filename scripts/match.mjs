// ---------------------------------------------------------------------------
// Eine komplette Partie KI gegen KI, ohne Browser und ohne Grafik.
//
// Benutzt den Spielkern (src/world.js), also genau dieselben Regeln wie das Spiel im Browser,
// inklusive Kisten, Minen und Fässern (abschaltbar mit extras: false).
// Bis Phase 12 stand hier eine eigene Kopie der Spielschleife. Sie kannte keine Fässer, und
// die Balancing-Zahlen galten damit für ein etwas anderes Spiel.
//
// Alles hängt nur vom Startwert (seed) ab. Dieselbe Partie lässt sich also wiederholen.
// ---------------------------------------------------------------------------

import { Terrain } from '../src/terrain.js';
import { WEAPONS } from '../src/weapons.js';
import { World, STEP } from '../src/world.js';
import { buildTeams } from '../src/teams.js';

/**
 * @param {object} o
 * @param {number} o.seed Insel und Zufall
 * @param {string} [o.theme] Landschaft für den Spielkern
 * @param {string[]} [o.difficulty] KI-Stärke je Team, z. B. ['mittel', 'mittel']
 * @param {number} [o.wormsPerTeam]
 * @param {number} [o.maxTurns] Abbruch, falls eine Partie nicht endet
 * @param {boolean} [o.extras] Kisten, Minen und Fässer wie im Spiel (Standard: ja)
 * @param {(weapons: Record<string, any>) => void} [o.tweak] Waffenwerte für diese Partie ändern
 */
export function playMatch({
  seed,
  theme = 'Wiese',
  difficulty = ['mittel', 'mittel'],
  wormsPerTeam = 2,
  maxTurns = 60,
  extras = true,
  tweak,
}) {
  // Flache Kopie je Waffe (nicht JSON: das machte aus Infinity = unbegrenzte Munition null)
  const saved = Object.fromEntries(Object.entries(WEAPONS).map(([id, w]) => [id, { ...w }]));
  try {
    tweak?.(WEAPONS);
    return run({ seed, theme, difficulty, wormsPerTeam, maxTurns, extras });
  } finally {
    // Waffenwerte zurücksetzen, damit die nächste Partie mit den Originalwerten beginnt
    for (const [id, w] of Object.entries(saved)) Object.assign(WEAPONS[id], w);
  }
}

function run({ seed, theme, difficulty, wormsPerTeam, maxTurns, extras }) {
  const world = new World(new Terrain({ seed }));
  const teams = buildTeams('Nur KI', difficulty.length);
  teams.forEach((t, i) => (t.difficulty = difficulty[i]));
  world.start({
    theme,
    seed,
    teams,
    wormsPerTeam,
    turnTime: 300, // Zeit spielt keine Rolle: die KI soll nie aus Zeitnot schlecht schießen
    ...(extras ? {} : { mines: 0, barrels: 0, crates: false }),
  });

  /** Schaden und Einsätze je Waffe (nur Schaden an Gegnern) */
  const weapons = {};
  const use = (id) => (weapons[id] ??= { uses: 0, shots: 0, hits: 0, damage: 0, kills: 0, selfDamage: 0 });
  let turnWeapon = null; // Waffe, mit der in dieser Runde geschossen wurde
  let turnHit = false;

  const tm = world.tm;
  let steps = 0;
  while (tm.phase !== 'over' && tm.turnNumber <= maxTurns && steps < maxTurns * 60 * 400) {
    steps++;
    world.step(STEP);
    for (const e of world.takeEvents()) {
      if (e.type === 'turnStart') {
        turnWeapon = null;
        turnHit = false;
      } else if (e.type === 'fire') {
        const id = e.shot.weapon.id;
        if (turnWeapon !== id) use(id).uses++;
        turnWeapon = id;
        use(id).shots++;
      } else if (e.type === 'wormDamage' && e.by && turnWeapon) {
        if (e.by.team !== e.worm.team) {
          use(turnWeapon).damage += e.amount;
          if (!turnHit) use(turnWeapon).hits++;
          turnHit = true;
        } else use(turnWeapon).selfDamage += e.amount;
      } else if ((e.type === 'wormDeath' || e.type === 'drown') && e.by && turnWeapon && e.by.team !== e.worm.team) {
        use(turnWeapon).kills++;
      }
    }
  }

  const summary = world.stats.summary();
  return {
    seed,
    winner: tm.winner ? teams.indexOf(tm.winner) : -1, // -1 = Unentschieden oder abgebrochen
    finished: tm.phase === 'over',
    turns: tm.turnNumber,
    teams: summary.teams.map((t) => ({ ...t, team: t.team.name })),
    weapons,
    ammoLeft: teams.map((t) => ({ ...t.ammo })),
    weaponNames: Object.fromEntries(Object.keys(WEAPONS).map((id) => [id, WEAPONS[id].name])),
  };
}
