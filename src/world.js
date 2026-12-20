import { Worm, findSpawnPoints } from './worm.js';
import { TurnManager } from './game.js';
import { mulberry32 } from './terrain.js';
import { initialAmmo } from './weapons.js';
import { Launcher } from './launcher.js';
import { AiController } from './ai-controller.js';
import { AIM } from './controls.js';
import { CrateField } from './crates.js';
import { MineField, MINES } from './mines.js';
import { BarrelField, BARRELS } from './barrels.js';
import { GameStats } from './stats.js';

// ---------------------------------------------------------------------------
// Spielkern: eine Partie ohne Grafik, ohne Klang und ohne Eingabegeräte.
//
// Enthält alles, was die Regeln bestimmt: Teams, Würmer, Rundenablauf, Waffen, KI, Kisten,
// Minen, Fässer, Statistik und das steigende Wasser im Sudden Death.
// Das Spiel im Browser (main.js) und die Balancing-Simulation (scripts/match.mjs) benutzen
// genau diesen Kern. Vorher hatte die Simulation eine eigene Kopie der Spielschleife, und die
// beiden liefen auseinander (die Simulation kannte zum Beispiel keine Fässer).
//
// Fester Zeitschritt: step() rechnet immer genau STEP Sekunden. Gleicher Startwert und gleiche
// Eingaben ergeben damit dieselbe Partie, egal wie viele Bilder pro Sekunde der Rechner schafft.
//
// Für Darstellung und Klang sammelt der Kern Ereignisse (takeEvents), z. B.
//   {type: 'explosion', point, radius, source}   {type: 'wormDamage', worm, amount, kind}
// main.js macht daraus Effekte, Klänge und Anzeigen. Der Kern weiß nichts von ihnen.
// ---------------------------------------------------------------------------

export const STEP = 1 / 60; // Sekunden pro Simulationsschritt
export const MAX_STEPS_PER_FRAME = 5; // mehr Rückstand wird verworfen (sonst holt ein langsamer Rechner nie auf)
const WATER_RISE_SPEED = 0.8; // Einheiten pro Sekunde im Sudden Death

/**
 * @typedef {object} StartOptions
 * @property {number} seed Startwert: Insel, Startplätze, Wind, Kisten, Minen, Fässer, KI-Streuung
 * @property {import('./teams.js').Team[]} teams Teams (werden mit Munition ausgestattet)
 * @property {number} [maxHp]
 * @property {number} wormsPerTeam
 * @property {string} [theme] Gelände-Thema (themes.js)
 * @property {number} [turnTime]
 * @property {number} [suddenDeathTurn]
 * @property {number} [mines] Anzahl Minen (Standard: MINES.count aus settings.json)
 * @property {number} [barrels] Anzahl Fässer (Standard: BARRELS.count)
 * @property {boolean} [crates] Kisten zwischen den Runden (Standard: ja, Wahrscheinlichkeit aus settings.json)
 */

export class World {
  /** @param {import('./terrain.js').Terrain} terrain */
  constructor(terrain) {
    this.terrain = terrain;
    /** @type {import('./teams.js').Team[]} */
    this.teams = [];
    /** @type {Worm[]} */
    this.worms = [];
    /** @type {Worm | null} */
    this.active = null;
    /** @type {TurnManager} gibt es ab dem ersten start() */
    this.tm = /** @type {any} */ (null);
    this.waterTarget = terrain.waterLevel;
    this.lastTick = 0;
    this.difficulty = 'mittel'; // für Teams ohne eigene KI-Stärke
    /** Hält die nächste Runde an, solange die Darstellung noch etwas zeigt (Kamera, Explosion). */
    this.holdTurn = false;
    this.cratesEnabled = true;
    this.acc = 0; // angesammelte Spielzeit, die noch nicht gerechnet wurde (siehe advance)
    this.events = [];

    this.stats = new GameStats();
    this.crates = new CrateField(mulberry32(1));
    this.mines = new MineField();
    this.barrels = new BarrelField();
    this.ai = new AiController(AIM);
    this.launcher = new Launcher({
      onFire: (shot) => {
        this.tm.fired();
        // Nur Waffen mit Schaden zählen als Schuss (der Teleporter würde sonst die Trefferquote senken)
        if (this.active && shot.weapon.damage) {
          this.active.team.lastAttack = shot.weapon.id;
          this.stats.fired(this.active, shot.weapon.id);
        }
        if (shot.weapon.aim === 'drop') this.tm.shotDone(); // Dynamit liegt: Rückzugszeit beginnt sofort
        this.emit({ type: 'fire', shot });
      },
      onBlast: (shot, e) => {
        // Eine Bombe des Luftschlags ist eingeschlagen (oder ins Wasser gefallen)
        if (e.type === 'blast') this.detonate(e.point, shot.weapon.radius, shot.weapon.damage, shot.weapon.id);
        else this.emit({ type: 'splash', point: e.point, size: 1.5 });
      },
      onEnd: (shot, result) => {
        if (result.type === 'terrain' || result.type === 'worm' || result.type === 'explode')
          this.detonate(result.point, shot.weapon.radius, shot.weapon.damage, shot.weapon.id);
        else if (result.type === 'water') this.emit({ type: 'splash', point: result.point, size: 2.5 });
        this.emit({ type: 'shotEnd', shot, result });
        // Nur Waffen mit mehreren Schüssen pro Runde (Schrotflinte) dürfen zurück in die Zielphase
        this.tm.shotDone({ again: shot.weapon.shots > 1 && this.launcher.shotsLeft > 0 });
      },
      onCharge: (e) => this.emit({ type: 'charge', state: e }),
    });
  }

  /** @param {object} e */
  emit(e) {
    this.events.push(e);
  }

  takeEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }

  /**
   * Neue Partie.
   * @param {StartOptions} o
   */
  start(o) {
    const T = this.terrain;
    const seed = o.seed;
    T.setTheme(o.theme ?? 'Wiese');
    T.generate(seed);
    const oldShot = this.launcher.reset();
    if (oldShot) this.emit({ type: 'shotRemoved', shot: oldShot });
    this.ai.stop();
    this.setWaterLevel(0, true);
    this.events = this.events.filter((e) => e.type === 'shotRemoved');

    this.teams = o.teams;
    for (const t of this.teams) {
      t.weapon = 'bazooka';
      t.turnsPlayed = 0;
      delete t.lastAttack;
      t.ammo = initialAmmo(); // z. B. Luftschlag nur 1x pro Spiel
    }
    this.ai.rand = mulberry32(seed * 7 + 1);
    this.crates.clear();
    this.crates.rand = mulberry32(seed * 13 + 3);
    this.cratesEnabled = o.crates ?? true;

    this.active = null;
    this.worms = this._spawn(seed, o.wormsPerTeam, o.maxHp);
    this.stats.reset(this.teams, this.worms);
    this.mines.place(T, this.worms, mulberry32(seed * 19 + 7), o.mines ?? MINES.count);
    this.barrels.place(T, this.worms, mulberry32(seed * 23 + 11), o.barrels ?? BARRELS.count, this.mines.list);
    const rules = {};
    if (o.turnTime !== undefined) rules.turnTime = o.turnTime;
    if (o.suddenDeathTurn !== undefined) rules.suddenDeathTurn = o.suddenDeathTurn;
    this.tm = new TurnManager(this.teams, this.worms, mulberry32(seed * 17 + 5), rules);
    this.lastTick = 0;
    this.acc = 0;
    this.tm.start();
    this._handleTurnEvents(); // erster Wurm ist sofort aktiv
  }

  _spawn(seed, wormsPerTeam, maxHp) {
    const rand = mulberry32(seed * 31 + wormsPerTeam);
    const xs = findSpawnPoints(this.terrain, wormsPerTeam * this.teams.length, rand);
    // Plätze mischen, damit die Teams durcheinander stehen
    for (let i = xs.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [xs[i], xs[j]] = [xs[j], xs[i]];
    }
    return xs.map((x, i) => {
      const team = this.teams[i % this.teams.length];
      const n = Math.floor(i / this.teams.length);
      const w = new Worm({ maxHp, name: team.names[n] ?? `${team.name} ${n + 1}`, team, x, terrain: this.terrain });
      w.facing = x < 0 ? 1 : -1; // zur Inselmitte schauen
      return w;
    });
  }

  /**
   * Wasserstand setzen. full = true färbt auch den Strand neu ein (teurer, nur am Ende einer Änderung).
   * @param {number} y
   * @param {boolean} [full]
   */
  setWaterLevel(y, full = false) {
    if (full) {
      this.terrain.setWaterLevel(y);
      this.waterTarget = y;
    } else this.terrain.waterLevel = y;
  }

  get waterRising() {
    return this.waterTarget > this.terrain.waterLevel + 1e-3;
  }

  /**
   * Explosion: Krater, Schaden und Rückstoß, löst Kisten, Minen und Fässer aus.
   * @param {import('three').Vector3} point
   * @param {number} radius
   * @param {number} damage
   */
  detonate(point, radius, damage, source = 'default') {
    this.terrain.explode(point.x, point.y, point.z, radius);
    this.emit({ type: 'explosion', point: point.clone(), radius, source });
    for (const w of this.worms) w.applyBlast(point, radius, damage);
    this.crates.applyBlast(point, radius);
    this.mines.applyBlast(point, radius);
    this.barrels.applyBlast(point, radius);
  }

  /**
   * Wer ist schuld an Schaden, der gerade passiert? Der Wurm am Zug, außer das Wasser steigt
   * gerade (Sudden Death): Dann gibt es keinen Verursacher.
   */
  attacker() {
    return this.waterRising ? null : (this.tm?.current ?? null);
  }

  /** Ist noch etwas in Bewegung? Erst dann darf die nächste Runde beginnen. */
  busy() {
    if (this.launcher.shot || this.waterRising || this.holdTurn) return true;
    if (this.mines.busy || this.barrels.busy) return true; // ausgelöste Minen/Fässer gehen noch in dieser Runde hoch
    return this.worms.some((w) => w.alive && (!w.onGround || w.hp <= 0));
  }

  /**
   * Einen Schritt weiterrechnen (immer STEP Sekunden, siehe oben).
   * Eingaben eines Menschen (Laufen, Zielen) setzt main.js vorher direkt am aktiven Wurm.
   * @param {number} [dt]
   */
  step(dt = STEP) {
    const tm = this.tm;
    const T = this.terrain;
    this._handleTurnEvents();

    // KI steuern bzw. Kraft aufladen
    const w = this.active;
    if (w) {
      if (w.team.ai) {
        w.moveDir = 0;
        w.reelDir = 0;
        this.ai.update(dt, {
          canFire: tm.canFire,
          canMove: tm.canMove,
          difficulty: w.team.difficulty ?? this.difficulty,
          launcher: this.launcher,
          onWeaponChange: (name) => this.emit({ type: 'aiWeapon', worm: w, name }),
        });
      }
      this.launcher.updateCharge(dt, w, tm.canFire && w.onGround);
    }

    const bounce = this.launcher.updateShot(dt, T, tm.wind, this.worms);
    if (bounce) this.emit({ type: 'bounce', strength: bounce.strength });

    for (const worm of this.worms) {
      worm.update(dt, T);
      this._handleWormEvents(worm);
    }

    this.crates.update(dt, T, this.worms);
    for (const e of this.crates.takeEvents()) this.emit({ type: 'crate', event: e });
    this.mines.update(dt, T, this.worms);
    for (const e of this.mines.takeEvents()) {
      if (e.type === 'armed') this.emit({ type: 'mineArmed' });
      else if (e.type === 'explode') this.detonate(e.point, MINES.radius, MINES.damage, 'mine');
    }
    this.barrels.update(dt, T);
    for (const e of this.barrels.takeEvents()) {
      if (e.type === 'explode') this.detonate(e.point, BARRELS.radius, BARRELS.damage, 'barrel');
    }

    // Sudden Death: Wasser steigt langsam auf den Zielstand
    if (this.waterRising) {
      const y = Math.min(this.waterTarget, T.waterLevel + WATER_RISE_SPEED * dt);
      this.setWaterLevel(y, y >= this.waterTarget - 1e-3);
    }

    // Ticken in den letzten 5 Sekunden
    if (tm.phase === 'aim' && tm.timeLeft <= 5) {
      const sec = Math.ceil(tm.timeLeft);
      if (sec !== this.lastTick) {
        this.lastTick = sec;
        this.emit({ type: 'tick' });
      }
    }

    tm.update(dt, this.busy());
    // Rundenwechsel sofort übernehmen, nicht erst im nächsten Schritt: sonst stünde die Runde schon
    // auf "zielen", world.active aber noch auf dem alten Wurm (bis zum nächsten Bild sichtbar).
    this._handleTurnEvents();
    T.coolDown(dt); // Glut in frischen Kratern verblasst
  }

  /**
   * Spielzeit eines Bildes in festen Schritten rechnen. Ein Rest kleiner als STEP wird ins nächste
   * Bild mitgenommen. Ob ein Bild 1/60 s oder 1/20 s dauert, ändert so nichts am Ablauf.
   * @param {number} dt Spielzeit dieses Bildes
   * @param {() => void} [afterStep] nach jedem Schritt (main.js: Ereignisse abholen)
   * @returns {number} Anzahl gerechneter Schritte
   */
  advance(dt, afterStep) {
    this.acc += dt;
    let n = 0;
    while (this.acc >= STEP - 1e-9 && n < MAX_STEPS_PER_FRAME) {
      this.step(STEP);
      afterStep?.();
      this.acc -= STEP;
      n++;
    }
    if (n === MAX_STEPS_PER_FRAME) this.acc = 0; // zu weit zurück: Rest verwerfen statt immer mehr nachzuholen
    return n;
  }

  /** @param {Worm} w */
  _handleWormEvents(w) {
    for (const e of w.takeEvents()) {
      if (e.type === 'land') this.emit({ type: 'land', drop: e.drop });
      else if (e.type === 'damage') {
        const by = this.attacker();
        this.stats.damage(w, e.amount, by);
        this.tm.wormHurt(w);
        this.emit({ type: 'wormDamage', worm: w, amount: e.amount, kind: e.kind, by });
      } else if (e.type === 'death') {
        const by = this.attacker();
        this.stats.death(w, by);
        if (e.cause === 'drown') {
          this.emit({ type: 'drown', worm: w, by });
        } else {
          // 0 Lebenspunkte: der Wurm explodiert (Ereignis zuerst: dort steht später der Grabstein)
          this.emit({ type: 'wormDeath', worm: w, pos: w.pos.clone(), by });
          this.detonate(w.center, 2.5, 20);
        }
      }
    }
  }

  _handleTurnEvents() {
    const tm = this.tm;
    for (const e of tm.takeEvents()) {
      if (e.type === 'turnStart') {
        this.launcher.stopCharge();
        this.launcher.select(e.worm.team.weapon, e.worm.team); // jedes Team behält seine Waffe (wenn noch Munition da ist)
        this.lastTick = 0;
        if (this.active) this.active.moveDir = 0;
        this.active = e.worm;
        this.stats.turn();
        e.worm.team.turnsPlayed = (e.worm.team.turnsPlayed ?? 0) + 1;
        if (e.worm.team.ai) {
          const ctx = {
            worms: this.worms,
            terrain: this.terrain,
            wind: tm.wind,
            crates: this.crates.list,
            mines: this.mines.list,
            barrels: this.barrels.list,
          };
          this.ai.start(e.worm, ctx, { difficulty: e.worm.team.difficulty ?? this.difficulty });
        } else this.ai.stop();
        this.emit({ type: 'turnStart', worm: e.worm, wind: e.wind, turn: tm.turnNumber });
      } else if (e.type === 'turnEnd') {
        this.active?.releaseRope(); // Runde vorbei: Seil loslassen
        this.launcher.stopCharge();
        this.ai.stop();
        if (this.active) {
          this.active.moveDir = 0;
          this.active.team.weapon = this.launcher.weaponId;
        }
        const suddenDeathStarts = e.waterRise > 0 && tm.turnNumber === tm.rules.suddenDeathTurn;
        if (e.waterRise > 0) this.waterTarget = this.terrain.waterLevel + e.waterRise;
        // Zwischen den Runden kann eine Kiste vom Himmel fallen. Die nächste Runde wartet nicht auf sie.
        if (this.cratesEnabled) this.crates.maybeDrop(this.terrain, this.worms);
        this.emit({ type: 'turnEnd', reason: e.reason, suddenDeathStarts });
      } else if (e.type === 'over') {
        this.launcher.stopCharge();
        this.emit({ type: 'over', winner: e.winner, summary: this.stats.summary() });
      }
    }
  }
}
