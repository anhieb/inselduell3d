import * as THREE from 'three';
import { PHYSICS } from './physics.js';

// Rein optische Profile. Reichweite und Schaden bleiben Sache des Spielkerns.
const profiles = new Map([
  ['bazooka', { hue: 0.09, sparks: 34, lift: 0.65, smoke: 0.16 }],
  ['choir', { hue: 0.135, sparks: 82, lift: 1.15, smoke: 0.16 }],
  ['grenade', { hue: 0.13, sparks: 54, lift: 0.45, smoke: 0.24 }],
  ['mine', { hue: 0.11, sparks: 42, lift: 1.65, smoke: 0.2 }],
  ['barrel', { hue: 0.04, sparks: 28, lift: 1.1, smoke: 0.055 }],
  ['dynamite', { hue: 0.055, sparks: 68, lift: 0.8, smoke: 0.1 }],
  ['homing', { hue: 0.16, sparks: 38, lift: 0.75, smoke: 0.22 }],
  ['airstrike', { hue: 0.075, sparks: 18, lift: 0.85, smoke: 0.18 }],
  ['shotgun', { hue: 0.12, sparks: 10, lift: 0.55, smoke: 0.3 }],
]);
export function impactProfile(source) {
  return profiles.get(source) ?? { hue: 0.09, sparks: 16, lift: 0.7, smoke: 0.16 };
}

// Ein gemeinsamer Draw Call für Funken, Leuchtspuren und Gischt.
// Bei Kettenreaktionen werden die ältesten Plätze wiederverwendet.
export class Impact {
  constructor(scene) {
    this.pool = Array.from({ length: 320 }, () => ({
      pos: new THREE.Vector3(),
      velocity: new THREE.Vector3(),
      life: 0,
      duration: 1,
      width: 0,
      gravity: 0,
      tint: 0,
      water: false,
    }));
    this.next = 0;
    this.shape = new THREE.Object3D();
    this.up = new THREE.Vector3(0, 1, 0);
    this.dir = new THREE.Vector3();
    this.color = new THREE.Color();
    this.mesh = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(1),
      new THREE.MeshBasicMaterial({ toneMapped: false }),
      this.pool.length,
    );
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, this.color);
    scene.add(this.mesh);
    const geometry = new THREE.RingGeometry(0.94, 1, 64);
    this.rings = Array.from({ length: 8 }, () => {
      const mesh = new THREE.Mesh(
        geometry,
        new THREE.MeshBasicMaterial({
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          forceSinglePass: true,
        }),
      );
      mesh.visible = false;
      mesh.renderOrder = 3;
      scene.add(mesh);
      return { mesh, age: 0, radius: 1, duration: 1 };
    });
    this.ringIndex = 0;
  }

  emit(pos, x, y, z, width, duration, tint, gravity, water = false) {
    const p = this.pool[this.next];
    this.next = (this.next + 1) % this.pool.length;
    p.pos.copy(pos);
    p.velocity.set(x, y, z);
    p.life = p.duration = duration;
    p.width = width;
    p.tint = tint;
    p.gravity = gravity;
    p.water = water;
  }

  burst(pos, radius, source, density) {
    const water = source === 'water';
    const style = impactProfile(source);
    const count = Math.round((water ? 56 : style.sparks) * density);
    const ring = this.rings[this.ringIndex];
    this.ringIndex = (this.ringIndex + 1) % this.rings.length;
    ring.age = 0;
    ring.duration = water ? 0.86 : source === 'choir' ? 0.65 : 0.38;
    ring.radius = radius * (water ? 1.8 : 1.28);
    ring.mesh.position.copy(pos);
    ring.mesh.position.y += water ? 0.12 : radius * 0.16;
    ring.mesh.rotation.x = water ? -Math.PI / 2 : -1.22;
    ring.mesh.material.color.set(water ? 0xe2fbff : source === 'choir' ? 0xffce36 : 0xffe6aa);
    ring.mesh.visible = true;
    for (let i = 0; i < count; i++) {
      const angle = i * 2.4;
      const speed = (0.45 + Math.random() * 0.55) * (water ? 3 * radius : 6 + radius * 2.8);
      const vertical = water
        ? Math.sqrt(radius) * (4 + Math.random() * 5)
        : speed * (0.15 + Math.random() * style.lift);
      const tint = water ? (i % 2 ? 0xffffff : 0x79dcff) : i % 3 ? 0xffbb39 : 0xfffada;
      this.emit(
        pos,
        Math.cos(angle) * speed,
        vertical,
        Math.sin(angle) * speed * (water ? 1 : 0.55),
        water ? 0.105 : 0.067,
        water ? 1.8 : 0.29 + Math.random() * 0.48,
        tint,
        PHYSICS.gravity,
        water,
      );
    }
  }

  reset() {
    for (const p of this.pool) p.life = 0;
    this.mesh.count = 0;
    for (const r of this.rings) r.mesh.visible = false;
  }

  update(dt, level) {
    for (const r of this.rings) {
      if (!r.mesh.visible) continue;
      r.age += dt;
      const u = Math.min(1, r.age / r.duration);
      r.mesh.scale.setScalar(r.radius * (1 - 0.85 * (1 - u) ** 3));
      r.mesh.material.opacity = 0.68 * (1 - u) ** 2;
      r.mesh.visible = u < 1;
    }
    let index = 0;
    for (const p of this.pool) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) continue;
      p.pos.addScaledVector(p.velocity, dt);
      p.pos.y -= 0.5 * p.gravity * dt * dt;
      p.velocity.y -= p.gravity * dt;
      if (p.water && p.velocity.y < 0 && p.pos.y <= level) {
        p.life = 0;
        continue;
      }
      const width = p.width * Math.min(1, (3 * p.life) / p.duration);
      this.shape.position.copy(p.pos);
      this.shape.quaternion.setFromUnitVectors(this.up, this.dir.copy(p.velocity).normalize());
      this.shape.scale.set(width, width * (1.4 + Math.min(5, p.velocity.length() * 0.21)), width);
      this.shape.updateMatrix();
      this.mesh.setMatrixAt(index, this.shape.matrix);
      this.mesh.setColorAt(index++, this.color.setHex(p.tint));
    }
    this.mesh.count = index;
    if (index) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
  }
}
