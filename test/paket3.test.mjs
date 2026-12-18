// Überarbeitung Paket 3: die KI rechnet Kettenreaktionen aus Fässern und Minen mit.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Terrain } from '../src/terrain.js';
import { Worm } from '../src/worm.js';
import { WEAPONS, initialAmmo } from '../src/weapons.js';
import { withChain, scoreImpact, planShot } from '../src/ai.js';
import { Barrel } from '../src/barrels.js';
import { Mine, MINES } from '../src/mines.js';

function flat(h = 5) {
  const t = new Terrain({ seed: 1 });
  t.heights.fill(h);
  return t;
}

const blastAt = (x, w = WEAPONS.bazooka) => ({ point: new THREE.Vector3(x, 5, 0), radius: w.radius, damage: w.damage });

test('Kette: Einschlag -> Fass -> Fass -> Mine, weit entfernte Gefahren bleiben stehen', () => {
  const barrels = [new Barrel(4, 5), new Barrel(9, 5), new Barrel(40, 5)];
  const mines = [new Mine(13, 5), new Mine(-30, 5)];
  const all = withChain([blastAt(0)], { barrels, mines });
  assert.equal(all.length, 4, 'Einschlag plus zwei Fässer plus eine Mine');
  const xs = all.map((b) => Math.round(b.point.x)).sort((a, b) => a - b);
  assert.deepEqual(xs, [0, 4, 9, 13]);
  // Nur eine Stufe (wie vor Paket 3) hätte das zweite Fass und die Mine übersehen
  assert.equal(withChain([blastAt(0)], { barrels: barrels.slice(0, 1) }).length, 2);
});

test('Kette: alte Aufrufform mit einer Liste von Fässern funktioniert weiter', () => {
  assert.equal(withChain([blastAt(0)], [new Barrel(4, 5)]).length, 2);
});

test('KI sieht, wenn eine Kette beim eigenen Wurm endet, und bewertet den Schuss schlechter', () => {
  const terrain = flat();
  const A = { name: 'A', ammo: initialAmmo() };
  const B = { name: 'B', ammo: initialAmmo() };
  const shooter = new Worm({ name: 'a', team: A, x: 16, terrain });
  const enemy = new Worm({ name: 'b', team: B, x: -2, terrain });
  const worms = [shooter, enemy];
  // Einschlag beim Gegner. Zwei Fässer führen die Explosion bis zu einer Mine neben dem Schützen.
  const hazards = { barrels: [new Barrel(4, 5), new Barrel(9, 5)], mines: [new Mine(13, 5)] };
  const hit = { type: 'terrain', point: new THREE.Vector3(0, 5, 0) };
  const plain = scoreImpact(hit, shooter, worms, WEAPONS.bazooka);
  const oneLevel = scoreImpact(hit, shooter, worms, WEAPONS.bazooka, { barrels: hazards.barrels.slice(0, 1) });
  const chained = scoreImpact(hit, shooter, worms, WEAPONS.bazooka, hazards);
  assert.ok(chained < plain - 10, `mit Kette ${chained.toFixed(1)}, ohne Gefahren ${plain.toFixed(1)}`);
  assert.ok(chained < oneLevel - 10, `volle Kette ${chained.toFixed(1)}, eine Stufe ${oneLevel.toFixed(1)}`);
});

test('KI mit Dynamit flieht nicht über eine Mine', () => {
  const terrain = flat();
  const A = { name: 'A', ammo: { dynamite: 1 } };
  const B = { name: 'B', ammo: initialAmmo() };
  const shooter = new Worm({ name: 'a', team: A, x: -10, terrain });
  const enemy = new Worm({ name: 'b', team: B, x: -8, terrain });
  const opts = {
    shooter,
    worms: [shooter, enemy],
    terrain,
    wind: 0,
    weapons: [WEAPONS.dynamite],
    aimMin: -1.4,
    aimMax: 1.48,
  };
  const free = planShot(opts);
  assert.ok(free.escapeTo < shooter.pos.x - 3, `ohne Mine flieht die KI nach links (${free.escapeTo.toFixed(1)})`);

  // Mine links auf dem Fluchtweg: Die KI darf nicht darüber laufen
  const mine = new Mine(shooter.pos.x - 3, 5);
  const plan = planShot({ ...opts, mines: [mine] });
  assert.ok(
    plan.escapeTo > mine.pos.x + MINES.triggerRadius,
    `Fluchtziel ${plan.escapeTo.toFixed(1)} liegt hinter der Mine bei ${mine.pos.x.toFixed(1)}`,
  );
});

test('Einstellungen merken: speichern, laden, kaputte und fremde Werte ignorieren', async () => {
  const { loadMenuSettings, saveMenuSettings, MENU_KEY } = await import('../src/prefs.js');
  const defaults = { mode: 'Gegen KI', teams: 2, theme: 'Wiese', difficulty: 'mittel', wormsPerTeam: 2 };
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };

  assert.deepEqual(loadMenuSettings(defaults, storage), defaults, 'nichts gespeichert: Standardwerte');
  const mine = { mode: 'Nur KI', teams: 4, theme: 'Winter', difficulty: 'schwer', wormsPerTeam: 3 };
  assert.equal(saveMenuSettings({ ...mine, extra: 'nicht speichern' }, storage), true);
  assert.deepEqual(JSON.parse(mem.get(MENU_KEY)), mine, 'nur die bekannten Einstellungen');
  assert.deepEqual(loadMenuSettings(defaults, storage), mine);

  // Von Hand verändert oder aus einer alten Version: ungültige Werte fallen auf den Standard zurück
  mem.set(MENU_KEY, JSON.stringify({ mode: 'Hacker', teams: 9, theme: 'Winter', difficulty: 3, wormsPerTeam: '2' }));
  assert.deepEqual(loadMenuSettings(defaults, storage), { ...defaults, theme: 'Winter' });
  mem.set(MENU_KEY, '{kaputt');
  assert.deepEqual(loadMenuSettings(defaults, storage), defaults);

  // Gesperrter Speicher (privates Fenster): kein Absturz
  const blocked = {
    getItem: () => {
      throw new Error('SecurityError');
    },
    setItem: () => {
      throw new Error('SecurityError');
    },
  };
  assert.deepEqual(loadMenuSettings(defaults, blocked), defaults);
  assert.equal(saveMenuSettings(mine, blocked), false);
  assert.equal(saveMenuSettings(mine, null), false);
});

test('KI mit Dynamit direkt neben einer Mine: kein Absturz, Stehenbleiben bleibt möglich', () => {
  const terrain = flat();
  const shooter = new Worm({ name: 'a', team: { name: 'A', ammo: { dynamite: 1 } }, x: -10, terrain });
  const enemy = new Worm({ name: 'b', team: { name: 'B', ammo: initialAmmo() }, x: -8, terrain });
  const mines = [new Mine(-11, 5), new Mine(-9.5, 5)]; // beide Richtungen gesperrt
  const plan = planShot({
    shooter,
    worms: [shooter, enemy],
    terrain,
    wind: 0,
    weapons: [WEAPONS.dynamite],
    aimMin: -1.4,
    aimMax: 1.48,
    mines,
  });
  assert.equal(plan.weapon, 'dynamite');
  assert.equal(plan.escapeTo, shooter.pos.x);
});

test('KI teleportiert sich aus einer Grube, aus der sie nichts treffen kann', async () => {
  const { planTurn } = await import('../src/ai.js');
  const { canTeleportTo } = await import('../src/teleport.js');
  // Schütze in einer tiefen, engen Grube: Wände zu hoch für jeden Schuss, Gegner weit weg
  const terrain = flat();
  for (let j = 0; j < terrain.vz; j++) {
    for (let i = 0; i < terrain.vx; i++) {
      const x = -terrain.width / 2 + i * terrain.cell;
      if (Math.abs(x + 40) > 2.5 && Math.abs(x + 40) < 5) terrain.heights[j * terrain.vx + i] = 70;
    }
  }
  const A = { name: 'A', ammo: initialAmmo() };
  const shooter = new Worm({ name: 'a', team: A, x: -40, terrain });
  const enemy = new Worm({ name: 'b', team: { name: 'B', ammo: initialAmmo() }, x: 40, terrain });
  const base = {
    shooter,
    worms: [shooter, enemy],
    terrain,
    wind: 0,
    aimMin: -1.4,
    aimMax: 1.48,
    walk: true,
  };
  const plan = planTurn({ ...base, weapons: [WEAPONS.bazooka, WEAPONS.grenade, WEAPONS.teleport] });
  assert.equal(plan.weapon, 'teleport', `gewählt: ${plan.weapon}, Wert ${plan.robust?.toFixed(1)}`);
  assert.ok(canTeleportTo(plan.target, terrain), 'Ziel liegt auf Land');
  assert.ok(Math.abs(plan.target + 40) > 8, 'raus aus der Grube');
  assert.ok(Math.abs(plan.target - 40) >= 3, 'nicht direkt neben den Gegner');

  // Ohne Teleporter bleibt es beim (schlechten) Schuss: nichts geht kaputt
  const without = planTurn({ ...base, weapons: [WEAPONS.bazooka, WEAPONS.grenade] });
  assert.notEqual(without.weapon, 'teleport');

  // Auf freiem Feld mit gutem Schuss nimmt die KI den Teleporter nicht
  const open = flat();
  const s2 = new Worm({ name: 'a', team: A, x: -10, terrain: open });
  const e2 = new Worm({ name: 'b', team: { name: 'B' }, x: 10, terrain: open });
  const good = planTurn({
    ...base,
    shooter: s2,
    worms: [s2, e2],
    terrain: open,
    weapons: [WEAPONS.bazooka, WEAPONS.teleport],
  });
  assert.equal(good.weapon, 'bazooka');
});

test('Randscrollen: nur im Randstreifen, nicht ohne Maus, nicht in winzigen Fenstern', async () => {
  const { edgeDirection, EDGE_MARGIN } = await import('../src/input.js');
  assert.equal(edgeDirection(0, 1280), -1);
  assert.equal(edgeDirection(EDGE_MARGIN - 1, 1280), -1);
  assert.equal(edgeDirection(640, 1280), 0);
  assert.equal(edgeDirection(1279, 1280), 1);
  assert.equal(edgeDirection(null, 1280), 0, 'Maus nicht über dem Spiel');
  assert.equal(edgeDirection(5, 80), 0, 'Fenster zu schmal: sonst wäre fast alles Rand');
});

test('KI-Stärke je Team: verteilt auf die KI-Teams, Menschen bleiben ohne, Rest nimmt die gemeinsame', async () => {
  const { buildTeams, assignDifficulty } = await import('../src/teams.js');
  const teams = assignDifficulty(buildTeams('Gegen KI', 4), 'mittel', ['leicht', 'schwer']);
  assert.deepEqual(
    teams.map((t) => [t.name, t.difficulty]),
    [
      ['Spieler', undefined],
      ['KI 1', 'leicht'],
      ['KI 2', 'schwer'],
      ['KI 3', 'mittel'],
    ],
  );
  const { loadMenuSettings, MENU_KEY } = await import('../src/prefs.js');
  const defaults = { mode: 'Nur KI', teams: 3, theme: 'Wiese', difficulty: 'mittel', wormsPerTeam: 2 };
  const store = (v) => ({ getItem: () => JSON.stringify(v) });
  assert.deepEqual(loadMenuSettings(defaults, store({ aiLevels: ['schwer', 'leicht'] })).aiLevels, [
    'schwer',
    'leicht',
  ]);
  assert.equal(loadMenuSettings(defaults, store({ aiLevels: ['schwer', 'unbesiegbar'] })).aiLevels, undefined);
  assert.equal(loadMenuSettings(defaults, store({ aiLevels: 'schwer' })).aiLevels, undefined);
  assert.ok(MENU_KEY);
});
