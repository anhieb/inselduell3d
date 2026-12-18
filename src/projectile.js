import { trim } from './gear.js';
import * as THREE from 'three';
import { disposeTree } from './dispose.js';
import { PHYSICS } from './physics.js';

const UP = new THREE.Vector3(0, 1, 0);

/**
 * Ballistisches Projektil (Bazooka-Rakete) mit eigener Physik:
 *   v += (Wind, -g, 0) * dt ;  p += v * dt
 * Die Integration läuft in kleinen Teilschritten (1/120 s), damit schnelle
 * Geschosse nicht durch das Gelände "tunneln".
 */
export class Projectile {
  constructor(pos, vel) {
    this.pos = pos.clone();
    this.vel = vel.clone();
    this.age = 0;
    this.mesh = this._createMesh();
    this._syncMesh();
  }

  _createMesh() {
    const group = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.8, 12),
      new THREE.MeshStandardMaterial({ color: 0x6b7a4b, roughness: 0.6, metalness: 0.2 }),
    );
    const nose = new THREE.Mesh(
      new THREE.ConeGeometry(0.14, 0.34, 12),
      new THREE.MeshStandardMaterial({ color: 0xb03a2e, roughness: 0.5 }),
    );
    nose.position.y = 0.57;
    const flame = new THREE.Mesh(
      new THREE.SphereGeometry(0.13, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffa030 }),
    );
    flame.position.y = -0.45;
    flame.scale.set(1, 1.8, 1);
    body.castShadow = true;
    nose.castShadow = true;
    group.add(body, nose, flame, trim('rocket'));
    return group;
  }

  _syncMesh() {
    this.mesh.position.copy(this.pos);
    const dir = this.vel.clone();
    if (dir.lengthSq() > 1e-8) this.mesh.quaternion.setFromUnitVectors(UP, dir.normalize());
  }

  /**
   * @param {number} dt        Zeit seit dem letzten Frame (s)
   * @param {import('./terrain.js').Terrain} terrain
   * @param {number} wind      horizontale Beschleunigung durch Wind (Einheiten/s^2)
   * @param {number} gravity
   * @param {((pos: THREE.Vector3, age: number) => any) | null} [hitTest] optional: Treffer auf Würmer prüfen
   * @returns {null | {type: string, point: THREE.Vector3, target?: any}}  null = fliegt noch; type: 'terrain'|'water'|'out'|'worm'
   */
  update(dt, terrain, wind = 0, gravity = PHYSICS.gravity, hitTest = null) {
    const result = advance(this, dt, terrain, wind, gravity, hitTest);
    if (!result) this._syncMesh();
    return result;
  }

  dispose() {
    disposeTree(this.mesh);
  }
}

/**
 * Ein Zeitschritt der Ballistik (gemeinsam für das echte Geschoss und die KI-Simulation,
 * damit beide garantiert gleich rechnen). Verändert state.pos, state.vel, state.age.
 * @param {{pos: THREE.Vector3, vel: THREE.Vector3, age: number}} state
 * @param {number} dt
 * @param {import('./terrain.js').Terrain} terrain
 * @param {number} [wind]
 * @param {number} [gravity]
 * @param {((pos: THREE.Vector3, age: number) => any) | null} [hitTest]
 * @param {((state: any, h: number) => boolean) | null} [steer] optional: Lenkung (zielsuchende Rakete).
 *   Gibt sie true zurück, hat sie die Geschwindigkeit selbst geändert; Wind und Schwerkraft entfallen dann.
 */
export function advance(state, dt, terrain, wind = 0, gravity = PHYSICS.gravity, hitTest = null, steer = null) {
  const steps = Math.max(1, Math.ceil(dt / PHYSICS.substep - 1e-9));
  const h = dt / steps;
  for (let n = 0; n < steps; n++) {
    if (!steer || !steer(state, h)) {
      state.vel.x += wind * h;
      state.vel.y -= gravity * h;
    }
    state.pos.addScaledVector(state.vel, h);
    state.age += h;

    const target = hitTest && hitTest(state.pos, state.age);
    if (target) return { type: 'worm', point: state.pos.clone(), target };

    const ground = terrain.heightAt(state.pos.x, state.pos.z);
    const surface = Math.max(ground, terrain.waterLevel);
    if (state.pos.y <= surface) {
      const type = ground > terrain.waterLevel ? 'terrain' : 'water';
      // Einschlagspunkt direkt auf die Oberfläche legen
      return { type, point: new THREE.Vector3(state.pos.x, surface, state.pos.z) };
    }
    if (Math.abs(state.pos.x) > terrain.width / 2 + 40 || state.age > 25) {
      return { type: 'out', point: state.pos.clone() };
    }
  }
  return null;
}

/**
 * Kompletten Flug vorausberechnen, ohne 3D-Objekt (für die KI).
 * Gleiche Teilschritte (1/120 s) wie im Spiel bei 60 FPS.
 * @param {THREE.Vector3} pos
 * @param {THREE.Vector3} vel
 * @param {import('./terrain.js').Terrain} terrain
 * @param {number} [wind]
 * @param {number} [gravity]
 * @param {((pos: THREE.Vector3, age: number) => any) | null} [hitTest]
 * @param {number} [maxTime]
 */
export function simulateShot(pos, vel, terrain, wind = 0, gravity = PHYSICS.gravity, hitTest = null, maxTime = 10) {
  const state = { pos: pos.clone(), vel: vel.clone(), age: 0 };
  for (;;) {
    const result = advance(state, 1 / 30, terrain, wind, gravity, hitTest);
    if (result) return result;
    if (state.age > maxTime) return { type: 'out', point: state.pos.clone() };
  }
}
