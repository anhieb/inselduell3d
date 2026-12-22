import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Terrain } from '../src/terrain.js';
import { isCovered } from '../src/crater-view.js';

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
