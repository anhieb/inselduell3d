// ---------------------------------------------------------------------------
// Zeitlupe ("Kill-Cam"): Fliegt ein Geschoss so nah an einen Wurm heran, dass ein Einschlag
// genau dort ihn ausschalten würde, läuft das Spiel kurz langsamer. Die Explosion ist dann
// in Zeitlupe zu sehen, danach geht es normal weiter.
//
// Nur Logik: liefert einen Zeitfaktor (1 = normal, 0.3 = Zeitlupe), mit dem main.js die
// Spielzeit eines Bildes multipliziert. Kamera und Wasser laufen in echter Zeit weiter.
// Pro Runde höchstens einmal, und nie länger als maxReal Sekunden (z. B. eine Rakete, die
// lange um einen Wurm kreist).
// ---------------------------------------------------------------------------

export const SLOWMO = {
  scale: 0.3, // Zeitfaktor in der Zeitlupe
  rampIn: 0.15, // Sekunden (echte Zeit) zum Abbremsen
  hold: 1.0, // so lange nach dem letzten Auslöser weiter langsam (echte Zeit)
  rampOut: 0.4, // Sekunden zum Beschleunigen auf normal
  maxReal: 3.0, // höchstens so lange insgesamt
};

export class SlowMotion {
  constructor() {
    this.enabled = true;
    this.scale = 1;
    this.active = false;
    this.used = false;
    this._sinceTrigger = 0;
    this._total = 0;
  }

  /** Neue Runde: Zeitlupe darf wieder einmal ausgelöst werden. */
  reset() {
    this.scale = 1;
    this.active = false;
    this.used = false;
    this._sinceTrigger = 0;
    this._total = 0;
  }

  /**
   * Einmal pro Bild aufrufen.
   * @param {number} realDt echte Zeit seit dem letzten Bild (Sekunden)
   * @param {boolean} lethalNear liegt gerade ein tödlicher Einschlag in der Luft?
   * @returns {number} Zeitfaktor für die Spielzeit dieses Bildes
   */
  update(realDt, lethalNear) {
    if (lethalNear && this.enabled && !this.used && !this.active) {
      this.active = true;
      this.used = true;
      this._total = 0;
    }
    if (this.active) {
      this._total += realDt;
      this._sinceTrigger = lethalNear ? 0 : this._sinceTrigger + realDt;
      if (this._sinceTrigger > SLOWMO.hold || this._total > SLOWMO.maxReal) this.active = false;
    }
    // Weich überblenden statt springen
    const goal = this.active ? SLOWMO.scale : 1;
    const rate = (1 - SLOWMO.scale) / (this.active ? SLOWMO.rampIn : SLOWMO.rampOut);
    if (this.scale > goal) this.scale = Math.max(goal, this.scale - rate * realDt);
    else this.scale = Math.min(goal, this.scale + rate * realDt);
    return this.scale;
  }
}

/**
 * Würde ein Einschlag an dieser Stelle einen Wurm ausschalten?
 * @param {{x: number, y: number}} pos aktuelle Position des Geschosses
 * @param {{alive: boolean, hp: number, center: {x: number, y: number}}[]} worms
 * @param {number} radius Explosionsradius der Waffe
 * @param {number} damage Höchstschaden der Waffe
 * @param {(worm: any, point: any, radius: number, damage: number) => number} expectedDamage Formel wie im Spiel
 */
export function lethalNear(pos, worms, radius, damage, expectedDamage) {
  return worms.some((w) => w.alive && w.hp > 0 && expectedDamage(w, pos, radius, damage) >= w.hp);
}
