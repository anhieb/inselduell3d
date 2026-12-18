import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Environment } from '../src/environment.js';

test('Wolken ziehen mit dem Wind: Richtung und Stärke', () => {
  const env = new Environment(new THREE.Scene());
  const drift = (wind) => {
    env.cloudOffset.set(0, 0);
    for (let i = 0; i < 600; i++) env.updateClouds(1 / 60, wind);
    return -env.cloudOffset.x; // positiv = Wolken wandern nach rechts
  };
  const calm = drift(0);
  const right = drift(4);
  const left = drift(-4);
  assert.ok(calm > 0, 'ohne Wind keine Grunddrift');
  assert.ok(right > calm * 3, 'Rückenwind beschleunigt die Wolken nicht');
  assert.ok(left < 0, 'starker Gegenwind dreht die Richtung nicht um');
});

test('Bewölkung bleibt zwischen 0 und 1, Wolkenfarbe folgt der Tageszeit', () => {
  const env = new Environment(new THREE.Scene());
  env.cloudCover = 3;
  assert.equal(env.cloudCover, 1);
  env.cloudCover = -1;
  assert.equal(env.cloudCover, 0);

  const lit = () => env.skyMaterial.uniforms.uCloudLit.value.clone();
  env.setHour(12);
  const noon = lit();
  env.setHour(18.2);
  const dusk = lit();
  env.setHour(0);
  const night = lit();
  assert.ok(noon.r > 0.95 && noon.b > 0.95, 'mittags nicht weiß');
  assert.ok(dusk.r > dusk.b + 0.2, 'in der Dämmerung nicht rötlich');
  assert.ok(night.r < 0.2 && night.g < 0.2, 'nachts zu hell');
});
