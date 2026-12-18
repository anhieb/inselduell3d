import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// Kameraperspektiven nah am aktiven Wurm: Abstand Kamera - Blickpunkt
const NEAR_PRESETS = {
  side: new THREE.Vector3(0, 5, 30), // klassische Worms-Seitenansicht
  angled: new THREE.Vector3(-16, 13, 28), // schräg von oben, zeigt die Tiefe
};

// Feste Kameraperspektiven (Position, Blickpunkt), z.B. Übersicht über die ganze Insel
const PRESETS = {
  side: { pos: [0, 20, 92], look: [0, 7, 0] }, // klassische Worms-Seitenansicht
  angled: { pos: [-70, 50, 92], look: [0, 4, 0] }, // schräg von oben, zeigt die Tiefe
  top: { pos: [0, 118, 34], look: [0, 0, 0] }, // Draufsicht
};

const FOLLOW_OFFSET = new THREE.Vector3(0, 6, 30); // Abstand zum verfolgten Objekt
const IMPACT_OFFSET = new THREE.Vector3(-5, 5, 20); // Abstand beim Einschlags-Zoom

/**
 * Kamerasystem mit Modi:
 *  orbit   freie Kamera per Maus (OrbitControls)
 *  goto    sanft zu einer Perspektive fahren
 *  follow  einem Objekt (z.B. Projektil) folgen
 *  impact  auf den Einschlag zoomen, kurz halten, wackeln
 *  return  zurück zur Pose von vor dem Schuss
 *
 * Zusätzlich "Tracking": Im freien Modus kann die Kamera einem Objekt (dem aktiven Wurm)
 * nachgeführt werden. Sie verschiebt sich dabei nur, wenn sich das Objekt bewegt, sodass
 * man im Stand frei drehen, zoomen und verschieben kann.
 */
export class CameraRig {
  constructor(camera, domElement) {
    this.camera = camera;
    this.controls = new OrbitControls(camera, domElement);
    const c = this.controls;
    c.enableDamping = true;
    c.dampingFactor = 0.08;
    c.minDistance = 6;
    c.maxDistance = 170;
    c.maxPolarAngle = Math.PI * 0.495; // nicht unter den Boden schauen
    c.zoomToCursor = true; // Mausrad zoomt dorthin, wo der Mauszeiger steht
    // Maustasten: links drehen, Mausrad gedrückt oder rechts ziehen = verschieben (Standard wäre: Mitte = zoomen,
    // das Mausrad zoomt aber schon). Ein kurzer Rechtsklick ohne Ziehen öffnet weiterhin das Waffenmenü.
    c.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN };

    this.mode = 'orbit';
    // Bildschirmwackeln bei Explosionen: aus, wenn das System "Bewegung reduzieren" meldet
    this.shakeEnabled = !(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
    this.pos = new THREE.Vector3(); // "echte" Kameraposition in den Automatik-Modi
    this.look = new THREE.Vector3();
    this.goalPos = new THREE.Vector3();
    this.goalLook = new THREE.Vector3();
    this.rate = 3; // Folgegeschwindigkeit (größer = straffer)
    this.target = null;
    this.saved = null;
    this.holdTimer = 0;
    this.shake = 0;
    this._shakeOffset = new THREE.Vector3();

    /** Seitliches Verschieben (Q/E, Bildschirmrand) endet hier: Blickpunkt bleibt in -panLimit..panLimit */
    this.panLimit = Infinity;
    this.trackFn = null; // () => THREE.Vector3 | null
    this._trackLast = new THREE.Vector3();
    this._catchUp = false;

    this.preset('angled', true);
  }

  // ------------------------------------------------------------- öffentlich

  /** Perspektive wechseln. instant=true setzt sie ohne Fahrt. */
  preset(name, instant = false) {
    const p = PRESETS[name];
    if (!p) return;
    this.target = null;
    this.saved = null;
    const pos = new THREE.Vector3(...p.pos);
    const look = new THREE.Vector3(...p.look);
    if (instant) {
      this.camera.position.copy(pos);
      this.controls.target.copy(look);
      this.controls.enabled = true;
      this.controls.update();
      this.mode = 'orbit';
      this._shakeOffset.set(0, 0, 0);
    } else {
      this._begin('goto', pos, look, 2.5);
    }
  }

  /**
   * Kamera dem aktiven Objekt nachführen.
   * @param {(() => THREE.Vector3 | null) | null} fn liefert den Blickpunkt (null = niemandem folgen)
   * @param {boolean} [jump=true] sofort zum neuen Objekt schwenken
   */
  track(fn, jump = true) {
    this.trackFn = fn;
    const p = fn && fn();
    if (p) this._trackLast.copy(p);
    this._catchUp = jump;
  }

  /** Kamera sofort auf einen Punkt setzen, mit gegebenem Abstand (offset = Kamera - Punkt). */
  place(look, offset) {
    this.target = null;
    this.saved = null;
    this.camera.position.copy(look).add(offset);
    this.controls.target.copy(look);
    this.controls.enabled = true;
    this.controls.update();
    this.mode = 'orbit';
  }

  /**
   * Perspektive relativ zu einem Punkt (dem aktiven Wurm), mit sanfter Fahrt.
   * @param {'side'|'angled'} name
   */
  presetAround(name, look) {
    const offset = NEAR_PRESETS[name];
    if (!offset || !look) return this.preset(name);
    this.target = null;
    this.saved = null;
    this._catchUp = false;
    this._begin('goto', look.clone().add(offset), look, 3);
  }

  /**
   * Kamera seitlich verschieben (Tasten Q/E). Richtung = "rechts" aus Sicht der Kamera,
   * auf den Boden projiziert. Geschwindigkeit wächst mit dem Abstand (weit weg = schneller).
   */
  pan(direction, dt) {
    if (this.mode !== 'orbit') return;
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
    right.y = 0;
    if (right.lengthSq() < 1e-6) return;
    right.normalize();
    const dist = this.camera.position.distanceTo(this.controls.target);
    const step = right.multiplyScalar(direction * dt * (8 + dist * 0.9));
    // Nicht über den Rand der Insel hinaus: sonst ließe sich die Kamera endlos aufs offene Meer schieben
    const x = this.controls.target.x + step.x;
    const clamped = Math.max(-this.panLimit, Math.min(this.panLimit, x));
    if (Math.abs(step.x) > 1e-9) step.multiplyScalar((clamped - this.controls.target.x) / step.x);
    this.camera.position.add(step);
    this.controls.target.add(step);
    this._catchUp = false; // Tracking pausiert, bis sich der Wurm wieder bewegt
  }

  /** Einem Objekt folgen (Pose vorher merken, um später dorthin zurückzukehren). */
  follow(object3D) {
    this._saveIfOrbit();
    this.target = object3D;
    this._begin('follow', this.goalPos, this.goalLook, 3.2);
  }

  /** Auf einen Einschlagspunkt zoomen, kurz halten, wackeln, dann zurück. */
  impact(point) {
    this._saveIfOrbit();
    this.target = null;
    this._begin('impact', point.clone().add(IMPACT_OFFSET), point, 2.4);
    this.holdTimer = 1.8;
    this.addShake(1);
  }

  /** Zur gemerkten Pose zurückfahren und die freie Kamera wieder freigeben. */
  release() {
    this.target = null;
    if (this.saved) {
      let { pos, look } = this.saved;
      this.saved = null;
      // Mit Tracking: gleicher Blickwinkel wie vorher, aber auf das (evtl. neue) aktive Objekt
      const p = this.trackFn && this.trackFn();
      if (p) {
        pos = p.clone().add(pos.clone().sub(look));
        look = p.clone();
        this._trackLast.copy(p);
        this._catchUp = false;
      }
      this._begin('return', pos, look, 2.2);
    } else if (this.mode !== 'orbit') {
      this._finish();
    }
  }

  addShake(amount) {
    if (!this.shakeEnabled) return; // Barrierefreiheit: Wackeln abschaltbar
    this.shake = Math.min(1.5, this.shake + amount);
  }

  update(dt) {
    // Wackel-Offset vom letzten Frame entfernen, damit die Logik mit der echten Pose rechnet
    this.camera.position.sub(this._shakeOffset);
    this._shakeOffset.set(0, 0, 0);

    const k = 1 - Math.exp(-this.rate * dt); // framerate-unabhängige Glättung
    switch (this.mode) {
      case 'orbit':
        this._updateTracking(dt);
        this.controls.update();
        break;
      case 'follow':
        if (this.target) {
          this.goalLook.copy(this.target.position);
          this.goalPos.copy(this.target.position).add(FOLLOW_OFFSET);
        }
        this._approach(k);
        break;
      case 'impact':
        this._approach(k);
        this.holdTimer -= dt;
        if (this.holdTimer <= 0) this.release();
        break;
      case 'goto':
      case 'return':
        this._approach(k);
        if (this.pos.distanceToSquared(this.goalPos) < 0.04 && this.look.distanceToSquared(this.goalLook) < 0.04) {
          this._finish();
        }
        break;
    }

    // Bildschirm-Wackeln: quadratisch abklingend
    if (this.shake > 0.002) {
      const a = this.shake * this.shake * 0.9;
      this._shakeOffset.set((Math.random() - 0.5) * a, (Math.random() - 0.5) * a, (Math.random() - 0.5) * a);
      this.camera.position.add(this._shakeOffset);
      this.shake *= Math.exp(-dt * 3.5);
    } else {
      this.shake = 0;
    }
  }

  // ----------------------------------------------------------------- intern

  _updateTracking(dt) {
    const p = this.trackFn && this.trackFn();
    if (!p) return;
    if (p.distanceToSquared(this._trackLast) > 1e-6) this._catchUp = true; // Objekt hat sich bewegt
    this._trackLast.copy(p);
    if (!this._catchUp) return;
    const delta = p.clone().sub(this.controls.target);
    if (delta.lengthSq() < 0.0025) {
      this._catchUp = false;
      return;
    }
    // Kamera und Blickpunkt gemeinsam verschieben: Blickwinkel und Zoom bleiben erhalten
    delta.multiplyScalar(1 - Math.exp(-4 * dt));
    this.camera.position.add(delta);
    this.controls.target.add(delta);
  }

  _base() {
    return this.camera.position.clone().sub(this._shakeOffset);
  }

  _saveIfOrbit() {
    if (this.mode === 'orbit') this.saved = { pos: this._base(), look: this.controls.target.clone() };
  }

  _begin(mode, goalPos, goalLook, rate) {
    if (this.mode === 'orbit') {
      this.pos.copy(this._base());
      this.look.copy(this.controls.target);
    }
    this.mode = mode;
    this.controls.enabled = false;
    this.goalPos.copy(goalPos);
    this.goalLook.copy(goalLook);
    this.rate = rate;
  }

  _approach(k) {
    this.pos.lerp(this.goalPos, k);
    this.look.lerp(this.goalLook, k);
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
  }

  _finish() {
    this.camera.position.copy(this.pos);
    this.controls.target.copy(this.look);
    this.controls.enabled = true;
    this.controls.update();
    this.mode = 'orbit';
    this._shakeOffset.set(0, 0, 0);
  }
}
