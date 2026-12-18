import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTeams, humanCount, MODES } from '../src/teams.js';
import { TurnManager } from '../src/game.js';

test('Teams: Namen und KI je nach Modus und Anzahl', () => {
  assert.deepEqual(
    buildTeams('Gegen KI', 2).map((t) => [t.name, t.ai]),
    [
      ['Spieler', false],
      ['KI', true],
    ],
  );
  assert.deepEqual(
    buildTeams('Gegen KI', 4).map((t) => t.name),
    ['Spieler', 'KI 1', 'KI 2', 'KI 3'],
  );
  assert.deepEqual(
    buildTeams('Zu zweit', 3).map((t) => [t.name, t.ai]),
    [
      ['Spieler 1', false],
      ['Spieler 2', false],
      ['KI', true],
    ],
  );
  assert.deepEqual(
    buildTeams('Nur KI', 3).map((t) => t.name),
    ['KI 1', 'KI 2', 'KI 3'],
  );
  assert.ok(buildTeams('Nur KI', 2).every((t) => t.ai));
  assert.deepEqual(MODES.map(humanCount), [1, 2, 0]);
});

test('Teams: Anzahl wird auf 2..4 begrenzt, Farben und Zeichen sind eindeutig', () => {
  assert.equal(buildTeams('Gegen KI', 1).length, 2);
  assert.equal(buildTeams('Gegen KI', 9).length, 4);
  const t = buildTeams('Gegen KI', 4);
  assert.equal(new Set(t.map((x) => x.color)).size, 4);
  assert.equal(new Set(t.map((x) => x.symbol)).size, 4);
  // Jede Partie bekommt eigene Namenslisten (main.js darf sie nicht für alle Spiele verändern)
  assert.notEqual(buildTeams('Gegen KI', 2)[0].names, buildTeams('Gegen KI', 2)[0].names);
});

test('Rundenwechsel mit 3 Teams: reihum, ausgeschiedene Teams werden übersprungen', () => {
  const teams = buildTeams('Nur KI', 3);
  const worms = teams.map((team, i) => ({ name: `w${i}`, team, alive: true }));
  const tm = new TurnManager(teams, worms, () => 0.5);
  tm.start();
  const order = [];
  const next = () => {
    order.push(tm.current.team.name);
    tm._endTurn('done');
    tm.update(1, false);
  };
  next();
  next();
  next();
  worms[1].alive = false; // KI 2 scheidet aus
  next();
  next();
  assert.deepEqual(order, ['KI 1', 'KI 2', 'KI 3', 'KI 1', 'KI 3']);
  worms[2].alive = false;
  tm._endTurn('done');
  tm.update(1, false);
  assert.equal(tm.phase, 'over');
  assert.equal(tm.winner, teams[0]);
});

test('Barrierefreiheit: Schrift auf Teamfarben hat mindestens Kontrast 4,5 : 1 (WCAG AA)', async () => {
  const { TEAM_STYLES, textOn, contrast } = await import('../src/teams.js');
  assert.equal(contrast('#000000', '#ffffff').toFixed(0), '21');
  for (const { color } of TEAM_STYLES) {
    const c = contrast(color, textOn(color));
    assert.ok(c >= 4.5, `${color} mit ${textOn(color)}: nur ${c.toFixed(2)} : 1`);
  }
  // Weiß auf dem Spieler-Blau (so war es bisher) reicht nicht
  assert.ok(contrast('#3d8bff', '#ffffff') < 4.5);
});
