import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Matrix4 } from 'three';
import { Terrain } from '../src/terrain.js';
import { planting } from '../src/planting.js';

test('Wiesenbewuchs hält den Spielweg frei, folgt Kratern und verändert das Terrain nicht', () => {
  const t = new Terrain({ seed: 4242 });
  const scene = new Scene();
  const sync = planting(scene, t);
  const group = scene.getObjectByName('Wiesenbewuchs');
  const old = t.heights.slice();
  sync(true, 0, 1);
  const grass = group.children[0];
  const count = grass.count;
  assert.ok(count > 0);
  const m = new Matrix4();
  for (let i = 0; i < count; i++) {
    grass.getMatrixAt(i, m);
    assert.ok(Math.abs(m.elements[14]) >= 1.39);
  }
  assert.deepEqual(t.heights, old);
  const [x, y, z] = m.elements.slice(12, 15);
  t.explode(x, y, z, 6);
  sync(true, 1, 1);
  for (let i = 0; i < grass.count; i++) {
    grass.getMatrixAt(i, m);
    assert.ok(Math.hypot(m.elements[12] - x, m.elements[14] - z) > 0.1);
  }
  t.generate(4242);
  sync(true, 2, 1);
  assert.equal(grass.count, count);
  sync(false, 3, 1);
  assert.equal(group.visible, false);
  for (const theme of ['Wüste', 'Winter']) {
    t.setTheme(theme);
    t.generate(4242);
    sync(true, 4, 0);
    assert.equal(group.visible, false);
  }
});
