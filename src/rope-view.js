import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Darstellung des Ninja-Seils: eine Linie vom Wurm zum Anker und ein kleiner Haken.
// Liest nur den Zustand des Wurms (worm.rope), wie WormView.
// ---------------------------------------------------------------------------

export class RopeView {
  constructor(scene) {
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    this.line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x3a2f24 }));
    this.line.frustumCulled = false;
    this.hook = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.16),
      new THREE.MeshStandardMaterial({ color: 0x9a9a9a, metalness: 0.7, roughness: 0.35 }),
    );
    this.line.visible = this.hook.visible = false;
    scene.add(this.line, this.hook);
  }

  /** @param {import('./worm.js').Worm | null} worm aktiver Wurm */
  update(worm) {
    const rope = worm?.alive ? worm.rope : null;
    this.line.visible = this.hook.visible = !!rope;
    if (!rope || !worm) return;
    const pos = this.line.geometry.attributes.position;
    const p = worm.ropePoint;
    pos.setXYZ(0, p.x, p.y, p.z);
    pos.setXYZ(1, rope.anchor.x, rope.anchor.y, rope.anchor.z);
    pos.needsUpdate = true;
    this.hook.position.copy(rope.anchor);
  }
}
