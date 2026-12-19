import test from 'node:test';
import assert from 'node:assert/strict';
import { Terrain, mulberry32 } from '../src/terrain.js';
import { Worm, WORM } from '../src/worm.js';
import { Crate, CrateField, CRATES, findDropX, crateValue } from '../src/crates.js';
import { planTurn } from '../src/ai.js';
import { WEAPONS } from '../src/weapons.js';

function terrainFrom(profile) {
  const t = new Terrain({ seed: 1 });
  for (let j = 0; j < t.vz; j++) {
    for (let i = 0; i < t.vx; i++) t.heights[j * t.vx + i] = profile(-t.width / 2 + i * t.cell);
  }
  return t;
}

function run(field, terrain, worms, seconds) {
  for (let i = 0; i < seconds * 60; i++) field.update(1 / 60, terrain, worms);
}

test('Kiste sinkt langsam am Fallschirm, landet und verliert den Fallschirm', () => {
  const t = terrainFrom(() => 5);
  const field = new CrateField(() => 0.5);
  const c = new Crate('health', 0, 5 + CRATES.startHeight);
  field.list.push(c);
  assert.ok(field.busy, 'fallende Kiste zählt nicht als Bewegung');
  run(field, t, [], 1);
  const fallen = 5 + CRATES.startHeight - c.pos.y;
  assert.ok(
    Math.abs(fallen - CRATES.fallSpeed) < 0.1,
    `fällt ${fallen.toFixed(2)} statt ${CRATES.fallSpeed} pro Sekunde`,
  );
  run(field, t, [], 10);
  assert.ok(c.onGround && !c.parachute);
  assert.ok(Math.abs(c.pos.y - 5) < 1e-6);
  assert.equal(field.busy, false);
});

test('Lebenspunkte-Kiste heilt höchstens bis zum Maximum, Munitionskiste gibt einen Luftschlag', () => {
  const t = terrainFrom(() => 5);
  const team = { name: 'A', ammo: { bazooka: Infinity, grenade: Infinity, airstrike: 0 } };
  const w = new Worm({ name: 'a', team, x: 0, terrain: t });
  w.hp = w.maxHp - 10;
  const field = new CrateField(() => 0.5);
  field.list.push(Object.assign(new Crate('health', 0.5, 5), { onGround: true, parachute: false }));
  run(field, t, [w], 0.1);
  assert.equal(w.hp, WORM.maxHp, 'mehr als das Maximum geheilt');
  const ev = field.takeEvents().find((e) => e.type === 'collect');
  assert.equal(ev.amount, 10);

  field.list.push(Object.assign(new Crate('ammo', -0.5, 5), { onGround: true, parachute: false }));
  run(field, t, [w], 0.1);
  assert.equal(team.ammo.airstrike, 1);
  assert.equal(field.list.length, 0);
});

test('Weit entfernte Würmer sammeln nichts ein, Explosionen zerstören Kisten, Wasser versenkt sie', () => {
  const t = terrainFrom((x) => (x > 20 ? -3 : 5));
  const w = new Worm({ name: 'a', team: { name: 'A' }, x: -10, terrain: t });
  const field = new CrateField(() => 0.5);
  const near = Object.assign(new Crate('health', 0, 5), { onGround: true, parachute: false });
  const sea = new Crate('ammo', 30, 10);
  field.list.push(near, sea);
  run(field, t, [w], 5);
  assert.ok(near.alive, 'Kiste ohne Berührung eingesammelt');
  assert.equal(sea.alive, false, 'Kiste im Wasser schwimmt noch');
  field.applyBlast(new near.center.constructor(1, 5, 0), 3);
  assert.equal(near.alive, false);
  const types = field.takeEvents().map((e) => e.type);
  assert.deepEqual(types, ['sunk', 'destroyed']);
});

test('Abwurf: nur auf trockenem Land, nicht neben Würmern, höchstens maxOnMap Kisten', () => {
  const t = terrainFrom((x) => (Math.abs(x) < 30 ? 5 : -3));
  const worms = [new Worm({ name: 'a', team: {}, x: 0, terrain: t })];
  const rand = mulberry32(5);
  for (let i = 0; i < 200; i++) {
    const x = findDropX(t, worms, [], rand);
    assert.ok(x !== null && Math.abs(x) < 30 && Math.abs(x) >= 4, `schlechte Stelle ${x}`);
  }
  const chance = CRATES.chance;
  CRATES.chance = 1; // immer abwerfen
  const field = new CrateField(mulberry32(1));
  for (let i = 0; i < 10; i++) field.maybeDrop(t, worms);
  CRATES.chance = chance;
  assert.equal(field.list.length, CRATES.maxOnMap);
  const never = new CrateField(() => 0.99);
  never.maybeDrop(t, worms);
  assert.equal(never.list.length, 0);
});

test('Gleicher Startwert, gleiche Kisten (reproduzierbar)', () => {
  const t = terrainFrom(() => 5);
  const drops = (seed) => {
    const f = new CrateField(mulberry32(seed));
    for (let i = 0; i < 6; i++) f.maybeDrop(t, []);
    return f.list.map((c) => `${c.type}@${c.pos.x.toFixed(3)}`);
  };
  assert.deepEqual(drops(42), drops(42));
  assert.notDeepEqual(drops(42), drops(43));
});

test('KI holt sich eine Lebenspunkte-Kiste, wenn sie verletzt ist und die Kiste nah liegt', () => {
  const t = terrainFrom(() => 5);
  const ai = { name: 'KI' };
  const shooter = new Worm({ name: 'Bit', team: ai, x: -20, terrain: t });
  const enemy = new Worm({ name: 'Bert', team: { name: 'S' }, x: 15, terrain: t });
  const crate = Object.assign(new Crate('health', -25, 5), { onGround: true, parachute: false });
  const opts = { worms: [shooter, enemy], terrain: t, wind: 0, weapons: [WEAPONS.bazooka], aimMin: -1.4, aimMax: 1.48 };

  shooter.hp = 40;
  const hurt = planTurn({ ...opts, shooter, crates: [crate] });
  assert.ok(
    hurt.walkTo !== undefined && hurt.walkTo <= crate.pos.x + 0.5,
    `holt die Kiste nicht (walkTo ${hurt.walkTo})`,
  );

  shooter.hp = WORM.maxHp; // gesund: Kiste ist nichts wert, guter Schuss von hier
  assert.equal(crateValue(crate, shooter), 0);
  const healthy = planTurn({ ...opts, shooter, crates: [crate] });
  assert.equal(healthy.walkTo, undefined);
});
