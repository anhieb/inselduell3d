import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Sichtbarer Wind: Blätter und Staubflocken treiben in Windrichtung.
//
// Alle Teilchen stecken in EINEM THREE.Points-Objekt (ein Draw-Call). Sie leben in
// einem Kasten rund um den Blickpunkt der Kamera. Wer den Kasten verlässt, taucht
// auf der anderen Seite wieder auf ("wrap-around"), so braucht es nie neue Teilchen.
//
// Geschwindigkeit = Wind * Faktor. Bei Windstille schweben die Teilchen nur leicht.
// Die Bewegungslogik (update) braucht keinen Browser und ist deshalb testbar.
// ---------------------------------------------------------------------------

const BOX = { halfX: 55, minY: 1, maxY: 26, minZ: -14, maxZ: 10 };
const SPEED_PER_WIND = 3.2; // Einheiten/s pro Windstärke-Einheit
const COLORS = ['#e8f2d0', '#c9df8a', '#d7b56d', '#f4f1e6'];

/** Weiche, runde Punkt-Textur (nur im Browser verfügbar). */
function softDot() {
  if (typeof document === 'undefined') return null;
  const s = 32;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  if (!g) throw new Error('Canvas 2D wird von diesem Browser nicht unterstützt');
  const grad = g.createRadialGradient(s / 2, s / 2, 1, s / 2, s / 2, s / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.6)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class WindParticles {
  /**
   * @param {number} [count]
   * @param {() => number} [rand] Zufallsgenerator (für Tests deterministisch)
   */
  constructor(count = 260, rand = Math.random) {
    this.count = count;
    this.centerX = 0;
    this.time = 0;
    this._rand = rand;
    this._phase = new Float32Array(count); // für das leichte Auf und Ab
    this._speed = new Float32Array(count); // jedes Teilchen etwas anders schnell (wirkt natürlicher)

    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rand() * 2 - 1) * BOX.halfX;
      pos[i * 3 + 1] = BOX.minY + rand() * (BOX.maxY - BOX.minY);
      pos[i * 3 + 2] = BOX.minZ + rand() * (BOX.maxZ - BOX.minZ);
      this._phase[i] = rand() * Math.PI * 2;
      this._speed[i] = 0.7 + rand() * 0.6;
      c.set(COLORS[(rand() * COLORS.length) | 0]);
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.positions = pos;
    this.mesh = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        size: 0.32,
        map: softDot(),
        vertexColors: true,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  /**
   * @param {number} dt
   * @param {number} wind aktueller Wind (negativ = nach links)
   * @param {number} centerX x-Position, um die herum die Teilchen schweben (Blickpunkt der Kamera)
   */
  update(dt, wind, centerX = 0) {
    this.time += dt;
    // Kasten folgt der Kamera; die Teilchen bleiben dabei an ihrer Weltposition
    this.centerX = centerX;
    const p = this.positions;
    const base = wind * SPEED_PER_WIND;
    const w = BOX.halfX * 2;
    for (let i = 0; i < this.count; i++) {
      const k = i * 3;
      const ph = this._phase[i];
      // Bewegung: Wind + leichtes Schweben (auch bei Windstille lebendig)
      p[k] += (base * this._speed[i] + Math.sin(this.time * 0.7 + ph) * 0.35) * dt;
      p[k + 1] += Math.sin(this.time * 1.3 + ph * 2) * 0.45 * dt;
      p[k + 2] += Math.cos(this.time * 0.9 + ph) * 0.2 * dt;
      // Wrap-around: links raus -> rechts rein (und umgekehrt), relativ zum Kastenmittelpunkt
      let rel = p[k] - centerX;
      if (rel > BOX.halfX) rel -= w;
      else if (rel < -BOX.halfX) rel += w;
      p[k] = centerX + rel;
      if (p[k + 1] < BOX.minY) p[k + 1] = BOX.maxY;
      else if (p[k + 1] > BOX.maxY) p[k + 1] = BOX.minY;
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
  }

  /** Bei Nacht dunkler (sonst leuchten die Teilchen unnatürlich). */
  setLightLevel(level) {
    this.mesh.material.color.setScalar(0.35 + 0.65 * level);
  }
}

export { BOX as WIND_BOX, SPEED_PER_WIND };
