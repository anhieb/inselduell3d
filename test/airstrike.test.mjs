import test from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../src/terrain.js';
import { Worm } from '../src/worm.js';
import { Launcher } from '../src/launcher.js';
import { AIRSTRIKE, dropStates, simulateAirStrike, strikeDirection } from '../src/airstrike.js';
import { WEAPONS, initialAmmo, ammoLeft } from '../src/weapons.js';

function flat(h = 5) {
  const t = new Terrain({ seed: 1 });
  t.heights.fill(h);
  return t;
}

function setup() {
  const terrain = flat();
  const A = { name: 'A', ammo: initialAmmo() };
  const B = { name: 'B', ammo: initialAmmo() };
  const shooter = new Worm({ name: 'a', team: A, x: -30, terrain });
  const enemy = new Worm({ name: 'b', team: B, x: 20, terrain });
  const log = [];
  const launcher = new Launcher({
    onFire: (shot) => log.push(['fire', shot.weapon.id]),
    onBlast: (shot, e) => log.push(['blast', e.type, e.point.x]),
    onEnd: (shot, r) => log.push(['end', r.type]),
  });
  return { terrain, shooter, enemy, launcher, log, worms: [shooter, enemy] };
}

test('Ohne Wind landen die Bomben gleichmaessig um den Zielpunkt', () => {
  const t = flat();
  for (const dir of [1, -1]) {
    const hits = simulateAirStrike(10, dir, t, 0);
    assert.equal(hits.length, AIRSTRIKE.bombs);
    const xs = hits.map((h) => h.point.x).sort((a, b) => a - b);
    const mid = xs[(xs.length / 2) | 0];
    assert.ok(Math.abs(mid - 10) < 0.3, `Mitte bei ${mid.toFixed(2)} statt 10`);
    const span = xs.at(-1) - xs[0];
    const expected = (AIRSTRIKE.bombs - 1) * AIRSTRIKE.spacing;
    assert.ok(Math.abs(span - expected) < 0.5, `Streuung ${span.toFixed(2)} statt ${expected}`);
    for (const h of hits) assert.equal(h.type, 'terrain');
  }
});

test('Wind verschiebt die Bomben in Windrichtung', () => {
  const t = flat();
  const mean = (wind) => simulateAirStrike(0, 1, t, wind).reduce((s, h) => s + h.point.x, 0) / AIRSTRIKE.bombs;
  assert.ok(mean(4) > mean(0) + 3, 'Rueckenwind wirkt nicht');
  assert.ok(mean(-4) < mean(0) - 3, 'Gegenwind wirkt nicht');
});

test('Flugrichtung: vom Schuetzen zum Ziel, Abwurf vor dem Ziel', () => {
  const t = flat();
  const w = new Worm({ name: 'a', team: {}, x: -10, terrain: t });
  assert.equal(strikeDirection(w, 20), 1);
  assert.equal(strikeDirection(w, -40), -1);
  for (const d of dropStates(20, 1, t)) assert.ok(d.pos.x < 20, 'Bombe wird hinter dem Ziel abgeworfen');
});

test('Luftschlag im Spiel: alle Bomben explodieren, Treffer wie vorausberechnet, Munition sinkt', () => {
  const s = setup();
  s.launcher.select('airstrike', s.shooter.team);
  assert.equal(s.launcher.weaponId, 'airstrike');
  assert.equal(s.launcher.startCharge(), false, 'Luftschlag darf nicht aufgeladen werden');
  s.launcher.setTarget(s.enemy.pos.x, s.terrain);
  const predicted = simulateAirStrike(s.enemy.pos.x, 1, s.terrain, 2).map((h) => h.point.x);
  assert.ok(s.launcher.strike(s.shooter, s.terrain));
  assert.equal(ammoLeft(s.shooter.team, 'airstrike'), 0);
  // Regression: der Luftschlag zählt als Schuss, sonst schaltete das Spiel danach zurück in die Zielphase
  assert.equal(s.launcher.shotsLeft, 0);
  for (let i = 0; i < 2000 && s.launcher.shot; i++) s.launcher.updateShot(1 / 60, s.terrain, 2, []);
  const blasts = s.log.filter((e) => e[0] === 'blast');
  assert.equal(blasts.length, AIRSTRIKE.bombs);
  // Spiel (mit Frame-Raster) und Vorausberechnung stimmen überein
  blasts.forEach((b, i) =>
    assert.ok(Math.abs(b[2] - predicted[i]) < 0.3, `Bombe ${i}: ${b[2].toFixed(2)} statt ${predicted[i].toFixed(2)}`),
  );
  assert.deepEqual(s.log.at(-1), ['end', 'done']);
  // Leer: kein zweiter Luftschlag, Waffenwechsel überspringt ihn
  assert.equal(s.launcher.strike(s.shooter, s.terrain), false);
  s.launcher.select('airstrike', s.shooter.team);
  assert.equal(s.launcher.weaponId, 'bazooka', 'leere Waffe wurde gewaehlt');
  const order = ['grenade', 'homing', 'shotgun', 'dynamite', 'rope', 'teleport', 'choir', 'bazooka']; // Luftschlag leer: wird übersprungen
  for (const id of order) assert.equal(s.launcher.cycleWeapon(s.shooter.team).id, id);
});

test('Zielpunkt bleibt auf der Insel', () => {
  const s = setup();
  s.launcher.setTarget(500, s.terrain);
  assert.ok(s.launcher.targetX < s.terrain.width / 2);
  s.launcher.targetX = null;
  assert.equal(s.launcher.ensureTarget(s.shooter, s.terrain), s.shooter.pos.x + 16 * s.shooter.facing);
  assert.equal(WEAPONS.airstrike.aim, 'target');
});
