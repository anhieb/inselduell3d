import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createControls } from '../src/controls.js';
import { Launcher } from '../src/launcher.js';
import { Terrain } from '../src/terrain.js';
import { WEAPON_ORDER } from '../src/weapons.js';
import { Worm } from '../src/worm.js';

const terrain = new Terrain({ seed: 1 });
const nop = () => {};

/** Steuerung mit echtem Wurm und echter Waffenlogik; Anzeige, Ton und Menüs sind Attrappen. */
function setup(weaponId, { ai = false, canMove = true, canFire = true } = {}) {
  const fired = [];
  const launcher = new Launcher({ onFire: (shot) => fired.push(shot), onEnd: nop });
  const team = { ai, ammo: Object.fromEntries(WEAPON_ORDER.map((id) => [id, 1])) };
  const worm = new Worm({ name: 'a', team, x: 0, terrain });
  launcher.weaponId = weaponId;
  const controls = createControls({
    state: { active: worm, tm: { canMove, canFire }, paused: false },
    launcher,
    terrain,
    camera: new THREE.PerspectiveCamera(),
    rig: {},
    hud: { message: nop },
    sound: { jump: nop },
    menu: { open: false },
    weaponMenu: { handleKey: () => false, close: nop, isOpen: false },
    params: {},
    actions: { weaponLabel: () => '' },
  });
  const pressSpace = () => {
    controls.onPress('Space');
    controls.onRelease('Space');
  };
  return { controls, launcher, team, worm, fired, pressSpace };
}

const hang = (worm) => worm.attachRope({ anchor: new THREE.Vector3(0, 30, 0), length: 10 });

test('Leertaste löst das Seil bei jeder gewählten Waffe, ohne zu schießen', () => {
  for (const id of WEAPON_ORDER) {
    const { launcher, team, worm, fired, pressSpace } = setup(id);
    assert.ok(hang(worm));
    pressSpace();
    assert.equal(worm.rope, null, `${id}: hängt noch am Seil`);
    assert.equal(fired.length, 0, `${id}: Schuss beim Loslassen`);
    assert.equal(launcher.charging, false, `${id}: lädt beim Loslassen`);
    assert.equal(launcher.turnShots, 0, `${id}: Schuss gezählt`);
    assert.equal(team.ammo[id], 1, `${id}: Munition verbraucht`);
  }
});

test('Loslassen geht auch nach einem Waffenwechsel mit Tab und in der Rückzugszeit', () => {
  const a = setup('rope');
  hang(a.worm);
  a.controls.onPress('Tab');
  assert.notEqual(a.launcher.weaponId, 'rope');
  a.pressSpace();
  assert.equal(a.worm.rope, null, 'nach Tab');

  const b = setup('dynamite', { canFire: false });
  hang(b.worm);
  b.pressSpace();
  assert.equal(b.worm.rope, null, 'in der Rückzugszeit');
});

test('Das Seil bleibt fest, wenn der Mensch nicht handeln darf', () => {
  for (const options of [{ ai: true }, { canMove: false, canFire: false }]) {
    const { worm, pressSpace } = setup('bazooka', options);
    hang(worm);
    pressSpace();
    assert.ok(worm.rope, JSON.stringify(options));
  }
});

test('Ohne Seil lädt und feuert die Leertaste wie bisher', () => {
  const { controls, launcher, worm, fired } = setup('bazooka');
  assert.ok(worm.onGround);
  controls.onPress('Space');
  assert.equal(launcher.charging, true);
  controls.onRelease('Space');
  assert.equal(launcher.charging, false);
  assert.equal(fired.length, 1);
});
