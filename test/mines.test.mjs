import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Terrain, mulberry32 } from '../src/terrain.js';
import { Worm } from '../src/worm.js';
import { Mine, MineField, MINES } from '../src/mines.js';
import { planTurn } from '../src/ai.js';
import { WEAPONS } from '../src/weapons.js';

function terrainFrom(profile) {
  const t = new Terrain({ seed: 1 });
  for (let j = 0; j < t.vz; j++) {
    for (let i = 0; i < t.vx; i++) t.heights[j * t.vx + i] = profile(-t.width / 2 + i * t.cell);
  }
  return t;
}

function run(field, t, worms, seconds) {
  for (let i = 0; i < seconds * 60; i++) field.update(1 / 60, t, worms);
}

test('Minen liegen auf trockenem Land und nicht neben Würmern', () => {
  const t = terrainFrom((x) => (Math.abs(x) < 40 ? 5 : -3));
  const worms = [
    new Worm({ name: 'a', team: {}, x: -20, terrain: t }),
    new Worm({ name: 'b', team: {}, x: 20, terrain: t }),
  ];
  const field = new MineField();
  field.place(t, worms, mulberry32(3), 5);
  assert.equal(field.list.length, 5);
  for (const m of field.list) {
    assert.ok(Math.abs(m.pos.x) < 40, `Mine im Wasser bei ${m.pos.x.toFixed(1)}`);
    for (const w of worms) assert.ok(Math.abs(w.pos.x - m.pos.x) >= MINES.minDistToWorm);
  }
});

test('Wurm löst eine Mine aus, nach dem Zünder explodiert sie (genau einmal)', () => {
  const t = terrainFrom(() => 5);
  const w = new Worm({ name: 'a', team: {}, x: 0, terrain: t });
  const field = new MineField();
  field.list.push(new Mine(1, 5));
  run(field, t, [w], 0.1);
  assert.ok(field.busy, 'ausgelöste Mine zählt nicht als Bewegung');
  assert.deepEqual(
    field.takeEvents().map((e) => e.type),
    ['armed'],
  );
  run(field, t, [w], MINES.fuse);
  const ev = field.takeEvents();
  assert.deepEqual(
    ev.map((e) => e.type),
    ['explode'],
  );
  assert.equal(field.list.length, 0);
  assert.equal(field.busy, false);
});

test('Kettenreaktion: eine Explosion löst Minen in der Nähe fast sofort aus, entfernte nicht', () => {
  const t = terrainFrom(() => 5);
  const field = new MineField();
  const near = new Mine(2, 5);
  const far = new Mine(30, 5);
  field.list.push(near, far);
  field.applyBlast(new THREE.Vector3(0, 5, 0), 4);
  assert.ok(near.triggered && !far.triggered);
  run(field, t, [], MINES.chainFuse + 0.05);
  assert.deepEqual(
    field.takeEvents().map((e) => e.type),
    ['explode'],
  );
  assert.deepEqual(field.list, [far]);
});

test('Mine fällt in einen Krater und geht im Wasser unter', () => {
  const t = terrainFrom(() => 5);
  const field = new MineField();
  const m = new Mine(0, 5);
  field.list.push(m);
  t.explode(0, 5, 0, 3);
  run(field, t, [], 2);
  assert.ok(Math.abs(m.pos.y - t.heightAt(0, 0)) < 1e-6 && m.pos.y < 4);
  t.waterLevel = 4;
  run(field, t, [], 0.1);
  assert.equal(m.alive, false);
  assert.equal(field.takeEvents().at(-1).type, 'sunk');
});

test('KI läuft nicht über eine Mine, um näher an den Gegner zu kommen', () => {
  const t = terrainFrom(() => 5);
  const shooter = new Worm({ name: 'Bit', team: { name: 'KI' }, x: -76, terrain: t });
  const enemy = new Worm({ name: 'Bert', team: { name: 'S' }, x: 18, terrain: t });
  const opts = {
    shooter,
    worms: [shooter, enemy],
    terrain: t,
    wind: 0,
    weapons: [WEAPONS.bazooka],
    aimMin: -1.4,
    aimMax: 1.48,
  };
  const free = planTurn(opts);
  assert.ok(free.walkTo > shooter.pos.x, 'ohne Mine läuft sie nicht nach rechts (Testannahme)');
  const mined = planTurn({ ...opts, mines: [new Mine(-73, 5)] });
  assert.ok(mined.walkTo === undefined || mined.walkTo < -73 - 1.6, `läuft über die Mine (walkTo ${mined.walkTo})`);
});
