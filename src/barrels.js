import * as THREE from 'three';
import { PHYSICS } from './physics.js';

// ---------------------------------------------------------------------------
// Explosive Fässer: stehen zu Spielbeginn auf der Insel und gehen hoch, wenn eine Explosion
// sie erreicht. Anders als Minen reagieren sie nicht auf Würmer, die vorbeilaufen.
// Kettenreaktionen sind möglich: Fass -> Fass -> Mine ...
// Wird der Boden weggesprengt, fällt das Fass; im Wasser ist es harmlos.
//
// Nur Logik (wie mines.js). Ereignisse holt main.js ab und lässt die Explosion knallen.
// ---------------------------------------------------------------------------

export const BARRELS = {
  count: 3, // Fässer pro Spiel
  radius: 4.5,
  damage: 40,
  chainFuse: 0.25, // kurze Verzögerung: man sieht die Kette nacheinander hochgehen
  reach: 1.2, // Explosion erreicht das Fass bis radius * reach
  minDistToWorm: 5,
};

export class Barrel {
  constructor(x, y) {
    this.pos = new THREE.Vector3(x, y, 0);
    this.vy = 0;
    /** @type {number | null} Sekunden bis zur Explosion, null = nicht ausgelöst */
    this.timer = null;
    this.alive = true;
  }

  get triggered() {
    return this.timer !== null;
  }
}

export class BarrelField {
  constructor() {
    /** @type {Barrel[]} */
    this.list = [];
    this.events = [];
  }

  takeEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }

  /** Läuft gerade eine Zündung? Die Runde wartet darauf. */
  get busy() {
    return this.list.some((b) => b.alive && b.triggered);
  }

  clear() {
    this.list = [];
    this.events = [];
  }

  /**
   * Fässer verteilen: trockenes, flaches Land, weg von Würmern und anderen Fässern/Minen.
   * @param {import('./terrain.js').Terrain} terrain
   * @param {{pos: THREE.Vector3}[]} worms
   * @param {() => number} rand
   * @param {number} [count]
   * @param {{pos: THREE.Vector3}[]} [others] z. B. Minen, die schon liegen
   */
  place(terrain, worms, rand, count = BARRELS.count, others = []) {
    this.clear();
    for (let attempt = 0; attempt < 300 && this.list.length < count; attempt++) {
      const x = (rand() * 2 - 1) * 60;
      const h = terrain.heightAt(x, 0);
      const slope = Math.abs(terrain.heightAt(x + 0.5, 0) - terrain.heightAt(x - 0.5, 0));
      if (h < terrain.waterLevel + 1 || slope > 0.7) continue;
      if (worms.some((w) => Math.abs(w.pos.x - x) < BARRELS.minDistToWorm)) continue;
      if ([...this.list, ...others].some((o) => Math.abs(o.pos.x - x) < 4)) continue;
      this.list.push(new Barrel(x, h));
    }
    return this.list;
  }

  /** @param {number} dt @param {import('./terrain.js').Terrain} terrain */
  update(dt, terrain) {
    for (const b of this.list) {
      if (!b.alive) continue;
      const ground = terrain.heightAt(b.pos.x, 0);
      if (b.pos.y > ground + 0.01) {
        b.vy -= PHYSICS.gravity * dt;
        b.pos.y = Math.max(ground, b.pos.y + b.vy * dt);
      } else {
        b.pos.y = ground;
        b.vy = 0;
      }
      if (b.pos.y < terrain.waterLevel - 0.2) {
        b.alive = false;
        this.events.push({ type: 'sunk', barrel: b });
        continue;
      }
      if (b.timer !== null) {
        b.timer -= dt;
        if (b.timer <= 0) {
          b.alive = false;
          this.events.push({ type: 'explode', barrel: b, point: b.pos.clone().add(new THREE.Vector3(0, 0.5, 0)) });
        }
      }
    }
    this.list = this.list.filter((b) => b.alive);
  }

  /**
   * Explosion in der Nähe: getroffene Fässer gehen kurz danach hoch.
   * @param {THREE.Vector3} point
   * @param {number} radius
   */
  applyBlast(point, radius) {
    for (const b of this.list) {
      if (!b.alive || b.triggered) continue;
      const c = b.pos.clone().setY(b.pos.y + 0.5);
      if (c.distanceTo(point) < radius * BARRELS.reach) b.timer = BARRELS.chainFuse;
    }
  }
}
