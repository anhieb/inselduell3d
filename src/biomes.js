import * as T from 'three';
import { mulberry32 } from './terrain.js';

// Gefalteter Palmwedel, vom Kronenansatz bis zur abgesenkten Spitze.
function frond() {
  const vertices = [],
    faces = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6,
      w = 0.44 * Math.sin(Math.PI * t);
    for (const side of [-1, 0, 1]) vertices.push(2.4 * t, 2.8 * t - 3.4 * t * t - Math.abs(side) * w * 0.45, side * w);
    if (i) for (let k = i * 3 - 3; k < i * 3 - 1; k++) faces.push(k, k + 1, k + 3, k + 1, k + 4, k + 3);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  g.setIndex(faces);
  g.computeVertexNormals();
  return g;
}

// Rein visuelle Instanzen mit eigenem Zufallsstrom. Pro Insel dieselben Anker,
// auch wenn ein Krater einzelne Standorte entfernt.
export function biomes(scene, terrain) {
  const group = new T.Group();
  group.name = 'Inseldekoration';
  scene.add(group);
  const material = new T.MeshStandardMaterial({ flatShading: true, roughness: 0.93, side: T.DoubleSide });
  /** @param {T.Material} mat */
  function batch(geometry, n, mat = material) {
    const mesh = new T.InstancedMesh(geometry, mat, n);
    mesh.receiveShadow = true;
    mesh.castShadow = mat === material;
    group.add(mesh);
    return mesh;
  }
  const stone = batch(new T.DodecahedronGeometry(1), 600);
  const stem = batch(new T.CylinderGeometry(0.8, 1, 1, 7), 400);
  const tip = batch(new T.ConeGeometry(1, 1, 7), 500);
  const leaf = batch(frond(), 600);
  const ember = batch(new T.OctahedronGeometry(1), 350, new T.MeshBasicMaterial({ color: 0xffffff }));
  const batches = [stone, stem, tip, leaf, ember];
  const pose = new T.Object3D(),
    tint = new T.Color();
  let version = -1;
  return (enabled) => {
    const profile = terrain.theme.shape.profile;
    group.visible = enabled && profile !== 'meadow';
    if (!group.visible || version === terrain.geometry.attributes.position.version) return;
    version = terrain.geometry.attributes.position.version;
    for (const mesh of batches) mesh.count = 0;
    const rand = mulberry32(terrain.seed ^ 8951);
    for (let i = 0; i < 370; i++) {
      const tall = i < 70;
      const x = (rand() - 0.5) * terrain.width,
        z = tall ? -5 - rand() * 11 : (rand() - 0.5) * terrain.depth;
      const size = 0.7 + 0.57 * rand(),
        yaw = rand() * Math.PI * 2,
        c = rand();
      const y = terrain.heightAt(x, z);
      if (
        Math.abs(z) < 2 ||
        y < terrain.waterLevel + (tall ? 1.35 : 0.28) ||
        terrain.normalAt(x, z).y < (tall ? 0.78 : 0.58)
      )
        continue;
      const k =
        Math.round((z + terrain.depth / 2) / terrain.cell) * terrain.vx +
        Math.round((x + terrain.width / 2) / terrain.cell);
      if (terrain.scorch[k] > 0.025) continue;
      function piece(mesh, dx, dy, w, h, d, color, angle = yaw, tilt = 0) {
        pose.position.set(x + dx * size, y + dy * size, z);
        pose.scale.set(w * size, h * size, d * size);
        pose.rotation.set(0, angle, tilt, 'ZYX');
        pose.updateMatrix();
        mesh.setMatrixAt(mesh.count, pose.matrix);
        mesh.setColorAt(mesh.count++, tint.set(color));
      }
      if (!tall) {
        if (profile === 'caldera' && c < 0.33) piece(ember, 0, 0.03, 0.45, 0.12, 0.17, 0xff6821);
        else
          piece(
            stone,
            0,
            0,
            0.24 + c * 0.39,
            0.14 + c * 0.39,
            0.4,
            c < 0.5 ? terrain.theme.palette.rock : terrain.theme.palette.sand,
            yaw,
            (c - 0.5) * 0.84,
          );
        continue;
      }
      switch (profile) {
        case 'lagoon': {
          const lean = c > 0.5 ? 0.54 : -0.54;
          piece(stem, lean / 2, 1.56, 0.19, 3.8, 0.19, 0x966134, 0, -lean / 3.8);
          for (let j = 0; j < 8; j++)
            piece(
              leaf,
              lean,
              3.39,
              0.87 + c * 0.25,
              j % 2 ? 0.54 : 1,
              0.84 + c * 0.35,
              j % 2 ? 0x80bc38 : 0x238344,
              yaw + (j * Math.PI) / 4,
            );
          piece(stone, lean, 3.24, 0.32, 0.3, 0.3, 0x835022);
          break;
        }
        case 'snow':
          if (c < 0.18) {
            piece(tip, 0, 0.8, 0.67, 2.7, 0.74, 0x98d9ef, yaw, 0.24);
            break;
          }
          piece(stem, 0, 0.45, 0.19, 1.6, 0.19, 0x58443a);
          for (let j = 0; j < 3; j++) {
            const r = 1.28 - j * 0.26;
            piece(tip, 0, 1.57 + j * 0.86, r, 2, r, j === 0 ? 0x143e42 : 0x236457);
            piece(tip, 0, 1.86 + j * 0.86, r * 0.92, 1.83, r * 0.92, 0xf6fdff);
          }
          break;
        case 'dunes':
          if (c < 0.35) {
            piece(stone, 0, 0.45, 1.42, 1.18, 0.85, 0xbd663d);
            break;
          }
          piece(stem, 0, 1.07, 0.26, 2.8, 0.26, 0x45854b);
          for (const side of [-1, 1]) {
            const base = side < 0 ? 0.85 : 1.28;
            piece(stem, side * 0.33, base, 0.16, 0.74, 0.16, 0x397a44, 0, -side * 1.35);
            piece(stem, side * 0.64, base + 0.5, 0.16, 0.91, 0.16, 0x589850);
          }
          piece(stone, 0, 2.51, 0.13, 0.14, 0.13, 0xff6452);
          break;
        case 'caldera':
        case 'mesa':
          for (const side of [-1, 0, 1]) {
            const h = (side === 0 ? 3.6 : 1.75) + c * 1.55;
            if (profile === 'caldera') {
              piece(stem, side * 0.83, h / 2 - 0.6, 0.77, h, 0.79, side ? 0x403543 : 0x584553, yaw, -side * 0.1);
              piece(ember, side * 0.83, h - 0.61, 0.5, 0.085, 0.45, 0xff8024);
            } else piece(stone, side * 0.76, 0.35, 0.92, h * 0.72, 0.87, side ? 0x827b76 : 0x615e68, yaw, -side * 0.22);
          }
          break;
      }
    }
    for (const mesh of batches) {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.boundingSphere = null;
    }
  };
}
