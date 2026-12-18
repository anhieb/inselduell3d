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
test('Für alle acht Ausrüstungsplätze ist genau das gewählte Modell aktiv', () => {
  const { v } = setup();
  for (const id of ['bazooka', 'homing', 'grenade', 'shotgun', 'rope', 'teleport', 'airstrike', 'dynamite']) {
    v.weapon = id;
    v.update(0.016);
    assert.deepEqual(
      Object.keys(v._weapons).filter((k) => v._weapons[k].visible),
      [id],
    );
  }
  v.dispose();
});
