import * as THREE from 'three';
import { PHYSICS } from './physics.js';

// ---------------------------------------------------------------------------
// Minen: liegen zu Spielbeginn auf der Insel.
//   - Kommt ein Wurm zu nahe, piept die Mine und explodiert nach einer Sekunde.
//   - Eine Explosion in der Nähe löst sie fast sofort aus: Kettenreaktionen sind möglich.
//   - Wird der Boden weggesprengt, fällt die Mine; im Wasser ist sie entschärft.
//
// Nur Logik (wie crates.js). Ereignisse holt main.js ab und lässt die Explosion knallen.
// ---------------------------------------------------------------------------

export const MINES = {
  count: 4, // Minen pro Spiel
  triggerRadius: 1.6, // so nah darf ein Wurm kommen
  fuse: 1.0, // Sekunden vom Auslösen bis zur Explosion
  chainFuse: 0.2, // durch eine andere Explosion ausgelöst
  radius: 3.2,
  damage: 35,
  minDistToWorm: 6, // Abstand zu den Startplätzen der Würmer
};

/** Eine Explosion löst Minen bis radius * MINE_REACH aus (auch die KI rechnet damit, ai.js). */
export const MINE_REACH = 1.3;

export class Mine {
  constructor(x, y) {
    this.pos = new THREE.Vector3(x, y, 0);
    this.vy = 0;
    this.timer = null; // null = scharf, aber nicht ausgelöst; Zahl = Sekunden bis zur Explosion
    this.alive = true;
  }

  get triggered() {
    return this.timer !== null;
  }

  trigger(fuse) {
    if (this.timer === null || fuse < this.timer) this.timer = fuse;
  }
}

export class MineField {
  constructor() {
    this.list = [];
    this.events = [];
  }

  takeEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }

  /** Läuft gerade eine Zündung? (Die Runde wartet darauf, siehe isBusy in main.js.) */
  get busy() {
    return this.list.some((m) => m.alive && m.triggered);
  }

  clear() {
    this.list = [];
    this.events = [];
  }

  /**
   * Minen für ein neues Spiel verteilen: trockenes, flaches Land, weg von Würmern und anderen Minen.
   * @param {() => number} rand
   */
  place(terrain, worms, rand, count = MINES.count) {
    this.clear();
    for (let attempt = 0; attempt < 300 && this.list.length < count; attempt++) {
      const x = (rand() * 2 - 1) * 60;
      const h = terrain.heightAt(x, 0);
      const slope = Math.abs(terrain.heightAt(x + 0.5, 0) - terrain.heightAt(x - 0.5, 0));
      if (h < terrain.waterLevel + 1 || slope > 0.9) continue;
      if (worms.some((w) => Math.abs(w.pos.x - x) < MINES.minDistToWorm)) continue;
      if (this.list.some((m) => Math.abs(m.pos.x - x) < 4)) continue;
      this.list.push(new Mine(x, h));
    }
    return this.list;
  }

  update(dt, terrain, worms) {
    for (const m of this.list) {
      if (!m.alive) continue;
      // Fallen, wenn der Boden fehlt
      const ground = terrain.heightAt(m.pos.x, 0);
      if (m.pos.y > ground + 0.01) {
        m.vy -= PHYSICS.gravity * dt;
        m.pos.y = Math.max(ground, m.pos.y + m.vy * dt);
      } else {
        m.pos.y = ground;
        m.vy = 0;
      }
      if (m.pos.y < terrain.waterLevel - 0.1) {
        m.alive = false; // im Wasser entschärft
        this.events.push({ type: 'sunk', mine: m });
        continue;
      }
      // Wurm in der Nähe: auslösen
      if (!m.triggered && worms.some((w) => w.alive && w.pos.distanceTo(m.pos) < MINES.triggerRadius)) {
        m.trigger(MINES.fuse);
        this.events.push({ type: 'armed', mine: m });
      }
      if (m.triggered) {
        m.timer -= dt;
        if (m.timer <= 0) {
          m.alive = false;
          this.events.push({ type: 'explode', mine: m, point: m.pos.clone().add(new THREE.Vector3(0, 0.2, 0)) });
        }
      }
    }
    this.list = this.list.filter((m) => m.alive);
  }

  /** Explosion in der Nähe: Minen im Wirkungsbereich gehen kurz danach hoch (Kettenreaktion). */
  applyBlast(point, radius) {
    for (const m of this.list) {
      if (m.alive && m.pos.distanceTo(point) < radius * MINE_REACH) m.trigger(MINES.chainFuse);
    }
  }
}
