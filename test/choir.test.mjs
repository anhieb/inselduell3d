import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { WEAPONS, initialAmmo } from '../src/weapons.js';
const land = { heightAt: (x) => 0.2 * x, width: 200, waterLevel: -5 };
const start = new Vector3(0, 8, 0),
  vel = new Vector3(5, 3, 0);
test('Chorbombe haftet drei Sekunden ab Landung am Hang, KI trifft denselben Punkt', () => {
  const b = WEAPONS.choir.create(start, vel);
  const prediction = WEAPONS.choir.simulate(start, vel, land);
  assert.equal(b.timeLeft, undefined);
  for (let i = 0; i < 240 && b.timeLeft === undefined; i++) assert.equal(b.update(1 / 120, land), null);
  assert.equal(b.timeLeft, 3);
  assert.deepEqual(b.pos, prediction.point);
  for (let i = 0; i < 359; i++) assert.equal(b.update(1 / 120, land), null);
  assert.equal(b.update(1 / 120, land).type, 'explode');
  assert.deepEqual(b.pos, prediction.point);
  b.dispose();
});
test('Wasser löscht die Chorbombe und jedes Team erhält einen eigenen Vorrat', () => {
  const a = initialAmmo(),
    b = initialAmmo();
  assert.equal(a.choir, 1);
  a.choir--;
  assert.equal(b.choir, 1);
  assert.equal(WEAPONS.choir.simulate(start, vel, { ...land, waterLevel: 4 }).type, 'water');
});
