import test from 'node:test';
import assert from 'node:assert/strict';
import { TurnManager, RULES } from '../src/game.js';
import { mulberry32 } from '../src/terrain.js';

const A = { name: 'A' };
const B = { name: 'B' };
const mk = (team, name) => ({ team, name, alive: true });

function setup() {
  const worms = [mk(A, 'a1'), mk(B, 'b1'), mk(A, 'a2'), mk(B, 'b2')];
  const tm = new TurnManager([A, B], worms, mulberry32(3));
  return { worms, tm };
}

/** Spielt eine Runde regulär zu Ende: schießen, Rückzug abwarten, zur Ruhe kommen. */
function playTurn(tm) {
  tm.fired();
  tm.shotDone();
  for (let i = 0; i < 400 && tm.phase !== 'aim' && tm.phase !== 'over'; i++) tm.update(0.05, false);
}

test('Teams wechseln sich ab, innerhalb eines Teams reihum', () => {
  const { tm } = setup();
  tm.start();
  const order = [];
  for (let i = 0; i < 6; i++) {
    order.push(tm.current.name);
    playTurn(tm);
  }
  assert.deepEqual(order, ['a1', 'b1', 'a2', 'b2', 'a1', 'b1']);
});

test('Tote Wuermer werden uebersprungen, ein Team mit nur einem Wurm ist trotzdem jede zweite Runde dran', () => {
  const { tm, worms } = setup();
  worms[2].alive = false; // a2
  tm.start();
  const order = [];
  for (let i = 0; i < 5; i++) {
    order.push(tm.current.name);
    playTurn(tm);
  }
  assert.deepEqual(order, ['a1', 'b1', 'a1', 'b2', 'a1']);
});

test('Ablauf einer Runde: Zielen -> Flug -> Rueckzug -> Abwarten -> naechster', () => {
  const { tm } = setup();
  tm.start();
  assert.equal(tm.phase, 'aim');
  assert.ok(tm.canFire && tm.canMove);
  tm.fired();
  assert.equal(tm.phase, 'firing');
  assert.ok(!tm.canFire && !tm.canMove);
  tm.update(5, false);
  assert.equal(tm.phase, 'firing', 'waehrend des Flugs laeuft keine Zeit ab');
  tm.shotDone();
  assert.equal(tm.phase, 'retreat');
  assert.ok(tm.canMove && !tm.canFire);
  tm.update(RULES.retreatTime + 0.01, false);
  assert.equal(tm.phase, 'settle');
  tm.update(0.5, true);
  tm.update(5, true);
  assert.equal(tm.phase, 'settle', 'wartet, solange noch etwas in Bewegung ist');
  tm.update(0.1, false);
  assert.equal(tm.phase, 'aim');
  assert.equal(tm.current.name, 'b1');
});

test('Zeitlimit beendet die Runde, Verletzung des aktiven Wurms auch', () => {
  const { tm } = setup();
  tm.start();
  tm.update(RULES.turnTime - 1, false);
  assert.equal(tm.phase, 'aim');
  tm.update(1.01, false);
  assert.equal(tm.phase, 'settle');
  assert.ok(tm.takeEvents().some((e) => e.type === 'turnEnd' && e.reason === 'timeout'));

  tm.update(1, false);
  assert.equal(tm.current.name, 'b1');
  tm.wormHurt({ name: 'fremd' });
  assert.equal(tm.phase, 'aim', 'fremder Wurm beendet die Runde nicht');
  tm.wormHurt(tm.current);
  assert.equal(tm.phase, 'settle');
});

test('Aktiver Wurm stirbt (z.B. ertrunken) -> Runde endet', () => {
  const { tm } = setup();
  tm.start();
  tm.current.alive = false;
  tm.update(0.016, false);
  assert.equal(tm.phase, 'settle');
  tm.update(1, false);
  assert.equal(tm.current.name, 'b1');
});

test('Spielende: Sieger, wenn nur ein Team uebrig ist; Unentschieden, wenn keins', () => {
  const { tm, worms } = setup();
  tm.start();
  worms[1].alive = false;
  worms[3].alive = false; // Team B komplett tot
  playTurn(tm);
  assert.equal(tm.phase, 'over');
  assert.equal(tm.winner, A);

  const s = setup();
  s.tm.start();
  for (const w of s.worms) w.alive = false;
  playTurn(s.tm);
  assert.equal(s.tm.phase, 'over');
  assert.equal(s.tm.winner, null);
});

test('Wind: neu pro Runde, im erlaubten Bereich, mit gleichem Seed reproduzierbar', () => {
  const winds = (seed) => {
    const worms = [mk(A, 'a'), mk(B, 'b')];
    const tm = new TurnManager([A, B], worms, mulberry32(seed));
    tm.start();
    const out = [];
    for (let i = 0; i < 20; i++) {
      out.push(tm.wind);
      playTurn(tm);
    }
    return out;
  };
  const w = winds(11);
  assert.deepEqual(w, winds(11));
  assert.ok(w.every((v) => Math.abs(v) <= RULES.windMax));
  assert.ok(new Set(w).size > 10, 'Wind aendert sich kaum');
  assert.ok(w.some((v) => v < 0) && w.some((v) => v > 0));
});

test('Sudden Death: ab der eingestellten Runde meldet jedes Rundenende einen Wasseranstieg', () => {
  const worms = [mk(A, 'a'), mk(B, 'b')];
  const tm = new TurnManager([A, B], worms, mulberry32(1), { suddenDeathTurn: 3, waterRise: 2 });
  tm.start();
  const rises = [];
  for (let i = 0; i < 5; i++) {
    playTurn(tm);
    rises.push(tm.takeEvents().find((e) => e.type === 'turnEnd').waterRise);
  }
  assert.deepEqual(rises, [0, 0, 2, 2, 2]);
});
