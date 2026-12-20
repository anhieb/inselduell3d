import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Terrain } from '../src/terrain.js';
import { Worm } from '../src/worm.js';
import { WormView } from '../src/worm-view.js';
import { buildTeams } from '../src/teams.js';

function setup() {
  const team = buildTeams('Gegen KI', 2)[0];
  const w = new Worm({ name: team.names[0], x: 0, team, terrain: new Terrain({ seed: 4242 }) });
  return { w, v: new WormView(w) };
}
test('Die Waffe folgt der Schussrichtung auch auf Hängen und beim Blick nach links', () => {
  const { w, v } = setup();
  for (const facing of [-1, 1])
    for (const aim of [-0.6, 0.1, 0.92, 1.42])
      for (const slope of [-1.25, 0, 1.25]) {
        Object.assign(w, { facing, aim, slope });
        v.weapon = 'bazooka';
        const before = JSON.stringify(w);
        v.update(0);
        v.mesh.updateMatrixWorld(true);
        const d = new Vector3(1, 0, 0).transformDirection(v._weaponPivot.matrixWorld);
        assert.ok(d.distanceTo(w.aimDir()) < 1e-6);
        assert.equal(JSON.stringify(w), before);
        for (const hand of v.pilot.hands) assert.ok(hand.position.distanceTo(v._weaponPivot.position) < 0.6);
      }
  v.dispose();
});
test('Reaktionen und Modellwechsel verändern die Spielfigur im Kern nicht', () => {
  const { w, v } = setup();
  const before = JSON.stringify(w);
  const p = v.pilot;
  v.hit = 1;
  v.update(0.02);
  assert.ok(p.mouth.visible && !p.smile.visible);
  assert.ok(p.eyes.scale.y < 0.2);
  v.update(0.6);
  assert.ok(!p.mouth.visible && p.smile.visible);
  v.threat = true;
  v.update(0.02);
  assert.ok(p.mouth.visible);
  v.threat = false;
  v.won = true;
  v.update(0.02);
  assert.ok(p.hands.every((h) => h.position.y > 1));
  v.detailed = false;
  v.update(0);
  assert.ok(!p.head.visible && v._head.visible);
  assert.ok(p.hands.every((h) => !h.visible));
  assert.equal(JSON.stringify(w), before);
  v.dispose();
});
test('Für alle neun Ausrüstungsplätze ist genau das gewählte Modell aktiv', () => {
  const { v } = setup();
  for (const id of ['bazooka', 'homing', 'grenade', 'shotgun', 'rope', 'teleport', 'airstrike', 'dynamite', 'choir']) {
    v.weapon = id;
    v.update(0.016);
    assert.deepEqual(
      Object.keys(v._weapons).filter((k) => v._weapons[k].visible),
      [id],
    );
  }
  v.dispose();
});

test('Schrittphase folgt dem Weg, Stillstand an der Wand und Landung klingen ab', () => {
  const { w, v } = setup();
  w.moveDir = 1;
  w.pos.x += 0.22;
  v.update(0.06);
  const m = v.motion;
  assert.ok(m.phase > 0 && m.stride > 0);
  const phase = m.phase;
  v.update(0.45);
  assert.equal(m.phase, phase);
  assert.ok(m.stride < 0.01);
  w.onGround = false;
  w.vel.y = 8;
  v.update(0.02);
  assert.ok(m.lift > 0);
  w.vel.y = -11;
  v.update(0.02);
  w.onGround = true;
  w.vel.y = 0;
  v.update(0.02);
  assert.ok(m.lift < -0.15);
  v.update(0.5);
  v.update(0.02);
  assert.ok(Math.abs(m.lift) < 0.01);
  v.dispose();
});
test('Rückstoß hält die Waffe kurz sichtbar, die Chorbombe fliegt ohne Doppelgänger', () => {
  const { w, v } = setup();
  const before = JSON.stringify(w);
  v.motion.fire('shotgun');
  v.update(0.03);
  assert.ok(v._weapons.shotgun.visible && v._weaponPivot.position.x < 0.22);
  v.update(0.32);
  assert.ok(!v._weapons.shotgun.visible);
  v.weapon = 'choir';
  v.charge = 1;
  v.update(0.04);
  assert.ok(v._weaponPivot.position.x < 0);
  v.weapon = null;
  v.charge = 0;
  v.motion.fire('choir');
  v.update(0.03);
  assert.ok(!v._weapons.choir.visible && v.pilot.hands[1].position.x > 0.6);
  assert.equal(JSON.stringify(w), before);
  v.dispose();
});
test('Explosionen wirken lokal, reduzierte Bewegung unterdrückt Impulse und Jubelsprünge', () => {
  const { v } = setup();
  v.motion.blast(20, 4);
  assert.equal(v.motion.startle, 0);
  v.motion.blast(2, 4);
  v.update(0.02);
  assert.ok(v.pilot.mouth.visible);
  v.reduce = true;
  v.won = true;
  v.update(0.1);
  assert.equal(v.motion.startle, 0);
  assert.equal(v._body.position.y, 0);
  assert.ok(v.pilot.hands.every((h) => h.position.y > 1));
  v.reduce = false;
  v.update(0.1);
  assert.ok(v._body.position.y > 0.1);
  v.dispose();
});
test('Bei null Lebenspunkten sinkt der Kopf vor dem Ausblenden', () => {
  const { w, v } = setup();
  w.hp = 0;
  v.update(0.45);
  assert.ok(v.pilot.head.position.y < 1.3);
  assert.equal(v.pilot.smile.rotation.z, Math.PI);
  assert.ok(v.mesh.visible);
  w.cause = 'hp';
  v.update(0.01);
  assert.ok(!v.mesh.visible);
  v.dispose();
});
