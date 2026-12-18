import * as THREE from 'three';
import { PHYSICS } from './physics.js';

/** Weiche runde Textur für Rauch-Sprites (zur Laufzeit auf ein Canvas gemalt). */
function makeSoftTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('Canvas 2D wird von diesem Browser nicht unterstützt');
  const grad = g.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const vec = () => new THREE.Vector3();

/**
 * Partikeleffekte für Explosionen:
 *  - Feuerball   (additiv geblendete, wachsende Kugel)
 *  - Lichtblitz  (kurzes PointLight, beleuchtet die Umgebung)
 *  - Trümmer    (InstancedMesh: 1 Draw-Call für hunderte Brocken, mit Physik + Bodenkollision)
 *  - Rauch/Staub (Sprite-Pool mit Fade und Wachstum)
 */
export class Effects {
  constructor(scene, terrain, { maxDebris = 500, maxSmoke = 120 } = {}) {
    this.scene = scene;
    this.terrain = terrain;
    this.lightLevel = 1; // 0..1, dunkelt Rauch bei Nacht ab (wird von main.js gesetzt)

    this._color = new THREE.Color();
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._s = new THREE.Vector3();
    this._hidden = new THREE.Matrix4().makeScale(0, 0, 0);

    // --- Trümmer ---
    this.maxDebris = maxDebris;
    this.debris = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.16, 0),
      new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }),
      maxDebris,
    );
    this.debris.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.debris.castShadow = true;
    this.debris.frustumCulled = false;
    this._data = Array.from({ length: maxDebris }, () => ({
      life: 0,
      max: 1,
      size: 1,
      pos: vec(),
      vel: vec(),
      rot: vec(),
      spin: vec(),
    }));
    for (let i = 0; i < maxDebris; i++) {
      this.debris.setMatrixAt(i, this._hidden);
      this.debris.setColorAt(i, this._color.set(0x6b4a2f));
    }
    this._debrisPtr = 0;
    this._debrisDirty = false;
    scene.add(this.debris);

    // --- Rauch ---
    this._smokeTex = makeSoftTexture();
    this._smoke = [];
    for (let i = 0; i < maxSmoke; i++) {
      const material = new THREE.SpriteMaterial({
        map: this._smokeTex,
        transparent: true,
        depthWrite: false,
        opacity: 0,
        color: 0x555555,
      });
      const sprite = new THREE.Sprite(material);
      sprite.visible = false;
      sprite.renderOrder = 2; // nach dem Wasser zeichnen
      scene.add(sprite);
      this._smoke.push({ sprite, life: 0, max: 1, vel: vec(), s0: 1, s1: 2, a0: 0.5, shade: 0.2 });
    }
    this._smokePtr = 0;

    // --- Feuer (weiche additive Sprites) + Blitz ---
    this._flames = [];
    this.flash = new THREE.PointLight(0xffa85a, 0, 45, 2);
    scene.add(this.flash);
    this._flashT = 0;
    this._flashPeak = 0;

    this._trailT = 0;
  }

  /** Läuft gerade noch ein Feuerball? (Die nächste Runde wartet darauf.) */
  isBusy() {
    return this._flames.length > 0;
  }

  // ------------------------------------------------------------- Auslöser

  explosion(pos, radius) {
    // Feuer: ein großer Kern plus kleinere, aufsteigende Flammen
    for (let k = 0; k < 7; k++) {
      const core = k === 0;
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this._smokeTex,
          color: 0xffb040,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          fog: false,
        }),
      );
      sprite.position.set(
        pos.x + (core ? 0 : (Math.random() - 0.5) * radius),
        pos.y + (core ? radius * 0.2 : Math.random() * radius * 0.8),
        pos.z + (core ? 0 : (Math.random() - 0.5) * radius * 0.8),
      );
      sprite.renderOrder = 3;
      this.scene.add(sprite);
      this._flames.push({
        sprite,
        t: 0,
        dur: core ? 0.5 : 0.35 + Math.random() * 0.35,
        size: radius * (core ? 2.4 : 1.4 + Math.random()),
        rise: core ? 0 : 1 + Math.random() * 2,
      });
    }

    this.flash.position.copy(pos);
    this.flash.position.y += radius * 0.6;
    this._flashPeak = 60 * radius;
    this._flashT = 0.35;

    this.spawnDebris(
      pos,
      Math.round(30 + radius * 14),
      [0x6b4a2f, 0x5a3e28, 0x4f7f3a, 0x7cbb57, 0x8a6f50],
      6 + radius * 2.2,
    );
    this.spawnSmoke(pos, Math.round(8 + radius * 2), radius, { shade: 0.16 });
  }

  /** Wasserspritzer statt Krater (Projektil trifft das Meer). */
  splash(pos, radius = 2.5) {
    this.spawnDebris(pos, 36, [0xcfeaf5, 0x9fd3e8, 0xffffff], 7);
    this.spawnSmoke(pos, 5, radius, { rise: 3, life: 1.2, opacity: 0.5, shade: 0.75 });
  }

  /** Rauchspur hinter einem fliegenden Projektil. */
  trail(pos, dt) {
    this._trailT -= dt;
    if (this._trailT <= 0) {
      this._trailT = 0.035;
      this.spawnSmoke(pos, 1, 0.35, { rise: 0.3, life: 0.9, opacity: 0.35, shade: 0.45 });
    }
  }

  spawnDebris(origin, count, colors, speed) {
    for (let n = 0; n < count; n++) {
      const i = this._debrisPtr;
      this._debrisPtr = (i + 1) % this.maxDebris;
      const d = this._data[i];
      d.life = d.max = 1.0 + Math.random() * 1.6;
      d.pos.copy(origin);
      d.vel
        .set(Math.random() - 0.5, 0.35 + Math.random() * 0.9, (Math.random() - 0.5) * 0.8)
        .normalize()
        .multiplyScalar(speed * (0.35 + Math.random() * 0.65));
      d.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      d.spin.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);
      d.size = 0.5 + Math.random() * 1.1;
      this.debris.setColorAt(i, this._color.set(colors[(Math.random() * colors.length) | 0]));
    }
    if (this.debris.instanceColor) this.debris.instanceColor.needsUpdate = true;
    this._debrisDirty = true;
  }

  spawnSmoke(origin, count, radius, { rise = 1.6, life = 2.2, opacity = 0.5, shade = 0.2 } = {}) {
    for (let n = 0; n < count; n++) {
      const s = this._smoke[this._smokePtr];
      this._smokePtr = (this._smokePtr + 1) % this._smoke.length;
      s.life = s.max = life * (0.6 + Math.random() * 0.8);
      s.sprite.position.set(
        origin.x + (Math.random() - 0.5) * radius * 1.2,
        origin.y + Math.random() * radius * 0.4,
        origin.z + (Math.random() - 0.5) * radius * 1.2,
      );
      s.vel.set((Math.random() - 0.5) * 1.2, rise * (0.5 + Math.random()), (Math.random() - 0.5) * 0.8);
      s.s0 = radius * (0.5 + Math.random() * 0.4);
      s.s1 = s.s0 * (2 + Math.random());
      s.a0 = opacity;
      s.shade = shade * (0.7 + Math.random() * 0.6);
      s.sprite.visible = true;
    }
  }

  // ------------------------------------------------------------------ Update

  update(dt) {
    const T = this.terrain;

    // Trümmer: Schwerkraft, Bodenkollision mit Abprallen, Verschwinden im Wasser
    for (let i = 0; i < this.maxDebris; i++) {
      const d = this._data[i];
      if (d.life <= 0) continue;
      d.life -= dt;
      if (d.life <= 0) {
        this.debris.setMatrixAt(i, this._hidden);
        this._debrisDirty = true;
        continue;
      }
      d.vel.y -= PHYSICS.gravity * dt;
      d.pos.addScaledVector(d.vel, dt);
      if (d.pos.y < T.waterLevel - 0.3) {
        d.life = Math.min(d.life, 0.05);
      } else if (T.inBounds(d.pos.x, d.pos.z)) {
        const ground = T.heightAt(d.pos.x, d.pos.z);
        if (d.pos.y < ground) {
          d.pos.y = ground;
          if (d.vel.y < 0) d.vel.y *= -0.35;
          d.vel.x *= 0.7;
          d.vel.z *= 0.7;
          d.spin.multiplyScalar(0.6);
        }
      }
      d.rot.addScaledVector(d.spin, dt);
      this._e.set(d.rot.x, d.rot.y, d.rot.z);
      this._q.setFromEuler(this._e);
      this._s.setScalar(d.size * Math.min(1, d.life / 0.4)); // am Ende schrumpfen
      this._m.compose(d.pos, this._q, this._s);
      this.debris.setMatrixAt(i, this._m);
      this._debrisDirty = true;
    }
    if (this._debrisDirty) {
      this.debris.instanceMatrix.needsUpdate = true;
      this._debrisDirty = false;
    }

    // Flammen: wachsen schnell, steigen auf, werden rot und blenden aus
    for (let n = this._flames.length - 1; n >= 0; n--) {
      const f = this._flames[n];
      f.t += dt;
      const u = f.t / f.dur;
      if (u >= 1) {
        this.scene.remove(f.sprite);
        f.sprite.material.dispose();
        this._flames.splice(n, 1);
        continue;
      }
      const ease = 1 - (1 - u) * (1 - u);
      const size = f.size * (0.4 + 0.9 * ease);
      f.sprite.scale.set(size, size, 1);
      f.sprite.position.y += f.rise * dt;
      f.sprite.material.opacity = 0.85 * (1 - u) * (1 - u);
      f.sprite.material.color.setHSL(0.09 - 0.07 * u, 1, 0.5 - 0.2 * u);
    }

    // Lichtblitz
    if (this._flashT > 0) {
      this._flashT -= dt;
      const u = Math.max(0, this._flashT / 0.35);
      this.flash.intensity = this._flashPeak * u * u;
    } else {
      this.flash.intensity = 0;
    }

    // Rauch: steigt auf, bremst ab, wächst, blendet ein und wieder aus
    for (const s of this._smoke) {
      if (s.life <= 0) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.sprite.visible = false;
        continue;
      }
      const u = 1 - s.life / s.max;
      s.sprite.position.addScaledVector(s.vel, dt);
      s.vel.multiplyScalar(Math.max(0, 1 - 0.6 * dt));
      const size = s.s0 + (s.s1 - s.s0) * u;
      s.sprite.scale.set(size, size, 1);
      s.sprite.material.opacity = s.a0 * Math.min(1, u * 8) * (1 - u);
      s.sprite.material.color.setScalar(s.shade * this.lightLevel);
    }
  }
}
