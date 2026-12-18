import test from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../src/terrain.js';
import { AirStrike, AIRSTRIKE } from '../src/airstrike.js';
import { WEAPON_ORDER } from '../src/weapons.js';
import { handModel, trim } from '../src/gear.js';

test('Ausrüstung und Inseldetails haben vollständige, endliche Vertexdaten', () => {
  for (const mesh of [...WEAPON_ORDER.map(handModel), ...['mine', 'barrel', 'crate', 'rocket'].map((id) => trim(id))]) {
    const { position, normal, color } = mesh.geometry.attributes;
    assert.ok(position.count > 0);
    for (const a of [position, normal, color]) {
      assert.equal(a.count, position.count);
      assert.ok(a.array.every(Number.isFinite), mesh.name);
    }
  }
});
test('Der Rotor dreht sich und der erste Abwurf erfolgt in beiden Richtungen am geplanten Ort', () => {
  const terrain = new Terrain({ seed: 4242 });
  for (const dir of [-1, 1]) {
    const strike = new AirStrike(0, dir, terrain);
    const dt = 1 / 120;
    const first = strike.drops[0].pos.x;
    for (let i = 0; i < 500 && !strike.next; i++) strike.update(dt, terrain);
    assert.equal(strike.next, 1);
    const delta = (strike.plane.position.x - first) * dir;
    assert.ok(delta >= 0 && delta <= AIRSTRIKE.planeSpeed * dt + 1e-8);
    assert.equal(strike.plane.position.y, AIRSTRIKE.altitude);
    assert.ok(strike.plane.userData.prop.rotation.x > 0);
    strike.dispose();
  }
});
