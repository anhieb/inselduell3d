import test from 'node:test';
import assert from 'node:assert/strict';
import { Terrain, mulberry32 } from '../src/terrain.js';
import { Worm } from '../src/worm.js';
import { planShot, launch, applyNoise, scoreImpact, makeHitTest } from '../src/ai.js';
import { simulateShot } from '../src/projectile.js';

const WEAPON = { radius: 4.5, damage: 50, minSpeed: 8, maxSpeed: 40 };
const AIM = { aimMin: -1.4, aimMax: 1.48 };
const AI = { name: 'KI', color: '#f00' };
const HUMAN = { name: 'Spieler', color: '#00f' };

function terrainFrom(profile) {
  const t = new Terrain({ seed: 1 });
  for (let j = 0; j < t.vz; j++) {
    for (let i = 0; i < t.vx; i++) t.heights[j * t.vx + i] = profile(-t.width / 2 + i * t.cell);
  }
  return t;
}

function setup(profile, aiX, enemyX, extra = []) {
  const terrain = terrainFrom(profile);
  const shooter = new Worm({ name: 'Bit', team: AI, x: aiX, terrain });
  const enemy = new Worm({ name: 'Bert', team: HUMAN, x: enemyX, terrain });
  const others = extra.map(([team, x]) => new Worm({ name: 'X', team, x, terrain }));
  return { terrain, shooter, enemy, worms: [shooter, enemy, ...others] };
}

/** Plan ausführen wie im Spiel (inkl. Treffer auf Würmer) und den Einschlag liefern. */
function execute(plan, s, wind) {
  const { start, vel } = launch(s.shooter, plan.facing, plan.aim, plan.power, WEAPON);
  return simulateShot(start, vel, s.terrain, wind, 18, makeHitTest(s.shooter, s.worms));
}

test('KI trifft einen Gegner auf flachem Gelaende, in beide Richtungen', () => {
  for (const [ax, ex] of [
    [-20, 15],
    [25, -10],
  ]) {
    const s = setup(() => 5, ax, ex);
    const plan = planShot({ shooter: s.shooter, worms: s.worms, terrain: s.terrain, wind: 0, weapon: WEAPON, ...AIM });
    assert.equal(plan.facing, Math.sign(ex - ax), 'schiesst in die falsche Richtung');
    const hit = execute(plan, s, 0);
    const d = hit.point.distanceTo(s.enemy.center);
    assert.ok(d < 2, `Einschlag ${d.toFixed(2)} vom Gegner entfernt`);
    assert.ok(plan.score > 30, `Score ${plan.score}`);
  }
});

test('KI gleicht Wind aus (Bogenschuss ueber einen Berg)', () => {
  const hill = (x) => 5 + Math.max(0, 14 - Math.abs(x) * 1.2);
  for (const wind of [-4, 4]) {
    const s = setup(hill, -25, 25);
    const opts = { shooter: s.shooter, worms: s.worms, terrain: s.terrain, weapon: WEAPON, ...AIM };
    const plan = planShot({ ...opts, wind });
    const hit = execute(plan, s, wind);
    assert.ok(hit.point.distanceTo(s.enemy.center) < 2.5, `Wind ${wind}: daneben (x=${hit.point.x.toFixed(1)})`);
    // Gegenprobe: der für Windstille geplante Schuss verfehlt bei diesem Wind deutlich
    const naive = execute(planShot({ ...opts, wind: 0 }), s, wind);
    assert.ok(naive.point.distanceTo(s.enemy.center) > 4, `Wind ${wind}: Wind spielt keine Rolle`);
  }
});

test('KI schiesst ueber einen Berg zwischen sich und dem Gegner', () => {
  const s = setup((x) => 5 + Math.max(0, 14 - Math.abs(x) * 1.2), -25, 25); // 14 hoher Hügel in der Mitte
  const plan = planShot({ shooter: s.shooter, worms: s.worms, terrain: s.terrain, wind: 0, weapon: WEAPON, ...AIM });
  const hit = execute(plan, s, 0);
  assert.ok(hit.point.distanceTo(s.enemy.center) < 2.5, `landet bei x=${hit.point.x.toFixed(1)}`);
  assert.ok(plan.aim > 0.4, 'muss steil ueber den Berg schiessen');
});

test('KI nimmt keinen Schuss, der vor allem das eigene Team trifft', () => {
  // Eigener Wurm steht direkt neben dem Gegner, ein zweiter Gegner steht frei
  const s = setup(() => 5, -30, 0, [
    [AI, 1.5],
    [HUMAN, 30],
  ]);
  const plan = planShot({ shooter: s.shooter, worms: s.worms, terrain: s.terrain, wind: 0, weapon: WEAPON, ...AIM });
  const hit = execute(plan, s, 0);
  const ally = s.worms[2];
  assert.ok(hit.point.distanceTo(ally.center) > 4.5 * 1.6 - 0.5, `trifft eigenen Wurm (x=${hit.point.x.toFixed(1)})`);
  assert.ok(plan.score > 0);
});

test('Bewertung: Wasser ist schlecht, Fehlschuss nahe am Gegner besser als weit weg', () => {
  const s = setup(() => 5, -20, 10);
  const at = (x, type = 'terrain') => ({ type, point: s.enemy.center.clone().setX(x).setY(5) });
  const water = scoreImpact(at(10, 'water'), s.shooter, s.worms, WEAPON);
  const near = scoreImpact(at(20), s.shooter, s.worms, WEAPON);
  const far = scoreImpact(at(40), s.shooter, s.worms, WEAPON);
  const direct = scoreImpact(at(10), s.shooter, s.worms, WEAPON);
  assert.ok(direct > 0 && direct > near && near > far && far > water);
});

test('Bewertung: Schuss vor die eigenen Füße ist schlechter als ein harmloser Fehlschuss', () => {
  // Gegner außer Reichweite: Früher bekam Eigenschaden (-2) eine bessere Note als ein Fehlschuss (-30),
  // weil der Abstand zum Gegner nur bei Punktzahl 0 abgezogen wurde. Gefunden mit scripts/balance.mjs.
  const s = setup(() => 5, -40, 40);
  const shotgun = { radius: 1.3, damage: 36 };
  const feet = { type: 'terrain', point: s.shooter.center.clone().setY(4.8).setX(-39) };
  const harmless = { type: 'terrain', point: s.shooter.center.clone().setY(5).setX(0) };
  const selfHit = scoreImpact(feet, s.shooter, s.worms, shotgun);
  const miss = scoreImpact(harmless, s.shooter, s.worms, shotgun);
  assert.ok(
    selfHit < miss,
    `Eigenschaden ${selfHit.toFixed(1)} muss schlechter sein als Fehlschuss ${miss.toFixed(1)}`,
  );
});

test('Streuung: je leichter, desto ungenauer; Plan ist deterministisch', () => {
  const s = setup(() => 5, -20, 15);
  const opts = { shooter: s.shooter, worms: s.worms, terrain: s.terrain, wind: 1.5, weapon: WEAPON, ...AIM };
  const plan = planShot(opts);
  assert.deepEqual(planShot(opts).aim, plan.aim);
  const spread = (difficulty) => {
    const rand = mulberry32(5);
    let sum = 0;
    for (let i = 0; i < 200; i++) {
      const p = applyNoise(plan, difficulty, rand, AIM.aimMin, AIM.aimMax);
      sum += Math.abs(p.aim - plan.aim) + Math.abs(p.power - plan.power);
    }
    return sum / 200;
  };
  assert.ok(spread('leicht') > spread('mittel') && spread('mittel') > spread('schwer'));
});

test('Planung ist schnell genug fuer das Spiel', () => {
  const s = setup(() => 5, -20, 15);
  const t0 = performance.now();
  const plan = planShot({ shooter: s.shooter, worms: s.worms, terrain: s.terrain, wind: 2, weapon: WEAPON, ...AIM });
  const ms = performance.now() - t0;
  assert.ok(ms < 3000, `${ms.toFixed(0)} ms`);
  console.log(`  Planung: ${plan.sims} Simulationen in ${ms.toFixed(0)} ms`);
});

test('Mit Bazooka und Granate: KI waehlt eine Waffe und trifft damit', async () => {
  const { WEAPONS } = await import('../src/weapons.js');
  const list = [WEAPONS.bazooka, WEAPONS.grenade];
  const s = setup(() => 5, -20, 15);
  const plan = planShot({ shooter: s.shooter, worms: s.worms, terrain: s.terrain, wind: 0, weapons: list, ...AIM });
  assert.ok(['bazooka', 'grenade'].includes(plan.weapon));
  const w = WEAPONS[plan.weapon];
  const { start, vel } = launch(s.shooter, plan.facing, plan.aim, plan.power, w);
  const r = w.simulate(start, vel, s.terrain, 0, makeHitTest(s.shooter, s.worms));
  assert.ok(r.point.distanceTo(s.enemy.center) < 3, `${plan.weapon}: daneben`);
});

test('Waffenwahl: Gegner in einer Grube bei starkem Wind, Wahl ist mindestens so gut wie nur Bazooka', async () => {
  const { WEAPONS } = await import('../src/weapons.js');
  // Gegner in einem tiefen, schmalen Loch: die Granate rollt hinein, die Bazooka muss exakt treffen
  const pit = (x) => (Math.abs(x - 12) < 2.5 ? 1 : 5); // 4 tiefe, 5 breite Grube
  const s = setup(pit, -18, 12);
  const opts = { shooter: s.shooter, worms: s.worms, terrain: s.terrain, ...AIM };
  const both = planShot({ ...opts, wind: 5, weapons: [WEAPONS.bazooka, WEAPONS.grenade] });
  const onlyBazooka = planShot({ ...opts, wind: 5, weapons: [WEAPONS.bazooka] });
  // Die Wahl muss mindestens so robust sein wie die reine Bazooka-Lösung
  assert.ok(both.robust >= onlyBazooka.robust - 1e-6);
  console.log(
    `  Grube + Wind: gewaehlt ${both.weapon} (robust ${both.robust.toFixed(1)}), nur Bazooka robust ${onlyBazooka.robust.toFixed(1)}`,
  );
});
