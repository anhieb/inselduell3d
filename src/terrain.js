import * as THREE from 'three';
import { themeFor } from './themes.js';

// ---------------------------------------------------------------------------
// Zerstörbares Terrain als 3D-Heightfield
//
// Idee: Ein Raster aus (nx+1) x (nz+1) Höhenwerten. Das Mesh ist ein dichtes
// Dreiecksgitter über diesen Werten. Eine Explosion ist eine Kugel, die aus dem
// Gelände "ausgeschnitten" wird: In jeder Spalte (x,z) innerhalb des Radius wird
// die Höhe auf den Kugelboden abgesenkt. Danach werden nur Positionen, Normalen
// und Farben der betroffenen Region neu berechnet - das Mesh wird nie neu gebaut.
//
// Einschränkung (bewusst): Ein Heightfield kennt keine Höhlen/Überhänge.
// Liegt Gelände über der Explosionskugel, wird es mit abgetragen.
// ---------------------------------------------------------------------------

/** Kleiner deterministischer Zufallsgenerator: gleicher Seed = gleiches Level. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// Höhenprofil vor Küstenabfall und Abflachung der Spiellinie.
function relief(profile, h, x, z, phase) {
  switch (profile) {
    case 'dunes':
      return h + 1.55 * Math.sin(0.245 * x + 0.17 * z + phase);
    case 'snow':
      return h + 2.3 * Math.pow(Math.cos(0.105 * x + phase), 6);
    case 'lagoon':
      return h - 3.6 * Math.exp(-(((x + 9 * Math.sin(phase)) / 12) ** 2)) + 1.35 * Math.cos(0.14 * x + phase);
    case 'caldera': {
      const radius = Math.hypot(x - 6 * Math.cos(phase), z + 4);
      return h + 5.4 * Math.exp(-(((radius - 17) / 7) ** 2)) - 3 * Math.exp(-((radius / 10) ** 2));
    }
    case 'mesa':
      return h + 1.85 * Math.tanh(3 * Math.sin(0.16 * x + phase + 0.04 * z));
    default:
      return h;
  }
}

/** Hash für Rauschen pro Gitterpunkt, liefert Werte in 0..1. */
function hash2(i, j) {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function makeNoise1D(rand, size = 256) {
  const table = Float32Array.from({ length: size }, () => rand());
  const at = (i) => table[((i % size) + size) % size];
  return (x) => {
    const xi = Math.floor(x);
    const t = x - xi;
    const s = t * t * (3 - 2 * t);
    return at(xi) + (at(xi + 1) - at(xi)) * s;
  };
}

function makeNoise2D(rand, size = 64) {
  const table = new Float32Array(size * size);
  for (let i = 0; i < table.length; i++) table[i] = rand();
  const at = (xi, zi) => table[(((zi % size) + size) % size) * size + (((xi % size) + size) % size)];
  return (x, z) => {
    const xi = Math.floor(x);
    const zi = Math.floor(z);
    const tx = x - xi;
    const tz = z - zi;
    const sx = tx * tx * (3 - 2 * tx);
    const sz = tz * tz * (3 - 2 * tz);
    const top = at(xi, zi) + (at(xi + 1, zi) - at(xi, zi)) * sx;
    const bottom = at(xi, zi + 1) + (at(xi + 1, zi + 1) - at(xi, zi + 1)) * sx;
    return top + (bottom - top) * sz;
  };
}

// Böschungswinkel: maximale Steilheit (tan) von Gelände, das an einen frischen Krater grenzt.
// 2.0 entspricht ca. 63 Grad. Steileres rutscht nach (siehe _collapse). Kleiner = flachere, größere Schalen.
export const MAX_SLOPE = 2.0;
const FORWARD = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
];
const BACKWARD = [
  [1, 1],
  [0, 1],
  [-1, 1],
  [1, 0],
];

/** Farben des aktuellen Themas als THREE.Color (siehe themes.js). */
function paletteOf(theme) {
  return Object.fromEntries(Object.entries(theme.palette).map(([k, v]) => [k, new THREE.Color(v)]));
}

export class Terrain {
  /**
   * @param {object} opts
   * @param {number} [opts.width=160]  Breite in Welteinheiten (X)
   * @param {number} [opts.depth=44]   Tiefe in Welteinheiten (Z) - die "dritte Dimension"
   * @param {number} [opts.cell=0.5]   Rasterweite
   * @param {number} [opts.floorY=-10] tiefste Stelle (Meeresboden), darunter wird nicht abgetragen
   * @param {number} [opts.waterLevel=0]
   * @param {number} [opts.seed=7]
   */
  constructor(opts = {}) {
    this.width = opts.width ?? 160;
    this.depth = opts.depth ?? 44;
    this.cell = opts.cell ?? 0.5;
    this.floorY = opts.floorY ?? -10;
    this.waterLevel = opts.waterLevel ?? 0;
    this.seed = 0; // Startwert der aktuellen Insel, gesetzt in generate()
    this.theme = themeFor('Wiese');
    this.palette = paletteOf(this.theme);

    this.nx = Math.round(this.width / this.cell); // Zellen in X
    this.nz = Math.round(this.depth / this.cell); // Zellen in Z
    this.vx = this.nx + 1; // Vertices in X
    this.vz = this.nz + 1; // Vertices in Z

    this.heights = new Float32Array(this.vx * this.vz);
    this.scorch = new Float32Array(this.vx * this.vz); // Ruß/Erde-Anteil je Vertex (0..1.5)
    this.heat = new Float32Array(this.vx * this.vz); // Glut je Vertex (1 = frisch, kühlt auf 0 ab)
    this._hot = new Set(); // nur diese Vertices müssen beim Abkühlen angefasst werden
    this._dirty = new Uint8Array(this.vx * this.vz); // Hilfsmarkierung für _collapse
    this._tmpColor = new THREE.Color();

    this.geometry = this._createGeometry();
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
    addHeatGlow(this.material);
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;

    this.generate(opts.seed ?? 7);
  }

  // ------------------------------------------------------------------ Aufbau

  _createGeometry() {
    const { vx, vz, nx, nz, cell } = this;
    const count = vx * vz;
    const positions = new Float32Array(count * 3);
    for (let j = 0; j < vz; j++) {
      for (let i = 0; i < vx; i++) {
        const k = j * vx + i;
        positions[k * 3] = -this.width / 2 + i * cell;
        positions[k * 3 + 2] = -this.depth / 2 + j * cell;
      }
    }
    // Zwei Dreiecke pro Zelle, Windung so, dass die Normale nach oben (+Y) zeigt
    const indices = new Uint32Array(nx * nz * 6);
    let p = 0;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const a = j * vx + i;
        const b = a + 1;
        const c = a + vx;
        const d = c + 1;
        indices[p++] = a;
        indices[p++] = c;
        indices[p++] = b;
        indices[p++] = b;
        indices[p++] = c;
        indices[p++] = d;
      }
    }
    const geometry = new THREE.BufferGeometry();
    const pos = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
    const nor = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const col = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', pos);
    geometry.setAttribute('normal', nor);
    geometry.setAttribute('color', col);
    // Glut als eigenes Vertex-Attribut: ein Wert pro Punkt, den der Shader als Leuchten ausgibt
    const heat = new THREE.BufferAttribute(this.heat, 1).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('heat', heat);
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    // Auch beim ersten vollständigen Upload sind die vorgemerkten Bereiche erledigt.
    for (const attr of [pos, nor, col, heat]) attr.onUpload(() => attr.clearUpdateRanges());
    return geometry;
  }

  /** Erzeugt ein neues Level. Gleicher Seed ergibt immer dasselbe Gelände. */
  /**
   * Thema setzen (Farben und Form). Wirkt ab dem nächsten generate().
   * @param {string} name Landschaft aus themes.js
   */
  setTheme(name) {
    this.theme = themeFor(name);
    this.palette = paletteOf(this.theme);
  }

  generate(seed = 1) {
    this.seed = seed;
    const { amp, rough } = this.theme.shape;
    const rand = mulberry32(seed);
    const n1 = makeNoise1D(rand);
    const n2 = makeNoise2D(rand);
    const waves = [0, 1, 2, 3].map((k) => ({
      amp: (5.5 / (k + 1)) * (0.7 + rand() * 0.6) * amp,
      freq: (0.05 + k * 0.045) * (0.8 + rand() * 0.4),
      phase: rand() * Math.PI * 2,
    }));
    const halfW = this.width / 2;
    const halfD = this.depth / 2;

    for (let j = 0; j < this.vz; j++) {
      for (let i = 0; i < this.vx; i++) {
        const x = -halfW + i * this.cell;
        const z = -halfD + j * this.cell;

        // 1) Profil entlang X: überlagerte Sinuswellen + Rauschen = Hügel und Täler
        let h = 9;
        for (const w of waves) h += w.amp * Math.sin(x * w.freq + w.phase);
        h += (n1(x * 0.35) - 0.5) * 3 * rough;

        // 2) Variation in Z, damit das Gelände wirklich dreidimensional wirkt
        h += (n2(x * 0.18, z * 0.35) - 0.5) * 2.4;

        h = relief(this.theme.shape.profile, h, x, z, waves[0].phase);
        // 2b) "Bühne": vor der Spiellinie (z > 0, Kameraseite) flacht das Gelände zu einer
        //     Wiese ab, dahinter (z < 0) steigt es leicht an. So verdecken keine Vordergrund-
        //     Hügel die Würmer, und der Hintergrund bekommt Tiefe.
        const front = smoothstep(1.5, 12, z);
        h += (Math.min(h, 2.5) - h) * front;
        h += smoothstep(2, 14, -z) * 2.5;

        // 3) Täler im Inneren abflachen, damit der Startbereich trocken bleibt
        if (h < 4) h = 4 - (4 - h) * 0.25;

        // 4) Inselform: zu den Rändern erst eine flache Strand-Schulter knapp unter Wasser
        //    (flache Hänge = runde Krater, grüne Optik), danach ein steiler Abfall in die Tiefe,
        //    der unter Wasser verschwindet.
        const ax = Math.abs(x);
        const az = Math.abs(z);
        // Buchten und abgerundete Enden außerhalb der Spiellinie. Die Wiese
        // behält ihr bisheriges Profil und alle Karten ihren tiefen Außenrand.
        let coastZ = az;
        if (this.theme.shape.profile !== 'meadow') {
          const frequency = this.theme.shape.profile === 'mesa' ? 0.24 : 0.13;
          const bays =
            2.3 +
            1.6 * Math.sin(x * frequency + waves[1].phase + Math.sign(z)) +
            1.1 * Math.cos(0.32 * x + waves[2].phase);
          coastZ += smoothstep(2, 11, az) * (bays + 4 * smoothstep(halfW - 40, halfW - 14, ax));
        }
        const shoulder = Math.max(smoothstep(halfW - 32, halfW - 14, ax), smoothstep(7, halfD - 3, coastZ));
        h = h * (1 - shoulder) + -1.5 * shoulder;
        const drop = Math.max(smoothstep(halfW - 14, halfW - 0.5, ax), smoothstep(halfD - 3, halfD - 0.5, az));
        h = h * (1 - drop) + this.floorY * drop;

        this.heights[j * this.vx + i] = h;
      }
    }
    this.scorch.fill(0);
    this.heat.fill(0);
    this._hot.clear();
    markRange(this.geometry.attributes.heat, 0, this.heat.length - 1);
    this._refresh(0, this.nx, 0, this.nz);
    // Krater und abrutschende Hänge senken das Gelände nur bis zum Boden.
    // Eine Hüllkugel um den gesamten Quader deckt auch spätere Krater ab.
    this.geometry.computeBoundingBox();
    const box = this.geometry.boundingBox;
    if (box) {
      box.min.y = Math.min(box.min.y, this.floorY);
      this.geometry.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      this.geometry.boundingSphere.radius += 1e-6; // Rundung an den äußeren Ecken abfangen
    }
  }

  setWaterLevel(y) {
    this.waterLevel = y;
    this._refresh(0, this.nx, 0, this.nz); // Strandfarbe hängt vom Wasserstand ab
  }

  // ----------------------------------------------------------------- Abfragen

  inBounds(x, z) {
    return Math.abs(x) <= this.width / 2 && Math.abs(z) <= this.depth / 2;
  }

  /** Bilineare Höhe an beliebiger Stelle. Außerhalb der Karte: Meeresboden. */
  heightAt(x, z) {
    const fx = (x + this.width / 2) / this.cell;
    const fz = (z + this.depth / 2) / this.cell;
    if (fx < 0 || fz < 0 || fx > this.nx || fz > this.nz) return this.floorY;
    const i = Math.min(Math.floor(fx), this.nx - 1);
    const j = Math.min(Math.floor(fz), this.nz - 1);
    const tx = fx - i;
    const tz = fz - j;
    const H = this.heights;
    const k = j * this.vx + i;
    const h00 = H[k];
    const h10 = H[k + 1];
    const h01 = H[k + this.vx];
    const h11 = H[k + this.vx + 1];
    return (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;
  }

  /** Oberflächen-Normale (zeigt nach oben), z.B. für Würmer auf Hängen. */
  normalAt(x, z) {
    const e = this.cell;
    const dhdx = (this.heightAt(x + e, z) - this.heightAt(x - e, z)) / (2 * e);
    const dhdz = (this.heightAt(x, z + e) - this.heightAt(x, z - e)) / (2 * e);
    return new THREE.Vector3(-dhdx, 1, -dhdz).normalize();
  }

  isSolid(x, y, z) {
    return y <= this.heightAt(x, z);
  }

  /**
   * Strahl gegen das Heightfield (Ray-Marching + Bisektion).
   * Bewusst selbst gebaut statt THREE.Raycaster: schnell, und immer aktuell nach Explosionen.
   * @returns {{point: THREE.Vector3, distance: number} | null}
   */
  raycast(origin, direction, maxDist = 600, step = 0.25) {
    const dir = direction.clone().normalize();
    const p = new THREE.Vector3();
    const at = (t) => p.copy(dir).multiplyScalar(t).add(origin);
    const inside = (q) => this.inBounds(q.x, q.z) && q.y <= this.heightAt(q.x, q.z);

    let prevT = 0;
    for (let t = 0; t <= maxDist; t += step) {
      if (inside(at(t))) {
        let lo = prevT;
        let hi = t;
        for (let n = 0; n < 14; n++) {
          const mid = (lo + hi) / 2;
          if (inside(at(mid))) hi = mid;
          else lo = mid;
        }
        return { point: at(hi).clone(), distance: hi };
      }
      prevT = t;
    }
    return null;
  }

  // -------------------------------------------------------------- Zerstörung

  /**
   * Schneidet eine Kugel (Mittelpunkt cx,cy,cz, Radius) aus dem Gelände.
   * @returns {{changed: boolean, removed: number}} removed = abgetragene Höhensumme (grobes Maß)
   */
  explode(cx, cy, cz, radius) {
    const { vx, nx, nz, cell, heights: H } = this;
    const halfW = this.width / 2;
    const halfD = this.depth / 2;
    const reach = radius * 1.7; // so weit reicht der Ruß-Effekt
    const i0 = Math.max(0, Math.floor((cx - reach + halfW) / cell));
    const i1 = Math.min(nx, Math.ceil((cx + reach + halfW) / cell));
    const j0 = Math.max(0, Math.floor((cz - reach + halfD) / cell));
    const j1 = Math.min(nz, Math.ceil((cz + reach + halfD) / cell));
    const r2 = radius * radius;

    let changed = false;
    let removed = 0;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const dx = -halfW + i * cell - cx;
        const dz = -halfD + j * cell - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r2) continue;
        // Halbe Höhe der Kugel über diesem Punkt; der Kugelboden ist die neue Oberfläche
        const s = Math.sqrt(r2 - d2);
        const rough = (hash2(i * 7 + 3, j * 13 + 5) - 0.5) * 0.3; // leicht zerklüftet
        const bottom = Math.max(this.floorY, cy - s + rough);
        const k = j * vx + i;
        if (H[k] > bottom) {
          removed += H[k] - bottom;
          H[k] = bottom;
          this._dirty[k] = 1;
          changed = true;
        }
      }
    }

    if (changed) {
      // Ruß/freigelegte Erde rund um den Krater (nur wenn wirklich Gelände getroffen wurde)
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const dx = -halfW + i * cell - cx;
          const dz = -halfD + j * cell - cz;
          const d = Math.sqrt(dx * dx + dz * dz);
          if (d < reach) {
            const k = j * vx + i;
            this.scorch[k] = Math.min(1.5, this.scorch[k] + 0.9 * (1 - d / reach));
          }
        }
      }
      // Glut: in der Kratermitte am heißesten, am Rand noch glimmend
      const glow = radius * 1.15;
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const dx = -halfW + i * cell - cx;
          const dz = -halfD + j * cell - cz;
          const d = Math.sqrt(dx * dx + dz * dz);
          if (d < glow) {
            const k = j * vx + i;
            this.heat[k] = Math.max(this.heat[k], Math.min(1, 1.25 - d / glow));
            this._hot.add(k);
          }
        }
      }
      markRange(this.geometry.attributes.heat, j0 * vx + i0, j1 * vx + i1);
      // Steile Kraterwände rutschen nach, danach das Mesh der ganzen betroffenen Region auffrischen
      // (Nachbarn mit, weil ihre Normalen von den geänderten Höhen abhängen)
      const w = radius * 3.2;
      const ci0 = Math.max(0, Math.floor((cx - w + halfW) / cell));
      const ci1 = Math.min(nx, Math.ceil((cx + w + halfW) / cell));
      const cj0 = Math.max(0, Math.floor((cz - w + halfD) / cell));
      const cj1 = Math.min(nz, Math.ceil((cz + w + halfD) / cell));
      removed += this._collapse(ci0, ci1, cj0, cj1);
      this._refresh(ci0 - 1, ci1 + 1, cj0 - 1, cj1 + 1);
    }
    return { changed, removed };
  }

  /**
   * Böschungswinkel: Gelände, das nach einer Explosion steiler als MAX_SLOPE neben dem
   * Krater steht, rutscht ab (wird auf die maximale Steilheit abgesenkt). So entstehen runde
   * Schalen statt senkrechter Schächte - ein Heightfield kennt ja keine Überhänge.
   * Verändert werden nur Vertices, die vom Krater "angesteckt" wurden (dirty); natürliche
   * Felswände in der Nähe bleiben unberührt.
   * Technik: Distanztransformation mit zwei Durchläufen (vorwärts/rückwärts) über 8 Nachbarn.
   * @returns {number} zusätzlich abgetragene Höhensumme
   */
  _collapse(i0, i1, j0, j1) {
    const { vx, cell, heights: H } = this;
    const dirty = this._dirty;
    const straight = MAX_SLOPE * cell;
    const diagonal = straight * Math.SQRT2;
    let removed = 0;

    for (let iter = 0; iter < 2; iter++) {
      for (const forward of [true, false]) {
        const neighbours = forward ? FORWARD : BACKWARD;
        const jStart = forward ? j0 : j1;
        const jEnd = forward ? j1 + 1 : j0 - 1;
        const iStart = forward ? i0 : i1;
        const iEnd = forward ? i1 + 1 : i0 - 1;
        const step = forward ? 1 : -1;
        for (let j = jStart; j !== jEnd; j += step) {
          for (let i = iStart; i !== iEnd; i += step) {
            const k = j * vx + i;
            for (const [di, dj] of neighbours) {
              const ni = i + di;
              const nj = j + dj;
              if (ni < i0 || ni > i1 || nj < j0 || nj > j1) continue;
              const n = nj * vx + ni;
              if (!dirty[n]) continue;
              const limit = H[n] + (di !== 0 && dj !== 0 ? diagonal : straight);
              if (H[k] > limit) {
                removed += H[k] - limit;
                H[k] = limit;
                dirty[k] = 1;
              }
            }
          }
        }
      }
    }
    for (let j = j0; j <= j1; j++) dirty.fill(0, j * vx + i0, j * vx + i1 + 1);
    return removed;
  }

  /**
   * Glut abkühlen lassen (exponentiell, Halbwertszeit ca. HEAT.halfLife Sekunden).
   * @returns {number} Anzahl noch glühender Punkte
   */
  coolDown(dt) {
    if (this._hot.size === 0) return 0;
    const f = Math.pow(0.5, dt / HEAT.halfLife);
    let first = this.heat.length,
      last = 0;
    for (const k of this._hot) {
      first = Math.min(first, k);
      last = Math.max(last, k);
      const h = this.heat[k] * f;
      if (h < 0.01) {
        this.heat[k] = 0;
        this._hot.delete(k);
      } else this.heat[k] = h;
    }
    markRange(this.geometry.attributes.heat, first, last);
    return this._hot.size;
  }

  // ------------------------------------------------------------ Mesh-Update

  /** Aktualisiert Position (Y), Normale und Farbe für einen rechteckigen Vertex-Bereich. */
  _refresh(i0, i1, j0, j1) {
    const { vx, nx, nz, cell, heights: H } = this;
    i0 = Math.max(0, i0);
    i1 = Math.min(nx, i1);
    j0 = Math.max(0, j0);
    j1 = Math.min(nz, j1);
    const pos = this.geometry.attributes.position;
    const nor = this.geometry.attributes.normal;
    const col = this.geometry.attributes.color;
    const c = this._tmpColor;

    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const k = j * vx + i;
        const h = H[k];
        pos.setY(k, h);

        // Normale aus zentralen Differenzen der Nachbarhöhen (glatt, ohne computeVertexNormals)
        const il = Math.max(i - 1, 0);
        const ir = Math.min(i + 1, nx);
        const jd = Math.max(j - 1, 0);
        const ju = Math.min(j + 1, nz);
        const dhdx = (H[j * vx + ir] - H[j * vx + il]) / ((ir - il) * cell);
        const dhdz = (H[ju * vx + i] - H[jd * vx + i]) / ((ju - jd) * cell);
        const inv = 1 / Math.sqrt(dhdx * dhdx + 1 + dhdz * dhdz);
        nor.setXYZ(k, -dhdx * inv, inv, -dhdz * inv);

        this._colorFor(c, i, j, h, inv, this.scorch[k]);
        col.setXYZ(k, c.r, c.g, c.b);
      }
    }
    for (const attr of [pos, nor, col]) markRange(attr, j0 * vx + i0, j1 * vx + i1);
  }

  /** Vertexfarbe aus Höhe, Steigung und Ruß: Gras, Strand, Fels, Krater. */
  _colorFor(out, i, j, h, ny, scorch) {
    out.copy(this.palette.grassA).lerp(this.palette.grassB, hash2(i, j));
    // Strand in Wassernähe, darunter Meeresboden
    out.lerp(this.palette.sand, 1 - smoothstep(this.waterLevel + 0.2, this.waterLevel + 2.0, h));
    out.lerp(this.palette.seabed, (1 - smoothstep(this.waterLevel - 3, this.waterLevel, h)) * 0.6);
    // Steile Hänge: Erde/Fels (erst ab ca. 40 Grad, flachere Hänge bleiben grün)
    out.lerp(this.palette.rock, smoothstep(0.22, 0.55, 1 - ny));
    // Tiefer Meeresboden verschwimmt mit dem Wasser, damit keine Kante durchscheint
    out.lerp(this.palette.deep, smoothstep(this.waterLevel - 0.4, this.waterLevel - 5, h));
    // Krater: freigelegte Erde, innen verrußt
    const s = Math.min(1, scorch);
    out.lerp(this.palette.dirt, Math.min(1, s * 1.4));
    out.lerp(this.palette.soot, smoothstep(0.55, 1.0, s) * 0.65);
    return out;
  }
}

/** Glut-Einstellungen */
export const HEAT = {
  halfLife: 2.5, // Sekunden, bis die Glut halb so hell ist
  intensity: 4.0, // Helligkeit über 1: der Bloom-Effekt lässt die Glut leuchten
};

/**
 * Erweitert das Standard-Material von three.js um Glut, ohne einen eigenen Shader zu schreiben.
 * onBeforeCompile bekommt den fertigen Shader-Quelltext und darf ihn vor dem Übersetzen ändern:
 *   Vertex-Shader:   liest das Attribut "heat" und gibt es an den Fragment-Shader weiter
 *   Fragment-Shader: addiert ein orange-rotes Leuchten zur Eigenleuchtkraft (emissive)
 * Licht, Schatten und Nebel des Standard-Materials bleiben dabei vollständig erhalten.
 * (Kommentare im GLSL-Code bleiben ASCII.)
 * @param {THREE.MeshStandardMaterial} material
 */
function addHeatGlow(material) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uHeatIntensity = { value: HEAT.intensity };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float heat;\nvarying float vHeat;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHeat = heat;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vHeat;\nuniform float uHeatIntensity;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        // heisse Stellen gelb-orange, abkuehlende dunkelrot; quadratisch, damit die Glut schnell verblasst
        vec3 glowColor = mix(vec3(0.9, 0.1, 0.02), vec3(1.0, 0.55, 0.15), vHeat);
        totalEmissiveRadiance += glowColor * vHeat * vHeat * uHeatIntensity;`,
      );
  };
}

// Ein zusammenhängender Upload pro Attribut. Mehrere Änderungen vor dem
// nächsten Rendern zusammenfassen, auch wenn die Insel gerade unsichtbar ist.
function markRange(attribute, first, last) {
  const start = first * attribute.itemSize,
    end = (last + 1) * attribute.itemSize;
  const pending = attribute.updateRanges[0];
  if (pending) {
    const limit = Math.max(end, pending.start + pending.count);
    pending.start = Math.min(start, pending.start);
    pending.count = limit - pending.start;
  } else attribute.addUpdateRange(start, end - start);
  attribute.needsUpdate = true;
}
