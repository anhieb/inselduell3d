import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GameStats } from '../src/stats.js';

function setup() {
  const red = { name: 'Rot', color: '#f00' };
  const blue = { name: 'Blau', color: '#00f' };
  const r1 = { name: 'R1', team: red };
  const r2 = { name: 'R2', team: red };
  const b1 = { name: 'B1', team: blue };
  const stats = new GameStats([red, blue], [r1, r2, b1]);
  return { red, blue, r1, r2, b1, stats };
}

test('Schaden an Gegnern zählt für den Angreifer, ein Schuss ist höchstens ein Treffer', () => {
  const { r1, r2, b1, stats } = setup();
  const b2 = { name: 'B2', team: b1.team };
  stats.turn();
  stats.fired(r1, 'bazooka');
  stats.damage(b1, 30, r1);
  stats.damage(b2, 20, r1); // derselbe Schuss trifft zwei Gegner
  const [red, blue] = stats.summary().teams;
  assert.equal(red.damageDealt, 50);
  assert.equal(red.shots, 1);
  assert.equal(red.hits, 1);
  assert.equal(red.accuracy, 100);
  assert.equal(blue.damageTaken, 50);
  assert.equal(blue.damageDealt, 0);
  assert.equal(stats.summary().best.worm, r1);
  assert.ok(r2); // r2 hat nichts gemacht
});

test('Eigenschaden zählt nicht als Treffer und nicht als Schaden am Gegner', () => {
  const { r1, r2, stats } = setup();
  stats.turn();
  stats.fired(r1, 'grenade');
  stats.damage(r1, 15, r1);
  stats.damage(r2, 10, r1);
  const red = stats.summary().teams[0];
  assert.equal(red.selfDamage, 25);
  assert.equal(red.damageDealt, 0);
  assert.equal(red.hits, 0);
  assert.equal(red.accuracy, 0);
  assert.equal(red.damageTaken, 25);
  assert.equal(stats.summary().best, null);
});

test('Schrotflinte: zwei Schüsse, einer trifft -> 50 % Treffer', () => {
  const { r1, b1, stats } = setup();
  stats.turn();
  stats.fired(r1, 'shotgun');
  stats.fired(r1, 'shotgun');
  stats.damage(b1, 25, r1);
  const red = stats.summary().teams[0];
  assert.equal(red.shots, 2);
  assert.equal(red.hits, 1);
  assert.equal(red.accuracy, 50);
  assert.equal(red.favorite, 'shotgun');
});

test('Kills nur für Gegner, Schaden ohne Angreifer (Wasser) nur als erlitten', () => {
  const { r1, r2, b1, stats } = setup();
  stats.death(b1, r1);
  stats.death(r2, r1); // eigener Wurm: kein Kill
  stats.damage(b1, 40, null);
  stats.death(b1, null);
  const [red, blue] = stats.summary().teams;
  assert.equal(red.kills, 1);
  assert.equal(blue.damageTaken, 40);
  assert.equal(red.damageDealt, 0);
});

test('Lieblingswaffe ist die am häufigsten abgefeuerte, Runden werden gezählt', () => {
  const { r1, b1, stats } = setup();
  for (const id of ['bazooka', 'grenade', 'grenade', 'airstrike']) {
    stats.turn();
    stats.fired(r1, id);
  }
  stats.turn();
  const s = stats.summary();
  assert.equal(s.turns, 5);
  assert.equal(s.teams[0].favorite, 'grenade');
  assert.equal(s.teams[1].favorite, null);
  assert.equal(s.teams[1].shots, 0);
  assert.ok(b1);
});

test('Treffer eines Schusses gilt nicht für den nächsten Zug des Gegners', () => {
  const { r1, b1, stats } = setup();
  stats.turn();
  stats.fired(r1, 'bazooka'); // daneben
  stats.turn();
  stats.damage(r1, 10, b1); // Blau verletzt Rot in seiner Runde, ohne zu schießen (z.B. Mine)
  const [red, blue] = stats.summary().teams;
  assert.equal(red.hits, 0);
  assert.equal(blue.hits, 0);
  assert.equal(blue.damageDealt, 10);
});
