import test from 'node:test';
import * as THREE from 'three';
import assert from 'node:assert/strict';
import { Terrain } from '../src/terrain.js';
import { Worm } from '../src/worm.js';
import { Launcher } from '../src/launcher.js';
import { initialAmmo } from '../src/weapons.js';

function terrainFrom(profile) {
  const t = new Terrain({ seed: 1 });
  for (let j = 0; j < t.vz; j++) {
    for (let i = 0; i < t.vx; i++) t.heights[j * t.vx + i] = profile(-t.width / 2 + i * t.cell);
  }
  return t;
}

function setup(profile = () => 5) {
  const terrain = terrainFrom(profile);
  const team = { name: 'A', ammo: initialAmmo() };
  const shooter = new Worm({ name: 'a', team, x: -10, terrain });
  const log = [];
  const launcher = new Launcher({
    onFire: (s) => log.push(['fire', s.weapon.id]),
    onEnd: (s, r) => log.push(['end', r.type]),
  });
  return { terrain, shooter, team, launcher, log };
}

function runShot(s, worms) {
  for (let i = 0; i < 3000 && s.launcher.shot; i++) s.launcher.updateShot(1 / 60, s.terrain, 0, worms);
}

test('Teleporter: Ziel im Wasser wird abgelehnt, an Land springt der Wurm dorthin', () => {
  // Land links (Höhe 5), ab x = 20 Wasser (Höhe -3)
  const s = setup((x) => (x > 20 ? -3 : 5));
  s.launcher.select('teleport', s.team);
  s.launcher.setTarget(30, s.terrain);
  assert.equal(s.launcher.strike(s.shooter, s.terrain), false, 'ins Wasser geht nicht');
  assert.equal(s.team.ammo.teleport, 2, 'keine Munition verbraucht');

  s.launcher.setTarget(12, s.terrain);
  assert.ok(s.launcher.strike(s.shooter, s.terrain));
  assert.equal(s.team.ammo.teleport, 1);
  runShot(s, [s.shooter]);
  assert.deepEqual(s.log, [
    ['fire', 'teleport'],
    ['end', 'teleport'],
  ]);
  assert.ok(Math.abs(s.shooter.pos.x - 12) < 1e-9);
  assert.equal(s.shooter.pos.y, 5);
  assert.ok(s.shooter.takeEvents().some((e) => e.type === 'teleport'));
});

test('Teleporter: kein Fallschaden, auch von hoch oben nach unten', () => {
  const s = setup((x) => (x < 0 ? 25 : 2)); // hoher Berg links, tiefes Land rechts
  assert.equal(s.shooter.pos.y, 25);
  s.shooter.teleport(15, s.terrain);
  for (let i = 0; i < 60; i++) s.shooter.update(1 / 60, s.terrain);
  assert.equal(s.shooter.hp, s.shooter.maxHp);
  assert.equal(s.shooter.pos.y, 2);
});

test('Zielsuchende Rakete: findet einen Gegner, den die Bazooka mit gleichem Winkel verfehlt', async () => {
  const { WEAPONS } = await import('../src/weapons.js');
  const { simulateShot } = await import('../src/projectile.js');
  const { simulateHoming, pickTarget } = await import('../src/homing.js');
  const { makeHitTest, launch } = await import('../src/ai.js');
  const s = setup(() => 5);
  const enemy = new Worm({ name: 'b', team: { name: 'B' }, x: 25, terrain: s.terrain });
  const worms = [s.shooter, enemy];
  const hit = makeHitTest(s.shooter, worms);
  // Steil nach oben, viel zu kurz für die Bazooka
  const { start, vel } = launch(s.shooter, 1, 1.2, 0.5, WEAPONS.homing);
  const plain = simulateShot(start, vel, s.terrain, 0, 18, hit);
  const homing = simulateHoming(start, vel, s.terrain, 0, hit, { worms, shooter: s.shooter });
  assert.notEqual(plain.type, 'worm');
  assert.ok(plain.point.distanceTo(enemy.center) > 10, 'Bazooka landet weit weg');
  assert.ok(homing.type === 'worm' || homing.point.distanceTo(enemy.center) < 1.5, 'Rakete trifft den Gegner');
  assert.equal(pickTarget(start, worms, s.team), enemy, 'eigenes Team ist nie Ziel');
});

test('Zielsuchende Rakete: Spiel und KI-Vorausberechnung landen am selben Punkt', async () => {
  const { WEAPONS } = await import('../src/weapons.js');
  const { makeHitTest } = await import('../src/ai.js');
  const s = setup((x) => (Math.abs(x - 8) < 3 ? 14 : 5)); // Hügel dazwischen
  const enemy = new Worm({ name: 'b', team: { name: 'B' }, x: 22, terrain: s.terrain });
  const worms = [s.shooter, enemy];
  s.shooter.aim = 0.9;
  s.shooter.facing = 1;
  s.launcher.select('homing', s.team);
  s.launcher.startCharge(0.55, s.shooter);
  for (let i = 0; i < 200 && s.launcher.charging; i++) s.launcher.updateCharge(1 / 60, s.shooter, true);
  const shot = s.launcher.shot;
  const predicted = WEAPONS.homing.simulate(shot.pos, shot.vel, s.terrain, 1.5, makeHitTest(s.shooter, worms), {
    worms,
    shooter: s.shooter,
  });
  let result = null;
  const launcher = s.launcher;
  launcher.hooks.onEnd = (_s, r) => (result = r);
  for (let i = 0; i < 3000 && launcher.shot; i++) launcher.updateShot(1 / 60, s.terrain, 1.5, worms);
  assert.ok(result);
  assert.equal(result.type, predicted.type);
  assert.ok(result.point.distanceTo(predicted.point) < 0.3, `Abweichung ${result.point.distanceTo(predicted.point)}`);
  assert.equal(s.team.ammo.homing, 1);
});

test('Fässer: Explosion löst aus, Kette läuft nacheinander, Wurm in der Nähe zündet nichts', async () => {
  const { BarrelField, Barrel, BARRELS } = await import('../src/barrels.js');
  const s = setup(() => 5);
  const f = new BarrelField();
  f.list = [new Barrel(0, 5), new Barrel(4, 5), new Barrel(30, 5)];
  // Ein Wurm direkt daneben löst nichts aus (anders als eine Mine)
  for (let i = 0; i < 60; i++) f.update(1 / 60, s.terrain);
  assert.equal(f.busy, false);

  f.applyBlast(new THREE.Vector3(-2, 5.5, 0), 3);
  assert.ok(f.list[0].triggered && !f.list[1].triggered);
  const exploded = [];
  for (let i = 0; i < 120; i++) {
    f.update(1 / 60, s.terrain);
    for (const e of f.takeEvents()) {
      if (e.type !== 'explode') continue;
      exploded.push(e.barrel.pos.x);
      f.applyBlast(e.point, BARRELS.radius); // wie detonate() in main.js
    }
  }
  assert.deepEqual(exploded, [0, 4], 'erst das getroffene Fass, dann das Nachbarfass; das ferne bleibt');
  assert.equal(f.list.length, 1);
});

test('Fässer: fallen in einen Krater, im Wasser sind sie harmlos', async () => {
  const { BarrelField, Barrel } = await import('../src/barrels.js');
  const s = setup((x) => (x > 10 ? -4 : 5));
  const f = new BarrelField();
  f.list = [new Barrel(15, 6)];
  for (let i = 0; i < 120; i++) f.update(1 / 60, s.terrain);
  assert.equal(f.list.length, 0);
});

test('KI: nutzt ein Fass neben dem Gegner', async () => {
  const { Barrel, BARRELS } = await import('../src/barrels.js');
  const { scoreImpact } = await import('../src/ai.js');
  const { WEAPONS } = await import('../src/weapons.js');
  const s = setup(() => 5);
  const enemy = new Worm({ name: 'b', team: { name: 'B' }, x: 20, terrain: s.terrain });
  const barrel = new Barrel(17, 5);
  const worms = [s.shooter, enemy];
  // Einschlag am Fass, außer Reichweite des Gegners für die Bazooka allein
  const atBarrel = { type: 'terrain', point: new THREE.Vector3(14.5, 5, 0) };
  const without = scoreImpact(atBarrel, s.shooter, worms, WEAPONS.bazooka, []);
  const withBarrel = scoreImpact(atBarrel, s.shooter, worms, WEAPONS.bazooka, [barrel]);
  assert.ok(withBarrel > without + 10, `mit Fass ${withBarrel.toFixed(1)}, ohne ${without.toFixed(1)}`);
  assert.ok(BARRELS.radius > 0);
});

test('Themen: vollständige Farben, gleiche Insel-Erzeugung, andere Form und Farbe', async () => {
  const { THEMES, themeFor } = await import('../src/themes.js');
  const keys = Object.keys(THEMES.Wiese.palette).sort();
  for (const [name, t] of Object.entries(THEMES)) {
    assert.deepEqual(Object.keys(t.palette).sort(), keys, `${name}: Farben fehlen`);
    assert.ok(t.water.deep && t.water.shallow);
  }
  assert.equal(themeFor('gibt es nicht'), THEMES.Wiese);

  const wiese = new Terrain({ seed: 9 });
  const wueste = new Terrain({ seed: 9 });
  wueste.setTheme('Wüste');
  wueste.generate(9);
  // Wiese ist unverändert gegenüber vorher (Faktoren 1), Wüste hat dieselbe Insel, aber flacher
  const top = (t) => Math.max(...t.heights);
  assert.ok(top(wueste) < top(wiese), 'Wüste: flachere Hügel');
  const color = (t) => t.geometry.attributes.color.array.slice(0, 3).join();
  assert.notEqual(color(wiese), color(wueste), 'andere Farben');
});

test('Touch-Steuerung: an bei Finger-Geräten, per Adresse erzwingbar', async () => {
  const { touchEnabled } = await import('../src/touch.js');
  assert.equal(touchEnabled('', true), true);
  assert.equal(touchEnabled('', false), false);
  assert.equal(touchEnabled('?touch=1', false), true);
  assert.equal(touchEnabled('?debug&touch=0', true), false);
});

test('Zeitlupe: bremst weich ab, hält nach dem Auslöser, endet und nur einmal pro Runde', async () => {
  const { SlowMotion, SLOWMO } = await import('../src/slowmo.js');
  const s = new SlowMotion();
  const dt = 1 / 60;
  assert.equal(s.update(dt, false), 1);
  s.update(dt, true);
  assert.ok(s.scale < 1 && s.scale > SLOWMO.scale, 'weich, nicht sofort');
  for (let i = 0; i < 30; i++) s.update(dt, true);
  assert.equal(s.scale, SLOWMO.scale);
  for (let i = 0; i < 50; i++) s.update(dt, false); // Einschlag vorbei, Zeitlupe hält noch kurz
  assert.equal(s.scale, SLOWMO.scale);
  for (let i = 0; i < 120; i++) s.update(dt, false);
  assert.equal(s.scale, 1, 'wieder normal');
  for (let i = 0; i < 30; i++) s.update(dt, true);
  assert.equal(s.scale, 1, 'in derselben Runde kein zweites Mal');
  s.reset();
  for (let i = 0; i < 30; i++) s.update(dt, true);
  assert.equal(s.scale, SLOWMO.scale, 'neue Runde: wieder möglich');
  for (let i = 0; i < 400; i++) s.update(dt, true); // kreist endlos: nach maxReal Schluss
  assert.equal(s.scale, 1);
});

test('Zeitlupe: tödlich nur, wenn der Einschlag den Wurm ausschalten würde', async () => {
  const { lethalNear } = await import('../src/slowmo.js');
  const { expectedBlastDamage } = await import('../src/ai.js');
  const s = setup(() => 5);
  const enemy = new Worm({ name: 'b', team: { name: 'B' }, x: 10, terrain: s.terrain });
  const near = enemy.center.clone();
  assert.equal(lethalNear(near, [enemy], 4.5, 50, expectedBlastDamage), false, '100 LP, 50 Schaden: nicht tödlich');
  enemy.hp = 30;
  assert.equal(lethalNear(near, [enemy], 4.5, 50, expectedBlastDamage), true);
  assert.equal(lethalNear(near.clone().setX(30), [enemy], 4.5, 50, expectedBlastDamage), false, 'zu weit weg');
});
