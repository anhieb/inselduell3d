// ---------------------------------------------------------------------------
// Spielstatistik: wer hat wie viel Schaden gemacht, wie oft getroffen, welche Waffe am liebsten genommen?
//
// Reine Logik ohne Grafik. main.js meldet Schüsse, Schaden und Tode und nennt dabei den
// "Angreifer": den Wurm, der gerade am Zug ist. Schaden zwischen den Runden (steigendes Wasser)
// hat keinen Angreifer und zählt nur als erlittener Schaden.
//
// Ein Schuss gilt als Treffer, wenn er einem gegnerischen Wurm Schaden macht. Mehrere verletzte
// Gegner durch denselben Schuss zählen trotzdem nur als ein Treffer.
// ---------------------------------------------------------------------------

/** @typedef {{name: string, color: string, symbol?: string, ai?: boolean}} Team */
/** @typedef {{name: string, team: Team}} StatWorm */

function emptyTeam() {
  return { damageDealt: 0, damageTaken: 0, selfDamage: 0, kills: 0, shots: 0, hits: 0, weapons: new Map() };
}

export class GameStats {
  /**
   * @param {Team[]} teams
   * @param {StatWorm[]} worms
   */
  constructor(teams = [], worms = []) {
    /** @type {Team[]} */
    this.teams = [];
    /** @type {Map<Team, ReturnType<typeof emptyTeam>>} */
    this.byTeam = new Map();
    /** @type {Map<StatWorm, number>} */
    this.byWorm = new Map();
    this.turns = 0;
    /** @type {{team: Team, hit: boolean} | null} letzter Schuss */
    this._shot = null;
    this.reset(teams, worms);
  }

  /**
   * @param {Team[]} teams
   * @param {StatWorm[]} worms
   */
  reset(teams, worms) {
    this.teams = teams;
    /** @type {Map<Team, ReturnType<typeof emptyTeam>>} */
    this.byTeam = new Map(teams.map((t) => [t, emptyTeam()]));
    /** @type {Map<StatWorm, number>} Schaden an Gegnern je Wurm (für "bester Wurm") */
    this.byWorm = new Map(worms.map((w) => [w, 0]));
    this.turns = 0;
    this._shot = null; // letzter Schuss: {team, hit}
  }

  _team(team) {
    let s = this.byTeam.get(team);
    if (!s) this.byTeam.set(team, (s = emptyTeam()));
    return s;
  }

  /** Eine neue Runde beginnt. */
  turn() {
    this.turns++;
    this._shot = null;
  }

  /**
   * Ein Wurm feuert (jeder Schuss der Schrotflinte zählt einzeln).
   * @param {StatWorm} worm
   * @param {string} weaponId
   */
  fired(worm, weaponId) {
    const s = this._team(worm.team);
    s.shots++;
    s.weapons.set(weaponId, (s.weapons.get(weaponId) ?? 0) + 1);
    this._shot = { team: worm.team, hit: false };
  }

  /**
   * @param {StatWorm} victim
   * @param {number} amount
   * @param {StatWorm|null} attacker Wurm am Zug, null bei Schaden ohne Verursacher
   */
  damage(victim, amount, attacker) {
    if (amount <= 0) return;
    this._team(victim.team).damageTaken += amount;
    if (!attacker) return;
    const a = this._team(attacker.team);
    if (attacker.team === victim.team) {
      a.selfDamage += amount;
      return;
    }
    a.damageDealt += amount;
    this.byWorm.set(attacker, (this.byWorm.get(attacker) ?? 0) + amount);
    if (this._shot && this._shot.team === attacker.team && !this._shot.hit) {
      this._shot.hit = true;
      a.hits++;
    }
  }

  /**
   * @param {StatWorm} victim
   * @param {StatWorm|null} attacker
   */
  death(victim, attacker) {
    if (attacker && attacker.team !== victim.team) this._team(attacker.team).kills++;
  }

  /** Zusammenfassung für den Endbildschirm, Teams in der ursprünglichen Reihenfolge. */
  summary() {
    const teams = this.teams.map((team) => {
      const s = this._team(team);
      let favorite = null;
      let most = 0;
      for (const [id, n] of s.weapons) {
        if (n > most) [favorite, most] = [id, n];
      }
      return {
        team,
        damageDealt: s.damageDealt,
        damageTaken: s.damageTaken,
        selfDamage: s.selfDamage,
        kills: s.kills,
        shots: s.shots,
        hits: s.hits,
        accuracy: s.shots ? Math.round((s.hits / s.shots) * 100) : 0,
        favorite,
      };
    });
    let best = null;
    for (const [worm, dmg] of this.byWorm) {
      if (dmg > 0 && (!best || dmg > best.damage)) best = { worm, damage: dmg };
    }
    return { turns: this.turns, teams, best };
  }
}
