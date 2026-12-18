import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from './terrain.js';

// Statische Teile zu einer einzigen Geometrie zusammenfassen. Kein Zugriff
// auf den Zufallszustand des Spiels, keine Schatten auf der Spielfläche.
export function archipelago(scene) {
  const islands = new T.Group();
  islands.name = 'Archipel';
  scene.add(islands);
  const rng = mulberry32(1849);
  const parts = [];
  function part(geometry, x, y, z, color) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.translate(x, y, z);
    g.deleteAttribute('uv');
    g.computeVertexNormals();
    const colors = new T.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3);
    const tint = new T.Color(color);
    for (let i = 0; i < colors.count; i++) colors.setXYZ(i, tint.r, tint.g, tint.b);
    g.setAttribute('color', colors);
    parts.push(g);
  }
  function hill(x, z, width, height, depth, far) {
    const points = [];
    const n = 19;
    const rim = Array.from({ length: n }, () => 0.83 + 0.28 * rng());
    let last = [];
    for (const [r, h] of [
      [1, -0.16],
      [0.94, 0.09],
      [0.65, 0.53],
      [0.31, 0.84],
      [0, 1],
    ]) {
      const row = [];
      for (let i = 0; i < n; i++) {
        const a = (i * 2 * Math.PI) / n;
        row.push([
          Math.cos(a) * r * width * rim[i] + width * 0.22 * h,
          (h + r * (rng() - 0.5) * 0.24) * height,
          Math.sin(a) * r * depth * rim[i],
        ]);
      }
      if (last.length) {
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          points.push(...last[i], ...row[i], ...last[j]);
          if (r) points.push(...row[i], ...row[j], ...last[j]);
        }
      }
      last = row;
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(points, 3));
    part(g, x, 0, z, far ? 0x5886a0 : 0x397d75);
    const c = g.attributes.color;
    for (let i = 0; i < c.count; i += 3) {
      const high = g.attributes.position.getY(i + 1) / height;
      const color = new T.Color(far ? (high > 0.8 ? 0x9dbbc9 : 0x547e9a) : high > 0.5 ? 0x659861 : 0x346d70);
      color.multiplyScalar(0.87 + rng() * 0.16);
      for (let k = i; k < i + 3; k++) c.setXYZ(k, color.r, color.g, color.b);
    }
  }
  for (let i = 0; i < 17; i++) {
    const a = (i * 2 * Math.PI) / 17;
    const r = 240 + 22 * rng();
    hill(r * Math.sin(a), -r * Math.cos(a), 24 + rng() * 33, 12 + 23 * rng(), 26, true);
  }
  for (const [x, z, w, h] of [
    [-84, -133, 39, 22],
    [-54, -131, 22, 12],
    [75, -148, 31, 16],
    [100, -145, 27, 26],
    [-151, -24, 36, 28],
    [167, 0, 42, 19],
    [109, 115, 55, 26],
    [-32, 152, 42, 24],
    [-128, 83, 34, 32],
  ])
    hill(x * 1.22, z * 1.22, w * 0.91, h * 0.57, 18, false);

  // Leuchtturm auf einer kleinen vorgelagerten Felsinsel
  const x = -57,
    z = -143;
  hill(x - 2, z, 15, 5, 9, false);
  const band = (y, top, base, h, color) => part(new T.CylinderGeometry(top, base, h, 12), x, y, z, color);
  band(6, 1.55, 2, 6, 0xffefd2);
  band(10, 1.39, 1.55, 2, 0xd94730);
  band(12, 1.23, 1.39, 2, 0xffefd2);
  band(13.2, 1.9, 1.9, 0.45, 0x35485c);
  band(15.7, 0.1, 1.9, 1.4, 0xc93225);
  const lantern = new T.Mesh(
    new T.CylinderGeometry(1.13, 1.13, 1.7, 10),
    new T.MeshBasicMaterial({ color: 0xffe6a3, toneMapped: false, fog: false }),
  );
  lantern.position.set(x, 14.2, z);
  const land = new T.Mesh(mergeGeometries(parts), new T.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  islands.add(land, lantern);
  for (const p of parts) p.dispose();

  // Ein kleines Segelboot mit zwei verschieden großen Segeln
  parts.length = 0;
  part(new T.CylinderGeometry(1, 0.63, 0.95, 8).scale(3, 1, 1), 0, 0.38, 0, 0x7d4031);
  part(new T.BoxGeometry(0.12, 7, 0.12), 0, 4, 0, 0x59453a);
  const sail = (w, h, color) => {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute([0, 1.2, 0, w, 1.2, 0, 0, h, 0], 3));
    part(g, 0, 0, 0, color);
  };
  sail(-2.8, 7.3, 0xfff1cf);
  sail(2.4, 6, 0xff7742);
  const boat = new T.Mesh(
    mergeGeometries(parts),
    new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }),
  );
  islands.add(boat);
  for (const p of parts) p.dispose();

  const wings = new T.BufferGeometry();
  const vertices = new T.Float32BufferAttribute(new Float32Array(5 * 6 * 3), 3);
  wings.setAttribute('position', vertices);
  const birds = new T.Mesh(wings, new T.MeshBasicMaterial({ color: 0x284456, side: T.DoubleSide }));
  birds.frustumCulled = false;
  islands.add(birds);
  const fill = new T.HemisphereLight(0xbdd7ff, 0x887cb1, 0);
  islands.add(fill);
  let time = 0;
  return function update(enabled, camera, water, dt, night, reduced, sunlight) {
    islands.visible = enabled;
    if (!enabled) return;
    fill.intensity = (1 - sunlight) * (1.36 - 0.47 * night);
    if (!reduced) time += dt;
    // Gedämpfte Parallaxe hält Kulissen auch bei maximalem Zoom hinter den Figuren.
    const distance = Math.hypot(camera.position.x, camera.position.z);
    const spread = 1 + Math.max(0, distance - 80) / 130;
    islands.scale.set(spread, 1, spread);
    islands.position.set(0.46 * camera.position.x, water, 0.46 * camera.position.z);
    boat.position.set(21 + 18 * Math.sin(0.033 * time), 0.09 * Math.sin(time * 1.6), -122);
    boat.rotation.z = 0.041 * Math.sin(time * 1.6);
    lantern.material.color.setScalar(1 + night * (reduced ? 1 : 1.6 + 0.7 * Math.sin(time * 1.3)));
    lantern.material.color.b *= 0.18;
    lantern.material.color.g *= 0.64;
    birds.visible = night < 0.65;
    birds.position.set(54 * Math.sin(0.055 * time + 0.38), 16 + 2 * Math.sin(0.17 * time), -88);
    for (let i = 0; i < 5; i++) {
      const bx = -i * 2.7,
        by = Math.sin(i * 4) * 1.6,
        bz = i * 1.5;
      const flap = 0.62 * Math.sin(4 * time + i * 3);
      for (let k = 0; k < 2; k++) {
        const s = k ? 1 : -1,
          j = i * 6 + k * 3;
        vertices.setXYZ(j, bx, by, bz);
        vertices.setXYZ(j + 1, bx + s * 0.78, by + 0.33 + flap * 0.35, bz + 0.2);
        vertices.setXYZ(j + 2, bx + s * 1.54, by + flap, bz - 0.15);
      }
    }
    vertices.needsUpdate = true;
  };
}
