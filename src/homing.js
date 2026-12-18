import * as THREE from 'three';
import { Projectile, advance } from './projectile.js';
import { PHYSICS } from './physics.js';

// ---------------------------------------------------------------------------
// Zielsuchende Rakete: startet wie die Bazooka (Schwerkraft und Wind), sucht sich nach
// kurzer Zeit den nächsten Gegner und lenkt dann auf ihn zu, solange der Treibstoff reicht.
// Danach fällt sie wieder ballistisch.
//
// Lenkung: Die Geschwindigkeit wird pro Teilschritt ein Stück in Richtung "mit Reisegeschwindigkeit
// direkt aufs Ziel" verschoben. (Erster Versuch war eine reine Beschleunigung zum Ziel hin: Dabei
// blieb die alte Geschwindigkeit erhalten, und die Rakete schoss am Ziel vorbei.) Sie läuft in advance() (projectile.js) mit: gleiche Teilschritte, gleiche Treffer-
// prüfung für Spiel und KI.
// ---------------------------------------------------------------------------

export const HOMING = {
  lockAt: 0.6, // Sekunden bis zur Zielsuche
  fuel: 3.0, // so lange wird gelenkt
  turn: 3, // wie schnell die Flugrichtung zum Ziel dreht (Anteil pro Sekunde)
  speed: 24, // Reisegeschwindigkeit beim Lenken
};

/**
 * Nächster lebender Gegner (anderes Team als der Schütze).
 * @param {THREE.Vector3} pos
 * @param {{alive: boolean, team: any, center: THREE.Vector3}[]} worms
 * @param {any} ownerTeam
 */
export function pickTarget(pos, worms, ownerTeam) {
  let best = null;
  let bestD = Infinity;
  for (const w of worms) {
    if (!w.alive || w.team === ownerTeam) continue;
    const d = w.center.distanceToSquared(pos);
    if (d < bestD) [best, bestD] = [w, d];
  }
  return best;
}

/**
 * Lenkfunktion für advance(). Merkt sich das Ziel im Zustand (state.target).
 * @param {{alive: boolean, team: any, center: THREE.Vector3}[]} worms
 * @param {any} ownerTeam
 */
export function makeSteer(worms, ownerTeam) {
  const dir = new THREE.Vector3();
  return (state, h) => {
    if (state.age < HOMING.lockAt || state.age > HOMING.lockAt + HOMING.fuel) return false;
    if (state.target === undefined) state.target = pickTarget(state.pos, worms, ownerTeam);
    if (!state.target) return false; // kein Gegner: fliegt einfach ballistisch weiter
    dir.copy(state.target.center).sub(state.pos).setLength(HOMING.speed);
    state.vel.lerp(dir, Math.min(1, HOMING.turn * h));
    return true;
  };
}

/**
 * Flug vorausberechnen (für die KI), wie simulateShot.
 * @param {THREE.Vector3} pos
 * @param {THREE.Vector3} vel
 * @param {import('./terrain.js').Terrain} terrain
 * @param {number} wind
 * @param {((pos: THREE.Vector3, age: number) => any) | null} hitTest
 * @param {{worms: any[], shooter: {team: any}}} ctx
 */
export function simulateHoming(pos, vel, terrain, wind, hitTest, ctx) {
  const state = { pos: pos.clone(), vel: vel.clone(), age: 0 };
  const steer = makeSteer(ctx.worms, ctx.shooter.team);
  for (;;) {
    const result = advance(state, 1 / 30, terrain, wind, PHYSICS.gravity, hitTest, steer);
    if (result) return result;
    if (state.age > 10) return { type: 'out', point: state.pos.clone() };
  }
}

export class HomingMissile extends Projectile {
  constructor(pos, vel) {
    super(pos, vel);
    /** @type {any} Ziel (Wurm), wird nach HOMING.lockAt gewählt */
    this.target = undefined;
    /** @type {{team: any} | null} wird vom Launcher gesetzt */
    this.owner = null;
    this._steer = null;
    // Blaue Spitze statt roter: von der Bazooka-Rakete unterscheidbar
    const nose = /** @type {THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>} */ (this.mesh.children[1]);
    nose.material.color.set(0x2f7fd0);
  }

  /**
   * @param {number} dt
   * @param {import('./terrain.js').Terrain} terrain
   * @param {number} [wind]
   * @param {number} [gravity]
   * @param {((pos: THREE.Vector3, age: number) => any) | null} [hitTest]
   * @param {any[]} [worms] alle Würmer (zur Zielsuche)
   */
  update(dt, terrain, wind = 0, gravity = PHYSICS.gravity, hitTest = null, worms = []) {
    this._steer ??= makeSteer(worms, this.owner?.team);
    const result = advance(this, dt, terrain, wind, gravity, hitTest, this._steer);
    if (!result) this._syncMesh();
    return result;
  }
}
