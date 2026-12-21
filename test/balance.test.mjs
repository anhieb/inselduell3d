import test from 'node:test';
import assert from 'node:assert/strict';
import { playMatch } from '../scripts/match.mjs';
import { report } from '../scripts/balance.mjs';
import { WEAPONS } from '../src/weapons.js';
import { THEME_NAMES } from '../src/themes.js';

// Die Balancing-Simulation (npm run balance) ist nur aussagekräftig, wenn sie dieselben Regeln
// benutzt wie das Spiel und bei gleichem Startwert dasselbe Ergebnis liefert.

test('Simulation: eine Partie KI gegen KI endet und ist reproduzierbar', () => {
  const a = playMatch({ seed: 7, wormsPerTeam: 1 });
  const b = playMatch({ seed: 7, wormsPerTeam: 1 });
  assert.ok(a.finished, 'Partie endet');
  assert.ok(a.turns >= 2);
  assert.deepEqual(a, b, 'gleicher Startwert -> gleiche Partie');
  const shots = Object.values(a.weapons).reduce((s, w) => s + w.shots, 0);
  assert.ok(shots > 0, 'es wurde geschossen');
});

test('Simulation: geänderte Waffenwerte gelten nur für diese Partie', () => {
  const before = WEAPONS.bazooka.damage;
  playMatch({ seed: 3, wormsPerTeam: 1, maxTurns: 2, tweak: (w) => (w.bazooka.damage = 1) });
  assert.equal(WEAPONS.bazooka.damage, before);
  assert.equal(WEAPONS.bazooka.ammo, Infinity, 'unbegrenzte Munition bleibt unbegrenzt');
});

test('Bericht: Siege werden dem Team zugeordnet, auch wenn das andere anfängt', () => {
  const base = { finished: true, turns: 5, weapons: {}, weaponNames: { bazooka: 'Bazooka' } };
  const results = [
    { ...base, winner: 0, order: [0, 1] }, // A fängt an und gewinnt
    { ...base, winner: 0, order: [1, 0] }, // B fängt an und gewinnt
    { ...base, winner: 1, order: [1, 0] }, // B fängt an, A gewinnt
  ];
  const r = report(results, { difficulty: ['schwer', 'mittel'] });
  assert.deepEqual(r.wins, [2, 1]);
  assert.equal(r.starterWins, 2);
});

test('Simulation: auch ein abgebrochener Versuch setzt die Waffenwerte zurück', () => {
  const before = WEAPONS.bazooka.damage;
  assert.throws(
    () =>
      playMatch({
        seed: 1,
        tweak: (w) => {
          w.bazooka.damage = 1;
          throw new Error('Versuch abgebrochen');
        },
      }),
    /Versuch abgebrochen/,
  );
  assert.equal(WEAPONS.bazooka.damage, before);
});

for (const theme of THEME_NAMES) {
  test(`KI-Partie auf ${theme} endet mit gültiger Statistik`, () => {
    const result = playMatch({ seed: 4242, theme, difficulty: ['leicht', 'mittel', 'schwer'], wormsPerTeam: 2 });
    assert.ok(result.finished, 'Nach 60 Zügen noch kein Ergebnis');
    assert.equal(result.teams.length, 3);
    assert.ok(result.teams.some((t) => t.shots > 0));
    for (const team of result.teams) {
      assert.ok(team.hits >= 0 && team.hits <= team.shots);
      assert.ok(team.accuracy >= 0 && team.accuracy <= 100);
      assert.ok(Number.isFinite(team.damageDealt) && team.damageDealt >= 0);
    }
  });
}
