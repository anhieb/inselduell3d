import * as THREE from 'three';
import { damping, flightFrame, impactFrame, shakeStrength } from './camera-framing.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// Kameraperspektiven nah am aktiven Wurm: Abstand Kamera - Blickpunkt
const NEAR_PRESETS = {
  side: new THREE.Vector3(0, 5, 30), // klassische Seitenansicht
  angled: new THREE.Vector3(-16, 13, 28), // schräg von oben, zeigt die Tiefe
};

// Feste Kameraperspektiven (Position, Blickpunkt), z.B. Übersicht über die ganze Insel
const PRESETS = {
  side: { pos: [0, 20, 92], look: [0, 7, 0] }, // klassische Seitenansicht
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
    this.style = this.shakeEnabled ? 'Dynamisch' : 'Ruhig';
    this._flightLast = new THREE.Vector3();
    this._flightVelocity = new THREE.Vector3();
    this._flightPoint = new THREE.Vector3();
    this._airstrike = false;
    this._overview = false;
    /** @type {((x: number, z: number) => number) | null} */
    this.floor = null; // minimale Kamerahöhe, vom Aufrufer bereitgestellt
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

    c.addEventListener('start', () => {
      this._catchUp = false;
    });
    this.preset('angled', true);
  }

  // ------------------------------------------------------------- öffentlich

  /** Perspektive wechseln. instant=true setzt sie ohne Fahrt. */
  preset(name, instant = false) {
    const p = PRESETS[name];
    if (!p) return;
    this.target = null;
    this.saved = null;
    this._overview = name === 'top';
    const pos = new THREE.Vector3(...p.pos);
    if (this._overview && Number.isFinite(this.panLimit)) {
      const halfFov = THREE.MathUtils.degToRad(this.camera.fov / 2);
      const fit = (this.panLimit * 1.12) / (Math.tan(halfFov) * Math.max(0.25, this.camera.aspect)) + 10;
      this.controls.maxDistance = Math.max(170, fit);
      pos.setLength(Math.max(pos.length(), fit));
    }
    const look = new THREE.Vector3(...p.look);
    if (instant) {
      this._clearShake();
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
    if (p && jump && this._overview) {
      this.presetAround('side', p);
    } else if (p && jump && this.mode === 'return') {
      // Der nächste Zug beginnt oft schon während der Rückfahrt.
      this.goalPos.sub(this.goalLook).add(p);
      this.goalLook.copy(p);
      this._lift(this.goalPos);
      this._catchUp = false;
    }
  }

  /** Kamera sofort auf einen Punkt setzen, mit gegebenem Abstand (offset = Kamera - Punkt). */
  place(look, offset) {
    this._clearShake();
    this.shake = 0;
    this._overview = false;
    this.target = null;
    this.saved = null;
    // Restbewegung der Menürotation vor dem Setzen der neuen Ansicht abbauen.
    const dampingEnabled = this.controls.enableDamping;
    this.controls.enableDamping = false;
    this.controls.update();
    this.controls.enableDamping = dampingEnabled;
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
    this._overview = false;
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
  follow(object3D, weapon = '') {
    if (this.style === 'Ruhig') return;
    this._saveIfOrbit();
    this.target = object3D;
    this._airstrike = weapon === 'airstrike';
    object3D.getWorldPosition(this._flightLast);
    this._flightVelocity.set(0, 0, 0);
    const frame = this._flightFrame(this._flightLast);
    this._begin('follow', frame.pos, frame.look, this.style === 'Klassisch' ? 3.2 : 4.8);
  }

  _flightFrame(point) {
    if (this.style === 'Klassisch') return { look: point, pos: point.clone().add(FOLLOW_OFFSET) };
    return flightFrame(point, this._flightVelocity, this.camera.aspect, this._airstrike);
  }

  /** Auf den Einschlag zoomen, kurz halten und dann zurück. */
  impact(point, radius = 4) {
    if (this.style === 'Ruhig') return;
    this._saveIfOrbit();
    this.target = null;
    const frame =
      this.style === 'Klassisch'
        ? { look: point, pos: point.clone().add(IMPACT_OFFSET) }
        : impactFrame(point, radius, this.camera.aspect);
    this._begin('impact', frame.pos, frame.look, this.style === 'Klassisch' ? 2.4 : 4);
    this.holdTimer = 1.8;
  }

  /** Komfortmodus kann auch während eines Schusses aktiviert werden. */
  setStyle(style) {
    if (this.style === style) return;
    this.style = style;
    if (style === 'Ruhig' && (this.mode === 'follow' || this.mode === 'impact' || this.mode === 'return')) {
      const hadSaved = !!this.saved;
      this.release();
      if (hadSaved) {
        this.pos.copy(this.goalPos);
        this.look.copy(this.goalLook);
        this._finish();
      }
    }
  }

  shakeAt(point, radius) {
    const look = this.mode === 'orbit' ? this.controls.target : this.look;
    this.addShake(shakeStrength(look.distanceTo(point), radius));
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
    if (!this.shakeEnabled || this.style === 'Ruhig') return; // Barrierefreiheit: Wackeln abschaltbar
    this.shake = Math.min(1.5, this.shake + amount);
  }

  update(dt) {
    // Wackel-Offset vom letzten Frame entfernen, damit die Logik mit der echten Pose rechnet
    this._clearShake();
    if (!this.shakeEnabled || this.style === 'Ruhig') this.shake = 0;

    const k = damping(this.rate, dt); // framerate-unabhängige Glättung
    switch (this.mode) {
      case 'orbit':
        this._updateTracking(dt);
        this.controls.update();
        break;
      case 'follow':
        if (this.target) {
          this.target.getWorldPosition(this._flightPoint);
          const motion = this._flightPoint.clone().sub(this._flightLast).divideScalar(Math.max(dt, 0.001));
          motion.clampLength(0, 55);
          this._flightVelocity.lerp(motion, damping(6, dt));
          this._flightLast.copy(this._flightPoint);
          const frame = this._flightFrame(this._flightPoint);
          this.goalLook.copy(frame.look);
          this.goalPos.copy(frame.pos);
          this._lift(this.goalPos);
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
        this._lift(this.goalPos);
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
    // Auch bei weit entfernten Zielen die anfängliche Schwenkgeschwindigkeit begrenzen.
    delta.clampLength(0, 12).multiplyScalar(damping(4, dt));
    this.camera.position.add(delta);
    this.controls.target.add(delta);
  }

  _base() {
    return this.camera.position.clone().sub(this._shakeOffset);
  }

  _saveIfOrbit() {
    if (this.saved) return;
    this.saved =
      this.mode === 'orbit'
        ? { pos: this._base(), look: this.controls.target.clone() }
        : { pos: this.pos.clone(), look: this.look.clone() };
  }

  _begin(mode, goalPos, goalLook, rate) {
    if (this.mode === 'orbit') {
      this.pos.copy(this._base());
      this.look.copy(this.controls.target);
    }
    this._clearShake();
    this.mode = mode;
    this.controls.enabled = false;
    this.goalPos.copy(goalPos);
    this._lift(this.goalPos);
    this.goalLook.copy(goalLook);
    this.rate = rate;
  }

  _approach(k) {
    this.pos.lerp(this.goalPos, k);
    this.look.lerp(this.goalLook, k);
    // Nur automatische Kamerafahrten: nicht in Berg oder Wasser eintauchen.
    this._lift(this.pos);
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
  }

  _clearShake() {
    this.camera.position.sub(this._shakeOffset);
    this._shakeOffset.set(0, 0, 0);
  }

  _lift(pos) {
    if (this.floor) pos.y = Math.max(pos.y, this.floor(pos.x, pos.z));
  }

  _finish() {
    this._clearShake();
    this._lift(this.pos);
    this.camera.position.copy(this.pos);
    this.controls.target.copy(this.look);
    this.controls.enabled = true;
    this.controls.update();
    this.mode = 'orbit';
    this._shakeOffset.set(0, 0, 0);
  }
}
