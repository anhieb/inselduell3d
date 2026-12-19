import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3 } from 'three';
import { Impact } from '../src/impact.js';

const origin = new Vector3(1, 4, 0);
test('Kettenreaktionen bleiben begrenzt und laufen vollständig aus', () => {
  const scene = new Scene();
  const fx = new Impact(scene);
  const initial = scene.children.length;
  for (let i = 0; i < 30; i++) fx.burst(origin, 6, 'dynamite', 1);
  fx.update(0.01, 0);
  assert.equal(fx.mesh.count, 320);
  assert.equal(scene.children.length, initial);
  fx.update(2, 0);
  assert.equal(fx.mesh.count, 0);
  assert.ok(fx.rings.every((r) => !r.mesh.visible));
});

test('Sparprofil reduziert Funken und Neustart löscht alle Ringe', () => {
  const fx = new Impact(new Scene());
  fx.burst(origin, 4, 'grenade', 0.4);
  fx.update(0.01, 0);
  const low = fx.mesh.count;
  fx.reset();
  assert.equal(fx.mesh.count, 0);
  assert.ok(fx.rings.every((r) => !r.mesh.visible));
  fx.burst(origin, 4, 'grenade', 1);
  fx.update(0.01, 0);
  assert.ok(low > 0 && low < fx.mesh.count);
});

test('Gischt verschwindet beim Wiedereintritt ins Wasser', () => {
  const fx = new Impact(new Scene());
  fx.emit(origin, 1, 3, 0, 0.1, 2, 0xffffff, 18, true);
  fx.update(0.1, 4);
  assert.equal(fx.mesh.count, 1);
  fx.update(0.3, 4);
  assert.equal(fx.mesh.count, 0);
});
