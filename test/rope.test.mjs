import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Terrain } from '../src/terrain.js';
import { Worm, WORM } from '../src/worm.js';
import { fireRope, ROPE } from '../src/rope.js';

function terrainFrom(profile) {
  const t = new Terrain({ seed: 1 });
  for (let j = 0; j < t.vz; j++) {
    for (let i = 0; i < t.vx; i++) t.heights[j * t.vx + i] = profile(-t.width / 2 + i * t.cell);
  }
  return t;
}

// Ein hoher, schmaler Turm bei x = 0 (Höhe 30), daneben flaches Land (Höhe 2): Platz zum Schwingen
const tower = (x) => (Math.abs(x) < 1.5 ? 30 : 2);

function hangFrom(t, wormX, anchor, length) {
  const w = new Worm({ name: 'a', team: {}, x: wormX, terrain: t });
  w.attachRope({ anchor, length });
  return w;
}

const step = (w, t, seconds) => {
  for (let i = 0; i < seconds * 60; i++) w.update(1 / 60, t);
};

test('Seil abschießen: hakt am Gelände ein, nicht im Leeren, Wasser oder zu nah', () => {
  const t = terrainFrom(tower);
  const from = new THREE.Vector3(-8, 3, 0);
  const hit = fireRope(from, new THREE.Vector3(1, 1, 0), t);
  assert.ok(hit, 'Turm nicht getroffen');
  assert.ok(Math.abs(hit.anchor.x + 1.5) < 0.2, `Anker bei x = ${hit.anchor.x.toFixed(2)}`);
  assert.ok(Math.abs(hit.length - from.distanceTo(hit.anchor)) < 0.15);
  assert.equal(fireRope(from, new THREE.Vector3(-1, 1, 0), t), null, 'Seil hakt in die Luft ein');
  assert.equal(fireRope(new THREE.Vector3(-1.6, 3, 0), new THREE.Vector3(1, 0, 0), t), null, 'zu nah');
  const sea = terrainFrom((x) => (Math.abs(x) < 10 ? 5 : -4));
  assert.equal(fireRope(new THREE.Vector3(8, 6, 0), new THREE.Vector3(1, -0.3, 0), sea), null, 'Wasser hält');
});

// Spitzer Felsen bei x = 0 (Höhe 20), rechts davon tiefes Tal: Platz für einen Viertelkreis
const spike = (x) => (Math.abs(x) < 0.25 ? 20 : -8);

function spikeWorld() {
  const t = terrainFrom(spike);
  t.waterLevel = -20;
  return { t, anchor: new THREE.Vector3(0, 20, 0) };
}

test('Pendel: Seillänge bleibt erhalten, Geschwindigkeit wie nach dem Energiesatz', () => {
  const { t, anchor } = spikeWorld();
  // Start waagerecht rechts vom Anker (Seil 8 lang), in Ruhe
  const w = new Worm({ name: 'a', team: {}, x: 8, terrain: t });
  w.pos.set(8, 20 - ROPE.offset, 0);
  w.attachRope({ anchor, length: 8 });
  let maxLen = 0;
  for (let i = 0; i < 600 && w.pos.x > 3; i++) {
    w.update(1 / 120, t);
    maxLen = Math.max(maxLen, w.ropePoint.distanceTo(anchor));
  }
  assert.ok(maxLen < 8 + 0.05, `Seil gedehnt: ${maxLen.toFixed(3)}`);
  // Energiesatz: v² = 2 g h (die kleine Dämpfung kostet ein paar Prozent)
  const drop = 20 - w.ropePoint.y;
  const expected = 2 * WORM.gravity * drop;
  const v2 = w.vel.lengthSq();
  assert.ok(v2 > expected * 0.93 && v2 < expected * 1.01, `v² = ${v2.toFixed(1)}, erwartet ${expected.toFixed(1)}`);
});

test('Schwung holen und Seil einziehen', () => {
  const { t, anchor } = spikeWorld();
  const hang = () => {
    const w = new Worm({ name: 'a', team: {}, x: 5, terrain: t });
    w.pos.set(5, 14 - ROPE.offset, 0);
    w.attachRope({ anchor, length: 8 });
    return w;
  };
  // Zwei gleiche Würmer, nur einer holt Schwung nach rechts
  const a = hang();
  const ref = hang();
  a.moveDir = 1;
  step(a, t, 0.5);
  step(ref, t, 0.5);
  assert.ok(a.pos.x > ref.pos.x + 0.5, `Schwung wirkt nicht (${a.pos.x.toFixed(2)} vs. ${ref.pos.x.toFixed(2)})`);
  a.moveDir = 0;
  a.reelDir = -1;
  step(a, t, 1);
  assert.ok(Math.abs(a.rope.length - (8 - ROPE.reelSpeed)) < 0.05, `Länge ${a.rope.length.toFixed(2)}`);
  step(a, t, 3);
  assert.equal(a.rope.length, ROPE.minLength);
});

test('Loslassen: fliegt mit Schwung weiter, Fallschaden zählt ab dem Loslassen', () => {
  const t = terrainFrom(tower);
  const w = hangFrom(t, -6, new THREE.Vector3(-1, 15, 0), 10);
  step(w, t, 0.6);
  const vx = w.vel.x;
  assert.ok(Math.abs(vx) > 1, 'kein Schwung');
  w.releaseRope();
  assert.equal(w.rope, null);
  assert.equal(w.peakY, w.pos.y);
  w.update(1 / 60, t);
  assert.equal(Math.sign(w.vel.x), Math.sign(vx), 'Schwung verloren');
  step(w, t, 4);
  assert.ok(w.onGround, 'nicht gelandet');
});

test('Seil reißt, wenn der Anker weggesprengt wird; eine Explosion schleudert den Wurm vom Seil', () => {
  const t = terrainFrom(tower);
  const w = hangFrom(t, -6, new THREE.Vector3(-1, 15, 0), 10);
  t.explode(-1, 15, 0, 3);
  w.update(1 / 60, t);
  assert.equal(w.rope, null, 'Seil hängt an Luft');

  const v = hangFrom(t, -6, new THREE.Vector3(-1, 25, 0), 22);
  v.applyBlast(v.center.add(new THREE.Vector3(1, 0, 0)), 3, 10);
  assert.equal(v.rope, null);
  assert.ok(WORM.maxHp > v.hp);
});
