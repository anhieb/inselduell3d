import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Terrain } from '../src/terrain.js';
import { Worm } from '../src/worm.js';
import { buildTeams } from '../src/teams.js';
import { WormView } from '../src/worm-view.js';
import { makePreview } from '../src/aim.js';
import { previewPath } from '../src/launcher.js';
import { WEAPONS } from '../src/weapons.js';

function setup() {
  const terrain = new Terrain({ seed: 4242 });
  const team = buildTeams('Gegen KI', 2)[0];
  return { terrain, w: new Worm({ name: 'Test', team, x: 0, terrain }) };
}

test('Instanzen bewegen sich und geben geteilte Ressourcen genau einmal frei', () => {
  const { w } = setup();
  const view = new WormView(w);
  const body = view._segments;
  assert.equal(body.count, 14);
  const original = body.instanceMatrix.array.slice();
  view.hit = 1;
  view.update(0.01);
  assert.notDeepEqual(body.instanceMatrix.array, original);
  const counts = [0, 0, 0];
  [body, body.geometry, body.material].forEach((resource, i) =>
    resource.addEventListener('dispose', () => counts[i]++),
  );
  view.dispose();
  assert.deepEqual(counts, [1, 1, 1]);
});

test('Vorschau bleibt bis zur Änderung der Schussbedingungen gültig', () => {
  const { terrain, w } = setup();
  const preview = makePreview();
  let weapon = WEAPONS.bazooka,
    power = 0.5;
  const path = () => preview(w, weapon, power, terrain);
  let old = path();
  for (const change of [
    () => (w.aim += 0.1),
    () => w.pos.x++,
    () => (w.facing *= -1),
    () => (power += 0.2),
    () => (weapon = WEAPONS.shotgun),
    () => terrain.explode(0, terrain.heightAt(0, 0), 0, 3),
    () => terrain.setWaterLevel(4),
  ]) {
    assert.equal(path(), old);
    change();
    const next = path();
    assert.notEqual(next, old);
    assert.deepEqual(next, previewPath(w, weapon, power, terrain));
    old = next;
  }
});

test('Zwei Krater und abkühlende Glut landen gemeinsam im nächsten GPU-Upload', () => {
  const t = new Terrain({ seed: 4242 });
  const attrs = Object.values(t.geometry.attributes);
  const old = attrs.map((a) => a.array.slice());
  for (const a of attrs) a.clearUpdateRanges();
  for (const [x, z] of [
    [-21, -4],
    [16, 5],
  ])
    assert.ok(t.explode(x, t.heightAt(x, z), z, 3).changed);
  t.coolDown(0.05);
  attrs.forEach((a, i) => {
    assert.equal(a.updateRanges.length, 1);
    const { start, count } = a.updateRanges[0];
    assert.ok(count < a.array.length);
    for (let j = 0; j < a.array.length; j++) if (a.array[j] !== old[i][j]) assert.ok(j >= start && j < start + count);
  });
  const pos = t.geometry.attributes.position,
    p = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    assert.ok(t.geometry.boundingSphere.containsPoint(p));
    assert.ok(t.geometry.boundingBox.containsPoint(p));
  }
  t.generate(8);
  for (const a of attrs) assert.deepEqual(a.updateRanges, [{ start: 0, count: a.array.length }]);
});
