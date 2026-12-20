import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Matrix4 } from 'three';
import { Terrain, mulberry32 } from '../src/terrain.js';
import { findSpawnPoints } from '../src/worm.js';
import { THEME_NAMES, resolveTheme } from '../src/themes.js';
import { biomes } from '../src/biomes.js';

test('Zufall ist reproduzierbar und erreicht alle sechs Inseln', () => {
  const themes = new Set();
  for (let seed = 1; seed <= 100; seed++) {
    const name = resolveTheme('Zufall', seed);
    assert.equal(resolveTheme('Zufall', seed), name);
    assert.equal(resolveTheme(name, seed + 1), name);
    themes.add(name);
  }
  assert.equal(themes.size, 6);
  assert.deepEqual(themes, new Set(THEME_NAMES));
});
test('Alle Landschaften bieten trockene, getrennte Startplätze für vier volle Teams', () => {
  const t = new Terrain();
  for (const name of THEME_NAMES) {
    t.setTheme(name);
    for (const seed of [1, 7, 9, 13, 35, 111, 4242, 9998]) {
      t.generate(seed);
      const xs = findSpawnPoints(t, 16, mulberry32(seed * 31 + 4));
      assert.equal(xs.length, 16);
      for (const [i, x] of xs.entries()) {
        assert.ok(t.heightAt(x, 0) > t.waterLevel + 1.2, name + seed);
        assert.ok(Math.abs(t.heightAt(x + 0.5, 0) - t.heightAt(x - 0.5, 0)) < 0.8, name + seed);
        if (i) assert.ok(x - xs[i - 1] >= 3);
      }
    }
  }
});
test('Dekoration hält die Spiellinie frei und verschwindet am Einschlag', () => {
  const t = new Terrain(),
    scene = new Scene(),
    sync = biomes(scene, t);
  const group = scene.getObjectByName('Inseldekoration');
  const m = new Matrix4();
  for (const name of THEME_NAMES) {
    t.setTheme(name);
    t.generate(4242);
    sync(true);
    assert.equal(group.visible, name !== 'Wiese');
    if (!group.visible) continue;
    const old = t.heights.slice();
    const roots = () =>
      group.children.flatMap((mesh) =>
        Array.from({ length: mesh.count }, (_, i) => {
          mesh.getMatrixAt(i, m);
          return [m.elements[12], m.elements[14]];
        }),
      );
    const points = roots();
    assert.ok(points.length > 10);
    assert.ok(points.every(([, z]) => Math.abs(z) >= 2));
    sync(false);
    assert.equal(group.visible, false);
    sync(true);
    assert.deepEqual(t.heights, old);
    const [x, z] = points[0];
    t.explode(x, t.heightAt(x, z), z, 4);
    sync(true);
    assert.ok(!roots().some(([a, b]) => a === x && b === z), name);
  }
});
