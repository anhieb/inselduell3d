// ---------------------------------------------------------------------------
// Leistung der Spiellogik ohne Browser messen: npm run bench
//
// Misst die Teile, die pro Bild oder pro Ereignis auf dem Prozessor laufen:
//   Gelände   Insel erzeugen, Krater sprengen (inkl. Aktualisieren von Höhen, Normalen, Farben)
//   Physik    alle Würmer einen Frame weiterrechnen, ein Raketenflug vorausberechnet
//   KI        einen kompletten Zug planen (je Schwierigkeitsstufe, mit Laufen)
//
// Ausgegeben wird der Median und das 95-%-Quantil (p95: so lange dauern die langsamsten 5 %).
// Der Median ist robust gegen Ausreißer, p95 zeigt Ruckler.
// Zum Vergleich: Bei 60 Bildern pro Sekunde hat ein Bild 16,7 ms für alles, inklusive Zeichnen.
// ---------------------------------------------------------------------------

import * as THREE from 'three';
import { Terrain, mulberry32 } from '../src/terrain.js';
import { Worm, findSpawnPoints } from '../src/worm.js';
import { planTurn, spreadFor, launch, makeHitTest } from '../src/ai.js';
import { WEAPONS, WEAPON_ORDER } from '../src/weapons.js';
import { simulateShot } from '../src/projectile.js';
import { buildTeams } from '../src/teams.js';
import { AIM } from '../src/controls.js';

/**
 * @param {string} name
 * @param {number} runs
 * @param {(i: number) => void} fn wird gemessen
 * @param {(i: number) => void} [prepare] läuft vor jedem Durchgang, wird NICHT mitgemessen
 */
export function measure(name, runs, fn, prepare = () => {}) {
  for (let i = 0; i < Math.min(3, runs); i++) {
    prepare(i);
    fn(i); // Aufwärmen (JIT-Compiler)
  }
  const times = [];
  for (let i = 0; i < runs; i++) {
    prepare(i);
    const t0 = performance.now();
    fn(i);
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  const q = (p) => times[Math.min(times.length - 1, Math.floor(p * times.length))];
  return { name, runs, median: q(0.5), p95: q(0.95) };
}

function setup(seed, wormsPerTeam = 2, teamCount = 2) {
  const terrain = new Terrain({ seed });
  const teams = buildTeams('Nur KI', teamCount);
  const xs = findSpawnPoints(terrain, wormsPerTeam * teams.length, mulberry32(seed));
  const worms = xs.map((x, i) => new Worm({ name: `w${i}`, team: teams[i % teams.length], x, terrain }));
  return { terrain, worms };
}

export function runBench({ quick = false } = {}) {
  const n = quick ? 5 : 1;
  const rows = [];

  const t = new Terrain({ seed: 1 });
  rows.push(measure('Gelände: neue Insel erzeugen', Math.ceil(20 / n), (i) => t.generate(i + 1)));
  rows.push(
    measure(
      'Gelände: Bazooka-Krater (r 4,5)',
      Math.ceil(200 / n),
      (i) => t.explode(((i * 7) % 100) - 50, 8, 0, 4.5),
      (i) => i % 20 === 0 && t.generate(7), // Insel ab und zu erneuern (nicht mitgemessen)
    ),
  );
  rows.push(
    measure(
      'Gelände: Dynamit-Krater (r 6)',
      Math.ceil(100 / n),
      (i) => t.explode(((i * 11) % 100) - 50, 8, 0, 6),
      (i) => i % 10 === 0 && t.generate(7),
    ),
  );

  const s = setup(3, 4, 4); // 16 Würmer: das Maximum
  // Würmer in Bewegung (laufen). Alle 30 Bilder neu aufstellen (nicht mitgemessen):
  // Sonst laufen sie ins Wasser, und man misst nur noch tote Würmer.
  let walkers = s.worms;
  rows.push(
    measure(
      'Physik: 16 laufende Würmer, ein Frame',
      Math.ceil(2000 / n),
      () => {
        for (const w of walkers) w.update(1 / 60, s.terrain);
      },
      (i) => {
        if (i % 30 !== 0) return;
        walkers = setup(3, 4, 4).worms;
        for (const [k, w] of walkers.entries()) w.moveDir = k % 2 ? 1 : -1;
      },
    ),
  );
  const hit = makeHitTest(s.worms[0], s.worms);
  rows.push(
    measure('Physik: Raketenflug vorausberechnen', Math.ceil(2000 / n), (i) => {
      const { start, vel } = launch(s.worms[0], 1, 0.3 + (i % 10) * 0.08, 0.7, WEAPONS.bazooka);
      simulateShot(start, vel, s.terrain, 2, 18, hit);
    }),
  );

  const weapons = WEAPON_ORDER.filter((id) => WEAPONS[id].aiUse !== false).map((id) => WEAPONS[id]);
  /** @type {ReturnType<typeof setup>} */
  let g = setup(10);
  for (const level of ['leicht', 'mittel', 'schwer']) {
    rows.push(
      measure(
        `KI: ganzer Zug planen (${level})`,
        Math.ceil(12 / n),
        () =>
          planTurn({
            shooter: g.worms[0],
            worms: g.worms,
            terrain: g.terrain,
            wind: 1.5,
            weapons,
            aimMin: AIM.min,
            aimMax: AIM.max,
            spread: spreadFor(level),
            walk: level !== 'leicht',
          }),
        (i) => (g = setup(10 + i)),
      ),
    );
  }
  return rows;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const rows = runBench({ quick: process.argv.includes('--quick') });
  console.log(`Node ${process.version}, three.js r${THREE.REVISION}\n`);
  console.log('| Messung | Läufe | Median | p95 |');
  console.log('|---|---:|---:|---:|');
  // Sehr kleine Werte in Mikrosekunden, sonst stünde dort 0.00 ms
  const fmt = (ms) => (ms < 0.1 ? `${(ms * 1000).toFixed(1)} µs` : `${ms.toFixed(2)} ms`);
  for (const r of rows) console.log(`| ${r.name} | ${r.runs} | ${fmt(r.median)} | ${fmt(r.p95)} |`);
}
