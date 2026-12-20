import { planShotSteps, planTurnSteps, applyNoise, spreadFor, DIFFICULTY } from './ai.js';
import { WEAPONS, WEAPON_ORDER, ammoLeft } from './weapons.js';
import { TARGET_SPEED } from './launcher.js';

// ---------------------------------------------------------------------------
// Steuert einen KI-Zug über mehrere Frames, damit er wie ein Mensch aussieht:
//   think   Zug planen (Suche aus ai.js, nur ein paar Millisekunden pro Frame)
//   walk    zu einem besseren Platz laufen (falls der Plan das vorsieht), danach neu planen
//   aim     Blickrichtung einnehmen, Zielwinkel langsam einstellen
//   charge  Kraft aufladen bis zur geplanten Kraft (das Feuern übernimmt Launcher)
//   target  Luftschlag: Zielmarkierung zum Ziel bewegen, dann anfordern
//   escape  Dynamit liegt: in der Rückzugszeit zum geplanten Fluchtplatz laufen
// Die eigentliche Planung steht in ai.js, die Waffe in launcher.js.
// ---------------------------------------------------------------------------

const MIN_THINK_TIME = 1.0; // so lange "überlegt" die KI mindestens (sichtbar für den Spieler)
const RETHINK_TIME = 0.4; // nach dem Laufen reicht ein kurzer Moment
const MAX_WALK_TIME = 5; // Sicherheitsnetz, falls der Wurm unterwegs hängen bleibt

/**
 * Rechenzeit pro Frame: normalerweise 6 ms (flüssiges Bild). Bei sehr langsamen Frames
 * (z.B. Software-Grafik) bis zu einem Viertel der Framezeit, sonst würde die KI ewig denken.
 */
function thinkBudget(dt) {
  return Math.min(60, Math.max(6, dt * 1000 * 0.25));
}

/**
 * Zustand eines KI-Zugs.
 * @typedef {object} AiTurn
 * @property {string} phase 'think' | 'walk' | 'aim' | 'charge' | 'target' | 'escape' | 'done'
 * @property {number} t Zeit in der aktuellen Phase
 * @property {import('./ai.js').Plan | null} plan null, solange die KI noch denkt
 * @property {import('./worm.js').Worm} worm
 * @property {any} base gemeinsame Planungs-Optionen (Würmer, Gelände, Wind, Waffen, Streuung)
 * @property {number} minThink
 * @property {boolean} walked
 * @property {Generator<void, import('./ai.js').Plan>} gen
 * @property {number} [lastX] nur beim Laufen
 * @property {number} [stuck] nur beim Laufen
 */

export class AiController {
  /**
   * @param {object} aim { speed, min, max } Zielgeschwindigkeit und -grenzen wie beim Menschen
   * @param {() => number} rand Zufall für die Streuung
   */
  constructor(aim, rand = Math.random) {
    this.aim = aim;
    this.rand = rand;
    /** @type {AiTurn | null} */
    this.turn = null;
  }

  get phase() {
    return this.turn?.phase ?? null;
  }

  get plan() {
    return this.turn?.plan ?? null;
  }

  /**
   * @param {import('./worm.js').Worm} worm
   * @param {{worms: import('./worm.js').Worm[], terrain: import('./terrain.js').Terrain, wind: number, crates?: object[], mines?: object[], barrels?: object[]}} ctx
   * @param {{difficulty?: string}} [opts] die Stufe bestimmt, ob die KI laufen darf
   */
  start(worm, ctx, opts = {}) {
    const { worms, terrain, wind, crates = [], mines = [], barrels = [] } = ctx;
    const { difficulty = 'mittel' } = opts;
    const walk = (DIFFICULTY[difficulty] ?? DIFFICULTY.mittel).walk;
    const weapons = WEAPON_ORDER.filter(
      (id) =>
        (id !== 'choir' || (worm.team.turnsPlayed ?? 0) >= 4) &&
        WEAPONS[id].aiUse !== false &&
        ammoLeft(worm.team, id) > 0,
    ).map((id) => WEAPONS[id]);
    // spread: Die KI bewertet Schüsse mit ihrer eigenen Streuung (wer ungenau zielt, meidet knappe Schüsse)
    const spread = spreadFor(difficulty);
    const base = { worms, terrain, wind, weapons, spread, barrels, mines, aimMin: this.aim.min, aimMax: this.aim.max };
    this.turn = {
      phase: 'think',
      t: 0,
      plan: null,
      worm,
      base,
      minThink: MIN_THINK_TIME,
      walked: false,
      gen: planTurnSteps({ ...base, shooter: worm, walk, crates }),
    };
  }

  stop() {
    this.turn = null;
  }

  /**
   * Einen Frame weiterdenken, -laufen bzw. -zielen.
   * @param {object} ctx
   * @param {boolean} ctx.canFire  darf gerade gezielt/geschossen werden?
   * @param {boolean} [ctx.canMove] darf der Wurm laufen? (auch in der Rückzugszeit)
   * @param {string} ctx.difficulty  Schwierigkeitsstufe
   * @param {import('./launcher.js').Launcher} ctx.launcher
   * @param {(name: string) => void} [ctx.onWeaponChange]
   */
  update(dt, { canFire, canMove = canFire, difficulty, launcher, onWeaponChange }) {
    const turn = this.turn;
    if (!turn) return;
    if (turn.phase === 'escape') return this._escape(dt, canMove);
    if (!canFire || !turn.worm.onGround) return;
    const worm = turn.worm;
    turn.t += dt;

    if (turn.phase === 'think') {
      // Nur solange noch kein Plan da ist: ein beendeter Generator liefert danach nur noch undefined.
      if (!turn.plan) {
        const t0 = performance.now();
        const budget = thinkBudget(dt);
        let step;
        do step = turn.gen.next();
        while (!step.done && performance.now() - t0 < budget);
        if (step.done) {
          const raw = step.value;
          turn.plan =
            raw.walkTo !== undefined ? raw : applyNoise(raw, difficulty, this.rand, this.aim.min, this.aim.max);
        }
      }
      if (turn.plan && turn.t > turn.minThink) this._afterThink(launcher, onWeaponChange);
      return;
    }
    // Ab hier gibt es immer einen Plan (die KI hat zu Ende gedacht)
    const plan = turn.plan;
    if (!plan) return;
    if (turn.phase === 'walk') {
      const diff = (plan.walkTo ?? worm.pos.x) - worm.pos.x;
      const moved = Math.abs(worm.pos.x - (turn.lastX ?? worm.pos.x)) > 1e-4;
      const stuck = moved ? 0 : (turn.stuck ?? 0) + dt;
      turn.stuck = stuck;
      turn.lastX = worm.pos.x;
      if (Math.abs(diff) < 0.15 || stuck > 0.4 || turn.t > MAX_WALK_TIME) {
        worm.moveDir = 0;
        this._rethink();
      } else {
        worm.moveDir = Math.sign(diff);
      }
    } else if (turn.phase === 'aim') {
      const diff = plan.aim - worm.aim;
      const step = this.aim.speed * dt;
      worm.aim = Math.abs(diff) <= step ? plan.aim : worm.aim + Math.sign(diff) * step;
      if (worm.aim === plan.aim && turn.t > 0.5) {
        turn.phase = 'charge';
        launcher.startCharge(plan.power, worm);
        if (plan.escapeTo !== undefined && launcher.shot) {
          turn.phase = 'escape'; // Dynamit liegt: weg hier
          turn.t = 0;
        }
      }
    } else if (turn.phase === 'charge') {
      // Schrotflinte: nach dem ersten Schuss ist wieder Zielphase -> zweiten Schuss neu planen
      // (der erste kann das Ziel verschoben oder das Gelände verändert haben)
      if (!launcher.charging && !launcher.shot && launcher.shotsLeft > 0 && launcher.locked) {
        turn.phase = 'think';
        turn.t = 0;
        turn.plan = null;
        turn.minThink = RETHINK_TIME;
        turn.gen = planShotSteps({ ...turn.base, shooter: worm, weapons: [launcher.weapon] });
      }
    } else if (turn.phase === 'target') {
      const terrain = turn.base.terrain;
      const x = launcher.ensureTarget(worm, terrain);
      const goal = plan.target ?? x;
      const diff = goal - x;
      const step = TARGET_SPEED * dt;
      launcher.setTarget(Math.abs(diff) <= step ? goal : x + Math.sign(diff) * step, terrain);
      if (Math.abs(launcher.targetX - goal) < 1e-6 && turn.t > 0.8) {
        turn.phase = 'done';
        launcher.strike(worm, terrain);
      }
    }
  }

  _afterThink(launcher, onWeaponChange) {
    const turn = this.turn;
    const plan = turn?.plan;
    if (!turn || !plan) return;
    turn.t = 0;
    if (plan.walkTo !== undefined) {
      turn.phase = 'walk';
      turn.lastX = turn.worm.pos.x;
      turn.stuck = 0;
      return;
    }
    if (plan.weapon !== launcher.weaponId) {
      launcher.weaponId = plan.weapon;
      launcher.targetX = null;
      onWeaponChange?.(launcher.weapon.name);
    }
    if (plan.target !== undefined) {
      turn.phase = 'target';
    } else {
      turn.phase = 'aim';
      turn.worm.facing = plan.facing;
    }
  }

  /** Nach dem Dynamit: zum Fluchtplatz laufen, solange die Rückzugszeit läuft. */
  _escape(dt, canMove) {
    const turn = this.turn;
    const escapeTo = turn?.plan?.escapeTo;
    if (!turn || escapeTo === undefined) return;
    const worm = turn.worm;
    turn.t += dt;
    const diff = escapeTo - worm.pos.x;
    if (!canMove || Math.abs(diff) < 0.15) {
      worm.moveDir = 0;
      return;
    }
    worm.moveDir = Math.sign(diff);
  }

  /** Nach dem Laufen: vom tatsächlich erreichten Platz neu planen (ohne weiteres Laufen). */
  _rethink() {
    const turn = this.turn;
    if (!turn) return;
    turn.phase = 'think';
    turn.t = 0;
    turn.plan = null;
    turn.walked = true;
    turn.minThink = RETHINK_TIME;
    turn.gen = planShotSteps({ ...turn.base, shooter: turn.worm });
  }
}
