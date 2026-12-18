import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Terrain, mulberry32 } from '../src/terrain.js';
import { Worm } from '../src/worm.js';
import { TurnManager } from '../src/game.js';
import { Launcher, launchParams, previewPath } from '../src/launcher.js';
import { WEAPONS, initialAmmo } from '../src/weapons.js';
import { traceRay } from '../src/shotgun.js';
import { planShot, makeHitTest, expectedBlastDamage } from '../src/ai.js';
import { AiController } from '../src/ai-controller.js';

function terrainFrom(profile) {
  const t = new Terrain({ seed: 1 });
  for (let j = 0; j < t.vz; j++) {
    for (let i = 0; i < t.vx; i++) t.heights[j * t.vx + i] = profile(-t.width / 2 + i * t.cell);
  }
  return t;
}

function setup(profile = () => 5) {
  const terrain = terrainFrom(profile);
  const A = { name: 'A', ammo: initialAmmo() };
  const B = { name: 'B', ammo: initialAmmo() };
  const shooter = new Worm({ name: 'a', team: A, x: -10, terrain });
  const enemy = new Worm({ name: 'b', team: B, x: 10, terrain });
  const log = [];
  const launcher = new Launcher({
    onFire: (s) => log.push(['fire', s.weapon.id]),
    onEnd: (s, r) => log.push(['end', r.type]),
  });
  return { terrain, shooter, enemy, launcher, log, worms: [shooter, enemy] };
}

function flyAll(s) {
  for (let i = 0; i < 2000 && s.launcher.shot; i++) s.launcher.updateShot(1 / 60, s.terrain, 0, s.worms);
}

test('Schrotflinte: Strahl trifft Wurm, Gelände, Wasser oder nichts', () => {
  const s = setup((x) => (x > 20 ? 20 : x < -12 ? -3 : 5));
  const hit = makeHitTest(s.shooter, s.worms);
  const start = s.shooter.center.add(new THREE.Vector3(1, 0, 0));
  assert.equal(traceRay(start, new THREE.Vector3(1, 0, 0), s.terrain, hit, 45).type, 'worm');
  assert.equal(traceRay(start, new THREE.Vector3(1, 0, 0), s.terrain, null, 45).type, 'terrain'); // Wand bei x = 20
  assert.equal(traceRay(start, new THREE.Vector3(-1, -0.15, 0), s.terrain, null, 45).type, 'water');
  assert.equal(traceRay(start, new THREE.Vector3(0, 1, 0), s.terrain, null, 45).type, 'out');
});

test('Schrotflinte: feuert sofort, zwei Schüsse pro Runde, Waffe danach gesperrt', () => {
  const s = setup();
  s.launcher.select('shotgun', s.shooter.team);
  s.shooter.aim = 0;
  s.shooter.facing = 1;
  assert.equal(s.launcher.startCharge(), false, 'ohne Schützen darf nicht sofort gefeuert werden');
  assert.ok(s.launcher.startCharge(null, s.shooter));
  assert.equal(s.launcher.charging, false);
  assert.equal(s.launcher.shotsLeft, 1);
  assert.ok(s.launcher.locked);
  assert.equal(s.launcher.choose('bazooka', s.shooter.team), false, 'Waffenwechsel nach erstem Schuss');
  flyAll(s);
  assert.deepEqual(s.log.slice(-1), [['end', 'worm']]);
  assert.ok(s.launcher.startCharge(null, s.shooter), 'zweiter Schuss');
  flyAll(s);
  assert.equal(s.launcher.shotsLeft, 0);
  assert.equal(s.launcher.startCharge(null, s.shooter), false, 'dritter Schuss');
  // Vorschau: gerade Linie
  s.launcher.select('shotgun', s.shooter.team);
  const pts = previewPath(s.shooter, WEAPONS.shotgun, 1, s.terrain);
  assert.ok(pts.length > 5 && pts.every((p) => Math.abs(p.y - pts[0].y) < 1e-6));
});

test('Rundenablauf: nach dem ersten Schrotschuss zurück in die Zielphase, die Zeit läuft weiter', () => {
  const worms = [
    { name: 'a', team: { name: 'A' }, alive: true },
    { name: 'b', team: { name: 'B' }, alive: true },
  ];
  const tm = new TurnManager([worms[0].team, worms[1].team], worms, mulberry32(1));
  tm.start();
  tm.update(5, false);
  const left = tm.timeLeft;
  tm.fired();
  assert.equal(tm.phase, 'firing');
  tm.shotDone({ again: true });
  assert.equal(tm.phase, 'aim');
  assert.equal(tm.timeLeft, left);
  tm.fired();
  tm.shotDone();
  assert.equal(tm.phase, 'retreat');
});

test('Dynamit: wird vor die Füße gelegt, explodiert nach 5 Sekunden mit großem Radius', () => {
  const s = setup();
  s.shooter.facing = -1;
  const { start } = launchParams(s.shooter, WEAPONS.dynamite, 0.3);
  assert.ok(Math.abs(start.x - (s.shooter.pos.x - 0.5)) < 1e-6, 'nicht vor den Füßen');
  s.launcher.select('dynamite', s.shooter.team);
  assert.ok(s.launcher.startCharge(null, s.shooter));
  assert.equal(s.shooter.team.ammo.dynamite, 0);
  let t = 0;
  while (s.launcher.shot && t < 10) {
    s.launcher.updateShot(1 / 60, s.terrain, 0, s.worms);
    t += 1 / 60;
  }
  assert.ok(Math.abs(t - WEAPONS.dynamite.fuse) < 0.05, `Explosion nach ${t.toFixed(2)} s`);
  assert.deepEqual(s.log.at(-1), ['end', 'explode']);
  assert.ok(WEAPONS.dynamite.radius > WEAPONS.bazooka.radius);
});

test('KI trifft mit der Schrotflinte und kennt jetzt auch Dynamit', () => {
  const s = setup();
  const plan = planShot({
    shooter: s.shooter,
    worms: s.worms,
    terrain: s.terrain,
    wind: 0,
    weapons: [WEAPONS.shotgun],
    aimMin: -1.4,
    aimMax: 1.48,
  });
  assert.equal(plan.weapon, 'shotgun');
  assert.equal(plan.power, 1);
  assert.ok(plan.score > 15, `Score ${plan.score}`);

  const ai = new AiController({ speed: 1.2, min: -1.4, max: 1.48 });
  ai.start(s.shooter, { worms: s.worms, terrain: s.terrain, wind: 0 });
  const ids = ai.turn.base.weapons.map((w) => w.id);
  assert.ok(ids.includes('shotgun') && ids.includes('dynamite') && !ids.includes('rope'));
});

test('KI mit Dynamit: legt es neben den Gegner und flieht in der Rückzugszeit aus dem Wirkungsbereich', async () => {
  const { AiController } = await import('../src/ai-controller.js');
  const { RULES } = await import('../src/game.js');
  const s = setup();
  // Gegner direkt neben der KI: ideal für Dynamit
  s.enemy.pos.set(s.shooter.pos.x + 2, 5, 0);
  s.shooter.team.ammo = { bazooka: 0, grenade: 0, shotgun: 0, dynamite: 1, airstrike: 0, rope: Infinity };
  const plan = planShot({
    shooter: s.shooter,
    worms: s.worms,
    terrain: s.terrain,
    wind: 0,
    weapons: [WEAPONS.dynamite],
    aimMin: -1.4,
    aimMax: 1.48,
  });
  assert.equal(plan.facing, 1, 'legt das Dynamit nicht zum Gegner hin');
  assert.ok(plan.escapeTo < s.shooter.pos.x - 5, `flieht nicht weit genug (escapeTo ${plan.escapeTo.toFixed(1)})`);
  assert.ok(plan.score > 30, `Score ${plan.score.toFixed(1)}`);

  // Ganzer Ablauf: denken, zielen, legen, flüchten. Die Rückzugszeit wird hier nachgespielt.
  const ai = new AiController({ speed: 1.2, min: -1.4, max: 1.48 }, () => 0.5);
  ai.start(s.shooter, { worms: s.worms, terrain: s.terrain, wind: 0 }, { difficulty: 'schwer' });
  let retreat = null;
  const phases = [];
  for (let i = 0; i < 60 * 12; i++) {
    s.shooter.moveDir = 0;
    const canFire = retreat === null;
    const canMove = canFire || retreat > 0;
    ai.update(1 / 60, { canFire, canMove, difficulty: 'schwer', launcher: s.launcher });
    if (retreat === null && s.launcher.shot)
      retreat = RULES.retreatTime; // im Spiel: tm.shotDone() in onFire
    else if (retreat !== null) retreat -= 1 / 60;
    s.launcher.updateShot(1 / 60, s.terrain, 0, s.worms);
    s.shooter.update(1 / 60, s.terrain);
    if (phases.at(-1) !== ai.phase) phases.push(ai.phase);
    if (s.log.some((e) => e[0] === 'end')) break;
  }
  assert.deepEqual(phases, ['think', 'aim', 'escape']);
  assert.deepEqual(s.log.at(-1), ['end', 'explode']);
  // Beim Knall: kaum noch Schaden am eigenen Wurm (gleiche Formel wie im Spiel)
  const self = expectedBlastDamage(s.shooter, plan.point, WEAPONS.dynamite.radius, WEAPONS.dynamite.damage);
  assert.ok(
    self < 10,
    `eigener Schaden ${self.toFixed(1)} (Abstand ${Math.abs(s.shooter.pos.x - plan.point.x).toFixed(1)})`,
  );
});
