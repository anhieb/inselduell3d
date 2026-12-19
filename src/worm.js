import * as THREE from 'three';
import { PHYSICS, blastFactor } from './physics.js';
import { ROPE } from './rope.js';

// ---------------------------------------------------------------------------
// Wurm: Spiellogik - Bewegung, Physik, Schaden auf dem Heightfield.
// Das 3D-Modell und die Animation stehen getrennt in worm-view.js.
// Dadurch enthält diese Datei nur Regeln und lässt sich ohne Grafik testen.
//
// Gespielt wird auf der Linie z = 0. Die Position des Wurms (pos) ist der Punkt
// zwischen seinen "Füßen", also direkt auf der Geländeoberfläche.
//
// Zustände:
//   Boden  - läuft oder steht, klebt an der Oberfläche (pos.y = Geländehöhe)
//   Luft   - Sprung, Rückstoß oder Fall: eigene Ballistik wie das Projektil
//   Seil   - hängt am Ninja-Seil und schwingt wie ein Pendel (siehe rope.js)
//   tot    - ertrunken oder 0 Lebenspunkte
// ---------------------------------------------------------------------------

export const WORM = {
  height: 1.8, // ungefähre Körperhöhe
  hitRadius: 0.75, // für Treffer durch Projektile
  walkSpeed: 3.2, // Einheiten pro Sekunde
  maxClimb: 1.4, // steilste begehbare Steigung (dy/dx), ca. 54 Grad
  maxStand: 2.2, // noch steiler: der Wurm rutscht ab
  slideSpeed: 5,
  stepUp: 0.45, // Kante, die im Flug noch als "Landung" statt als "Wand" zählt
  gravity: PHYSICS.gravity,
  jump: { vx: 5, vy: 8.5 },
  backflip: { vx: -1.8, vy: 12.5 },
  safeFall: 4.5, // so tief darf ein Wurm ohne Schaden fallen
  fallDamagePerUnit: 3,
  maxHp: 150,
};

export class Worm {
  /**
   * @param {object} o
   * @param {string} o.name
   * @param {import('./teams.js').Team} o.team
   * @param {number} [o.maxHp] Lebenspunkte dieser Partie
   * @param {number} o.x Startposition auf der Spiellinie
   * @param {import('./terrain.js').Terrain} o.terrain
   */
  constructor({ name, team, x, terrain, maxHp = WORM.maxHp }) {
    this.name = name;
    this.team = team;
    this.maxHp = maxHp;
    this.hp = maxHp;
    this.alive = true;
    this.cause = null; // 'drown' | 'hp'
    this.pos = new THREE.Vector3(x, terrain.heightAt(x, 0), 0);
    this.vel = new THREE.Vector3();
    this.onGround = true;
    this.facing = 1; // +1 rechts, -1 links
    this.moveDir = 0; // Eingabe dieses Frames (-1, 0, +1), wird von außen gesetzt
    this.reelDir = 0; // am Seil: -1 einziehen, +1 ausfahren (wird von außen gesetzt)
    /** @type {{anchor: THREE.Vector3, length: number} | null} solange der Wurm am Seil hängt */
    this.rope = null;
    this.aim = 0.5; // Zielwinkel in Radiant über der Horizontalen, gilt in Blickrichtung
    this.peakY = this.pos.y; // höchster Punkt seit dem Abheben (für Fallschaden)
    this.events = []; // für HUD/Effekte: {type, amount?}
    this.slope = 0; // Hangneigung unter dem Wurm (dy/dx), z.B. für die Darstellung

    this._dyingTimer = 0;
    this._sink = 0;
    this._sampleSlope(terrain);
  }

  // --------------------------------------------------------------- Abfragen

  /** Mittelpunkt des Körpers (für Abstände zu Explosionen und Projektilen). */
  get center() {
    return new THREE.Vector3(this.pos.x, this.pos.y + WORM.height * 0.45, this.pos.z);
  }

  /** Kopfposition (für Namensschilder und den späteren Zielpfeil). */
  get head() {
    return new THREE.Vector3(this.pos.x, this.pos.y + WORM.height + 0.2, this.pos.z);
  }

  /** Einheitsvektor der Zielrichtung (hängt von Winkel und Blickrichtung ab). */
  aimDir() {
    return new THREE.Vector3(Math.cos(this.aim) * this.facing, Math.sin(this.aim), 0);
  }

  /** Punkt, an dem das Seil am Wurm hängt. */
  get ropePoint() {
    return new THREE.Vector3(this.pos.x, this.pos.y + ROPE.offset, this.pos.z);
  }

  /** Am Seil einhaken (Ergebnis von fireRope). Der Wurm hängt ab jetzt, Fallhöhe beginnt neu. */
  attachRope(hit) {
    if (!this.alive || this.hp <= 0) return false;
    this.rope = { anchor: hit.anchor.clone(), length: hit.length };
    this.onGround = false;
    this.peakY = this.pos.y;
    this.events.push({ type: 'rope' });
    return true;
  }

  /**
   * Teleporter: sofort an eine andere Stelle auf dem Boden setzen. Kein Fallschaden, Seil ab.
   * @param {number} x
   * @param {import('./terrain.js').Terrain} terrain
   */
  teleport(x, terrain) {
    if (!this.alive) return false;
    this.rope = null;
    this.pos.set(x, terrain.heightAt(x, 0), 0);
    this.vel.set(0, 0, 0);
    this.onGround = true;
    this.peakY = this.pos.y;
    this._sampleSlope(terrain);
    this.events.push({ type: 'teleport' });
    return true;
  }

  /** Seil loslassen: der Wurm fliegt mit seiner Geschwindigkeit weiter. Fallschaden zählt ab hier. */
  releaseRope() {
    if (!this.rope) return false;
    this.rope = null;
    this.peakY = this.pos.y;
    this.events.push({ type: 'ropeRelease' });
    return true;
  }

  get walking() {
    return this.onGround && this.moveDir !== 0;
  }

  takeEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }

  // ---------------------------------------------------------------- Aktionen

  jump() {
    if (!this.alive || !this.onGround || this.hp <= 0) return false;
    this._launch(WORM.jump.vx * this.facing, WORM.jump.vy);
    return true;
  }

  backflip() {
    if (!this.alive || !this.onGround || this.hp <= 0) return false;
    this._launch(WORM.backflip.vx * this.facing, WORM.backflip.vy);
    return true;
  }

  /** Schaden abziehen. Gemeldet und zurückgegeben wird der tatsächliche Verlust (höchstens die Rest-Lebenspunkte). */
  damage(amount, kind = 'hit') {
    amount = Math.min(Math.round(amount), this.hp);
    if (!this.alive || amount <= 0) return 0;
    this.hp -= amount;
    this.events.push({ type: 'damage', amount, kind });
    return amount;
  }

  /**
   * Explosion in der Nähe: Schaden und Rückstoß nehmen linear mit dem Abstand ab.
   * @returns {number} zugefügter Schaden
   */
  applyBlast(point, radius, maxDamage) {
    if (!this.alive) return 0;
    const offset = this.center.sub(point);
    offset.z = 0; // Rückstoß nur in der Spielebene
    const dist = offset.length();
    const f = blastFactor(dist, radius);
    if (f <= 0) return 0;
    // Richtung weg vom Zentrum, immer mit Aufwärtsanteil
    if (dist < 0.05) offset.set(0, 1, 0);
    offset.normalize();
    offset.y = Math.max(offset.y, 0.35) + 0.4;
    offset.normalize().multiplyScalar(6 + 16 * f);
    this._launch(offset.x, offset.y);
    return this.damage(maxDamage * f, 'blast');
  }

  // ------------------------------------------------------------------ Update

  update(dt, terrain) {
    if (!this.alive) {
      // Ertrunken: langsam absinken
      if (this.cause === 'drown' && this._sink < 3) {
        this._sink += dt;
        this.pos.y -= dt * 1.2;
      }
      return;
    }

    if (this.rope) this._updateRope(dt, terrain);
    else if (this.onGround) this._updateGround(dt, terrain);
    else this._updateAir(dt, terrain);

    // Ertrinken: im Wasser oder außerhalb der Karte
    if (this.pos.y < terrain.waterLevel - 0.3) this._die('drown');

    // 0 Lebenspunkte: nach kurzer Pause (und erst am Boden) explodiert der Wurm
    if (this.alive && this.hp <= 0 && this.onGround) {
      this._dyingTimer += dt;
      if (this._dyingTimer > 0.9) this._die('hp');
    }
    this._sampleSlope(terrain);
  }

  _sampleSlope(terrain) {
    const x = this.pos.x;
    this.slope = (terrain.heightAt(x + 0.4, 0) - terrain.heightAt(x - 0.4, 0)) / 0.8;
  }

  _updateGround(dt, terrain) {
    const T = terrain;
    const x = this.pos.x;
    const ground = T.heightAt(x, 0);

    // Boden unter dem Wurm weggesprengt -> fällt
    if (ground < this.pos.y - 0.05) {
      this._launch(0, 0);
      this._updateAir(dt, terrain);
      return;
    }
    this.pos.y = ground;

    // Zu steil zum Stehen: rutscht bergab
    const slope = (T.heightAt(x + 0.25, 0) - T.heightAt(x - 0.25, 0)) / 0.5;
    if (Math.abs(slope) > WORM.maxStand) {
      const nx = x - Math.sign(slope) * WORM.slideSpeed * dt;
      this.pos.x = nx;
      this.pos.y = T.heightAt(nx, 0);
      return;
    }

    if (this.moveDir === 0 || this.hp <= 0) return;
    this.facing = this.moveDir;
    const dx = this.moveDir * WORM.walkSpeed * dt;
    const nx = x + dx;
    const ny = T.heightAt(nx, 0);
    const rise = ny - this.pos.y;

    if (rise > WORM.maxClimb * Math.abs(dx) + 0.01) return; // Wand: blockiert

    if (rise < -(WORM.maxClimb * Math.abs(dx) + 0.08)) {
      // Kante: der Wurm läuft über den Rand und fällt
      this.pos.x = nx;
      this._launch(this.moveDir * WORM.walkSpeed * 0.7, 0);
      return;
    }
    this.pos.x = nx;
    this.pos.y = ny;
  }

  _updateAir(dt, terrain) {
    const T = terrain;
    const steps = Math.max(1, Math.ceil(dt / PHYSICS.substep));
    const h = dt / steps;
    for (let n = 0; n < steps; n++) {
      this.vel.y -= WORM.gravity * h;
      let nx = this.pos.x + this.vel.x * h;
      const ny = this.pos.y + this.vel.y * h;
      let gNext = T.heightAt(nx, 0);

      if (ny < gNext) {
        // Wand oder Landung? Liegt die Oberfläche vorne deutlich höher als hier, ist es eine Wand.
        const gHere = T.heightAt(this.pos.x, 0);
        if (gNext - Math.max(this.pos.y, gHere) > WORM.stepUp && Math.abs(this.vel.x) > 0.01) {
          this.vel.x *= -0.25; // abprallen
          nx = this.pos.x;
          gNext = gHere;
        }
        if (ny <= gNext) {
          this.pos.set(nx, gNext, 0);
          this._land();
          return;
        }
      }
      this.pos.x = nx;
      this.pos.y = ny;
      this.peakY = Math.max(this.peakY, ny);
      if (this.pos.y < T.waterLevel - 0.3) return;
    }
  }

  /**
   * Pendel am Seil (in kleinen Teilschritten, wie die übrige Physik).
   * Siehe rope.js für die Idee dahinter.
   */
  _updateRope(dt, terrain) {
    const T = terrain;
    const rope = this.rope;
    if (!rope) return this._updateAir(dt, terrain);
    // Anker weggesprengt? Dann reißt das Seil.
    if (rope.anchor.y > T.heightAt(rope.anchor.x, rope.anchor.z) + 0.3) {
      this.releaseRope();
      return this._updateAir(dt, terrain);
    }
    const steps = Math.max(1, Math.ceil(dt / PHYSICS.substep));
    const h = dt / steps;
    const p = this.ropePoint;
    const d = new THREE.Vector3();
    for (let n = 0; n < steps; n++) {
      // Seil ein- oder ausfahren
      rope.length = Math.min(ROPE.maxLength, Math.max(ROPE.minLength, rope.length + this.reelDir * ROPE.reelSpeed * h));
      // 1. Kräfte: Schwerkraft, Schwung, leichte Dämpfung
      this.vel.y -= WORM.gravity * h;
      this.vel.x += this.moveDir * ROPE.swingAccel * h;
      this.vel.multiplyScalar(1 - ROPE.damping * h);
      // 2. Bewegen
      const nx = p.x + this.vel.x * h;
      let ny = p.y + this.vel.y * h;
      // 3. Zwangsbedingung: nicht weiter weg als die Seillänge
      d.set(nx - rope.anchor.x, ny - rope.anchor.y, 0);
      const len = d.length();
      let px = nx;
      if (len > rope.length) {
        d.multiplyScalar(1 / len);
        px = rope.anchor.x + d.x * rope.length;
        ny = rope.anchor.y + d.y * rope.length;
        const vr = this.vel.x * d.x + this.vel.y * d.y; // Anteil vom Anker weg
        if (vr > 0) {
          this.vel.x -= d.x * vr;
          this.vel.y -= d.y * vr;
        }
      }
      // Gelände: an Wänden stoppen, auf dem Boden nicht einsinken
      let ground = T.heightAt(px, 0) + ROPE.offset;
      if (ground - Math.max(p.y, T.heightAt(p.x, 0) + ROPE.offset) > WORM.stepUp) {
        px = p.x; // Wand: seitlich blockiert
        this.vel.x = 0;
        ground = T.heightAt(px, 0) + ROPE.offset;
      }
      if (ny < ground) {
        ny = ground;
        if (this.vel.y < 0) this.vel.y = 0;
      }
      p.set(px, ny, 0);
    }
    this.pos.set(p.x, p.y - ROPE.offset, 0);
    if (Math.abs(this.vel.x) > 0.5) this.facing = Math.sign(this.vel.x);
  }

  _launch(vx, vy) {
    if (this.rope) this.rope = null; // Explosion oder Sprung: Seil ab
    this.onGround = false;
    this.vel.set(vx, vy, 0);
    this.peakY = this.pos.y;
    this.events.push({ type: 'airborne' });
  }

  _land() {
    this.onGround = true;
    this.vel.set(0, 0, 0);
    const drop = this.peakY - this.pos.y;
    this.events.push({ type: 'land', drop });
    if (drop > WORM.safeFall) this.damage((drop - WORM.safeFall) * WORM.fallDamagePerUnit, 'fall');
    this.peakY = this.pos.y;
  }

  _die(cause) {
    this.alive = false;
    this.cause = cause;
    this.hp = 0;
    this.onGround = true;
    this.vel.set(0, 0, 0);
    this.events.push({ type: 'death', cause });
  }
}

/**
 * Startplätze für die Würmer: auf trockenem, nicht zu steilem Gelände,
 * mit Mindestabstand, Teams abwechselnd von links nach rechts.
 * @returns {number[]} x-Positionen
 */
export function findSpawnPoints(terrain, count, rand, { minGap = 10, range = 58 } = {}) {
  const ok = (x) => {
    const h = terrain.heightAt(x, 0);
    const slope = Math.abs(terrain.heightAt(x + 0.5, 0) - terrain.heightAt(x - 0.5, 0));
    return h > terrain.waterLevel + 1.2 && slope < 0.8;
  };
  for (let gap = minGap; gap >= 3; gap -= 1) {
    const xs = [];
    for (let attempt = 0; attempt < 400 && xs.length < count; attempt++) {
      const x = (rand() * 2 - 1) * range;
      if (ok(x) && xs.every((o) => Math.abs(o - x) >= gap)) xs.push(x);
    }
    if (xs.length === count) return xs.sort((a, b) => a - b);
  }
  // Notfall: gleichmäßig verteilen
  return Array.from({ length: count }, (_, i) => -range + (2 * range * (i + 0.5)) / count);
}
