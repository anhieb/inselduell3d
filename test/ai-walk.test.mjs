import test from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../src/terrain.js';
import { Worm } from '../src/worm.js';
import { planShot, planTurn, reachablePositions, ghostAt, makeHitTest, WALK } from '../src/ai.js';
import { WEAPONS } from '../src/weapons.js';
import { simulateAirStrike } from '../src/airstrike.js';

const AIM = { aimMin: -1.4, aimMax: 1.48 };
const AI = { name: 'KI' };
const HUMAN = { name: 'Spieler' };
const ALL = [WEAPONS.bazooka, WEAPONS.grenade, WEAPONS.airstrike];

function terrainFrom(profile) {
  const t = new Terrain({ seed: 1 });
  for (let j = 0; j < t.vz; j++) {
    for (let i = 0; i < t.vx; i++) t.heights[j * t.vx + i] = profile(-t.width / 2 + i * t.cell);
  }
  return t;
}

function setup(profile, aiX, enemyX) {
  const terrain = terrainFrom(profile);
  const shooter = new Worm({ name: 'Bit', team: AI, x: aiX, terrain });
  const enemy = new Worm({ name: 'Bert', team: HUMAN, x: enemyX, terrain });
  return { terrain, shooter, enemy, worms: [shooter, enemy] };
}

test('Erreichbare Plaetze: Wand und Kante begrenzen den Weg', () => {
  // rechts bei x = 3 eine hohe Wand, links bei x = -6 geht es steil ins Wasser
  const s = setup((x) => (x > 3 ? 20 : x < -6 ? -4 : 5), 0, 30);
  const pos = reachablePositions(s.shooter, s.terrain);
  assert.ok(pos.length > 0);
  for (const p of pos) {
    assert.ok(p.x < 3, `hinter der Wand: ${p.x.toFixed(1)}`);
    assert.ok(p.x > -6.5, `ins Wasser: ${p.x.toFixed(1)}`);
    assert.ok(Math.abs(p.y - 5) < 1e-6);
  }
  // auf freier Fläche in beide Richtungen bis zur maximalen Strecke
  const open = setup(() => 5, 0, 30);
  const xs = reachablePositions(open.shooter, open.terrain).map((p) => p.x);
  assert.ok(Math.min(...xs) <= -WALK.maxDist + WALK.spacing && Math.max(...xs) >= WALK.maxDist - WALK.spacing);
  assert.equal(open.shooter.pos.x, 0, 'der echte Wurm wurde bewegt');
});

test('Ghost: gleicher Wurm an anderem Platz, Original unveraendert', () => {
  const s = setup(() => 5, 0, 30);
  const g = ghostAt(s.shooter, 7, 5);
  assert.equal(g.center.x, 7);
  assert.equal(g.team, s.shooter.team);
  assert.equal(s.shooter.pos.x, 0);
});

test('Gegner ausser Reichweite: KI laeuft naeher heran und trifft danach', () => {
  // Bazooka reicht auf flachem Land ca. v^2/g = 40^2/18 = 89 Einheiten
  const s = setup(() => 5, -76, 18);
  const opts = { shooter: s.shooter, worms: s.worms, terrain: s.terrain, wind: 0, weapons: ALL.slice(0, 2), ...AIM };
  const plan = planTurn(opts);
  assert.ok(plan.walkTo !== undefined, `KI laeuft nicht (robust ${plan.robust.toFixed(1)})`);
  assert.ok(plan.walkTo > s.shooter.pos.x, 'laeuft in die falsche Richtung');

  // Laufen ausführen (wie im Spiel: echte Wurm-Physik), dann neu planen
  s.shooter.moveDir = 1;
  for (let i = 0; i < 600 && s.shooter.pos.x < plan.walkTo; i++) s.shooter.update(1 / 60, s.terrain);
  s.shooter.moveDir = 0;
  const shot = planShot({ ...opts, shooter: s.shooter });
  assert.ok(shot.robust > 25, `vom neuen Platz kein guter Schuss (${shot.robust.toFixed(1)})`);

  // Ohne Erlaubnis zu laufen (Stufe leicht) bleibt sie stehen
  const still = setup(() => 5, -76, 18);
  const p2 = planTurn({ ...opts, shooter: still.shooter, worms: still.worms, terrain: still.terrain, walk: false });
  assert.equal(p2.walkTo, undefined);
});

test('Guter Schuss vom aktuellen Platz: KI laeuft nicht unnoetig', () => {
  const s = setup(() => 5, -20, 15);
  const plan = planTurn({
    shooter: s.shooter,
    worms: s.worms,
    terrain: s.terrain,
    wind: 0,
    weapons: ALL.slice(0, 2),
    ...AIM,
  });
  assert.equal(plan.walkTo, undefined);
  assert.ok(plan.robust >= WALK.goodEnough);
});

test('KI-Luftschlag: Zielpunkt trifft den Gegner, auch bei Wind', () => {
  for (const wind of [-4, 0, 4]) {
    const s = setup(() => 5, -30, 25);
    const plan = planShot({
      shooter: s.shooter,
      worms: s.worms,
      terrain: s.terrain,
      wind,
      weapons: [WEAPONS.airstrike],
      ...AIM,
    });
    assert.equal(plan.weapon, 'airstrike');
    const hits = simulateAirStrike(plan.target, plan.facing, s.terrain, wind, makeHitTest(s.shooter, s.worms));
    const nearest = Math.min(...hits.map((h) => h.point.distanceTo(s.enemy.center)));
    assert.ok(nearest < 2, `Wind ${wind}: naechste Bombe ${nearest.toFixed(1)} entfernt`);
    assert.ok(plan.robust > 20, `Wind ${wind}: robust ${plan.robust.toFixed(1)}`);
  }
});

test('Luftschlag wird aufgehoben, wenn die Bazooka genauso gut trifft', () => {
  const s = setup(() => 5, -30, 25);
  const plan = planShot({ shooter: s.shooter, worms: s.worms, terrain: s.terrain, wind: 0, weapons: ALL, ...AIM });
  assert.notEqual(plan.weapon, 'airstrike');
});

test('KI-Zug im Ablauf: denken, laufen, neu denken, zielen, schiessen bzw. Luftschlag', async () => {
  const { AiController } = await import('../src/ai-controller.js');
  const { Launcher } = await import('../src/launcher.js');
  const AIM_CTRL = { speed: 1.2, min: AIM.aimMin, max: AIM.aimMax };

  const run = (s, difficulty) => {
    const ai = new AiController(AIM_CTRL, () => 0.5);
    const launcher = new Launcher({ onFire: () => {}, onEnd: () => {} });
    ai.start(s.shooter, { worms: s.worms, terrain: s.terrain, wind: 0 }, { difficulty });
    const phases = [];
    for (let i = 0; i < 60 * 20 && !launcher.shot; i++) {
      s.shooter.moveDir = 0;
      ai.update(1 / 60, { canFire: true, difficulty, launcher });
      launcher.updateCharge(1 / 60, s.shooter, true);
      s.shooter.update(1 / 60, s.terrain);
      if (phases.at(-1) !== ai.phase) phases.push(ai.phase);
    }
    return { phases, launcher };
  };

  const far = setup(() => 5, -76, 18);
  far.shooter.team.ammo = { bazooka: Infinity, grenade: Infinity, airstrike: 0 };
  const x0 = far.shooter.pos.x;
  const a = run(far, 'schwer');
  assert.deepEqual(a.phases, ['think', 'walk', 'think', 'aim', 'charge']);
  assert.ok(far.shooter.pos.x > x0 + 2, 'Wurm hat sich nicht bewegt');
  assert.ok(a.launcher.shot, 'kein Schuss');

  const air = setup(() => 5, -30, 25);
  air.shooter.team = { name: 'KI', ammo: { bazooka: 0, grenade: 0, airstrike: 1 } };
  const b = run(air, 'mittel');
  assert.deepEqual(b.phases, ['think', 'target', 'done']);
  assert.equal(b.launcher.shot?.weapon.id, 'airstrike');
});

test('KI spart Luftschläge anfangs und variiert bei vergleichbaren Treffern', async () => {
  const { weaponValue } = await import('../src/ai.js');
  const team = { turnsPlayed: 2, lastAttack: 'bazooka' };
  const value = (id, score) => weaponValue(WEAPONS[id], score, team);
  assert.ok(value('airstrike', 55) < value('grenade', 30));
  assert.ok(value('bazooka', 35) < value('grenade', 30));
  assert.ok(value('bazooka', 55) > value('grenade', 30));
  assert.ok(value('airstrike', 10) > value('grenade', -1));
  team.turnsPlayed++;
  assert.ok(value('airstrike', 55) > value('grenade', 30));
});
