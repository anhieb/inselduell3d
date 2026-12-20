import test from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../src/terrain.js';
import { Worm } from '../src/worm.js';
import { Launcher, CHARGE_TIME } from '../src/launcher.js';
import { PHYSICS } from '../src/physics.js';
import { WORM } from '../src/worm.js';

const A = { name: 'A', color: '#00f' };
const B = { name: 'B', color: '#f00' };

function setup() {
  const terrain = new Terrain({ seed: 1 });
  terrain.heights.fill(5);
  const shooter = new Worm({ name: 'a', team: A, x: -20, terrain });
  const enemy = new Worm({ name: 'b', team: B, x: 10, terrain });
  const log = [];
  const launcher = new Launcher({
    onFire: (shot) => log.push(['fire', shot.weapon.id]),
    onEnd: (shot, result) => log.push(['end', result.type]),
    onCharge: (e) => typeof e === 'string' && log.push(['charge', e]),
  });
  return { terrain, shooter, enemy, launcher, log, worms: [shooter, enemy] };
}

function fly(s, wind = 0) {
  for (let i = 0; i < 2000 && s.launcher.shot; i++) s.launcher.updateShot(1 / 60, s.terrain, wind, s.worms);
}

test('Aufladen: Kraft waechst ueber CHARGE_TIME, Loslassen feuert mit der erreichten Kraft', () => {
  const s = setup();
  assert.ok(s.launcher.startCharge());
  assert.equal(s.launcher.startCharge(), false, 'doppeltes Starten');
  s.launcher.updateCharge(CHARGE_TIME / 2, s.shooter, true);
  assert.ok(Math.abs(s.launcher.power - 0.5) < 1e-9);
  s.launcher.fire(s.shooter);
  assert.ok(s.launcher.shot, 'kein Geschoss');
  assert.equal(s.launcher.charging, false);
  const v = s.launcher.shot.vel.length();
  const w = s.launcher.weapon;
  assert.ok(Math.abs(v - (w.minSpeed + 0.5 * (w.maxSpeed - w.minSpeed))) < 1e-6, `Geschwindigkeit ${v}`);
  assert.deepEqual(s.log.slice(0, 2), [
    ['charge', 'start'],
    ['charge', 'stop'],
  ]);
  assert.deepEqual(s.log[2], ['fire', 'bazooka']);
});

test('Volle Kraft feuert automatisch, Zielkraft der KI ebenfalls', () => {
  const s = setup();
  s.launcher.startCharge();
  s.launcher.updateCharge(CHARGE_TIME * 2, s.shooter, true);
  assert.ok(s.launcher.shot);

  const k = setup();
  k.launcher.startCharge(0.3);
  k.launcher.updateCharge(CHARGE_TIME * 0.2, k.shooter, true);
  assert.equal(k.launcher.shot, null, 'zu frueh gefeuert');
  k.launcher.updateCharge(CHARGE_TIME * 0.2, k.shooter, true);
  assert.ok(k.launcher.shot, 'nicht gefeuert');
  const w = k.launcher.weapon;
  assert.ok(
    Math.abs(k.launcher.shot.vel.length() - (w.minSpeed + 0.3 * (w.maxSpeed - w.minSpeed))) < 1e-6,
    'Kraft nicht exakt die Zielkraft',
  );
});

test('Laden wird abgebrochen, wenn Schiessen nicht mehr erlaubt ist', () => {
  const s = setup();
  s.launcher.startCharge();
  s.launcher.updateCharge(0.2, s.shooter, false);
  assert.equal(s.launcher.charging, false);
  assert.equal(s.launcher.power, 0);
  s.launcher.fire(s.shooter);
  assert.equal(s.launcher.shot, null, 'Feuern ohne Laden');
});

test('Geschoss fliegt bis zum Einschlag, onEnd wird genau einmal gerufen; Schuetze trifft sich nicht selbst', () => {
  const s = setup();
  s.shooter.aim = 0.6;
  s.launcher.startCharge();
  s.launcher.updateCharge(CHARGE_TIME * 0.6, s.shooter, true);
  s.launcher.fire(s.shooter);
  fly(s);
  assert.equal(s.launcher.shot, null);
  const ends = s.log.filter((e) => e[0] === 'end');
  assert.equal(ends.length, 1);
  assert.ok(['terrain', 'worm'].includes(ends[0][1]));
});

test('Waffenwechsel und Granate: Abpraller werden gemeldet, Explosion nach dem Zuender', () => {
  const s = setup();
  assert.equal(s.launcher.cycleWeapon().id, 'grenade');
  s.shooter.aim = 0.5;
  s.launcher.startCharge(0.5);
  s.launcher.updateCharge(CHARGE_TIME, s.shooter, true);
  let bounces = 0;
  for (let i = 0; i < 400 && s.launcher.shot; i++) if (s.launcher.updateShot(1 / 60, s.terrain, 5, s.worms)) bounces++;
  assert.ok(bounces >= 1, 'kein Abpraller gemeldet');
  assert.deepEqual(s.log.at(-1), ['end', 'explode']);
  // Nach dem Schuss ist die Waffe für diese Runde gesperrt, in der nächsten Runde wieder frei
  assert.equal(s.launcher.cycleWeapon().id, 'grenade', 'Waffe nach dem Schuss nicht gesperrt');
  s.launcher.select('grenade', s.shooter.team);
  for (const id of ['homing', 'shotgun', 'dynamite', 'airstrike', 'rope', 'teleport', 'choir', 'bazooka'])
    assert.equal(s.launcher.cycleWeapon().id, id);
});

test('Zentrale Physik-Konstante wird ueberall verwendet', () => {
  assert.equal(WORM.gravity, PHYSICS.gravity);
});

test('Flugbahn-Vorschau liegt auf der echten Flugbahn (bei Windstille) und endet am Gelaende', async () => {
  const { previewPath, launchParams } = await import('../src/launcher.js');
  const { WEAPONS } = await import('../src/weapons.js');
  const { Projectile } = await import('../src/projectile.js');
  const s = setup();
  s.shooter.aim = 0.7;
  const pts = previewPath(s.shooter, WEAPONS.bazooka, 0.6, s.terrain);
  assert.ok(pts.length >= 10, `zu wenige Punkte: ${pts.length}`);
  // echtes Geschoss mit denselben Startwerten fliegen lassen und an der Stelle jedes Vorschaupunkts vergleichen
  const { start, vel } = launchParams(s.shooter, WEAPONS.bazooka, 0.6);
  const p = new Projectile(start, vel);
  const dt = 0.7 / 16;
  for (let i = 0; i < pts.length; i++) {
    p.update(dt, s.terrain, 0);
    assert.ok(p.pos.distanceTo(pts[i]) < 0.15, `Punkt ${i} weicht ${p.pos.distanceTo(pts[i]).toFixed(3)} ab`);
  }
  // flach nach unten gezielt: Vorschau endet sofort am Boden
  s.shooter.aim = -1.3;
  assert.ok(previewPath(s.shooter, WEAPONS.bazooka, 0.3, s.terrain).length <= 2);
});

test('Vorschau-Kraft: beim Laden die aktuelle, danach die zuletzt benutzte', () => {
  const s = setup();
  assert.equal(s.launcher.previewPower(s.shooter), 0.5);
  s.launcher.startCharge();
  s.launcher.updateCharge(CHARGE_TIME * 0.3, s.shooter, true);
  assert.ok(Math.abs(s.launcher.previewPower(s.shooter) - 0.3) < 1e-9);
  s.launcher.fire(s.shooter);
  assert.ok(Math.abs(s.launcher.previewPower(s.shooter) - 0.3) < 1e-9, 'letzte Kraft vergessen');
  assert.equal(s.launcher.previewPower(s.enemy), 0.5, 'anderer Wurm hat eigene Kraft');
});

test('Vorgabe und bewusste Zielwahl bleiben bei Waffen- und Zugwechsel getrennt', () => {
  const { launcher, shooter, terrain } = setup();
  launcher.ensureTarget(shooter, terrain);
  assert.equal(launcher.targetAdjusted, false);
  for (const reset of [
    () => launcher.choose('bazooka', shooter.team),
    () => launcher.cycleWeapon(shooter.team),
    () => launcher.select('bazooka', shooter.team),
  ]) {
    launcher.setTarget(3, terrain);
    assert.equal(launcher.ensureTarget(shooter, terrain), 3);
    assert.equal(launcher.targetAdjusted, true);
    reset();
    assert.equal(launcher.targetAdjusted, false);
    assert.equal(launcher.targetX, null);
  }
});
