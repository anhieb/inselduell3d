import * as THREE from 'three';
import { PHYSICS } from './physics.js';

// ---------------------------------------------------------------------------
// Grabsteine: entstehen, wenn ein Wurm mit 0 Lebenspunkten explodiert.
// Sie fallen mit, wenn das Gelände unter ihnen weggesprengt wird.
// ---------------------------------------------------------------------------

export class Graves {
  constructor(scene) {
    this.scene = scene;
    this.list = [];
    // Geometrien und Stein-Material werden von allen Grabsteinen geteilt (spart Speicher)
    this._stone = new THREE.MeshStandardMaterial({ color: 0x8c8c90, roughness: 0.9 });
    this._slabGeo = new THREE.BoxGeometry(0.7, 0.9, 0.25);
    // Halbzylinder als runder Abschluss: Bogen theta in [pi/2, 3pi/2], nach dem Kippen zeigt er nach oben
    this._topGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.25, 16, 1, false, Math.PI / 2, Math.PI);
    this._bandGeo = new THREE.BoxGeometry(0.72, 0.1, 0.27);
  }

  add(pos, color) {
    const g = new THREE.Group();
    const slab = new THREE.Mesh(this._slabGeo, this._stone);
    slab.position.y = 0.45;
    const top = new THREE.Mesh(this._topGeo, this._stone);
    top.rotation.x = Math.PI / 2;
    top.position.y = 0.9;
    const band = new THREE.Mesh(this._bandGeo, new THREE.MeshStandardMaterial({ color }));
    band.position.y = 0.3;
    for (const m of [slab, top, band]) m.castShadow = true;
    g.add(slab, top, band);
    g.position.copy(pos);
    this.scene.add(g);
    this.list.push({ mesh: g, band, vy: 0 });
  }

  update(dt, terrain) {
    for (const g of this.list) {
      const ground = terrain.heightAt(g.mesh.position.x, 0);
      if (g.mesh.position.y > ground + 0.01) {
        g.vy -= PHYSICS.gravity * dt;
        g.mesh.position.y = Math.max(ground, g.mesh.position.y + g.vy * dt);
      } else {
        g.mesh.position.y = ground;
        g.vy = 0;
      }
    }
  }

  /** Alle Grabsteine entfernen. Das eigene Material der Teamfarbe wird freigegeben. */
  clear() {
    for (const g of this.list) {
      this.scene.remove(g.mesh);
      g.band.material.dispose();
    }
    this.list = [];
  }
}
