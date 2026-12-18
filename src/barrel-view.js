import { trim } from './gear.js';
import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Darstellung der Fässer (liest nur den Zustand aus barrels.js): rotes Ölfass mit gelbem
// Warnstreifen. Ausgelöst wackelt es kurz, bevor es explodiert.
// ---------------------------------------------------------------------------

export class BarrelViews {
  constructor(scene) {
    this.scene = scene;
    this._trim = trim('barrel');
    this.views = new Map();
    this.time = 0;
    this._bodyGeo = new THREE.CylinderGeometry(0.45, 0.45, 1.0, 16);
    this._bodyMat = new THREE.MeshStandardMaterial({ color: 0xb8322a, roughness: 0.45, metalness: 0.4 });
    this._bandGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.16, 16);
    this._bandMat = new THREE.MeshStandardMaterial({ color: 0xf2c230, roughness: 0.5 });
  }

  /**
   * @param {number} dt
   * @param {import('./barrels.js').Barrel[]} barrels
   */
  sync(dt, barrels) {
    this.time += dt;
    const alive = new Set(barrels);
    for (const [b, group] of this.views) {
      if (!alive.has(b)) {
        this.scene.remove(group);
        this.views.delete(b);
      }
    }
    for (const b of barrels) {
      let group = this.views.get(b);
      if (!group) {
        group = new THREE.Group();
        const body = new THREE.Mesh(this._bodyGeo, this._bodyMat);
        body.position.y = 0.5;
        body.castShadow = true;
        const band = new THREE.Mesh(this._bandGeo, this._bandMat);
        band.position.y = 0.62;
        group.add(body, band);
        group.add(this._trim.clone());
        this.scene.add(group);
        this.views.set(b, group);
      }
      group.position.copy(b.pos);
      group.rotation.z = b.triggered ? Math.sin(this.time * 60) * 0.08 : 0; // zittern kurz vor dem Knall
    }
  }

  clear() {
    for (const group of this.views.values()) this.scene.remove(group);
    this.views.clear();
  }
}
