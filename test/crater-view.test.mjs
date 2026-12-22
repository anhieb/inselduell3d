import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Terrain } from '../src/terrain.js';
import { advanceFade, isCovered } from '../src/crater-view.js';

const eye = new Vector3(0, 5, 20);
const feet = new Vector3();
function covered(height) {
  const terrain = { raycast: Terrain.prototype.raycast, inBounds: () => true, heightAt: (_, z) => height(z) };
  return isCovered(terrain, eye, feet);
}
test('Kraterrand vor dem Wurm verdeckt ihn', () => {
  assert.equal(
    covered((z) => (Math.abs(z) > 3 ? 3 : 0)),
    true,
  );
});
test('Ebener Boden bleibt geschlossen', () => {
  assert.equal(
    covered(() => 0),
    false,
  );
});
test('Ein Hang hinter dem Wurm öffnet kein Sichtfenster', () => {
  assert.equal(
    covered((z) => Math.max(0, -z * 2)),
    false,
  );
});

test('Kratersicht öffnet und schließt in 200 ms unabhängig von der Bildrate', () => {
  for (const frames of [1, 6, 12, 24]) {
    let level = 0;
    for (let i = 0; i < frames; i++) level = advanceFade(level, true, 0.2 / frames);
    assert.ok(Math.abs(level - 1) < 1e-10);
    for (let i = 0; i < frames; i++) level = advanceFade(level, false, 0.2 / frames);
    assert.ok(level < 1e-10);
  }
  assert.equal(advanceFade(0, true, 0.1), 0.5);
  assert.equal(advanceFade(1, false, 0.1), 0.5);
});
test('Richtungswechsel setzt am aktuellen Stand an und lange Bilder bleiben begrenzt', () => {
  const level = advanceFade(0, true, 0.1);
  assert.equal(advanceFade(level, false, 0.05), 0.25);
  assert.equal(advanceFade(level, true, 1), 1);
  assert.equal(advanceFade(level, false, 1), 0);
});
