import * as THREE from 'three';
import { disposeTree } from './dispose.js';
import { PHYSICS } from './physics.js';
import { advance } from './projectile.js';

// ---------------------------------------------------------------------------
// Luftschlag: Ein Flugzeug überfliegt die Insel und wirft mehrere Bomben ab.
//
// Anders als Bazooka und Granate wird nicht gezielt und aufgeladen, sondern ein
// Zielpunkt gewählt (Mausklick oder Pfeiltasten). Das Flugzeug kommt von der Seite
// des Schützen. Die Bomben fliegen mit der Geschwindigkeit des Flugzeugs weiter und
// werden vom Wind abgelenkt - der Spieler muss den Wind also beim Zielen berücksichtigen.
//
// Abwurfpunkte werden so berechnet, dass die Bomben OHNE Wind genau um den Zielpunkt
// herum einschlagen. Für jede Bombe gilt dieselbe Physik wie für die Rakete (advance()).
// simulateAirStrike() rechnet alle Bomben ohne Grafik voraus - für die KI.
// ---------------------------------------------------------------------------

export const AIRSTRIKE = {
  bombs: 5,
  spacing: 1.8, // Abstand der Einschläge (ohne Wind)
  altitude: 38, // Flughöhe, deutlich über dem höchsten Berg (~21)
  planeSpeed: 24,
  approach: 70, // so weit vor dem ersten Abwurf taucht das Flugzeug auf
};

/**
 * Abwurf-Startzustände aller Bomben (Position und Geschwindigkeit beim Ausklinken).
 * @param {number} targetX Zielpunkt
 * @param {number} dir Flugrichtung (+1 nach rechts, -1 nach links)
 */
export function dropStates(targetX, dir, terrain, gravity = PHYSICS.gravity) {
  const out = [];
  const n = AIRSTRIKE.bombs;
  for (let i = 0; i < n; i++) {
    const tx = targetX + (i - (n - 1) / 2) * AIRSTRIKE.spacing * dir;
    const ground = Math.max(terrain.heightAt(tx, 0), terrain.waterLevel);
    // Fallzeit aus der Höhe (ohne Luftwiderstand): h = g/2 * t^2
    const t = Math.sqrt((2 * (AIRSTRIKE.altitude - ground)) / gravity);
    const releaseX = tx - dir * AIRSTRIKE.planeSpeed * t;
    out.push({
      pos: new THREE.Vector3(releaseX, AIRSTRIKE.altitude, 0),
      vel: new THREE.Vector3(dir * AIRSTRIKE.planeSpeed, 0, 0),
    });
  }
  return out;
}

/** Flugrichtung: vom Schützen weg auf das Ziel zu (steht er genau darunter: Blickrichtung). */
export function strikeDirection(shooter, targetX) {
  const d = Math.sign(targetX - shooter.pos.x);
  return d === 0 ? shooter.facing : d;
}

/**
 * Alle Bomben vorausberechnen (Krater früherer Bomben werden dabei nicht berücksichtigt).
 * @returns {{type: string, point: THREE.Vector3, target?: any}[]} ein Ergebnis pro Bombe
 */
export function simulateAirStrike(targetX, dir, terrain, wind = 0, hitTest = null, gravity = PHYSICS.gravity) {
  return dropStates(targetX, dir, terrain, gravity).map((s) => {
    const state = { pos: s.pos, vel: s.vel, age: 0 };
    for (;;) {
      const r = advance(state, 1 / 30, terrain, wind, gravity, hitTest);
      if (r) return r;
    }
  });
}

/**
 * Der Luftschlag im Spiel. Verhält sich nach außen wie ein Geschoss (siehe Launcher):
 *   update() liefert null, solange er läuft, am Ende {type: 'done', point}
 *   takeEvents() liefert die Einschläge einzelner Bomben ({type: 'blast'|'water', point})
 */
export class AirStrike {
  constructor(targetX, dir, terrain) {
    this.dir = dir;
    this.drops = dropStates(targetX, dir, terrain);
    this.bombs = []; // fallende Bomben {pos, vel, age, mesh}
    this.next = 0; // nächste abzuwerfende Bombe
    this.events = [];
    this.lastPoint = new THREE.Vector3(targetX, terrain.heightAt(targetX, 0), 0);
    this.age = 0;

    this.mesh = new THREE.Group();
    this.plane = createPlaneMesh();
    this.plane.position.set(this.drops[0].pos.x - dir * AIRSTRIKE.approach, AIRSTRIKE.altitude, 0);
    this.plane.rotation.y = dir > 0 ? 0 : Math.PI;
    this.mesh.add(this.plane);
    // Blickpunkt für die Kamera: erst das Flugzeug, dann die Mitte der fallenden Bomben
    this.focus = new THREE.Object3D();
    this.focus.position.copy(this.plane.position);
    this.mesh.add(this.focus);
    this._bombGeo = new THREE.CapsuleGeometry(0.16, 0.42, 4, 8);
    this._bombMat = new THREE.MeshStandardMaterial({ color: 0x2f3438, roughness: 0.5, metalness: 0.4 });
  }

  /** Positionen der fallenden Bomben (für Rauchspuren). */
  get trailPoints() {
    return this.bombs.map((b) => b.pos);
  }

  get pos() {
    return this.focus.position;
  }

  takeEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }

  update(dt, terrain, wind = 0, gravity = PHYSICS.gravity, hitTest = null) {
    this.age += dt;
    this.plane.userData.prop.rotation.x += dt * 45;
    // Flugzeug weiterfliegen lassen und beim Überfliegen des Abwurfpunkts ausklinken
    const p = this.plane.position;
    p.x += this.dir * AIRSTRIKE.planeSpeed * dt;
    while (this.next < this.drops.length && (p.x - this.drops[this.next].pos.x) * this.dir >= 0) {
      const d = this.drops[this.next++];
      // Bombe ist schon ein kleines Stück geflogen (Frame-Raster): Zeitversatz ausgleichen
      const late = ((p.x - d.pos.x) * this.dir) / AIRSTRIKE.planeSpeed;
      const bomb = {
        pos: d.pos.clone(),
        vel: d.vel.clone(),
        age: 0,
        mesh: new THREE.Mesh(this._bombGeo, this._bombMat),
      };
      bomb.mesh.castShadow = true;
      this.mesh.add(bomb.mesh);
      this.bombs.push(bomb);
      if (late > 0) this._step(bomb, late, terrain, wind, gravity, hitTest);
    }
    for (const b of [...this.bombs]) this._step(b, dt, terrain, wind, gravity, hitTest);

    // Kamera: solange noch nicht alles abgeworfen ist, dem Flugzeug folgen
    if (this.bombs.length) {
      const c = new THREE.Vector3();
      for (const b of this.bombs) c.add(b.pos);
      this.focus.position.lerp(c.divideScalar(this.bombs.length), Math.min(1, dt * 6));
    } else if (this.next < this.drops.length) {
      this.focus.position.copy(p);
    }

    const finished = this.next >= this.drops.length && this.bombs.length === 0;
    if (finished) return { type: 'done', point: this.lastPoint.clone() };
    if (this.age > 30) return { type: 'done', point: this.lastPoint.clone() }; // Sicherheitsnetz
    return null;
  }

  _step(bomb, dt, terrain, wind, gravity, hitTest) {
    if (!this.bombs.includes(bomb)) return;
    const r = advance(bomb, dt, terrain, wind, gravity, hitTest);
    if (r) {
      this.bombs.splice(this.bombs.indexOf(bomb), 1);
      this.mesh.remove(bomb.mesh);
      if (r.type === 'terrain' || r.type === 'worm') {
        this.events.push({ type: 'blast', point: r.point });
        this.lastPoint.copy(r.point);
      } else if (r.type === 'water') {
        this.events.push({ type: 'water', point: r.point });
      }
      return;
    }
    bomb.mesh.position.copy(bomb.pos);
    // Bombe zeigt in Flugrichtung
    bomb.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), bomb.vel.clone().normalize());
  }

  dispose() {
    this._bombGeo.dispose();
    this._bombMat.dispose();
    disposeTree(this.plane);
  }
}

/** Einfaches Flugzeug aus Grundkörpern (zeigt in +x). */
function createPlaneMesh() {
  const g = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color: 0x6f7f5a, roughness: 0.6, metalness: 0.2 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x3d4635, roughness: 0.7 });
  const fuselage = new THREE.Mesh(new THREE.CapsuleGeometry(0.55, 4.2, 6, 12), body);
  fuselage.rotation.z = Math.PI / 2;
  const wing = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 7.5), body);
  wing.position.x = 0.3;
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.1, 2.6), dark);
  tail.position.x = -2.3;
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.2, 0.1), dark);
  fin.position.set(-2.3, 0.6, 0);
  const prop = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.6, 0.18), dark);
  prop.position.x = 2.85;
  g.add(fuselage, wing, tail, fin, prop);
  g.traverse((o) => (o.castShadow = true));
  g.userData.prop = prop;
  return g;
}

/**
 * Zielmarkierung für den Luftschlag: Fadenkreuz auf dem Boden und gestrichelte Linie
 * in den Himmel. Rein visuell, die Position setzt main.js.
 */
export class TargetMarker {
  constructor(scene) {
    this.group = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: 0xff3b2f, transparent: true, opacity: 0.9, depthTest: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.35, 32), mat);
    ring.rotation.x = -Math.PI / 2;
    const bar1 = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.16), mat);
    bar1.rotation.x = -Math.PI / 2;
    const bar2 = bar1.clone();
    bar2.rotation.z = Math.PI / 2;
    const beamGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 30, 0)]);
    const beam = new THREE.Line(
      beamGeo,
      new THREE.LineDashedMaterial({ color: 0xff3b2f, dashSize: 0.8, gapSize: 0.6, transparent: true, opacity: 0.7 }),
    );
    beam.computeLineDistances();
    this.group.add(ring, bar1, bar2, beam);
    this.group.renderOrder = 5;
    this.group.visible = false;
    scene.add(this.group);
  }

  show(x, terrain) {
    this.group.visible = true;
    this.group.position.set(x, Math.max(terrain.heightAt(x, 0), terrain.waterLevel) + 0.08, 0);
  }

  hide() {
    this.group.visible = false;
  }
}
