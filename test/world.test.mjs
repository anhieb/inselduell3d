import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Terrain } from '../src/terrain.js';
import { World, STEP } from '../src/world.js';
import { buildTeams } from '../src/teams.js';
import { WEAPONS } from '../src/weapons.js';

/** Partie Mensch gegen Mensch (keine KI): so steuert der Test selbst. */
function newWorld(seed = 4242, o = {}) {
  const world = new World(new Terrain({ seed }));
  world.start({ seed, teams: buildTeams('Zu zweit', 2), wormsPerTeam: 2, mines: 0, barrels: 0, crates: false, ...o });
  return world;
}

/** Zustand zum Vergleichen: Positionen, Lebenspunkte, Rundenphase */
function snapshot(world) {
  return {
    phase: world.tm.phase,
    worms: world.worms.map((w) => [w.pos.x.toFixed(6), w.pos.y.toFixed(6), w.hp]),
  };
}

test('Spielkern: gleicher Startwert ergibt dieselbe Insel, dieselben Würmer, dieselbe Runde', () => {
  const a = newWorld(77);
  const b = newWorld(77);
  const c = newWorld(78);
  a.advance(1);
  b.advance(1);
  assert.deepEqual(snapshot(a), snapshot(b));
  assert.equal(a.active?.name, b.active?.name);
  assert.notDeepEqual(snapshot(a).worms, snapshot(c).worms);
});

test('Fester Zeitschritt: Ergebnis hängt nicht von der Bildrate ab', () => {
  // Drei Rechner: 60, 20 und schwankende Bilder pro Sekunde. Der aktive Wurm läuft 2 s, springt, landet.
  const runs = [Array(120).fill(1 / 60), Array(40).fill(1 / 20), []];
  for (let t = 0; t < 2 - 1e-9;) {
    const dt = Math.min([0.011, 0.034, 0.05, 0.007][runs[2].length % 4], 2 - t);
    runs[2].push(dt);
    t += dt;
  }
  const results = runs.map((frames) => {
    const world = newWorld();
    world.advance(STEP); // erste Runde beginnt
    const w = world.active;
    w.moveDir = 1;
    for (const [i, dt] of frames.entries()) {
      if (i === Math.floor(frames.length / 2)) w.jump();
      world.advance(dt);
    }
    w.moveDir = 0;
    for (let i = 0; i < 120; i++) world.advance(STEP);
    return snapshot(world);
  });
  assert.deepEqual(results[1], results[0], '20 FPS wie 60 FPS');
  // Schwankende Bilder: Sprung fällt auf einen anderen Schritt, deshalb nur die anderen Würmer exakt
  assert.deepEqual(results[2].worms.slice(1), results[0].worms.slice(1));
  assert.ok(Math.abs(Number(results[2].worms[0][0]) - Number(results[0].worms[0][0])) < 0.2);
});

test('Spielkern: Explosion meldet Ereignisse, Tod zuerst, dann die Explosion des Wurms', () => {
  const world = newWorld();
  world.advance(STEP);
  world.takeEvents();
  const victim = world.worms.find((w) => w.team !== world.active?.team);
  assert.ok(victim);
  victim.hp = 5;
  world.detonate(victim.center, 3, 50);
  for (let i = 0; i < 300 && victim.alive; i++) world.advance(STEP);
  const types = world.takeEvents().map((e) => e.type);
  assert.equal(types[0], 'explosion');
  assert.ok(types.includes('wormDamage'));
  const death = types.indexOf('wormDeath');
  assert.ok(death > 0, 'Wurm ist aus dem Spiel');
  assert.equal(types[death + 1], 'explosion', 'danach explodiert er');
  const summary = world.stats.summary();
  assert.equal(summary.teams.find((t) => t.team === world.active?.team)?.kills, 1, 'Abschuss für das Team am Zug');
});

test('Spielkern: Fässer gehören zur Partie und gehen bei Explosionen hoch', () => {
  const world = newWorld(4242, { barrels: 3 });
  assert.equal(world.barrels.list.length, 3);
  const b = world.barrels.list[0];
  world.advance(STEP);
  world.takeEvents();
  world.detonate(b.pos.clone().add(new THREE.Vector3(0, 0.5, 0)), 3, 0);
  for (let i = 0; i < 60; i++) world.advance(STEP);
  const blasts = world.takeEvents().filter((e) => e.type === 'explosion');
  assert.ok(blasts.length >= 2, 'eigene Explosion plus Fass');
  assert.ok(blasts.some((event) => event.source === 'barrel'));
  assert.equal(world.barrels.list.includes(b), false);
});

test('Spielkern: Schuss läuft durch Launcher, Runde wechselt danach', () => {
  const world = newWorld();
  world.advance(STEP);
  const first = world.active;
  assert.ok(first);
  first.aim = 0.6;
  world.launcher.select('bazooka', first.team);
  world.launcher.startCharge(0.5, first);
  for (let i = 0; i < 90; i++) world.advance(STEP); // Aufladen auf 50 % dauert knapp eine Sekunde
  const fired = world.takeEvents().some((e) => e.type === 'fire' && e.shot.weapon === WEAPONS.bazooka);
  assert.ok(fired);
  for (let i = 0; i < 60 * 30 && world.active === first; i++) world.advance(STEP);
  assert.notEqual(world.active, first, 'nächster Wurm ist dran');
});

test('Spielkern: sobald eine Runde beginnt, ist auch der richtige Wurm aktiv (kein Bild Verzögerung)', () => {
  // Früher wechselte world.active erst im Schritt NACH dem Rundenbeginn. Endete ein Bild genau
  // dazwischen, stand die Runde schon auf "zielen", aktiv war aber noch der alte Wurm.
  const world = newWorld();
  assert.equal(world.active, world.tm.current, 'direkt nach dem Start');
  let checked = 0;
  for (let turn = 0; turn < 3; turn++) {
    const n = world.tm.turnNumber;
    world.tm.timeLeft = STEP / 2; // Runde sofort beenden
    for (let i = 0; i < 60 * 20 && world.tm.turnNumber === n; i++) world.advance(STEP);
    assert.ok(world.tm.turnNumber > n, 'neue Runde hat begonnen');
    assert.equal(world.tm.phase, 'aim');
    assert.equal(world.active, world.tm.current, `Runde ${world.tm.turnNumber}`);
    checked++;
  }
  assert.equal(checked, 3);
});

test('Partielänge gilt pro Partie, Neustart löscht die Waffenhistorie', () => {
  const world = newWorld(4242, { maxHp: 200, suddenDeathTurn: 30 });
  assert.ok(world.worms.every((w) => w.hp === 200 && w.maxHp === 200));
  assert.equal(world.tm.rules.suddenDeathTurn, 30);
  const teams = world.teams;
  assert.equal(world.active.team.turnsPlayed, 1);
  world.active.team.lastAttack = 'bazooka';
  world.start({ teams, seed: 4242, wormsPerTeam: 2, maxHp: 100, suddenDeathTurn: 12 });
  assert.ok(world.worms.every((w) => w.hp === 100 && w.maxHp === 100));
  assert.equal(world.tm.rules.suddenDeathTurn, 12);
  assert.ok(teams.every((t) => !t.lastAttack));
  assert.equal(world.active.team.turnsPlayed, 1);
});
