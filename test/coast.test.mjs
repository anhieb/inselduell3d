import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../src/terrain.js';
import { Coast } from '../src/coast.js';
import { applyProfile } from '../src/quality.js';

test('Ufer nutzt das echte Höhenfeld und aktualisiert die GPU nur bei Änderungen', () => {
  const t = new Terrain({ seed: 4242 }),
    c = new Coast();
  c.sync(t, true, 0);
  const map = c.uniforms.uGround.value;
  assert.equal(map.image.data, t.heights);
  assert.equal(map.image.width, t.vx);
  assert.equal(map.image.height, t.vz);
  const v = map.version;
  c.sync(t, true, 0.1);
  assert.equal(map.version, v);
  const y = t.heightAt(0, 0);
  t.explode(0, y, 0, 6);
  c.sync(t, true, 0.1);
  assert.equal(c.uniforms.uGround.value, map);
  assert.ok(map.version > v);
  assert.ok(map.image.data[(t.vx * t.vz - 1) / 2] < y);
});
test('Vier jüngste Wellen bleiben erhalten und laufen in Spielzeit aus', () => {
  const t = new Terrain(),
    c = new Coast();
  c.sync(t, true, 0);
  for (let i = 0; i < 6; i++) c.splash({ x: i, z: 4 });
  assert.deepEqual(
    c.rings.map((r) => r.x),
    [5, 4, 3, 2],
  );
  assert.equal(c.uniforms.uRingsUsed.value, 4);
  c.sync(t, true, 2);
  c.splash({ x: 10, z: 0 });
  c.sync(t, true, 0.5);
  assert.equal(c.uniforms.uRingsUsed.value, 1);
  c.sync(t, false, 0);
  c.splash({ x: 0, z: 0 });
  assert.equal(c.uniforms.uRingsUsed.value, 0);
});
test('Profile wechseln Grafik ohne Spielregeln oder Kameraeinstellungen zu ändern', () => {
  const params = { hour: 22, shake: false, turnTime: 45 };
  const on = {
    renderScale: (s) => assert.equal(s, params.renderScale),
    shadows: (s) => assert.equal(s, params.shadows),
  };
  for (const name of ['Sparsam', 'Mittel', 'Hoch']) {
    applyProfile(name, params, on);
    assert.equal(params.coast, name !== 'Sparsam');
    assert.equal(params.reflection, name === 'Hoch');
    assert.equal(params.hour, 22);
    assert.equal(params.shake, false);
    assert.equal(params.turnTime, 45);
  }
});
