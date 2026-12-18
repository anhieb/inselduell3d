import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Scene, PerspectiveCamera } from 'three';
import { archipelago } from '../src/archipelago.js';

test('Kulisse bleibt beim Zoomen außerhalb der Insel, auch aus der Gegenrichtung', () => {
  const scene = new Scene(),
    cam = new PerspectiveCamera();
  const sync = archipelago(scene);
  const group = scene.getObjectByName('Archipel');
  for (const x of [-250, -170, -80, 0, 80, 170, 250]) {
    for (const z of [-170, -30, 0, 30, 170]) {
      cam.position.set(x, 35, z);
      sync(true, cam, 2, 0.05, 0, false, 1);
      group.updateMatrixWorld(true);
      assert.equal(group.position.y, 2);
      for (const mesh of group.children.filter((item) => item.isMesh)) {
        const p = mesh.geometry.attributes.position;
        const m = mesh.matrixWorld;
        for (let i = 0; i < p.count; i++) {
          const a = p.getX(i),
            b = p.getY(i),
            c = p.getZ(i);
          const e = m.elements;
          const wx = e[0] * a + e[4] * b + e[8] * c + e[12];
          const wz = e[2] * a + e[6] * b + e[10] * c + e[14];
          assert.ok(Math.abs(wx) > 80 || Math.abs(wz) > 22);
        }
      }
    }
  }
});

test('Reduzierte Bewegung hält Boot und Flügelschlag an, nachts verschwinden die Möwen', () => {
  const scene = new Scene(),
    cam = new PerspectiveCamera();
  const sync = archipelago(scene);
  const group = scene.getObjectByName('Archipel');
  const [, , boat, birds] = group.children;
  sync(true, cam, 0, 0.1, 0, true, 1);
  const first = boat.position.clone(),
    wings = birds.geometry.attributes.position.array.slice();
  sync(true, cam, 0, 2, 0, true, 1);
  assert.ok(boat.position.equals(first));
  assert.deepEqual(birds.geometry.attributes.position.array, wings);
  sync(true, cam, 0, 2, 1, false, 0.16);
  assert.equal(birds.visible, false);
  assert.ok(!boat.position.equals(first));
  sync(false, cam, 0, 1, 1, false, 0.16);
  assert.equal(group.visible, false);
});
