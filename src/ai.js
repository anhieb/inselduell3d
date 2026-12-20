import * as THREE from 'three';
import { simulateShot } from './projectile.js';
import { Worm, WORM } from './worm.js';
import { PHYSICS, blastFactor } from './physics.js';
import { strikeDirection } from './airstrike.js';
import { crateValue } from './crates.js';
import { launchFrom } from './launcher.js';
import { RULES } from './game.js';
import { BARRELS } from './barrels.js';
import { MINES, MINE_REACH } from './mines.js';

// ---------------------------------------------------------------------------
// Computergegner: Schussplanung per Simulation
//
// 1. Grobsuche: für beide Blickrichtungen, viele Winkel und Kraftstufen wird der
//    Flug mit derselben Physik wie im Spiel vorausberechnet (inkl. Wind).
// 2. Bewertung jedes Einschlags: erwarteter Schaden an Gegnern minus (stärker
//    gewichteter) Schaden an eigenen Würmern. Bonus für einen Abschuss.
//    Schüsse ohne Schaden werden nach Abstand zum nächsten Gegner bewertet,
//    damit die KI wenigstens "in die Nähe" schießt.
// 3. Feinsuche rund um den besten Treffer.
// 4. Ausführung mit Streuung, abhängig vom Schwierigkeitsgrad.
//
// Luftschlag: statt Winkel und Kraft wird jeder Zielpunkt auf der Insel durchprobiert.
// Er ist begrenzt (1x pro Spiel), deshalb nimmt die KI ihn nur, wenn er deutlich besser ist.
//
// Laufen (planTurnSteps): Ist vom aktuellen Platz aus kein guter Schuss möglich (oder liegt eine
// Kiste in Reichweite), probiert
// die KI erreichbare Plätze links und rechts aus. Erreichbar heißt: ein unsichtbarer
// Probe-Wurm läuft mit der echten Wurm-Physik dorthin (keine Wände, keine Kanten, kein Wasser).
//
// Die Suche ist ein Generator: main.js rechnet pro Frame nur ein paar Millisekunden,
// damit das Bild nicht ruckelt ("KI denkt nach ...").
// ---------------------------------------------------------------------------

export const DIFFICULTY = {
  // Standardabweichung der Streuung (Winkel in Radiant, Kraft 0..1).
  // Gemessen auf 25 Zufallsinseln: mit Bazooka + Granate: leicht ~45 %, mittel ~75 %, schwer ~99 % Treffer.
  // walk: darf die KI laufen, um eine bessere Schussposition zu finden?
  leicht: { angleNoise: 0.16, powerNoise: 0.12, walk: false },
  mittel: { angleNoise: 0.06, powerNoise: 0.05, walk: true },
  schwer: { angleNoise: 0.012, powerNoise: 0.01, walk: true },
};

/**
 * Gewichte der Schussbewertung. Exportiert, damit die Balancing-Simulation andere Werte ausprobieren kann.
 * self: eigener Schaden zählt so viel stärker als Schaden am Gegner. kill: Bonus für einen Abschuss.
 */
export const AI_WEIGHTS = { self: 2.5, kill: 25 }; // self 1.5 -> 2.5 in Paket 3: 37 % weniger Eigenschaden, gleich viel Schaden am Gegner
export const TARGET_NOISE = 25; // Luftschlag: Streuung des Zielpunkts = angleNoise * TARGET_NOISE (Einheiten)
const LIMITED_PENALTY = 15; // begrenzte Waffen müssen um so viel besser sein, um gewählt zu werden

/** Die KI spart den Luftschlag für später auf. Ein klar besserer Treffer darf sich wiederholen. */
export function weaponValue(weapon, robust, team) {
  // Nach einem Kistenfund ist ein zusätzlicher Vorrat weniger kostbar.
  const stock = team?.ammo?.[weapon.id] ?? weapon.ammo;
  const reserve = Number.isFinite(weapon.ammo) ? LIMITED_PENALTY / Math.max(1, 1 + stock - weapon.ammo) : 0;
  const repeat = team?.lastAttack === weapon.id ? 9 : 0;
  const early = weapon.id === 'airstrike' && (team?.turnsPlayed ?? 3) <= 2 ? 35 : 0;
  // Eine positive Alternative bleibt besser als ein Fehlschuss.
  return robust > 0 ? Math.max(robust * 0.15, robust - reserve - repeat - early) : robust;
}

/** Robustheits-Prüfung ohne Angabe: kleine Abweichungen (entspricht etwa der KI-Stufe "schwer"). */
export const SPREAD_DEFAULT = { angle: 0.02, power: 0.02, target: 1.2 };

/**
 * Streuung einer KI-Stufe für die Robustheits-Prüfung, mindestens SPREAD_DEFAULT.
 * @param {string} difficulty
 */
export function spreadFor(difficulty) {
  const d = DIFFICULTY[difficulty] ?? DIFFICULTY.mittel;
  return {
    angle: Math.max(SPREAD_DEFAULT.angle, d.angleNoise),
    power: Math.max(SPREAD_DEFAULT.power, d.powerNoise),
    target: Math.max(SPREAD_DEFAULT.target, d.angleNoise * TARGET_NOISE),
  };
}

/** Ab dieser (robusten) Bewertung lohnt sich Laufen nicht mehr: der Schuss von hier ist gut genug. */
export const WALK = { goodEnough: 30, maxDist: 10, spacing: 2.5, costPerUnit: 0.8, minGain: 8 };

/**
 * Teleporter für die KI: nur als Ausweg, wenn sie von hier (auch nach Laufen) nichts Sinnvolles trifft.
 * Der Sprung kostet die Runde, geschossen wird erst in der nächsten. Deshalb zählt der Schuss vom
 * neuen Platz nur zum Teil (discount): bis dahin ändern sich Wind und Gegner.
 */
export const TELEPORT_AI = {
  useBelow: 5,
  discount: 0.6,
  minGain: 15,
  spacing: 6,
  minDist: 8,
  maxSpots: 8,
  keepAway: 3,
};

/**
 * @typedef {object} PlanOptions
 * @property {any} shooter der planende Wurm (oder sein "Geist", siehe ghostAt)
 * @property {any[]} worms alle Würmer
 * @property {import('./terrain.js').Terrain} terrain
 * @property {number} wind
 * @property {number} aimMin
 * @property {number} aimMax
 * @property {any[]} [weapons] Waffen zur Auswahl (Objekte aus weapons.js)
 * @property {any} [weapon] alternativ genau eine Waffe
 * @property {number} [gravity]
 * @property {boolean} [coarse] gröberes Raster (schneller, für das Durchprobieren vieler Plätze)
 * @property {{angle: number, power: number, target: number}} [spread] eigene Streuung der KI. Die Robustheits-
 *   Prüfung weicht um so viel ab, damit die KI Schüsse wählt, die sie mit ihrer Treffsicherheit auch trifft.
 * @property {boolean} [walk] nur planTurnSteps: darf die KI laufen?
 * @property {any[]} [crates] nur planTurnSteps: Kisten auf der Insel
 * @property {any[]} [mines] nur planTurnSteps: Minen (Wege darüber werden gemieden)
 * @property {any[]} [barrels] Fässer: explodieren mit, wenn ein Einschlag sie erreicht
 * @property {any[]} [mines] Minen: explodieren mit (Kettenreaktion) und sperren Lauf- und Fluchtwege
 */

/**
 * @typedef {object} Plan
 * @property {string} weapon
 * @property {number} facing
 * @property {number} aim
 * @property {number} power
 * @property {number} [target] nur Luftschlag: Zielpunkt x
 * @property {number} score
 * @property {number} robust
 * @property {THREE.Vector3} point
 * @property {number} sims Anzahl Simulationen
 * @property {number} [walkTo] nur planTurnSteps: erst dorthin laufen, dann neu planen
 * @property {number} [escapeTo] nur Dynamit: nach dem Legen dorthin flüchten
 */

/** Schaden wie Worm.applyBlast (gleiche Formel aus physics.js), nur ohne Seiteneffekte. */
export function expectedBlastDamage(worm, point, radius, maxDamage) {
  const c = worm.center;
  return maxDamage * blastFactor(Math.hypot(c.x - point.x, c.y - point.y), radius);
}

/**
 * Bewertet einen Einschlagspunkt.
 * @returns {number} höher = besser
 */
export function scoreImpact(result, shooter, worms, weapon, hazards = {}) {
  if (result.type === 'water' || result.type === 'out') return -1000;
  return scoreImpacts([result], shooter, worms, weapon, hazards);
}

/**
 * Gefahren auf der Insel, die eine Explosion mitreißen kann.
 * @typedef {object} Hazards
 * @property {{alive: boolean, pos: THREE.Vector3}[]} [barrels]
 * @property {{alive: boolean, pos: THREE.Vector3}[]} [mines]
 */

/**
 * Alle Explosionen eines Schusses, inklusive Kettenreaktion: Fässer und Minen, die eine Explosion
 * erreicht, gehen mit hoch, und deren Explosionen können weitere Fässer und Minen erreichen.
 * Dieselben Regeln wie barrels.js und mines.js (applyBlast).
 * Bis Paket 3 rechnete die KI nur eine Stufe Fässer und gar keine Minen. Mit Extras verletzten sich
 * die Teams dadurch fast doppelt so oft selbst (gemessen mit npm run balance).
 * @param {{point: THREE.Vector3, radius: number, damage: number}[]} blasts
 * @param {Hazards | any[]} [hazards] alte Form: nur eine Liste von Fässern
 */
export function withChain(blasts, hazards = {}) {
  const { barrels = [], mines = [] } = Array.isArray(hazards) ? { barrels: hazards } : hazards;
  const pending = [
    ...barrels
      .filter((b) => b.alive)
      .map((b) => {
        const c = b.pos.clone().setY(b.pos.y + 0.5);
        return { test: c, reach: BARRELS.reach, blast: { point: c, radius: BARRELS.radius, damage: BARRELS.damage } };
      }),
    ...mines
      .filter((m) => m.alive)
      .map((m) => ({
        test: m.pos,
        reach: MINE_REACH,
        blast: { point: m.pos.clone().setY(m.pos.y + 0.2), radius: MINES.radius, damage: MINES.damage },
      })),
  ];
  const all = [...blasts];
  // Breitensuche: jede neue Explosion kann weitere auslösen
  for (let i = 0; i < all.length && pending.length; i++) {
    const x = all[i];
    for (let k = pending.length - 1; k >= 0; k--) {
      const h = pending[k];
      if (h.test.distanceTo(x.point) < x.radius * h.reach) {
        all.push(h.blast);
        pending.splice(k, 1);
      }
    }
  }
  return all;
}

/**
 * Bewertet mehrere Einschläge derselben Waffe (Luftschlag). Der Schaden an einem Wurm
 * wird über alle Einschläge addiert und auf seine Lebenspunkte begrenzt.
 * Bomben im Wasser zählen einfach nicht.
 */
export function scoreImpacts(results, shooter, worms, weapon, hazards = {}) {
  const hits = results.filter((r) => r.type !== 'water' && r.type !== 'out');
  if (!hits.length) return -1000;
  const blasts = withChain(
    hits.map((r) => ({ point: r.point, radius: weapon.radius, damage: weapon.damage })),
    hazards,
  );
  let score = 0;
  let enemyDamage = 0;
  let nearest = Infinity;
  for (const w of worms) {
    if (!w.alive) continue;
    let sum = 0;
    for (const r of blasts) sum += expectedBlastDamage(w, r.point, r.radius, r.damage);
    const dmg = Math.min(w.hp, sum);
    if (w.team === shooter.team) {
      score -= dmg * AI_WEIGHTS.self;
    } else {
      score += dmg;
      enemyDamage += dmg;
      if (dmg >= w.hp) score += AI_WEIGHTS.kill;
      for (const r of blasts) nearest = Math.min(nearest, w.center.distanceTo(r.point));
    }
  }
  // Fehlschuss: je näher am Gegner, desto besser (aber immer schlechter als ein Treffer).
  // Der Abstand zählt auch bei Eigenschaden, sonst wäre "vor die eigenen Füße schießen"
  // besser als ein harmloser Fehlschuss (Fehler, gefunden durch die Balancing-Simulation).
  if (enemyDamage === 0) score -= Math.min(100, nearest);
  return score;
}

/** Startpunkt und Geschwindigkeit eines Schusses: dieselbe Funktion wie im Spiel (launcher.js). */
export const launch = launchFrom;

export function makeHitTest(shooter, worms) {
  const alive = worms.filter((w) => w.alive).map((w) => ({ w, c: w.center }));
  const r2 = WORM.hitRadius * WORM.hitRadius;
  return (pos, age) => {
    for (const { w, c } of alive) {
      if (w === shooter && age < 0.3) continue;
      if (c.distanceToSquared(pos) < r2) return w;
    }
    return null;
  };
}

/**
 * Generator: sucht den besten Schuss. Jedes yield ist ein guter Punkt zum Unterbrechen.
 * Der Rückgabewert (return) ist der Plan.
 *
 * Mit mehreren Waffen wird für jede Waffe der beste Schuss gesucht. Am Ende entscheidet
 * eine "robuste" Bewertung: der Durchschnitt über kleine Abweichungen von Winkel und Kraft.
 * So nimmt die KI keinen Glückstreffer, der nur mit exakt einem Winkel funktioniert
 * (wichtig für die Granate, deren Abpraller sehr empfindlich sind).
 *
 * @param {PlanOptions} o
 * @returns {Generator<void, Plan>}
 */
export function* planShotSteps({
  shooter,
  worms,
  terrain,
  wind,
  weapon,
  weapons,
  aimMin,
  aimMax,
  gravity = PHYSICS.gravity,
  coarse = false,
  spread = SPREAD_DEFAULT,
  barrels = [],
  mines = [],
}) {
  const hitTest = makeHitTest(shooter, worms);
  const hazards = { barrels, mines };
  const list = weapons ?? [weapon];
  let sims = 0;
  const aimStep = coarse ? 0.09 : 0.06;
  const powerStep = coarse ? 0.075 : 0.05;

  const evaluate = (w, facing, aim, power) => {
    aim = THREE.MathUtils.clamp(aim, aimMin, aimMax);
    power = THREE.MathUtils.clamp(power, 0.05, 1);
    const { start, vel } = launch(shooter, facing, aim, power, w);
    const result = w.simulate
      ? w.simulate(start, vel, terrain, wind, hitTest, { worms, shooter })
      : simulateShot(start, vel, terrain, wind, gravity, hitTest);
    sims++;
    return { result, score: scoreImpact(result, shooter, worms, w, hazards) };
  };

  // Luftschlag: Zielpunkt x statt Winkel/Kraft
  const lim = terrain.width / 2 - 3;
  const evaluateTarget = (w, x) => {
    x = THREE.MathUtils.clamp(x, -lim, lim);
    const results = w.simulate(x, strikeDirection(shooter, x), terrain, wind, hitTest);
    sims += results.length;
    const blasts = results.filter((r) => r.type !== 'water' && r.type !== 'out');
    return {
      score: scoreImpacts(results, shooter, worms, w, hazards),
      point: (blasts[(blasts.length / 2) | 0] ?? results[0]).point,
    };
  };

  const bestOf = new Map();
  const tryShot = (w, facing, aim, power) => {
    if (aim < aimMin || aim > aimMax || power < 0.05 || power > 1) return;
    const { result, score } = evaluate(w, facing, aim, power);
    const best = bestOf.get(w);
    // Bei Gleichstand den Schuss mit weniger Kraft nehmen (kürzerer Flug, weniger Wind-Einfluss)
    if (!best || score > best.score + 1e-6 || (Math.abs(score - best.score) <= 1e-6 && power < best.power)) {
      bestOf.set(w, { weapon: w.id, facing, aim, power, score, point: result.point, type: result.type });
    }
  };
  const tryTarget = (w, x) => {
    if (Math.abs(x) > lim) return;
    const { score, point } = evaluateTarget(w, x);
    const best = bestOf.get(w);
    if (!best || score > best.score + 1e-6) {
      bestOf.set(w, {
        weapon: w.id,
        facing: strikeDirection(shooter, x),
        aim: shooter.aim,
        power: 0,
        target: x,
        score,
        point,
      });
    }
  };

  for (const w of list) {
    if (w.move) continue; // Teleporter: kein Schuss, siehe planTeleportSteps
    if (w.aim === 'target') {
      // 1) Grobsuche über die ganze Insel, 2) Feinsuche um den besten Punkt
      for (let x = -lim; x <= lim; x += 1) {
        tryTarget(w, x);
        if (Math.round(x) % 8 === 0) yield;
      }
      const c = bestOf.get(w);
      for (let i = -4; i <= 4; i++) tryTarget(w, c.target + i * 0.25);
      yield;
      continue;
    }
    // Waffen ohne Kraft (Schrotflinte) nur mit voller Kraft, abgelegte (Dynamit) ohne Winkel
    const powers = [];
    if (w.instant) powers.push(1);
    else for (let power = 0.2; power <= 1 + 1e-9; power += powerStep) powers.push(power);
    if (w.aim === 'drop') {
      // Dynamit: Explosion vorausberechnen, dann den besten Fluchtplatz suchen. Bewertet wird so,
      // als stünde der Schütze schon dort, wo er beim Knall sein wird.
      // Fluchtwege über eine Mine scheiden aus: Sie würde den Wurm auf dem Weg erwischen.
      // Stehenbleiben ist immer möglich (eine Mine direkt daneben wäre schon ausgelöst).
      const escape = [
        { x: shooter.pos.x, y: shooter.pos.y },
        ...escapeSpots(shooter, terrain).filter((c) => !mineOnPath(mines, shooter.pos.x, c.x)),
      ];
      for (const facing of [1, -1]) {
        const { start, vel } = launchFrom(shooter, facing, 0, 1, w);
        const result = w.simulate(start, vel, terrain, wind, hitTest);
        sims++;
        for (const c of escape) {
          const ghost = ghostAt(shooter, c.x, c.y);
          const score = scoreImpact(
            result,
            ghost,
            worms.map((o) => (o === shooter ? ghost : o)),
            w,
            hazards,
          );
          const best = bestOf.get(w);
          if (!best || score > best.score + 1e-6) {
            bestOf.set(w, {
              weapon: w.id,
              facing,
              aim: shooter.aim,
              power: 1,
              score,
              point: result.point,
              escapeTo: c.x,
            });
          }
        }
        yield;
      }
      continue;
    }
    // 1) Grobsuche
    for (const facing of [1, -1]) {
      for (let aim = aimMin; aim <= aimMax + 1e-9; aim += aimStep) {
        for (const power of powers) tryShot(w, facing, aim, power);
        yield;
      }
    }
    // 2) Feinsuche um den besten Kandidaten (zweimal, immer feiner)
    for (const [da, dp] of [
      [0.03, 0.025],
      [0.01, 0.008],
    ]) {
      const c = bestOf.get(w);
      for (let i = -3; i <= 3; i++) {
        for (let j = -3; j <= 3; j++) if (!w.instant || j === 0) tryShot(w, c.facing, c.aim + i * da, c.power + j * dp);
        yield;
      }
    }
  }

  // 3) Robustheit: Durchschnitt über kleine Abweichungen (Winkel/Kraft bzw. Zielpunkt)
  let chosen = null;
  let chosenValue = -Infinity;
  for (const w of list) {
    const c = bestOf.get(w);
    if (!c) continue; // kein einziger Kandidat für diese Waffe
    let sum = 0;
    let n = 0;
    if (w.aim === 'target') {
      for (const dx of [-spread.target, 0, spread.target]) {
        sum += evaluateTarget(w, c.target + dx).score;
        n++;
      }
    } else if (w.aim === 'drop') {
      sum = c.score; // schon mit Fluchtplatz bewertet, kein Zielwinkel zum Variieren
      n = 1;
    } else {
      for (const da of [-spread.angle, 0, spread.angle]) {
        for (const dp of w.instant ? [0] : [-spread.power, 0, spread.power]) {
          sum += evaluate(w, c.facing, c.aim + da, c.power + dp).score;
          n++;
        }
      }
    }
    c.robust = sum / n;
    // Begrenzte Waffen (Luftschlag) aufheben, solange eine andere Waffe fast genauso gut ist
    const value = weaponValue(w, c.robust, shooter.team);
    if (!chosen || value > chosenValue + 1e-6) {
      chosen = c;
      chosenValue = value;
    }
    yield;
  }
  return { ...chosen, sims };
}

/**
 * Plätze, die der Wurm in dieser Runde zu Fuß erreichen kann.
 * Ein unsichtbarer Probe-Wurm läuft mit derselben Physik wie im Spiel nach links und rechts,
 * bis er an eine Wand stößt, über eine Kante fallen würde oder ins Wasser käme.
 * @returns {{x:number, y:number, dist:number}[]} ohne den Startplatz
 */
export function reachablePositions(worm, terrain, { maxDist = WALK.maxDist, spacing = WALK.spacing } = {}) {
  const out = [];
  const dt = 1 / 60;
  for (const dir of [-1, 1]) {
    const probe = new Worm({ name: 'probe', team: worm.team, x: worm.pos.x, terrain });
    probe.pos.copy(worm.pos);
    probe.moveDir = dir;
    let next = spacing;
    let lastX = probe.pos.x;
    let stuck = 0;
    for (let t = 0; t < maxDist / WORM.walkSpeed + 1; t += dt) {
      probe.update(dt, terrain);
      if (!probe.alive || !probe.onGround || probe.pos.y < terrain.waterLevel + 0.6) break; // Kante oder Wasser
      if (Math.abs(probe.pos.x - lastX) < 1e-4) {
        if ((stuck += dt) > 0.25) break; // Wand
      } else stuck = 0;
      lastX = probe.pos.x;
      const dist = Math.abs(probe.pos.x - worm.pos.x);
      if (dist >= next) {
        out.push({ x: probe.pos.x, y: probe.pos.y, dist });
        next += spacing;
      }
      if (dist >= maxDist) break;
    }
  }
  return out;
}

/**
 * Wohin kann der Wurm nach dem Legen von Dynamit fliehen? Alles, was er in der Rückzugszeit
 * zu Fuß schafft (mit etwas Reserve für Start und Abbremsen).
 */
function escapeSpots(shooter, terrain) {
  const maxDist = WORM.walkSpeed * RULES.retreatTime * 0.85;
  return reachablePositions(shooter, terrain, { maxDist, spacing: 1 });
}

/** Liegt zwischen x0 und x1 eine Mine, die ein vorbeilaufender Wurm auslösen würde? */
function mineOnPath(mines, x0, x1) {
  const r = MINES.triggerRadius;
  return mines.some((m) => m.alive && Math.min(x0, x1) - r <= m.pos.x && m.pos.x <= Math.max(x0, x1) + r);
}

/** Derselbe Wurm, nur an einem anderen Platz (für die Planung - das Original bleibt unverändert). */
export function ghostAt(worm, x, y) {
  const g = Object.create(worm); // erbt alles (Team, Lebenspunkte, center-Berechnung ...)
  g.pos = new THREE.Vector3(x, y, worm.pos.z);
  return g;
}

/**
 * Generator für einen ganzen KI-Zug: erst vom aktuellen Platz planen. Ist das Ergebnis
 * nicht gut genug (und Laufen erlaubt), erreichbare Plätze durchprobieren.
 * Lohnt sich ein anderer Platz deutlich, enthält der Plan walkTo (x-Ziel); geschossen wird
 * dann erst nach dem Laufen mit einem neuen Plan vom tatsächlich erreichten Platz.
 */
export function* planTurnSteps(opts) {
  const { shooter, worms, terrain, weapons, walk = true, crates = [], mines = [] } = opts;
  const here = yield* planShotSteps(opts);
  let sims = here.sims;
  if (!walk) return here;
  // Kisten auf dem Weg zählen mit: wer an einer Kiste vorbeiläuft, sammelt sie ein
  const x0 = shooter.pos.x;
  const pickup = (x) =>
    crates
      .filter((k) => k.alive && k.onGround && Math.sign(k.pos.x - x0) === Math.sign(x - x0))
      .filter((k) => Math.abs(k.pos.x - x0) <= Math.abs(x - x0) + 0.5)
      .reduce((sum, k) => sum + crateValue(k, shooter), 0);
  // Minen auf dem Weg: praktisch verboten. Die Explosion verletzt den Wurm, damit endet seine
  // Runde sofort - er käme gar nicht mehr zum Schießen.
  const minePenalty = (x) => (mineOnPath(mines, x0, x) ? 1000 : 0);
  const cratesNearby = crates.some((k) => k.alive && k.onGround && Math.abs(k.pos.x - x0) <= WALK.maxDist + 0.5);
  if (here.robust >= WALK.goodEnough && !cratesNearby) return here;

  // Luftschlag ist vom Platz unabhängig; Dynamit plant seinen Fluchtweg vom echten Platz aus
  const movable = weapons.filter((w) => w.aim !== 'target' && w.aim !== 'drop');
  let best = null;
  for (const c of reachablePositions(shooter, terrain)) {
    const ghost = ghostAt(shooter, c.x, c.y);
    const plan = yield* planShotSteps({
      ...opts,
      shooter: ghost,
      worms: worms.map((w) => (w === shooter ? ghost : w)),
      weapons: movable,
      coarse: true,
    });
    sims += plan.sims;
    const value = plan.robust + pickup(c.x) - minePenalty(c.x) - c.dist * WALK.costPerUnit;
    if (!best || value > best.value) best = { ...plan, value, walkTo: c.x };
  }
  const result = best && best.value > here.robust + WALK.minGain ? best : here;
  const resultValue = result === best ? best.value : here.robust;

  // Ausweg Teleporter: von hier und von allen erreichbaren Plätzen nichts Sinnvolles möglich
  const tele = weapons.find((w) => w.move);
  if (tele && resultValue < TELEPORT_AI.useBelow) {
    const jump = yield* planTeleportSteps({ ...opts, weapons: movable }, tele);
    sims += jump.sims;
    if (jump.plan && jump.plan.robust > resultValue + TELEPORT_AI.minGain) return { ...jump.plan, sims };
  }
  return { ...result, sims };
}

/**
 * Generator: bester Zielpunkt für den Teleporter. Probiert Landplätze über die ganze Insel aus und
 * plant von jedem (grob) den Schuss für die nächste Runde. Plätze an Minen, Fässern oder direkt
 * neben Gegnern scheiden aus.
 * @param {PlanOptions} opts
 * @param {any} tele die Teleporter-Waffe
 * @returns {Generator<void, {plan: (Plan & {robust: number}) | null, sims: number}>}
 */
export function* planTeleportSteps(opts, tele) {
  const { shooter, worms, terrain, mines = [], barrels = [] } = opts;
  const A = TELEPORT_AI;
  const lim = terrain.width / 2 - 3;
  const near = (list, x) => list.some((o) => o.alive && Math.abs(o.pos.x - x) < A.keepAway);
  const enemies = worms.filter((w) => w.alive && w.team !== shooter.team);
  let spots = [];
  for (let x = -lim; x <= lim; x += A.spacing) {
    if (Math.abs(x - shooter.pos.x) < A.minDist) continue;
    if (![x - 1, x, x + 1].every((v) => tele.canTarget(v, terrain))) continue; // sicher auf Land
    if (near(mines, x) || near(barrels, x) || near(enemies, x)) continue;
    spots.push(x);
  }
  // Höchstens maxSpots Plätze, gleichmäßig verteilt (jeder Platz kostet eine ganze Schussplanung)
  if (spots.length > A.maxSpots) {
    const step = spots.length / A.maxSpots;
    spots = Array.from({ length: A.maxSpots }, (_, i) => spots[Math.floor(i * step)]);
  }
  let sims = 0;
  let best = null;
  for (const x of spots) {
    const ghost = ghostAt(shooter, x, terrain.heightAt(x, 0));
    const plan = yield* planShotSteps({
      ...opts,
      shooter: ghost,
      worms: worms.map((w) => (w === shooter ? ghost : w)),
      coarse: true,
    });
    sims += plan.sims;
    const value = plan.robust * A.discount;
    if (!best || value > best.robust) {
      best = {
        weapon: tele.id,
        facing: Math.sign(x - shooter.pos.x) || 1,
        aim: shooter.aim,
        power: 0,
        target: x,
        score: value,
        robust: value,
        sims: 0,
        point: ghost.pos.clone(),
      };
    }
  }
  return { plan: best, sims };
}

/** Komplette Suche ohne Unterbrechung (für Tests). */
export function planShot(opts) {
  return runToEnd(planShotSteps(opts));
}

/** Kompletter KI-Zug (inkl. Laufen) ohne Unterbrechung (für Tests). */
export function planTurn(opts) {
  return runToEnd(planTurnSteps(opts));
}

function runToEnd(gen) {
  for (;;) {
    const { value, done } = gen.next();
    if (done) return value;
  }
}

/** Normalverteilte Zufallszahl (Box-Muller). */
function gauss(rand) {
  const u = Math.max(1e-9, rand());
  const v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Plan mit Streuung versehen, je nach Schwierigkeitsgrad. */
export function applyNoise(plan, difficulty, rand, aimMin, aimMax) {
  const d = DIFFICULTY[difficulty] ?? DIFFICULTY.mittel;
  if (plan.weapon === 'teleport') return plan; // Zielpunkt ist ein sicherer Landplatz, Streuung könnte ins Wasser führen
  if (plan.target !== undefined) return { ...plan, target: plan.target + gauss(rand) * d.angleNoise * TARGET_NOISE };
  return {
    ...plan,
    aim: THREE.MathUtils.clamp(plan.aim + gauss(rand) * d.angleNoise, aimMin, aimMax),
    power: THREE.MathUtils.clamp(plan.power + gauss(rand) * d.powerNoise, 0.05, 1),
  };
}
