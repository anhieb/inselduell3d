import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Terrain, mulberry32 } from '../src/terrain.js';
import { Worm, WORM, findSpawnPoints } from '../src/worm.js';

const TEAM = { name: 'Test', color: '#3a7bd5' };

/** Terrain mit frei definierbarem Profil h(x) (unabhängig vom Level-Generator). */
function terrainFrom(profile) {
  const t = new Terrain({ seed: 1 });
  for (let j = 0; j < t.vz; j++) {
    for (let i = 0; i < t.vx; i++) t.heights[j * t.vx + i] = profile(-t.width / 2 + i * t.cell);
  }
  return t;
}

function run(worm, terrain, seconds, step = 1 / 60) {
  for (let t = 0; t < seconds; t += step) worm.update(step, terrain);
}

test('Wurm laeuft auf flachem Boden mit der richtigen Geschwindigkeit und bleibt am Boden', () => {
  const t = terrainFrom(() => 5);
  const w = new Worm({ name: 'A', team: TEAM, x: 0, terrain: t });
  w.moveDir = 1;
  run(w, t, 1);
  assert.ok(Math.abs(w.pos.x - WORM.walkSpeed) < 0.1, `x = ${w.pos.x}`);
  assert.equal(w.pos.y, 5);
  assert.ok(w.onGround);
  w.moveDir = -1;
  run(w, t, 0.5);
  assert.equal(w.facing, -1);
});

test('Wurm klettert flache Haenge hoch, wird von steilen Waenden blockiert', () => {
  const ramp = terrainFrom((x) => 5 + Math.max(0, x) * 0.6); // 31 Grad
  const a = new Worm({ name: 'A', team: TEAM, x: -2, terrain: ramp });
  a.moveDir = 1;
  run(a, ramp, 2);
  assert.ok(a.pos.x > 3, `blieb am Hang haengen: x = ${a.pos.x}`);
  assert.ok(Math.abs(a.pos.y - ramp.heightAt(a.pos.x, 0)) < 1e-6);

  const wall = terrainFrom((x) => (x > 2 ? 15 : 5));
  const b = new Worm({ name: 'B', team: TEAM, x: 0, terrain: wall });
  b.moveDir = 1;
  run(b, wall, 2);
  assert.ok(b.pos.x < 2, `ging durch die Wand: x = ${b.pos.x}`);
  assert.equal(b.pos.y, 5);
});

test('Wurm faellt in einen Krater, der unter ihm entsteht, und nimmt Fallschaden', () => {
  const t = terrainFrom(() => 12);
  const w = new Worm({ name: 'A', team: TEAM, x: 0, terrain: t });
  t.explode(0, 12, 0, 8); // tiefes Loch direkt unter dem Wurm
  run(w, t, 2);
  assert.ok(w.onGround);
  assert.ok(Math.abs(w.pos.y - t.heightAt(w.pos.x, 0)) < 1e-6);
  const drop = 12 - w.pos.y;
  assert.ok(drop > WORM.safeFall, `zu flach gefallen: ${drop}`);
  const expected = Math.round((drop - WORM.safeFall) * WORM.fallDamagePerUnit);
  assert.ok(Math.abs(WORM.maxHp - w.hp - expected) <= 1, `Schaden ${WORM.maxHp - w.hp}, erwartet ${expected}`);
});

test('Kleine Spruenge kosten keine Lebenspunkte und landen wieder am Boden', () => {
  const t = terrainFrom(() => 5);
  const w = new Worm({ name: 'A', team: TEAM, x: 0, terrain: t });
  assert.ok(w.jump());
  assert.equal(w.onGround, false);
  assert.equal(w.jump(), false, 'Doppelsprung in der Luft');
  let apex = 5;
  for (let n = 0; n < 300 && !w.onGround; n++) {
    w.update(1 / 60, t);
    apex = Math.max(apex, w.pos.y);
  }
  assert.ok(w.onGround);
  assert.equal(w.hp, WORM.maxHp);
  assert.ok(Math.abs(apex - (5 + WORM.jump.vy ** 2 / (2 * WORM.gravity))) < 0.15, `Scheitel ${apex}`);
  assert.ok(w.pos.x > 3, 'Sprung nach vorne zu kurz');

  const b = new Worm({ name: 'B', team: TEAM, x: 0, terrain: t });
  b.backflip();
  run(b, t, 3);
  assert.ok(b.pos.x < 0, 'Rueckwaertssalto geht nach hinten');
  assert.equal(b.facing, 1, 'Blickrichtung bleibt beim Salto');
});

test('Sprung gegen eine Wand prallt ab statt durchzugehen', () => {
  const t = terrainFrom((x) => (x > 2.5 ? 20 : 5));
  const w = new Worm({ name: 'A', team: TEAM, x: 0, terrain: t });
  w.jump();
  run(w, t, 3);
  assert.ok(w.onGround);
  assert.ok(w.pos.x < 2.5, `in der Wand gelandet: x = ${w.pos.x}`);
  assert.equal(w.pos.y, 5);
});

test('Explosion: Schaden nimmt mit dem Abstand ab, Rueckstoss weg vom Zentrum', () => {
  const t = terrainFrom(() => 5);
  const make = (x) => new Worm({ name: 'X', team: TEAM, x, terrain: t });
  const close = make(1);
  const mid = make(3.5);
  const far = make(20);
  const p = new THREE.Vector3(0, 5, 0);
  const dClose = close.applyBlast(p, 4.5, 50);
  const dMid = mid.applyBlast(p, 4.5, 50);
  const dFar = far.applyBlast(p, 4.5, 50);
  assert.ok(dClose > dMid && dMid > 0, `${dClose} > ${dMid} > 0`);
  assert.ok(dClose <= 50);
  assert.equal(dFar, 0);
  assert.ok(far.onGround);
  assert.ok(close.vel.x > 0 && close.vel.y > 0, 'Rueckstoss nach rechts oben');
  const left = make(-2);
  left.applyBlast(p, 4.5, 50);
  assert.ok(left.vel.x < 0, 'Rueckstoss nach links');
});

test('Ertrinken: Wurm im Wasser stirbt, Wurm mit 0 LP explodiert nach kurzer Pause', () => {
  const t = terrainFrom((x) => (x > 0 ? 5 : -6)); // links Meer
  const w = new Worm({ name: 'A', team: TEAM, x: 1, terrain: t });
  w.moveDir = -1;
  run(w, t, 3);
  assert.equal(w.alive, false);
  assert.equal(w.cause, 'drown');
  assert.ok(w.takeEvents().some((e) => e.type === 'death' && e.cause === 'drown'));

  const b = new Worm({ name: 'B', team: TEAM, x: 10, terrain: t });
  assert.equal(b.damage(250), b.maxHp, 'gemeldet wird nur der echte Verlust');
  assert.equal(b.hp, 0);
  assert.equal(b.damage(10), 0, 'bei 0 Lebenspunkten kein weiterer Schaden');
  assert.ok(b.alive, 'stirbt nicht sofort');
  b.moveDir = 1;
  run(b, t, 0.5);
  assert.equal(b.pos.x, 10, 'toter Wurm laeuft nicht');
  run(b, t, 1);
  assert.equal(b.alive, false);
  assert.equal(b.cause, 'hp');
});

test('Startplaetze: trocken, flach genug, mit Abstand, deterministisch', () => {
  for (const seed of [1, 7, 42, 999]) {
    const t = new Terrain({ seed });
    const xs = findSpawnPoints(t, 4, mulberry32(seed));
    assert.deepEqual(xs, findSpawnPoints(t, 4, mulberry32(seed)));
    assert.equal(xs.length, 4);
    for (let i = 0; i < xs.length; i++) {
      assert.ok(t.heightAt(xs[i], 0) > t.waterLevel + 1, `seed ${seed}: Wurm im Wasser`);
      if (i > 0) assert.ok(xs[i] - xs[i - 1] >= 3, `seed ${seed}: zu eng`);
    }
    // Würmer stehen nach dem Spawn stabil (rutschen nicht weg)
    const w = new Worm({ name: 'A', team: TEAM, x: xs[0], terrain: t });
    run(w, t, 1);
    assert.ok(Math.abs(w.pos.x - xs[0]) < 0.01, `seed ${seed}: Wurm rutscht`);
  }
});
