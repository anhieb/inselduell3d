import * as THREE from 'three';
import { disposeTree } from './dispose.js';

// ---------------------------------------------------------------------------
// Schrotflinte: kein fliegendes Geschoss, sondern ein Strahl ("Hitscan").
//
// Vom Lauf aus wird in kleinen Schritten entlang der Zielrichtung geprüft, ob ein Wurm,
// das Gelände oder das Wasser getroffen wird. Schwerkraft und Wind spielen keine Rolle.
// Zwei Schüsse pro Runde (siehe weapons.js: shots: 2).
//
// traceRay() ist die gemeinsame Funktion für das Spiel UND die KI-Vorausberechnung,
// wie advance() bei der Rakete.
// ---------------------------------------------------------------------------

const STEP = 0.1; // Schrittweite beim Abtasten (kleiner als der Trefferradius eines Wurms)
const TRACER_TIME = 0.18; // so lange ist die Leuchtspur zu sehen

/**
 * Strahl verfolgen bis zum ersten Treffer.
 * @param {THREE.Vector3} start
 * @param {THREE.Vector3} dir Richtung (wird normiert)
 * @param {import('./terrain.js').Terrain} terrain
 * @param {((pos: THREE.Vector3, age: number) => any) | null} hitTest
 * @param {number} range maximale Reichweite
 * @returns {{type: string, point: THREE.Vector3, target?: any}}
 */
export function traceRay(start, dir, terrain, hitTest, range) {
  const d = dir.clone().normalize();
  const p = start.clone();
  for (let s = 0; s <= range; s += STEP) {
    p.copy(start).addScaledVector(d, s);
    // "age" 1: der Schütze ist nicht mehr immun, aber der Strahl beginnt ohnehin vor ihm
    const target = hitTest && hitTest(p, 1);
    if (target) return { type: 'worm', point: p.clone(), target };
    const ground = terrain.heightAt(p.x, p.z);
    if (p.y <= ground) return { type: ground > terrain.waterLevel ? 'terrain' : 'water', point: p.clone() };
    if (p.y <= terrain.waterLevel) return { type: 'water', point: new THREE.Vector3(p.x, terrain.waterLevel, p.z) };
  }
  return { type: 'out', point: p.clone() };
}

/** Ein Schuss im Spiel: Ergebnis sofort berechnet, Leuchtspur kurz sichtbar. Schnittstelle wie Projectile. */
export class ShotgunBlast {
  /**
   * @param {THREE.Vector3} start Mündung
   * @param {THREE.Vector3} vel nur die Richtung zählt
   * @param {number} range
   */
  constructor(start, vel, range) {
    this.start = start.clone();
    this.dir = vel.clone().normalize();
    this.range = range;
    this.pos = this.start.clone();
    this.age = 0;
    this.result = null;
    this.mesh = new THREE.Group();
    /** @type {THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial> | null} */
    this._tracer = null;
    this.focus = new THREE.Object3D(); // Blickpunkt der Kamera: der Einschlag
    this.mesh.add(this.focus);
  }

  update(dt, terrain, _wind = 0, _gravity = 0, hitTest = null) {
    if (!this.result) {
      this.result = traceRay(this.start, this.dir, terrain, hitTest, this.range);
      this.pos.copy(this.result.point);
      this.focus.position.copy(this.result.point);
      this._createTracer(this.result.point);
    }
    this.age += dt;
    const t = this.age / TRACER_TIME;
    if (this._tracer) this._tracer.material.opacity = Math.max(0, 1 - t);
    return t >= 1 ? this.result : null;
  }

  _createTracer(end) {
    const geo = new THREE.BufferGeometry().setFromPoints([this.start, end]);
    // Helligkeit über 1: der Bloom-Effekt lässt die Spur leuchten
    const mat = new THREE.LineBasicMaterial({ color: new THREE.Color(3, 2.4, 1.2), transparent: true });
    this._tracer = new THREE.Line(geo, mat);
    this.mesh.add(this._tracer);
  }

  dispose() {
    disposeTree(this.mesh);
  }
}
