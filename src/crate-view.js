import { trim } from './gear.js';
import * as THREE from 'three';
import { CRATES } from './crates.js';

// ---------------------------------------------------------------------------
// Darstellung der Kisten (liest nur den Zustand aus crates.js, wie WormView beim Wurm).
//   Lebenspunkte: helle Kiste mit rotem Kreuz
//   Munition:     olivgrüne Kiste mit gelben Streifen
// Solange eine Kiste am Fallschirm hängt, pendelt sie leicht.
// ---------------------------------------------------------------------------

/** Kleine Textur für eine Kistenseite (nur im Browser, in Tests gibt es kein document). */
function faceTexture(type) {
  if (typeof document === 'undefined') return null;
  const s = 64;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  if (!g) return null; // ohne Canvas 2D: Kiste ohne Bild
  if (type === 'health') {
    g.fillStyle = '#efe9dc';
    g.fillRect(0, 0, s, s);
    g.fillStyle = '#d23a2f';
    g.fillRect(24, 10, 16, 44);
    g.fillRect(10, 24, 44, 16);
  } else {
    g.fillStyle = '#5d6b3a';
    g.fillRect(0, 0, s, s);
    g.fillStyle = '#ffc94a';
    for (let i = -s; i < s * 2; i += 16) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i + 8, 0);
      g.lineTo(i + 8 - s, s);
      g.lineTo(i - s, s);
      g.fill();
    }
    g.fillStyle = '#3d4626';
    g.fillRect(12, 22, 40, 20);
  }
  g.strokeStyle = 'rgba(0,0,0,0.35)';
  g.lineWidth = 4;
  g.strokeRect(2, 2, s - 4, s - 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class CrateViews {
  constructor(scene) {
    this.scene = scene;
    this._trim = trim('crate', CRATES.size);
    this.views = new Map(); // Crate -> { group, box, chute }
    this.time = 0;
    const box = new THREE.BoxGeometry(CRATES.size, CRATES.size, CRATES.size);
    box.translate(0, CRATES.size / 2, 0);
    this._boxGeo = box;
    this._mats = {
      health: new THREE.MeshStandardMaterial({ map: faceTexture('health'), color: 0xffffff, roughness: 0.8 }),
      ammo: new THREE.MeshStandardMaterial({ map: faceTexture('ammo'), color: 0xffffff, roughness: 0.8 }),
    };
    // Fallschirm: halbe Kugel, dazu vier Leinen
    this._chuteGeo = new THREE.SphereGeometry(1.3, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    this._chuteMat = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.9, side: THREE.DoubleSide });
    const pts = [];
    for (const [x, z] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      pts.push(new THREE.Vector3(x * 0.4, CRATES.size, z * 0.4), new THREE.Vector3(x * 0.95, 2.4, z * 0.95));
    }
    this._linesGeo = new THREE.BufferGeometry().setFromPoints(pts);
    this._linesMat = new THREE.LineBasicMaterial({ color: 0x6b6355 });
  }

  _create(crate) {
    const group = new THREE.Group();
    const box = new THREE.Mesh(this._boxGeo, this._mats[crate.type]);
    box.castShadow = true;
    const chute = new THREE.Group();
    const canopy = new THREE.Mesh(this._chuteGeo, this._chuteMat);
    canopy.position.y = 2.3;
    canopy.scale.y = 0.55;
    canopy.castShadow = true;
    chute.add(canopy, new THREE.LineSegments(this._linesGeo, this._linesMat));
    group.add(box, chute);
    group.add(this._trim.clone());
    this.scene.add(group);
    const v = { group, box, chute, phase: Math.random() * 6 };
    this.views.set(crate, v);
    return v;
  }

  /** Darstellung an die Logik anpassen: neue Kisten anlegen, verschwundene entfernen. */
  sync(dt, crates) {
    this.time += dt;
    const alive = new Set(crates);
    for (const [crate, v] of this.views) {
      if (!alive.has(crate)) {
        this.scene.remove(v.group);
        this.views.delete(crate);
      }
    }
    for (const crate of crates) {
      const v = this.views.get(crate) ?? this._create(crate);
      v.group.position.copy(crate.pos);
      v.chute.visible = crate.parachute;
      // Pendeln am Fallschirm, am Boden gerade
      v.group.rotation.z = crate.parachute ? Math.sin(this.time * 1.6 + v.phase) * 0.12 : 0;
    }
  }

  clear() {
    for (const v of this.views.values()) this.scene.remove(v.group);
    this.views.clear();
  }
}
