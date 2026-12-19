import * as THREE from 'three';
import { WORM } from './worm.js';
import { PHYSICS } from './physics.js';

// ---------------------------------------------------------------------------
// Kisten: fallen zwischen den Runden am Fallschirm vom Himmel.
//   Lebenspunkte-Kiste  +25 Lebenspunkte (höchstens bis zum Maximum)
//   Munitionskiste      +1 Luftschlag für das Team
// Ein Wurm sammelt eine Kiste ein, sobald er sie berührt. Explosionen zerstören Kisten,
// im Wasser gehen sie unter.
//
// Nur Logik, keine Grafik (wie worm.js). Die Darstellung steht in crate-view.js.
// Dadurch lässt sich alles in Node testen.
// ---------------------------------------------------------------------------

export const CRATES = {
  chance: 0.45, // Wahrscheinlichkeit für eine neue Kiste nach jeder Runde
  maxOnMap: 3, // nie mehr Kisten gleichzeitig auf der Insel
  health: 25, // Lebenspunkte pro Kiste
  ammoShare: 0.35, // Anteil der Munitionskisten
  fallSpeed: 5, // Sinkgeschwindigkeit am Fallschirm (Einheiten/s)
  startHeight: 18, // Abwurfhöhe über dem Boden
  pickupRadius: 1.25,
  size: 0.9,
};

export class Crate {
  /**
   * @param {'health'|'ammo'} type
   * @param {number} x
   * @param {number} y Starthöhe
   */
  constructor(type, x, y) {
    this.type = type;
    this.pos = new THREE.Vector3(x, y, 0);
    this.vy = -CRATES.fallSpeed;
    this.onGround = false;
    this.parachute = true; // geht beim Aufsetzen verloren; fällt die Kiste später, dann ohne
    this.alive = true;
  }

  get center() {
    return new THREE.Vector3(this.pos.x, this.pos.y + CRATES.size / 2, 0);
  }

  update(dt, terrain) {
    if (!this.alive) return null;
    const ground = terrain.heightAt(this.pos.x, 0);
    if (this.onGround && ground < this.pos.y - 0.05) {
      // Boden weggesprengt: fällt ohne Fallschirm
      this.onGround = false;
      this.vy = 0;
    }
    if (!this.onGround) {
      if (this.parachute) this.vy = -CRATES.fallSpeed;
      else this.vy -= PHYSICS.gravity * dt;
      this.pos.y += this.vy * dt;
      if (this.pos.y <= ground) {
        this.pos.y = ground;
        this.onGround = true;
        this.parachute = false;
        this.vy = 0;
      }
    }
    if (this.pos.y < terrain.waterLevel - 0.2) {
      this.alive = false;
      return { type: 'sunk', crate: this };
    }
    return null;
  }
}

/** Alle Kisten einer Partie: Abwurf, Aufsammeln, Zerstörung. Meldet Ereignisse wie die anderen Logik-Module. */
export class CrateField {
  /** @param {() => number} rand Zufall (mit Startwert, damit Partien reproduzierbar sind) */
  constructor(rand) {
    this.rand = rand;
    this.list = [];
    this.events = [];
  }

  takeEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }

  /** Fällt gerade noch eine Kiste? (Die Runde wartet nicht darauf, siehe main.js.) */
  get busy() {
    return this.list.some((c) => c.alive && !c.onGround);
  }

  /**
   * Nach einer Runde: mit Wahrscheinlichkeit CRATES.chance eine Kiste abwerfen.
   * @returns {Crate|null}
   */
  maybeDrop(terrain, worms) {
    if (this.list.filter((c) => c.alive).length >= CRATES.maxOnMap) return null;
    if (this.rand() >= CRATES.chance) return null;
    const x = findDropX(terrain, worms, this.list, this.rand);
    if (x === null) return null;
    const type = this.rand() < CRATES.ammoShare ? 'ammo' : 'health';
    const crate = new Crate(type, x, terrain.heightAt(x, 0) + CRATES.startHeight);
    this.list.push(crate);
    this.events.push({ type: 'drop', crate });
    return crate;
  }

  update(dt, terrain, worms) {
    for (const c of this.list) {
      const r = c.update(dt, terrain);
      if (r) this.events.push(r);
      if (!c.alive) continue;
      // Aufsammeln: ein lebender Wurm berührt die Kiste
      for (const w of worms) {
        if (!w.alive || w.hp <= 0) continue;
        if (w.center.distanceTo(c.center) < CRATES.pickupRadius + 0.3) {
          this._collect(c, w);
          break;
        }
      }
    }
    this.list = this.list.filter((c) => c.alive);
  }

  _collect(crate, worm) {
    crate.alive = false;
    if (crate.type === 'health') {
      const before = worm.hp;
      worm.hp = Math.min(worm.maxHp ?? WORM.maxHp, worm.hp + CRATES.health);
      this.events.push({ type: 'collect', crate, worm, amount: worm.hp - before });
    } else {
      const ammo = worm.team.ammo;
      if (ammo) ammo.airstrike = (ammo.airstrike ?? 0) + 1;
      this.events.push({ type: 'collect', crate, worm, amount: 1 });
    }
  }

  /** Explosion: Kisten im Wirkungsbereich gehen kaputt. */
  applyBlast(point, radius) {
    for (const c of this.list) {
      if (!c.alive) continue;
      if (c.center.distanceTo(point) < radius * 1.2) {
        c.alive = false;
        this.events.push({ type: 'destroyed', crate: c });
      }
    }
    this.list = this.list.filter((c) => c.alive);
  }

  clear() {
    this.list = [];
    this.events = [];
  }
}

/**
 * Abwurfstelle: trockenes, nicht zu steiles Land, nicht direkt neben einem Wurm oder einer Kiste.
 * @returns {number|null}
 */
export function findDropX(terrain, worms, crates, rand, { range = 60, minDist = 4 } = {}) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const x = (rand() * 2 - 1) * range;
    const h = terrain.heightAt(x, 0);
    const slope = Math.abs(terrain.heightAt(x + 0.5, 0) - terrain.heightAt(x - 0.5, 0));
    if (h < terrain.waterLevel + 1 || slope > 1.2) continue;
    if (worms.some((w) => w.alive && Math.abs(w.pos.x - x) < minDist)) continue;
    if (crates.some((c) => c.alive && Math.abs(c.pos.x - x) < minDist)) continue;
    return x;
  }
  return null;
}

/**
 * Wie viel ist eine Kiste für einen Wurm wert? (für die KI)
 * Lebenspunkte nur, soweit sie fehlen. Munition ist ein fester Wert.
 */
export function crateValue(crate, worm) {
  if (crate.type === 'health') return Math.min(CRATES.health, (worm.maxHp ?? WORM.maxHp) - worm.hp) * 0.6;
  return 12;
}
