import * as THREE from 'three';
import { disposeTree } from './dispose.js';

// ---------------------------------------------------------------------------
// Teleporter: Zielpunkt wählen (wie beim Luftschlag), der Wurm verschwindet und taucht dort auf.
//
// Hat dieselbe Schnittstelle wie ein Geschoss (update/mesh/dispose). So passt er ohne Sonderfall
// in Launcher, Kamera und Rundenablauf. Ein Ziel im Wasser ist nicht erlaubt (canTarget).
// Danach beginnt wie nach einem Schuss die Rückzugszeit.
// ---------------------------------------------------------------------------

export const TELEPORT = {
  jumpAt: 0.35, // Sekunden bis zum Ortswechsel
  duration: 0.8, // danach ist die "Waffe" fertig
  minLand: 0.5, // Ziel muss so hoch über dem Wasser liegen
};

/**
 * Darf an diese Stelle teleportiert werden? Nur auf Land.
 * @param {number} x
 * @param {import('./terrain.js').Terrain} terrain
 */
export function canTeleportTo(x, terrain) {
  return terrain.inBounds(x, 0) && terrain.heightAt(x, 0) > terrain.waterLevel + TELEPORT.minLand;
}

export class Teleport {
  /**
   * @param {number} targetX
   * @param {import('./terrain.js').Terrain} terrain
   */
  constructor(targetX, terrain) {
    this.target = new THREE.Vector3(targetX, terrain.heightAt(targetX, 0), 0);
    this.pos = this.target.clone();
    this.age = 0;
    this.moved = false;
    /** @type {import('./worm.js').Worm | null} wird vom Launcher gesetzt */
    this.owner = null;
    this.mesh = new THREE.Group();
    this.focus = new THREE.Object3D(); // Kamera schaut auf das Ziel
    this.focus.position.copy(this.target);
    this._ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.9, 0.08, 8, 32),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 1.6, 2.4), transparent: true }), // hell: Bloom
    );
    this._ring.rotation.x = Math.PI / 2;
    this._ring.position.copy(this.target);
    this.mesh.add(this.focus, this._ring);
  }

  /**
   * @param {number} dt
   * @param {import('./terrain.js').Terrain} terrain
   * @returns {null | {type: 'teleport', point: THREE.Vector3}}
   */
  update(dt, terrain) {
    this.age += dt;
    if (!this.moved && this.age >= TELEPORT.jumpAt) {
      this.moved = true;
      this.owner?.teleport(this.target.x, terrain);
    }
    // Ring wächst nach oben und verblasst
    const t = Math.min(1, this.age / TELEPORT.duration);
    this._ring.position.y = this.target.y + t * 2;
    this._ring.scale.setScalar(0.6 + t * 0.8);
    this._ring.material.opacity = 1 - t;
    return this.age >= TELEPORT.duration ? { type: 'teleport', point: this.target.clone() } : null;
  }

  dispose() {
    disposeTree(this.mesh);
  }
}
