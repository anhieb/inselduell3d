// ---------------------------------------------------------------------------
// Rundenlogik (ohne Grafik, dadurch einfach testbar)
//
// Phasen einer Runde:
//   aim      Der aktive Wurm darf laufen, springen, zielen und schießen. Zeitlimit.
//   firing   Das Geschoss fliegt.
//   retreat  Nach dem Schuss: kurze Rückzugszeit, nur noch laufen/springen.
//   settle   Warten, bis alles zur Ruhe gekommen ist (keine fliegenden Würmer,
//            keine Explosionen, Kamera fertig). Dann nächste Runde.
//   over     Höchstens ein Team hat noch Würmer.
//
// Die Teams wechseln sich ab; innerhalb eines Teams kommen die lebenden Würmer
// reihum dran. Jede Runde wird neuer Wind ausgewürfelt.
// ---------------------------------------------------------------------------

export const RULES = {
  turnTime: 45, // Sekunden pro Runde
  retreatTime: 3, // Sekunden nach dem Schuss
  settleMin: 0.8, // Mindest-Pause zwischen zwei Runden
  windMax: 5, // maximale Windbeschleunigung (Einheiten/s^2)
  suddenDeathTurn: 12, // ab dieser Runde steigt nach jeder Runde das Wasser
  waterRise: 1.2, // um so viele Einheiten
};

export class TurnManager {
  /**
   * @param {object[]} teams
   * @param {{name: string, team: {name: string, color: string, symbol?: string}, alive: boolean}[]} worms
   * @param {() => number} rand Zufallsgenerator 0..1
   * @param {Partial<typeof RULES>} rules
   */
  constructor(teams, worms, rand = Math.random, rules = {}) {
    this.teams = teams;
    this.worms = worms;
    this.rand = rand;
    this.rules = { ...RULES, ...rules };
    this.phase = 'idle';
    this.current = null;
    this.timeLeft = 0;
    this.wind = 0;
    this.winner = null;
    this.turnNumber = 0;
    this._teamIndex = -1;
    this._lastWorm = new Map(); // Team -> zuletzt gespielter Wurm
    this._phaseTime = 0;
    this.events = [];
  }

  // ---------------------------------------------------------------- Abfragen

  get canMove() {
    return this.phase === 'aim' || this.phase === 'retreat';
  }

  get canFire() {
    return this.phase === 'aim';
  }

  aliveTeams() {
    return this.teams.filter((t) => this.worms.some((w) => w.team === t && w.alive));
  }

  takeEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }

  // -------------------------------------------------------------- Steuerung

  start() {
    this.winner = null;
    this.turnNumber = 0;
    this._teamIndex = -1;
    this._lastWorm.clear();
    this._nextTurn();
  }

  /** Vom Spiel aufrufen, sobald das Geschoss abgefeuert wurde. */
  fired() {
    if (this.phase === 'aim') this._setPhase('firing');
  }

  /**
   * Geschoss ist eingeschlagen, ins Wasser gefallen oder aus der Karte geflogen.
   * @param {{again?: boolean}} [o] again: noch ein Schuss in dieser Runde (Schrotflinte)
   *   -> zurück in die Zielphase, die Rundenzeit läuft einfach weiter
   */
  shotDone({ again = false } = {}) {
    if (this.phase !== 'firing') return;
    if (again) return this._setPhase('aim');
    this._setPhase('retreat');
    this.timeLeft = this.rules.retreatTime;
  }

  /** Wird der aktive Wurm verletzt (z.B. Fallschaden), endet seine Runde sofort. */
  wormHurt(worm) {
    if (worm === this.current && (this.phase === 'aim' || this.phase === 'retreat')) this._endTurn('hurt');
  }

  /**
   * @param {number} dt
   * @param {boolean} busy true, solange noch etwas in Bewegung ist
   */
  update(dt, busy) {
    this._phaseTime += dt;
    switch (this.phase) {
      case 'aim':
        if (!this.current?.alive) this._endTurn('dead');
        else if ((this.timeLeft -= dt) <= 0) this._endTurn('timeout');
        break;
      case 'retreat':
        if (!this.current?.alive) this._endTurn('dead');
        else if ((this.timeLeft -= dt) <= 0) this._endTurn('done');
        break;
      case 'settle':
        if (!busy && this._phaseTime >= this.rules.settleMin) this._nextTurn();
        break;
    }
  }

  // ----------------------------------------------------------------- intern

  _setPhase(p) {
    this.phase = p;
    this._phaseTime = 0;
  }

  /** Sudden Death: steigt nach dieser Runde das Wasser? */
  get waterRise() {
    return this.turnNumber >= this.rules.suddenDeathTurn ? this.rules.waterRise : 0;
  }

  _endTurn(reason) {
    this.timeLeft = 0;
    this._setPhase('settle');
    this.events.push({ type: 'turnEnd', reason, worm: this.current, waterRise: this.waterRise });
  }

  _nextTurn() {
    const alive = this.aliveTeams();
    if (alive.length <= 1) {
      this.winner = alive[0] ?? null;
      this.current = null;
      this._setPhase('over');
      this.events.push({ type: 'over', winner: this.winner });
      return;
    }
    // nächstes Team mit lebenden Würmern
    let team;
    for (let k = 1; k <= this.teams.length; k++) {
      const i = (this._teamIndex + k) % this.teams.length;
      if (alive.includes(this.teams[i])) {
        this._teamIndex = i;
        team = this.teams[i];
        break;
      }
    }
    // nächster lebender Wurm dieses Teams (reihum)
    const members = this.worms.filter((w) => w.team === team);
    const last = members.indexOf(this._lastWorm.get(team));
    let worm = null;
    for (let k = 1; k <= members.length; k++) {
      const w = members[(last + k) % members.length];
      if (w.alive) {
        worm = w;
        break;
      }
    }
    this._lastWorm.set(team, worm);
    this.current = worm;
    this.turnNumber++;
    this.wind = Math.round((this.rand() * 2 - 1) * this.rules.windMax * 10) / 10;
    this.timeLeft = this.rules.turnTime;
    this._setPhase('aim');
    this.events.push({ type: 'turnStart', worm, wind: this.wind });
  }
}
