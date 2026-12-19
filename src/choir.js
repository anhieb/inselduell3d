import * as THREE from 'three';
import { PHYSICS } from './physics.js';
import { disposeTree } from './dispose.js';

export const CHOIR_FUSE = 3;

// Gleiche Flugbahn für KI und Spiel. Die KI benötigt nur den Haftpunkt.
function fly(s, dt, terrain, gravity) {
  const steps = Math.max(1, Math.ceil(dt / PHYSICS.substep - 1e-9));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    s.vel.y -= gravity * h;
    s.pos.addScaledVector(s.vel, h);
    const ground = terrain.heightAt(s.pos.x, 0);
    if (Math.abs(s.pos.x) > terrain.width / 2 + 40) return { type: 'out', point: s.pos.clone() };
    if (s.pos.y <= terrain.waterLevel && ground <= terrain.waterLevel) {
      s.pos.y = terrain.waterLevel;
      return { type: 'water', point: s.pos.clone() };
    }
    if (s.pos.y <= ground) {
      s.pos.y = ground;
      s.vel.set(0, 0, 0);
      s.remaining = CHOIR_FUSE - (steps - i - 1) * h;
      break;
    }
  }
  return null;
}

export function simulateChoir(pos, vel, terrain, gravity = PHYSICS.gravity) {
  const s = { pos: pos.clone(), vel: vel.clone(), remaining: Infinity };
  for (let i = 0; i < 600; i++) {
    const result = fly(s, 1 / 30, terrain, gravity);
    if (result) return result;
    if (Number.isFinite(s.remaining)) return { type: 'explode', point: s.pos };
  }
  return { type: 'out', point: s.pos };
}

export class ChoirBomb {
  constructor(pos, vel) {
    this.pos = pos.clone();
    this.vel = vel.clone();
    this.remaining = Infinity;
    this.age = 0;
    this.mesh = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(0.27, 24, 16),
      new THREE.MeshStandardMaterial({ color: 0x303268, metalness: 0.4, roughness: 0.32 }),
    );
    body.castShadow = true;
    const gold = new THREE.MeshBasicMaterial({ color: 0xffd457 });
    this.halo = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.026, 8, 32), gold);
    this.halo.rotation.x = Math.PI / 2;
    this.halo.position.y = 0.38;
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.025, 8, 32), gold);
    belt.rotation.x = Math.PI / 2;
    this.mesh.add(body, belt, this.halo);
    this.mesh.position.copy(pos);
  }
  get timeLeft() {
    return Number.isFinite(this.remaining) ? Math.max(0, this.remaining) : undefined;
  }
  update(dt, terrain, _wind = 0, gravity = PHYSICS.gravity) {
    this.age += dt;
    if (this.timeLeft === undefined) {
      const result = fly(this, dt, terrain, gravity);
      if (result) return result;
    } else this.remaining -= dt;
    this.mesh.position.copy(this.pos);
    this.mesh.position.y += 0.27;
    this.halo.scale.setScalar(1 + 0.18 * Math.sin(this.age * 12));
    return this.remaining <= 1e-9 ? { type: 'explode', point: this.pos.clone() } : null;
  }
  dispose() {
    disposeTree(this.mesh);
  }
}
