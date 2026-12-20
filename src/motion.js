// Nur lokale Posen. Alle Zeiten sind Spielsekunden, auch in Zeitlupe.
const recoil = new Map([
  ['bazooka', 1],
  ['homing', 0.75],
  ['shotgun', 1.22],
]);
const clamp = (x) => Math.max(0, Math.min(1, x));

export function throwable(id) {
  return id === 'grenade' || id === 'choir';
}

export class Motion {
  constructor(w) {
    this.x = w.pos.x;
    this.grounded = w.onGround;
    this.phase = 0;
    this.walking = false;
    this.stride = 0;
    this.fallSpeed = 0;
    this.landing = 0;
    this.startle = 0;
    this.action = '';
    this.elapsed = 0;
    this.cheerTime = 0;
    this.defeat = 0;
    this.kick = 0;
    this.release = 0;
    this.lift = 0;
    this.bend = 0;
    this.jump = 0;
    this.walk = 0;
    this.cheer = 0;
  }
  fire(id) {
    this.action = id;
    this.elapsed = 0;
  }
  blast(distance, radius) {
    if (!(radius > 0)) return;
    this.startle = Math.max(this.startle, clamp(1 - distance / (radius * 2.7)));
  }
  update(w, dt, won, reduce) {
    const distance = Math.abs(w.pos.x - this.x);
    this.x = w.pos.x;
    this.walking = w.walking && distance > 1e-5;
    // Schritte folgen dem zurückgelegten Weg, auch bei schwankender Bildrate.
    if (this.walking) this.phase += Math.min(distance, 0.5) * 3.6;
    this.stride += ((this.walking ? 1 : 0) - this.stride) * (1 - Math.exp(-16 * dt));
    if (!w.onGround) this.fallSpeed = Math.max(this.fallSpeed, -w.vel.y);
    else if (!this.grounded) {
      this.landing = clamp(this.fallSpeed / 10);
      this.fallSpeed = 0;
    }
    this.grounded = w.onGround;
    const down = w.hp <= 0 && !won;
    this.defeat += ((down ? 1 : 0) - this.defeat) * (1 - Math.exp(-6 * dt));
    this.cheerTime = won ? this.cheerTime + dt : 0;
    this.elapsed += dt;
    if (this.elapsed >= 0.36 || !w.onGround || down || won || reduce) this.action = '';
    if (reduce) {
      this.landing = this.startle = this.stride = 0;
    }
    this.walk = this.stride * Math.sin(this.phase);
    this.jump = reduce || w.onGround ? 0 : Math.tanh(w.vel.y / 7);
    this.cheer = won && !reduce ? Math.max(0, Math.sin(this.cheerTime * 7)) ** 2 : 0;
    this.kick = (recoil.get(this.action) ?? 0) * Math.max(0, 1 - this.elapsed / 0.28) ** 2;
    this.release = throwable(this.action) ? (1 - this.elapsed / 0.36) ** 2 : 0;
    this.lift = 0.12 * this.jump - 0.21 * this.landing - 0.14 * this.startle - 0.31 * this.defeat + 0.044 * this.walk;
    this.bend = 0.12 * this.release - 0.105 * this.kick - 0.11 * this.startle + 0.15 * this.defeat;
    this.landing *= Math.exp(-12 * dt);
    this.startle *= Math.exp(-7 * dt);
  }
}
