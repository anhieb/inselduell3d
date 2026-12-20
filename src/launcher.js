import * as THREE from 'three';
import { WEAPONS, WEAPON_ORDER, ammoLeft } from './weapons.js';
import { strikeDirection } from './airstrike.js';
import { WORM } from './worm.js';
import { PHYSICS } from './physics.js';

// ---------------------------------------------------------------------------
// Waffe des aktiven Wurms: Waffenwahl, Kraft aufladen, Abfeuern, fliegendes Geschoss.
//
// Ein Mensch und die KI benutzen genau diese Klasse. Die KI setzt nur zusätzlich
// "targetPower": Sobald die Kraft diesen Wert erreicht, wird automatisch gefeuert.
//
// Waffen mit Zielpunkt (Luftschlag) werden nicht aufgeladen: targetX wählen, strike().
// ---------------------------------------------------------------------------

export const TARGET_SPEED = 20; // Einheiten/s, mit denen sich die Zielmarkierung per Taste bewegt
const TARGET_DEFAULT_DIST = 16; // Startabstand der Markierung vor dem Wurm

export const CHARGE_TIME = 1.4; // Sekunden bis volle Kraft
export const DEFAULT_POWER = 0.5; // Startwert für die Flugbahn-Vorschau, bevor ein Wurm geschossen hat

/**
 * Startpunkt und Startgeschwindigkeit eines Schusses.
 * Wird vom echten Schuss UND von der Flugbahn-Vorschau benutzt, damit beide übereinstimmen.
 */
export function launchParams(shooter, weapon, power) {
  return launchFrom(shooter, shooter.facing, shooter.aim, power, weapon);
}

/**
 * Startpunkt und Geschwindigkeit für beliebige Blickrichtung und Winkel. Die einzige Stelle, an der
 * das berechnet wird: Spiel (launchParams) und KI-Planung (ai.js) benutzen beide diese Funktion.
 * @param {{pos: import('three').Vector3, center: import('three').Vector3}} shooter
 * @param {number} facing +1 / -1
 * @param {number} aim Winkel in Radiant
 * @param {number} power 0..1
 * @param {any} weapon
 */
export function launchFrom(shooter, facing, aim, power, weapon) {
  if (weapon.aim === 'drop') return dropParams(shooter.pos, facing);
  const dir = new THREE.Vector3(Math.cos(aim) * facing, Math.sin(aim), 0);
  const speed = weapon.minSpeed + power * (weapon.maxSpeed - weapon.minSpeed);
  return { start: shooter.center.addScaledVector(dir, 1.0), vel: dir.multiplyScalar(speed) };
}

/**
 * Ablegen (Dynamit): knapp vor die Füße, mit einem kleinen Schubs in Blickrichtung.
 * @param {import('three').Vector3} pos Fußpunkt des Wurms
 * @param {number} facing Blickrichtung (+1 / -1)
 */
export function dropParams(pos, facing) {
  const start = pos.clone();
  start.x += facing * 0.5;
  start.y += 0.6;
  const vel = start.clone().set(facing * 1.5, 2, 0);
  return { start, vel };
}

/**
 * Punkte der ersten Flugmeter für die Vorschau (nur Schwerkraft, OHNE Wind -
 * den Wind muss der Spieler weiterhin selbst einschätzen).
 * Endet am Gelände oder an der Wasseroberfläche.
 * @returns {import('three').Vector3[]}
 */
export function previewPath(shooter, weapon, power, terrain, { duration = 0.7, points = 16 } = {}) {
  if (weapon.aim === 'drop') return []; // Dynamit fliegt nicht
  const { start, vel } = launchParams(shooter, weapon, power);
  const out = [];
  if (weapon.ray) {
    // Schrotflinte: gerader Strahl, Punkte im Abstand von 1 bis zum Gelände (höchstens 14)
    const dir = vel.normalize();
    for (let i = 1; i <= 14; i++) {
      const p = start.clone().addScaledVector(dir, i);
      if (p.y <= Math.max(terrain.heightAt(p.x, p.z), terrain.waterLevel)) break;
      out.push(p);
    }
    return out;
  }
  const dt = duration / points;
  const pos = start.clone();
  for (let i = 0; i < points; i++) {
    // gleiche Formel wie advance() in projectile.js (semi-impliziter Euler), hier mit groberem Schritt
    for (let k = 0; k < 4; k++) {
      vel.y -= PHYSICS.gravity * (dt / 4);
      pos.addScaledVector(vel, dt / 4);
    }
    if (pos.y <= Math.max(terrain.heightAt(pos.x, pos.z), terrain.waterLevel)) break;
    out.push(pos.clone());
  }
  return out;
}

export class Launcher {
  /**
   * @param {object} hooks
   * @param {(shot) => void} hooks.onFire      Geschoss wurde erzeugt (Szene, Kamera, Sound)
   * @param {(shot, result) => void} hooks.onEnd Geschoss ist eingeschlagen / versunken / weg
   * @param {(event) => void} [hooks.onCharge] 'start' | 'stop' | Kraft 0..1 während des Ladens
   * @param {(shot, event) => void} [hooks.onBlast] Teil-Einschlag (eine Bombe des Luftschlags)
   */
  constructor(hooks) {
    this.hooks = hooks;
    this.weaponId = 'bazooka';
    this.charging = false;
    this.power = 0;
    this.targetPower = null;
    this.shot = null;
    /** @type {number | null} Zielpunkt für Waffen mit Zielpunkt (null = noch nicht gesetzt) */
    this.targetX = null;
    this.targetAdjusted = false;
    this.turnShots = 0; // Schüsse in dieser Runde (Schrotflinte: 2 erlaubt)
    this._lastPower = new WeakMap(); // Wurm -> zuletzt benutzte Kraft (für die Vorschau)
  }

  /** Kraft für die Flugbahn-Vorschau: beim Laden die aktuelle, sonst die zuletzt benutzte. */
  previewPower(shooter) {
    if (this.charging) return Math.max(this.power, 0.05);
    return this._lastPower.get(shooter) ?? DEFAULT_POWER;
  }

  get weapon() {
    return WEAPONS[this.weaponId];
  }

  /** Darf noch einmal geschossen werden? (nur Waffen mit mehreren Schüssen pro Runde) */
  get shotsLeft() {
    return (this.weapon.shots ?? 1) - this.turnShots;
  }

  /** Nach dem ersten Schuss einer Mehrschuss-Waffe ist die Waffe für diese Runde festgelegt. */
  get locked() {
    return this.turnShots > 0;
  }

  /** Waffe direkt wählen (Waffenmenü). Gibt false zurück, wenn das gerade nicht geht. */
  choose(weaponId, team) {
    if (this.locked || this.charging || this.shot || ammoLeft(team, weaponId) <= 0) return false;
    this.weaponId = weaponId;
    this.targetX = null;
    this.targetAdjusted = false;
    return true;
  }

  /** Nächste Waffe, für die das Team noch Munition hat. */
  cycleWeapon(team) {
    if (this.locked) return this.weapon;
    const i = WEAPON_ORDER.indexOf(this.weaponId);
    for (let k = 1; k <= WEAPON_ORDER.length; k++) {
      const id = WEAPON_ORDER[(i + k) % WEAPON_ORDER.length];
      if (ammoLeft(team, id) > 0) {
        this.weaponId = id;
        break;
      }
    }
    this.targetX = null;
    this.targetAdjusted = false;
    return this.weapon;
  }

  /** Waffe zu Rundenbeginn wählen; ist sie leer, die erste mit Munition. */
  select(weaponId, team) {
    this.weaponId = ammoLeft(team, weaponId) > 0 ? weaponId : WEAPON_ORDER.find((id) => ammoLeft(team, id) > 0);
    this.targetX = null;
    this.targetAdjusted = false;
    this.turnShots = 0; // neue Runde
  }

  /** Zielpunkt für den Luftschlag (beim ersten Aufruf vor dem Wurm). */
  /** @returns {number} gesetzter Zielpunkt (falls noch keiner gesetzt war: vor dem Wurm) */
  ensureTarget(shooter, terrain) {
    if (this.targetX === null) this.setTarget(shooter.pos.x + shooter.facing * TARGET_DEFAULT_DIST, terrain, false);
    return /** @type {number} */ (this.targetX);
  }

  setTarget(x, terrain, adjusted = true) {
    this.targetAdjusted = adjusted;
    const lim = terrain.width / 2 - 2;
    this.targetX = Math.max(-lim, Math.min(lim, x));
  }

  /** Waffe mit Zielpunkt auslösen (Luftschlag, Teleporter). Gibt false zurück, wenn das gerade nicht geht. */
  strike(shooter, terrain) {
    const weapon = this.weapon;
    if (this.shot || this.charging || weapon.aim !== 'target' || ammoLeft(shooter.team, weapon.id) <= 0) return false;
    const x = this.ensureTarget(shooter, terrain);
    if (weapon.canTarget && !weapon.canTarget(x, terrain)) return false; // z. B. Teleporter ins Wasser
    this._useAmmo(shooter.team, weapon);
    this.turnShots++; // zählt als Schuss (sonst gälte noch einer als übrig, siehe shotsLeft)
    this.shot = weapon.create(x, strikeDirection(shooter, x), terrain);
    this.shot.owner = shooter;
    this.shot.weapon = weapon;
    this.targetX = null;
    this.targetAdjusted = false;
    this.hooks.onFire(this.shot);
    return true;
  }

  _useAmmo(team, weapon) {
    if (team?.ammo && Number.isFinite(team.ammo[weapon.id])) team.ammo[weapon.id]--;
  }

  /**
   * Laden beginnen. Waffen mit "instant" (Schrotflinte, Dynamit) feuern sofort.
   * Braucht dafür den Schützen; ohne ihn (nur Laden-Logik) wird nicht gefeuert.
   */
  startCharge(targetPower = null, shooter = null) {
    const w = this.weapon;
    if (this.shot || this.charging || w.aim === 'target' || w.tool) return false;
    if (w.instant) {
      if (!shooter || this.shotsLeft <= 0) return false;
      this.charging = true;
      this.power = 1;
      this.fire(shooter);
      return true;
    }
    this.charging = true;
    this.power = 0;
    this.targetPower = targetPower;
    this.hooks.onCharge?.('start');
    return true;
  }

  stopCharge() {
    if (this.charging) this.hooks.onCharge?.('stop');
    this.charging = false;
    this.power = 0;
    this.targetPower = null;
  }

  /**
   * Kraft weiter aufladen. Feuert automatisch bei voller Kraft bzw. bei der Zielkraft der KI.
   * @param {boolean} allowed darf gerade geschossen werden? (sonst wird das Laden abgebrochen)
   */
  updateCharge(dt, shooter, allowed) {
    if (!this.charging) return;
    if (!allowed) return this.stopCharge(); // Runde vorbei oder Wurm getroffen
    this.power = Math.min(1, this.power + dt / CHARGE_TIME);
    this.hooks.onCharge?.(this.power);
    if (this.targetPower !== null && this.power >= this.targetPower) {
      this.power = this.targetPower;
      this.fire(shooter);
    } else if (this.power >= 1) {
      this.fire(shooter);
    }
  }

  /** Abfeuern mit der aktuellen Kraft (Mensch: beim Loslassen der Leertaste). */
  fire(shooter) {
    if (!this.charging || this.shot) return;
    const weapon = this.weapon;
    if (ammoLeft(shooter.team, weapon.id) <= 0) {
      this.stopCharge();
      return;
    }
    const power = this.power;
    this.stopCharge();
    if (!weapon.instant) this._lastPower.set(shooter, power); // nur echte Kraft merken (Vorschau)
    this._useAmmo(shooter.team, weapon);
    this.turnShots++;
    const { start, vel } = launchParams(shooter, weapon, power);
    this.shot = weapon.create(start, vel);
    this.shot.owner = shooter;
    this.shot.weapon = weapon;
    this.hooks.onFire(this.shot);
  }

  /**
   * Geschoss bewegen. Gibt ein Abpraller-Ergebnis zurück (für den Sound) oder null.
   * Bei Einschlag wird onEnd aufgerufen und das Geschoss entfernt.
   */
  updateShot(dt, terrain, wind, worms) {
    const shot = this.shot;
    if (!shot) return null;
    const hitTest = (pos, age) => {
      for (const w of worms) {
        if (!w.alive || (w === shot.owner && age < 0.3)) continue; // Schütze kurz immun
        if (w.center.distanceTo(pos) < WORM.hitRadius) return w;
      }
      return null;
    };
    const result = shot.update(dt, terrain, wind, undefined, hitTest, worms); // worms: Zielsuche (Rakete)
    // Einschläge einzelner Bomben (Luftschlag) sofort melden, der Schuss läuft weiter
    if (shot.takeEvents) for (const e of shot.takeEvents()) this.hooks.onBlast?.(shot, e);
    if (result?.type === 'bounce') return result;
    if (result) {
      this.shot = null;
      this.hooks.onEnd(shot, result);
      shot.dispose();
    }
    return null;
  }

  /** Alles zurücksetzen (neues Spiel). Gibt ein evtl. fliegendes Geschoss zurück. */
  reset() {
    this.stopCharge();
    const shot = this.shot;
    this.shot = null;
    this.weaponId = 'bazooka';
    this.targetX = null;
    this.targetAdjusted = false;
    this.turnShots = 0;
    if (shot) shot.dispose();
    return shot;
  }
}
