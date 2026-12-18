import { trim } from './gear.js';
import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Darstellung der Minen (liest nur den Zustand aus mines.js).
// ---------------------------------------------------------------------------

/** Darstellung: flache graue Scheibe mit rotem Licht, das nach dem Auslösen schnell blinkt. */
export class MineViews {
  constructor(scene) {
    this.scene = scene;
    this._trim = trim('mine');
    this.views = new Map();
    this.time = 0;
    this._bodyGeo = new THREE.CylinderGeometry(0.32, 0.38, 0.16, 16);
    this._bodyMat = new THREE.MeshStandardMaterial({ color: 0x4a4f55, roughness: 0.5, metalness: 0.5 });
    this._lightGeo = new THREE.SphereGeometry(0.07, 8, 6);
  }

  sync(dt, mines) {
    this.time += dt;
    const alive = new Set(mines);
    for (const [m, v] of this.views) {
      if (!alive.has(m)) {
        this.scene.remove(v.group);
        v.light.material.dispose();
        this.views.delete(m);
      }
    }
    for (const m of mines) {
      let v = this.views.get(m);
      if (!v) {
        const group = new THREE.Group();
        const body = new THREE.Mesh(this._bodyGeo, this._bodyMat);
        body.position.y = 0.08;
        body.castShadow = true;
        const light = new THREE.Mesh(this._lightGeo, new THREE.MeshBasicMaterial({ color: 0xff2020 }));
        light.position.y = 0.23;
        group.add(body, light);
        group.add(this._trim.clone());
        this.scene.add(group);
        v = { group, light, phase: Math.random() * 3 };
        this.views.set(m, v);
      }
      v.group.position.copy(m.pos);
      // scharf: langsames Blinken; ausgelöst: schnelles, helles Blinken (über 1 = Bloom)
      const rate = m.triggered ? 8 : 0.8;
      const on = Math.sin((this.time + v.phase) * rate * Math.PI * 2) > 0;
      v.light.visible = on;
      v.light.material.color.setScalar(1).setRGB(m.triggered ? 3 : 1, 0.12, 0.12);
    }
  }

  clear() {
    for (const v of this.views.values()) {
      this.scene.remove(v.group);
      v.light.material.dispose();
    }
    this.views.clear();
  }
}
