import { pathToFileURL } from 'node:url';
// ---------------------------------------------------------------------------
// Balancing per Simulation: viele Partien KI gegen KI, dann Auswertung je Waffe und Team.
//
//   npm run balance                       200 Partien mittel gegen mittel
//   npm run balance -- --games 50 --difficulty schwer,mittel --worms 3
//   npm run balance -- --set shotgun.damage=30   Waffenwert für alle Partien ändern
//   npm run balance -- --no-extras               ohne Kisten, Minen und Fässer (nur die Waffen)
//
// Fragen, die das beantwortet:
//   - Hat das Team, das anfängt, einen Vorteil?
//   - Welche Waffe wählt die KI wie oft, und wie viel Schaden macht sie pro Einsatz?
//   - Wird eine Waffe nie benutzt (zu schwach) oder fast immer (zu stark)?
//   - Wie gut setzt sich die stärkere KI-Stufe durch?
// ---------------------------------------------------------------------------

import { readFileSync } from 'node:fs';
import { playMatch } from './match.mjs';
import { applySettings } from '../src/config.js';
import { WEAPONS } from '../src/weapons.js';

function parseArgs(argv) {
  const o = { games: 200, difficulty: ['mittel', 'mittel'], worms: 2, set: [], seed: 1, extras: true };
  for (let i = 0; i < argv.length; i++) {
    const [k, v] = [argv[i], argv[i + 1]];
    if (k === '--no-extras') {
      o.extras = false; // ohne Kisten, Minen, Fässer: nur die Waffen
      continue;
    }
    if (k === '--games') o.games = Number(v);
    else if (k === '--difficulty') o.difficulty = v.split(',');
    else if (k === '--worms') o.worms = Number(v);
    else if (k === '--seed') o.seed = Number(v);
    else if (k === '--set') o.set.push(v);
    else continue;
    i++;
  }
  return o;
}

/** "--set shotgun.damage=30" -> Funktion, die den Wert in WEAPONS ändert */
function makeTweak(sets) {
  if (!sets.length) return undefined;
  return (weapons) => {
    for (const s of sets) {
      const [path, value] = s.split('=');
      const [id, key] = path.split('.');
      if (!weapons[id] || !(key in weapons[id])) throw new Error(`Unbekannter Waffenwert: ${path}`);
      weapons[id][key] = Number(value);
    }
  };
}

const pct = (a, b) => (b ? `${Math.round((a / b) * 100)} %` : '–');
const avg = (a, b) => (b ? (a / b).toFixed(1) : '–');

export function report(results, { difficulty }) {
  const n = results.length;
  const finished = results.filter((r) => r.finished);
  // r.order: welches Team (A = 0, B = 1 ...) an welcher Stelle saß; Stelle 0 fängt an
  const wins = difficulty.map((_, i) => results.filter((r) => r.winner >= 0 && r.order[r.winner] === i).length);
  const starterWins = results.filter((r) => r.winner === 0).length;
  const draws = results.filter((r) => r.winner === -1).length;
  const turns = finished.reduce((s, r) => s + r.turns, 0);

  const weapons = {};
  for (const r of results) {
    for (const [id, w] of Object.entries(r.weapons)) {
      const t = (weapons[id] ??= { uses: 0, shots: 0, hits: 0, damage: 0, kills: 0, selfDamage: 0 });
      for (const k of Object.keys(t)) t[k] += w[k];
    }
  }
  const names = results[0]?.weaponNames ?? {};
  const totalUses = Object.values(weapons).reduce((s, w) => s + w.uses, 0);
  const totalDamage = Object.values(weapons).reduce((s, w) => s + w.damage, 0);

  const lines = [];
  lines.push(`Partien: ${n} (beendet: ${finished.length}), KI-Stärke: ${difficulty.join(' gegen ')}`);
  lines.push(`Züge pro Partie im Schnitt: ${avg(turns, finished.length)}`);
  difficulty.forEach((d, i) => lines.push(`Siege Team ${'ABCD'[i]} (${d}): ${wins[i]} (${pct(wins[i], n)})`));
  lines.push(`Siege des Teams, das anfängt: ${starterWins} (${pct(starterWins, n)})`);
  lines.push(`Unentschieden/abgebrochen: ${draws}`);
  lines.push('');
  lines.push(
    '| Waffe | Einsätze | Anteil | Treffer | Schaden/Einsatz | Anteil Schaden | Ausgeschaltet | Eigenschaden |',
  );
  lines.push('|---|---:|---:|---:|---:|---:|---:|---:|');
  const order = Object.keys(names).filter((id) => names[id] && id !== 'rope');
  for (const id of order) {
    const w = weapons[id] ?? { uses: 0, shots: 0, hits: 0, damage: 0, kills: 0, selfDamage: 0 };
    if (WEAPONS[id]?.move) {
      // Teleporter: bewegt nur, Treffer und Schaden ergeben keinen Sinn
      lines.push(`| ${names[id]} | ${w.uses} | ${pct(w.uses, totalUses)} | – | – | – | – | ${w.selfDamage} |`);
      continue;
    }
    lines.push(
      `| ${names[id]} | ${w.uses} | ${pct(w.uses, totalUses)} | ${pct(w.hits, w.uses)} | ${avg(w.damage, w.uses)} | ` +
        `${pct(w.damage, totalDamage)} | ${w.kills} | ${w.selfDamage} |`,
    );
  }
  return { text: lines.join('\n'), wins, starterWins, draws, weapons, n };
}

// Direkt aufgerufen (nicht importiert): Partien spielen und Bericht ausgeben
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const o = parseArgs(process.argv.slice(2));
  // Dieselben Werte wie im Spiel (public/settings.json), sonst würde ein anderes Spiel getestet
  const settings = applySettings(JSON.parse(readFileSync(new URL('../public/settings.json', import.meta.url), 'utf8')));
  for (const w of settings.warnings) console.warn(w);
  const tweak = makeTweak(o.set);
  const results = [];
  const t0 = Date.now();
  for (let g = 0; g < o.games; g++) {
    // Die Teams fangen reihum an. So lässt sich der Vorteil des ersten Zugs von der KI-Stärke trennen.
    const order = o.difficulty.map((_, i) => (i + g) % o.difficulty.length);
    const r = playMatch({
      seed: o.seed + g * 101,
      difficulty: order.map((i) => o.difficulty[i]),
      wormsPerTeam: o.worms,
      extras: o.extras,
      tweak,
    });
    results.push({ ...r, order });
    if ((g + 1) % 20 === 0) process.stderr.write(`${g + 1}/${o.games} Partien ...\n`);
  }
  if (o.set.length) console.log(`Geänderte Werte: ${o.set.join(', ')}`);
  console.log(o.extras ? 'Mit Kisten, Minen und Fässern (wie im Spiel)' : 'Ohne Kisten, Minen und Fässer');
  console.log(report(results, o).text);
  console.log(`\n(${((Date.now() - t0) / 1000).toFixed(0)} s)`);
}
