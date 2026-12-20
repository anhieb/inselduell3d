import { previewPath } from './launcher.js';
import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Zielhilfe: Fadenkreuz in Zielrichtung, ein Kraftbalken, der beim Halten
// der Leertaste wächst (Farbe von Gelb nach Rot), und eine gepunktete
// Flugbahn-Vorschau für die ersten Flugmeter.
// ---------------------------------------------------------------------------

function crosshairTexture() {
  const s = 64;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  if (!g) throw new Error('Canvas 2D wird von diesem Browser nicht unterstützt');
  g.strokeStyle = '#ff3b30';
  g.lineWidth = 5;
  g.beginPath();
  g.arc(s / 2, s / 2, 20, 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = 4;
  for (const [x1, y1, x2, y2] of [
    [32, 2, 32, 18],
    [32, 46, 32, 62],
    [2, 32, 18, 32],
    [46, 32, 62, 32],
  ]) {
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const AIM_DISTANCE = 4; // Abstand des Fadenkreuzes vom Wurm
const BAR_LENGTH = 3.6; // Länge des Kraftbalkens bei voller Kraft
const MAX_DOTS = 24;

/** Runde, weiche Punkt-Textur für die Flugbahn-Vorschau. */
function dotTexture() {
  const s = 32;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  if (!g) throw new Error('Canvas 2D wird von diesem Browser nicht unterstützt');
  g.fillStyle = 'rgba(0,0,0,0.55)'; // dunkler Rand, damit die Punkte auch vor hellem Himmel sichtbar sind
  g.beginPath();
  g.arc(s / 2, s / 2, 15, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(s / 2, s / 2, 11, 0, Math.PI * 2);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const LOW = new THREE.Color('#ffd34d');
const HIGH = new THREE.Color('#ff2a1a');

export class AimIndicator {
  constructor(scene) {
    this.crosshair = new THREE.Sprite(
      // sizeAttenuation: false -> immer gleich groß auf dem Bildschirm, egal wie weit die Kamera weg ist
      new THREE.SpriteMaterial({
        map: crosshairTexture(),
        depthTest: false,
        transparent: true,
        sizeAttenuation: false,
      }),
    );
    this.crosshair.scale.setScalar(0.055);
    this.crosshair.renderOrder = 10;

    // Zylinder mit Basis im Ursprung, läuft entlang +Y; wird in Zielrichtung gedreht und in Y skaliert
    const geo = new THREE.CylinderGeometry(0.32, 0.1, 1, 12).translate(0, 0.5, 0);
    this.bar = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({ color: LOW, depthTest: false, transparent: true, opacity: 0.9 }),
    );
    this.bar.renderOrder = 10;

    // Flugbahn-Vorschau: Punktwolke mit fester Bildschirmgröße, Punkte werden nach hinten blasser
    const dotGeo = new THREE.BufferGeometry();
    dotGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(MAX_DOTS * 3), 3).setUsage(THREE.DynamicDrawUsage),
    );
    const colors = new THREE.BufferAttribute(new Float32Array(MAX_DOTS * 3), 3);
    for (let i = 0; i < MAX_DOTS; i++) {
      const fade = 1 - (i / MAX_DOTS) * 0.5;
      colors.setXYZ(i, fade, 0.83 * fade, 0.3 * fade);
    }
    dotGeo.setAttribute('color', colors);
    this.path = makePreview();
    this.dots = new THREE.Points(
      dotGeo,
      new THREE.PointsMaterial({
        size: 11,
        map: dotTexture(),
        sizeAttenuation: false,
        vertexColors: true,
        depthTest: false,
        transparent: true,
        alphaTest: 0.05,
      }),
    );
    this.dots.frustumCulled = false;
    this.dots.renderOrder = 10;

    scene.add(this.crosshair, this.bar, this.dots);
    this.hide();
  }

  hide() {
    this.crosshair.visible = false;
    this.bar.visible = false;
    this.dots.visible = false;
  }

  showPath(worm, weapon, power, terrain) {
    if (worm.team.ai) {
      this.dots.visible = false;
      return;
    }
    const points = this.path(worm, weapon, power, terrain);
    this.dots.visible = points.length > 0;
    if (this.lastPoints === points) return;
    this.lastPoints = points;
    const n = Math.min(points.length, MAX_DOTS);

    if (!n) return;
    const pos = this.dots.geometry.attributes.position;

    for (let i = 0; i < n; i++) {
      pos.setXYZ(i, points[i].x, points[i].y, points[i].z);
    }
    this.dots.geometry.setDrawRange(0, n);
    pos.needsUpdate = true;
  }

  /**
   * @param {import('./worm.js').Worm} worm
   * @param {number} power 0..1 (0 = nicht am Aufladen)
   */
  show(worm, power) {
    const origin = worm.center;
    const dir = worm.aimDir();
    this.crosshair.visible = true;
    this.crosshair.position.copy(origin).addScaledVector(dir, AIM_DISTANCE);

    this.bar.visible = power > 0;
    if (power > 0) {
      this.bar.position.copy(origin).addScaledVector(dir, 0.8);
      this.bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      this.bar.scale.set(0.6 + power * 0.8, Math.max(0.05, power * BAR_LENGTH), 0.6 + power * 0.8);
      this.bar.material.color.copy(LOW).lerp(HIGH, power);
    }
  }
}

// Nur die letzte Kurve behalten. Die Vorschau berücksichtigt wie bisher
// weder den Wind noch andere Figuren. Die Spiellogik bleibt unabhängig.
export function makePreview() {
  let last;
  return (worm, weapon, power, terrain) => {
    const { x, y, z } = worm.pos;
    const { aim, facing } = worm;
    const { waterLevel } = terrain;
    const version = terrain.geometry.attributes.position.version;
    if (
      last &&
      last.weapon === weapon &&
      last.power === power &&
      last.terrain === terrain &&
      last.version === version &&
      last.waterLevel === waterLevel &&
      last.aim === aim &&
      last.facing === facing &&
      last.x === x &&
      last.y === y &&
      last.z === z &&
      last.min === weapon.minSpeed &&
      last.max === weapon.maxSpeed
    )
      return last.points;
    const points = previewPath(worm, weapon, power, terrain);
    last = {
      weapon,
      power,
      terrain,
      version,
      waterLevel,
      aim,
      facing,
      x,
      y,
      z,
      min: weapon.minSpeed,
      max: weapon.maxSpeed,
      points,
    };
    return points;
  };
}
