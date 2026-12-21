import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
import { introFrame, fly, duration } from '../src/intro.js';

test('Intro verdeckt die Schnitte und endet in der Menüperspektive', () => {
  const camera = new PerspectiveCamera(50, 16 / 9);
  const hero = new Vector3(-30, 9, 0);
  for (const time of [0, 11.8, 15.9]) assert.equal(introFrame(time).blackout, 1);
  assert.equal(introFrame(17).title, 1);
  assert.equal(introFrame(duration).exit, 1);
  for (let i = 0; i <= duration * 30; i++) {
    fly(camera, i / 30, hero);
    assert.ok(camera.position.y > 0 && camera.position.z > 0);
    assert.ok(camera.quaternion.toArray().every(Number.isFinite));
  }
  assert.deepEqual(camera.position.toArray(), [-38, 32, 52]);
  assert.deepEqual(hero.toArray(), [-30, 9, 0]);
});
