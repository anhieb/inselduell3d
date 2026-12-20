import test from 'node:test';
import assert from 'node:assert/strict';
import { Practice } from '../src/practice.js';
import { weaponValue } from '../src/ai.js';
import { WEAPONS } from '../src/weapons.js';
import { loadMenuSettings } from '../src/prefs.js';

test('Tutorial braucht eine Winkeländerung und einen echten Granatenwurf', () => {
  const p = new Practice(true);
  p.observe(0.01, 'bazooka');
  p.fired('grenade');
  assert.equal(p.step, 0);
  p.observe(0.2, 'bazooka');
  assert.equal(p.step, 1);
  p.observe(0.2, 'grenade');
  p.fired('bazooka');
  assert.equal(p.step, 2);
  p.fired('grenade');
  assert.equal(p.step, 3);
});
test('Zugzeit aus dem Browser wird nur aus den angebotenen Zeiten übernommen', () => {
  const read = (turnTime) =>
    loadMenuSettings({ turnTime: 45 }, { getItem: () => JSON.stringify({ turnTime }) }).turnTime;
  assert.equal(read(60), 60);
  assert.equal(read(-10), 45);
});
test('KI verbraucht Vorräte über der Startmunition eher', () => {
  const score = (weapon, n) => weaponValue(weapon, 60, { ammo: { [weapon.id]: n }, turnsPlayed: 4 });
  assert.ok(score(WEAPONS.airstrike, 2) > score(WEAPONS.airstrike, 1));
  assert.equal(score(WEAPONS.homing, 2), score(WEAPONS.homing, 1));
});
