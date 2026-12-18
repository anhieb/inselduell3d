import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Terrain } from '../src/terrain.js';
import { simulateGrenade, advanceGrenade, GRENADE, Grenade } from '../src/grenade.js';

function terrainFrom(profile) {
  const t = new Terrain({ seed: 1 });
  for (let j = 0; j < t.vz; j++) {
    for (let i = 0; i < t.vx; i++) t.heights[j * t.vx + i] = profile(-t.width / 2 + i * t.cell);
  }
  return t;
}
const v = (x, y) => new THREE.Vector3(x, y, 0);

test('Granate explodiert genau nach Ablauf des Zuenders und liegt dann am Boden', () => {
  const t = terrainFrom(() => 5);
  const r = simulateGrenade(v(0, 6), v(4, 6), t);
  assert.equal(r.type, 'explode');
  assert.ok(Math.abs(r.point.y - 5) < 0.01, `Hoehe ${r.point.y}`);
  const s = { pos: v(0, 6), vel: v(4, 6), age: 0 };
  let res = null;
  while (!res || res.type === 'bounce') res = advanceGrenade(s, 1 / 60, t);
  assert.ok(Math.abs(s.age - GRENADE.fuse) < 1 / 120 + 1e-9, `Alter ${s.age}`);
});

test('Granate prallt ab (mehrere Spruenge) und verliert dabei Energie', () => {
  const t = terrainFrom(() => 5);
  const s = { pos: v(0, 15), vel: v(0, 0), age: 0 };
  const peaks = [];
  let lastVy = 0;
  for (let i = 0; i < 300; i++) {
    advanceGrenade(s, 1 / 60, t, 18, 99);
    if (lastVy > 0 && s.vel.y <= 0) peaks.push(s.pos.y);
    lastVy = s.vel.y;
  }
  assert.ok(peaks.length >= 2, `nur ${peaks.length} Spruenge`);
  for (let i = 1; i < peaks.length; i++) assert.ok(peaks[i] < peaks[i - 1], 'Sprunghoehe nimmt nicht ab');
  assert.ok(peaks[0] < 15, 'erster Sprung hoeher als Fallhoehe');
  assert.ok(s.resting, 'kommt nicht zur Ruhe');
});

test('Granate rollt einen steilen Hang hinunter statt liegen zu bleiben', () => {
  const t = terrainFrom((x) => 5 + Math.max(0, -x) * 1.0); // links Hang (45 Grad), rechts flach
  const r = simulateGrenade(v(-8, 13.5), v(0, 0), t);
  assert.ok(r.point.x > -1, `blieb am Hang liegen (x = ${r.point.x.toFixed(2)})`);
});

test('Granate prallt von einer Wand zurueck', () => {
  const t = terrainFrom((x) => (x > 3 ? 25 : 5));
  const r = simulateGrenade(v(0, 6), v(12, 2), t);
  assert.ok(r.point.x < 3, `durch die Wand (x = ${r.point.x.toFixed(2)})`);
});

test('Granate versinkt im Wasser (keine Explosion) und ignoriert Wind', () => {
  const t = terrainFrom((x) => (x < -5 ? -6 : 5));
  const r = simulateGrenade(v(0, 6), v(-8, 4), t);
  assert.equal(r.type, 'water');

  const flat = terrainFrom(() => 5);
  const a = new Grenade(v(0, 6), v(6, 6));
  const b = new Grenade(v(0, 6), v(6, 6));
  let ra = null;
  let rb = null;
  while (!ra || ra.type === 'bounce') ra = a.update(1 / 60, flat, 0);
  while (!rb || rb.type === 'bounce') rb = b.update(1 / 60, flat, 8);
  assert.ok(ra.point.distanceTo(rb.point) < 1e-9, 'Wind veraendert die Granate');
});

test('Liegende Granate faellt, wenn der Boden darunter weggesprengt wird', () => {
  const t = terrainFrom(() => 10);
  const s = { pos: v(0, 10), vel: v(0, 0), age: 0, resting: true };
  advanceGrenade(s, 0.1, t, 18, 99);
  assert.ok(s.resting);
  t.explode(0, 10, 0, 4);
  for (let i = 0; i < 120; i++) advanceGrenade(s, 1 / 60, t, 18, 99);
  assert.ok(s.pos.y < 7, `haengt in der Luft (y = ${s.pos.y.toFixed(2)})`);
});
