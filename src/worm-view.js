import { Motion, throwable } from './motion.js';
import { handModel } from './gear.js';
import { WEAPON_ORDER } from './weapons.js';
import * as THREE from 'three';
import { makePilot, animatePilot } from './pilot.js';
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

export class WormView {
  /** @param {import('./worm.js').Worm} worm */
  constructor(worm) {
    this.worm = worm;
    this.motion = new Motion(worm);
    this._time = Math.random() * 10;
    this._lean = 0;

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
    this.pilot = makePilot(parts.body, parts.pivot, worm.team, worm.name);
    this.detailed = true;
    this.hit = 0;

    this.charge = 0;
    this.won = false;
    this.threat = false;
    this.reduce = false;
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
    const weapons = Object.fromEntries(WEAPON_ORDER.map((id) => [id, handModel(id)]));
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

    const m = this.motion;
    m.update(w, dt, this.won, this.reduce);
    const walking = m.walking;
    this.hit = Math.max(0, this.hit - dt * 2.7);
    const breath = this.reduce ? 0 : Math.sin(this._time * 2.6) * 0.022;
    const lift = m.lift + breath - 0.085 * this.hit;
    this._body.position.y = 0.23 * m.cheer;
    for (const segment of this._segments) {
      const { base, u } = segment.userData;
      const wave = Math.sin(m.phase - u * 5);
      segment.position.copy(base);
      segment.position.y += Math.max(0, wave) * m.stride * 0.128 * (1 - u) + lift * u * u;
      segment.position.x += 0.088 * m.stride * (1 - u) * Math.cos(m.phase - u * 5) + m.bend * u * u;
    }
    this._head.position.y = HEAD_Y + lift;
    this._head.position.x = 0.15 + m.bend;
    this._head.rotation.z = m.walk * 0.09 - 0.32 * m.defeat + 0.12 * m.kick;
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
    const p = this.pilot;
    this._head.visible = !this.detailed;
    p.head.visible = p.scarf.visible = p.ribbon.visible = this.detailed;
    for (const hand of p.hands) hand.visible = this.detailed;
    // Beim Rückstoß bleibt die Waffe kurz sichtbar. Ein geworfenes Objekt
    // existiert ab dem Loslassen nur noch als Projektil.
    const held = this.weapon ?? (m.kick > 0 ? m.action : null);
    const show = !!held && w.alive && w.hp > 0 && w.onGround && !walking && !this.won;
    for (const id of WEAPON_ORDER) this._weapons[id].visible = show && id === held;
    if (show) {
      const angle = held === 'airstrike' || held === 'teleport' ? 0.25 : held === 'dynamite' ? -0.48 : w.aim;
      const pivot = this._weaponPivot;
      pivot.rotation.z = angle - w.facing * this._lean;
      const tube = held === 'bazooka' || held === 'homing' || held === 'shotgun';
      const steep = this.detailed && tube ? 0.145 * THREE.MathUtils.smoothstep(pivot.rotation.z, 0.72, 1.43) : 0;
      const windup = throwable(held) && !this.reduce ? this.charge : 0;
      pivot.position.set(
        WEAPON_PIVOT.x + steep - 0.18 * m.kick * Math.cos(angle) - 0.91 * windup,
        WEAPON_PIVOT.y + 0.32 * windup - 0.18 * m.kick * Math.sin(angle) + lift * 0.5,
        (this.detailed ? 0.405 : 0.32) * w.facing,
      );
    }
    if (this.detailed)
      animatePilot(
        p,
        w,
        this._time,
        show ? held : null,
        this.charge,
        this.hit,
        this.won,
        this.threat,
        this.reduce,
        m,
        lift,
      );
  }

  dispose() {
    disposeTree(this.mesh);
  }
}
