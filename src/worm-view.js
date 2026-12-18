import * as THREE from 'three';
import { disposeTree } from './dispose.js';

// ---------------------------------------------------------------------------
// Darstellung eines Wurms: 3D-Modell und Animation.
//
// Die View liest in update() nur den Zustand des Wurms (Position, Blickrichtung,
// Hangneigung, in der Luft?) und verändert ihn nie. Die Spielregeln stehen in
// worm.js. So kann man das Aussehen ändern, ohne die Physik anzufassen, und die
// Physik testen, ohne ein Modell zu bauen.
// ---------------------------------------------------------------------------

const SKIN = new THREE.Color('#f2a7ad');

// Wirbelsäule des Wurms im lokalen Raum (x = Blickrichtung): Schwanz liegt flach,
// Körper richtet sich S-förmig auf, oben sitzt der Kopf.
const SPINE = new THREE.CatmullRomCurve3([
  new THREE.Vector3(-0.62, 0.14, 0),
  new THREE.Vector3(-0.3, 0.16, 0),
  new THREE.Vector3(0.0, 0.24, 0),
  new THREE.Vector3(0.16, 0.55, 0),
  new THREE.Vector3(0.18, 0.95, 0),
  new THREE.Vector3(0.12, 1.3, 0),
]);
const SEGMENTS = 14;
const HEAD_Y = SPINE.getPoint(1).y + 0.18;
const WEAPON_PIVOT = new THREE.Vector3(0.22, 0.82, 0); // "Schulter": hier dreht sich die Waffe mit dem Zielwinkel

/** Bazooka: grünes Rohr mit dunklen Enden und Griff. Zeigt entlang +x. */
function makeBazooka() {
  const g = new THREE.Group();
  const green = new THREE.MeshStandardMaterial({ color: 0x55703a, roughness: 0.6, metalness: 0.2 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.5, metalness: 0.4 });
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.1, 14), green);
  tube.rotation.z = -Math.PI / 2; // Zylinder liegt entlang +x
  tube.position.x = 0.25;
  const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.12, 0.14, 14), dark);
  muzzle.rotation.z = -Math.PI / 2;
  muzzle.position.x = 0.82;
  const back = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.12, 14), dark);
  back.rotation.z = -Math.PI / 2;
  back.position.x = -0.32;
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 0.08), dark);
  grip.position.set(0.1, -0.15, 0);
  for (const m of [tube, muzzle, back, grip]) m.castShadow = true;
  g.add(tube, muzzle, back, grip);
  return g;
}

/** Granate in der "Hand": kleine grüne Kugel mit Zünderkappe, leicht vor dem Körper. */
function makeGrenade() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.SphereGeometry(0.17, 14, 10),
    new THREE.MeshStandardMaterial({ color: 0x3f5a2a, roughness: 0.55, metalness: 0.2 }),
  );
  body.scale.set(1, 1.15, 1);
  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.08, 0.1, 10),
    new THREE.MeshStandardMaterial({ color: 0x9a9a9a, metalness: 0.7, roughness: 0.35 }),
  );
  cap.position.y = 0.22;
  body.castShadow = true;
  g.add(body, cap);
  g.position.x = 0.35;
  return g;
}

/** Schrotflinte: langer dunkler Lauf mit Holzschaft. */
function makeShotgun() {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.4, metalness: 0.6 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x7a5a3a, roughness: 0.8 });
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.95, 10), metal);
  barrel.rotation.z = -Math.PI / 2;
  barrel.position.x = 0.45;
  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.13, 0.09), wood);
  stock.position.set(-0.12, -0.04, 0);
  for (const m of [barrel, stock]) m.castShadow = true;
  g.add(barrel, stock);
  return g;
}

/** Dynamit in der Hand: drei rote Stangen. */
function makeDynamiteHand() {
  const g = new THREE.Group();
  const red = new THREE.MeshStandardMaterial({ color: 0xc0392b, roughness: 0.6 });
  for (const z of [-0.06, 0.06]) {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.36, 8), red);
    s.position.set(0.32, 0.05, z);
    s.castShadow = true;
    g.add(s);
  }
  return g;
}

/** Seilwerfer: kurzes Rohr mit Haken vorne. */
function makeRopeGun() {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x555a60, roughness: 0.4, metalness: 0.6 });
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.5, 10), metal);
  tube.rotation.z = -Math.PI / 2;
  tube.position.x = 0.25;
  const hook = new THREE.Mesh(new THREE.OctahedronGeometry(0.1), metal);
  hook.position.x = 0.55;
  tube.castShadow = true;
  g.add(tube, hook);
  return g;
}

/** Funkgerät für den Luftschlag: kleiner Kasten mit Antenne. */
function makeRadio() {
  const g = new THREE.Group();
  const dark = new THREE.MeshStandardMaterial({ color: 0x2c3328, roughness: 0.6 });
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.3, 0.1), dark);
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.32, 6), dark);
  antenna.position.set(0.04, 0.3, 0);
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3b2f }));
  led.position.set(-0.03, 0.1, 0.055);
  box.castShadow = true;
  g.add(box, antenna, led);
  g.position.x = 0.3;
  return g;
}

export class WormView {
  /** @param {import('./worm.js').Worm} worm */
  constructor(worm) {
    this.worm = worm;
    this._walkPhase = 0;
    this._time = Math.random() * 10;
    this._lean = 0;
    this._lastX = worm.pos.x;
    /** @type {string | null} gewählte Waffe; wird von main.js gesetzt (nur der aktive Wurm zielt) */
    this.weapon = null;
    const parts = this._createMesh(worm.team.color);
    this.mesh = parts.root;
    this._body = parts.body; // Blickrichtung
    this._head = parts.head;
    this._segments = parts.segments; // Kugeln des Körpers (Laufwelle)
    this._weaponPivot = parts.pivot; // Drehpunkt der Waffe in Schulterhöhe
    /** @type {Record<string, THREE.Object3D>} */
    this._weapons = parts.weapons;
    this.update(0);
  }

  /** Modell bauen. Gibt die Teile zurück, die update() bewegt. */
  _createMesh(teamColor) {
    const root = new THREE.Group(); // Position + Hangneigung
    const body = new THREE.Group(); // Blickrichtung
    root.add(body);

    const skin = new THREE.MeshStandardMaterial({ color: SKIN, roughness: 0.55 });
    const sphere = new THREE.SphereGeometry(1, 16, 12);

    // Körper: Kette überlappender Kugeln entlang der Wirbelsäule (lässt sich leicht animieren)
    const segments = [];
    for (let i = 0; i < SEGMENTS; i++) {
      const u = i / (SEGMENTS - 1);
      const m = new THREE.Mesh(sphere, skin);
      const r = 0.12 + 0.11 * Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.5);
      m.scale.setScalar(r);
      m.castShadow = true;
      m.userData.base = SPINE.getPoint(u);
      m.userData.u = u;
      body.add(m);
      segments.push(m);
    }

    // Kopf
    const head = new THREE.Group();
    head.position.copy(SPINE.getPoint(1).add(new THREE.Vector3(0.03, 0.18, 0)));
    const skull = new THREE.Mesh(sphere, skin);
    skull.scale.set(0.3, 0.32, 0.28);
    skull.castShadow = true;
    head.add(skull);

    // Augen
    const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 });
    const black = new THREE.MeshBasicMaterial({ color: 0x111111 });
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(sphere, white);
      eye.scale.setScalar(0.11);
      eye.position.set(0.21, 0.1, side * 0.11);
      const pupil = new THREE.Mesh(sphere, black);
      pupil.scale.setScalar(0.05);
      pupil.position.set(0.3, 0.1, side * 0.11);
      head.add(eye, pupil);
    }

    // Stirnband in Teamfarbe
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(0.29, 0.045, 8, 24),
      new THREE.MeshStandardMaterial({ color: teamColor, roughness: 0.6 }),
    );
    band.rotation.x = Math.PI / 2;
    band.rotation.y = -0.25;
    band.position.y = 0.14;
    head.add(band);
    body.add(head);

    // Waffen: hängen an einem Drehpunkt in Schulterhöhe, sichtbar ist immer nur eine
    const pivot = new THREE.Group();
    pivot.position.copy(WEAPON_PIVOT);
    const weapons = {
      bazooka: makeBazooka(),
      grenade: makeGrenade(),
      shotgun: makeShotgun(),
      dynamite: makeDynamiteHand(),
      airstrike: makeRadio(),
      rope: makeRopeGun(),
    };
    for (const w of Object.values(weapons)) {
      w.visible = false;
      pivot.add(w);
    }
    body.add(pivot);

    return { root, body, head, segments, pivot, weapons };
  }

  /** Modell an den aktuellen Zustand des Wurms anpassen (einmal pro Frame). */
  update(dt) {
    const w = this.worm;
    this._time += dt;

    // Ein Wurm, der mit 0 LP explodiert ist, wird ausgeblendet (main.js setzt den Grabstein)
    this.mesh.visible = !(w.cause === 'hp');
    this.mesh.position.copy(w.pos);
    this._body.rotation.y = w.facing > 0 ? 0 : Math.PI;

    // Laufanimation nur, wenn sich der Wurm wirklich bewegt hat (nicht an einer Wand)
    const moved = Math.abs(w.pos.x - this._lastX) > 1e-4;
    this._lastX = w.pos.x;
    const walking = w.walking && moved;
    if (walking) this._walkPhase += dt * 9;

    // Inchworm-Welle beim Laufen, leichtes Atmen im Stand
    for (const m of this._segments) {
      const { base, u } = m.userData;
      m.position.copy(base);
      if (walking) m.position.y += Math.max(0, Math.sin(this._walkPhase - u * 5)) * 0.09 * (1 - u);
    }
    this._head.position.y = HEAD_Y + Math.sin(this._time * 2.2) * 0.02;
    this._head.rotation.z = walking ? Math.sin(this._walkPhase) * 0.08 : 0;

    // Neigung (Drehung um z): am Boden senkrecht zum Hang (abgeschwächt),
    // in der Luft leicht in Flugrichtung kippen
    const target =
      w.alive && !w.onGround ? THREE.MathUtils.clamp(-w.vel.x * 0.04, -0.5, 0.5) : Math.atan(w.slope) * 0.6;
    const k = dt > 0 ? 1 - Math.exp(-10 * dt) : 1;
    this._lean += (target - this._lean) * k;
    this.mesh.rotation.z = this._lean;

    // Waffe: nur beim Zielen im Stand sichtbar. Der Drehwinkel gleicht die Hangneigung aus,
    // damit die Waffe genau in Zielrichtung zeigt (bei Blick nach links ist die z-Achse gespiegelt,
    // daher das Vorzeichen mit facing).
    const show = !!this.weapon && w.alive && w.onGround && !walking;
    for (const [id, m] of Object.entries(this._weapons)) m.visible = show && id === this.weapon;
    if (show) {
      // Funkgerät wird aufrecht gehalten, unabhängig vom Zielwinkel
      const angle = this.weapon === 'airstrike' || this.weapon === 'dynamite' ? 0.25 : w.aim;
      this._weaponPivot.rotation.z = angle - w.facing * this._lean;
      // Waffe vor dem Körper halten (zur Kamera hin). Bei Blick nach links ist die lokale z-Achse gespiegelt.
      this._weaponPivot.position.z = 0.32 * w.facing;
    }
  }

  dispose() {
    disposeTree(this.mesh);
  }
}
