import * as THREE from 'three';
import { disposeTree } from './dispose.js';
import { PHYSICS } from './physics.js';

// ---------------------------------------------------------------------------
// Granate: prallt vom Gelände ab und explodiert nach Ablauf des Zünders.
//
// Abprallen: Die Geschwindigkeit wird an der Gelände-Normale gespiegelt.
//   v_n = (v . n) n          Anteil senkrecht zur Oberfläche
//   v_t = v - v_n            Anteil entlang der Oberfläche
//   v'  = v_t * Reibung - v_n * Elastizität
// Die Normale kommt aus dem Heightfield (Steigung dh/dx auf der Spiellinie z = 0).
// Wind wirkt auf Granaten nicht (wie im Original).
// ---------------------------------------------------------------------------

export const GRENADE = {
  fuse: 3, // Sekunden bis zur Explosion
  restitution: 0.45, // Elastizität beim Aufprall (0 = bleibt liegen, 1 = voll elastisch)
  friction: 0.82, // Anteil der Tangentialgeschwindigkeit, der erhalten bleibt
  restSpeed: 1.2, // darunter bleibt die Granate liegen
  radius: 0.22,
};

/**
 * Ein Zeitschritt der Granatenphysik (gemeinsam für Spiel und KI-Simulation).
 * @param {{pos: THREE.Vector3, vel: THREE.Vector3, age: number, resting?: boolean, bounces?: number}} s
 * @returns {null | {type: 'explode'|'water'|'out', point: THREE.Vector3, bounced?: number} | {type: 'bounce', strength: number}}
 *   null = fliegt noch; 'bounce' = ist abgeprallt (für den Sound), fliegt aber weiter
 */
export function advanceGrenade(s, dt, terrain, gravity = PHYSICS.gravity, fuse = GRENADE.fuse) {
  const steps = Math.max(1, Math.ceil(dt / PHYSICS.substep - 1e-9));
  const h = dt / steps;
  let bounced = 0;
  for (let n = 0; n < steps; n++) {
    s.age += h;
    const ground = terrain.heightAt(s.pos.x, 0);

    if (s.resting) {
      // liegt still - fällt aber, wenn der Boden darunter weggesprengt wird
      if (ground < s.pos.y - 0.05) s.resting = false;
      else s.pos.y = ground;
    }
    if (!s.resting) {
      s.vel.y -= gravity * h;
      s.pos.addScaledVector(s.vel, h);
      const g = terrain.heightAt(s.pos.x, 0);
      if (s.pos.y <= g) {
        // Normale der Oberfläche an dieser Stelle (in der Spielebene)
        const e = 0.25;
        const slope = (terrain.heightAt(s.pos.x + e, 0) - terrain.heightAt(s.pos.x - e, 0)) / (2 * e);
        const nrm = new THREE.Vector3(-slope, 1, 0).normalize();
        const vn = s.vel.dot(nrm);
        if (vn < 0) {
          const normal = nrm.clone().multiplyScalar(vn);
          const tangent = s.vel.clone().sub(normal);
          if (-vn > 2) {
            // echter Aufprall: abprallen, Reibung bremst die Bewegung entlang der Oberfläche
            s.vel.copy(tangent.multiplyScalar(GRENADE.friction)).addScaledVector(normal, -GRENADE.restitution);
            bounced = Math.max(bounced, -vn);
            s.bounces = (s.bounces ?? 0) + 1;
          } else {
            // Rollen/Rutschen: nur der Anteil in den Boden hinein fällt weg, leichte Rollreibung
            s.vel.copy(tangent.multiplyScalar(1 - 0.6 * h));
          }
        }
        s.pos.y = g;
        // Langsam auf flachem Boden -> liegen bleiben (auf steilem Hang rollt sie weiter)
        if (s.vel.length() < GRENADE.restSpeed && Math.abs(slope) < 0.6) {
          s.vel.set(0, 0, 0);
          s.resting = true;
        }
      }
    }

    if (s.pos.y < terrain.waterLevel - 0.2)
      return { type: 'water', point: new THREE.Vector3(s.pos.x, terrain.waterLevel, s.pos.z) };
    if (Math.abs(s.pos.x) > terrain.width / 2 + 40) return { type: 'out', point: s.pos.clone() };
    if (s.age >= fuse) return { type: 'explode', point: s.pos.clone(), bounced };
  }
  return bounced ? { type: 'bounce', strength: bounced } : null;
}

/** Kompletten Wurf vorausberechnen (für die KI). */
export function simulateGrenade(pos, vel, terrain, gravity = PHYSICS.gravity, fuse = GRENADE.fuse) {
  const s = { pos: pos.clone(), vel: vel.clone(), age: 0, resting: false };
  for (;;) {
    const r = advanceGrenade(s, 1 / 30, terrain, gravity, fuse);
    if (r && r.type !== 'bounce') return r;
  }
}

export class Grenade {
  /**
   * @param {THREE.Vector3} pos
   * @param {THREE.Vector3} vel
   * @param {number} [fuse] Zünder in Sekunden
   * @param {'grenade'|'dynamite'} [look] Aussehen. Dynamit nutzt dieselbe Physik, nur ein anderes Modell.
   */
  constructor(pos, vel, fuse = GRENADE.fuse, look = 'grenade') {
    this.look = look;
    /** @type {THREE.Mesh | null} blinkendes Licht, angelegt in _createMesh() */
    this._blink = null;
    this.pos = pos.clone();
    this.vel = vel.clone();
    this.age = 0;
    this.fuse = fuse;
    this.resting = false;
    this.mesh = this._createMesh();
    this._spin = 0;
    this.mesh.position.copy(this.pos);
  }

  get timeLeft() {
    return Math.max(0, this.fuse - this.age);
  }

  _createMesh() {
    if (this.look === 'dynamite') return this._createDynamite();
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(GRENADE.radius, 16, 12),
      new THREE.MeshStandardMaterial({ color: 0x3f5a2a, roughness: 0.55, metalness: 0.2 }),
    );
    body.scale.set(1, 1.15, 1);
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.1, 0.12, 10),
      new THREE.MeshStandardMaterial({ color: 0x9a9a9a, metalness: 0.7, roughness: 0.35 }),
    );
    cap.position.y = GRENADE.radius * 1.15;
    // kleines rotes Licht, blinkt schneller, je näher die Explosion
    this._blink = new THREE.Mesh(
      new THREE.SphereGeometry(0.05, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xff2020 }),
    );
    this._blink.position.y = GRENADE.radius * 1.15 + 0.08;
    for (const m of [body, cap]) m.castShadow = true;
    g.add(body, cap, this._blink);
    return g;
  }

  /** Drei rote Stangen mit Zündschnur; der Funke an der Schnur blinkt wie das Licht der Granate. */
  _createDynamite() {
    const g = new THREE.Group();
    const red = new THREE.MeshStandardMaterial({ color: 0xc0392b, roughness: 0.6 });
    for (const x of [-0.11, 0, 0.11]) {
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.42, 10), red);
      stick.position.set(x, 0.0, 0);
      stick.castShadow = true;
      g.add(stick);
    }
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.06, 0.13),
      new THREE.MeshStandardMaterial({ color: 0x2a2a2a }),
    );
    // Funke: Farbe über 1, damit er mit Bloom leuchtet
    this._blink = new THREE.Mesh(
      new THREE.SphereGeometry(0.05, 8, 6),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2, 0.6) }),
    );
    this._blink.position.set(0.05, 0.3, 0);
    g.add(band, this._blink);
    g.rotation.z = Math.PI / 2; // liegt auf dem Boden
    const outer = new THREE.Group(); // update() dreht die äußere Gruppe beim Rollen
    outer.add(g);
    return outer;
  }

  /** Gleiche Schnittstelle wie Projectile.update (wind/hitTest werden ignoriert). */
  update(dt, terrain, _wind = 0, gravity = PHYSICS.gravity) {
    const r = advanceGrenade(this, dt, terrain, gravity, this.fuse);
    // Darstellung: Rollen/Drehen in Flugrichtung, Blinklicht
    this._spin -= this.vel.x * dt * 3;
    this.mesh.position.set(this.pos.x, this.pos.y + GRENADE.radius, this.pos.z);
    this.mesh.rotation.z = this._spin;
    const rate = 2 + (1 - this.timeLeft / this.fuse) * 10;
    if (this._blink) this._blink.visible = Math.sin(this.age * rate * Math.PI * 2) > 0;
    return r;
  }

  dispose() {
    disposeTree(this.mesh);
  }
}
