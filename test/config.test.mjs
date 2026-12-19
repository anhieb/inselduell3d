import test from 'node:test';
import assert from 'node:assert/strict';
import { applySettings, resetSettings, describeSettings } from '../src/config.js';
import { PHYSICS } from '../src/physics.js';
import { WORM } from '../src/worm.js';
import { RULES } from '../src/game.js';
import { WEAPONS } from '../src/weapons.js';
import { GRENADE } from '../src/grenade.js';
import { readFileSync } from 'node:fs';

test.afterEach(() => resetSettings());

test('Gültige Werte werden übernommen, abgeleitete Werte nachgezogen', () => {
  const r = applySettings({ physics: { gravity: 9.81 }, worm: { maxHp: 175 }, weapons: { grenade: { fuse: 5 } } });
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(r.applied.sort(), ['physics.gravity', 'weapons.grenade.fuse', 'worm.maxHp']);
  assert.equal(PHYSICS.gravity, 9.81);
  assert.equal(WORM.gravity, 9.81, 'Wurm-Schwerkraft nicht synchron');
  assert.equal(WORM.maxHp, 175);
  assert.equal(GRENADE.fuse, 5);
  assert.equal(WEAPONS.grenade.fuse, 5);
});

test('Falscher Typ, Bereich überschritten, unbekannter Schlüssel: ignoriert mit Warnung, Rest gilt', () => {
  const r = applySettings({
    worm: { walkSpeed: 'schnell', maxHp: -5, flughoehe: 3 },
    rules: { turnTime: 30 },
  });
  assert.equal(r.warnings.length, 3);
  assert.match(r.warnings.join('\n'), /walkSpeed.*Zahl/);
  assert.match(r.warnings.join('\n'), /maxHp.*außerhalb/);
  assert.match(r.warnings.join('\n'), /flughoehe.*keine bekannte/);
  assert.equal(WORM.walkSpeed, 3.2, 'ungültiger Wert wurde übernommen');
  assert.equal(WORM.maxHp, 150);
  assert.equal(RULES.turnTime, 30, 'gültiger Wert daneben wurde nicht übernommen');
});

test('Kommentare mit "_" werden ignoriert, Unsinn statt Objekt startet mit Standardwerten', () => {
  assert.deepEqual(applySettings({ _info: 'Hallo', worm: { _info: 'x', maxHp: 80 } }).warnings, []);
  assert.equal(WORM.maxHp, 80);
  resetSettings();
  for (const bad of [null, 42, 'text', [1, 2]]) {
    const r = applySettings(bad);
    assert.equal(r.applied.length, 0);
    assert.equal(r.warnings.length, 1);
  }
  assert.equal(WORM.maxHp, 150);
});

test('minSpeed größer als maxSpeed wird erkannt und zurückgesetzt', () => {
  const r = applySettings({ weapons: { bazooka: { minSpeed: 50, maxSpeed: 20 } } });
  assert.ok(r.warnings.some((w) => w.includes('minSpeed')));
  assert.equal(WEAPONS.bazooka.minSpeed, 8);
  assert.equal(WEAPONS.bazooka.maxSpeed, 40);
});

test('Die mitgelieferte public/settings.json ist gültig und entspricht den Standardwerten', () => {
  const json = JSON.parse(readFileSync(new URL('../public/settings.json', import.meta.url), 'utf8'));
  const before = describeSettings().map((d) => [d.path, d.value]);
  const r = applySettings(json);
  assert.deepEqual(r.warnings, []);
  assert.equal(r.applied.length, describeSettings().length, 'nicht alle Einstellungen stehen in der Datei');
  assert.deepEqual(
    describeSettings().map((d) => [d.path, d.value]),
    before,
    'Datei weicht von den Code-Standardwerten ab',
  );
});

test('Ganzzahlige Werte (Munition, Bombenzahl) lehnen Kommazahlen ab', async () => {
  const { WEAPONS } = await import('../src/weapons.js');
  const { AIRSTRIKE } = await import('../src/airstrike.js');
  const r = applySettings({ weapons: { airstrike: { ammo: 2.5, bombs: 3 } } });
  assert.equal(r.warnings.length, 1);
  assert.match(r.warnings[0], /ganze Zahl/);
  assert.equal(WEAPONS.airstrike.ammo, 1);
  assert.equal(AIRSTRIKE.bombs, 3);
});
