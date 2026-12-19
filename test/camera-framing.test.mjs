import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { damping, flightFrame, impactFrame, aspectDistance, shakeStrength } from '../src/camera-framing.js';

test('Kameraglättung ist unabhängig von der Bildrate', () => {
  const a = 1 - (1 - damping(4, 1 / 30)) ** 30;
  const b = 1 - (1 - damping(4, 1 / 120)) ** 120;
  assert.ok(Math.abs(a - b) < 1e-12);
});

test('Vorausblick folgt Flugrichtung und bleibt bei Positionssprüngen begrenzt', () => {
  const p = new Vector3(3, 5, 1);
  for (const dir of [-1, 1]) {
    const { look, pos } = flightFrame(p, new Vector3(1e4 * dir, 800, 0), 16 / 9);
    assert.ok((look.x - p.x) * dir > 0);
    assert.ok(look.distanceTo(p) <= 7.000001);
    assert.ok(pos.y > look.y && pos.z > look.z);
  }
  assert.deepEqual(p.toArray(), [3, 5, 1]);
});

test('Schneller Flug, Luftangriff und schmale Ansicht haben mehr Bildraum', () => {
  const p = new Vector3();
  const v = new Vector3();
  const distance = (f) => f.pos.distanceTo(f.look);
  const idle = distance(flightFrame(p, v, 16 / 9));
  assert.ok(distance(flightFrame(p, new Vector3(40, 0, 0), 16 / 9)) > idle);
  assert.ok(distance(flightFrame(p, v, 16 / 9, true)) > idle);
  assert.ok(distance(flightFrame(p, v, 0.6)) > idle);
  assert.equal(aspectDistance(0.01), 2);
});

test('Große Explosionen sind weiter gerahmt, entfernte Treffer wackeln weniger', () => {
  const small = impactFrame(new Vector3(), 1, 16 / 9);
  const large = impactFrame(new Vector3(), 6, 16 / 9);
  assert.ok(large.pos.distanceTo(large.look) > small.pos.distanceTo(small.look));
  assert.ok(shakeStrength(2, 4) > shakeStrength(20, 4));
  assert.equal(shakeStrength(100, 4), 0);
});
