import * as T from 'three';
import { mulberry32 } from './terrain.js';
import { themeFor } from './themes.js';

// Nur Dekoration. Keine Aufrufe des Zufallsgenerators der Spielwelt.
export function planting(scene, terrain) {
  const group = new T.Group();
  group.name = 'Wiesenbewuchs';
  scene.add(group);
  function batch(geometry, count, shadow = false) {
    const mesh = new T.InstancedMesh(
      geometry,
      new T.MeshStandardMaterial({ roughness: 1, flatShading: true, side: T.DoubleSide }),
      count,
    );
    mesh.count = 0;
    mesh.receiveShadow = true;
    mesh.castShadow = shadow;
    group.add(mesh);
    return mesh;
  }
  const blades = new T.BufferGeometry();
  const verts = [];
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4,
      x = 0.12 * Math.sin(a),
      z = 0.12 * Math.cos(a);
    verts.push(x - 0.045, -0.06, z, x + 0.045, -0.06, z, x * 2, 0.24 + 0.05 * (i % 4), z * 2);
  }
  blades.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
  blades.computeVertexNormals();
  const grass = batch(blades, 3200);
  const stones = batch(new T.DodecahedronGeometry(1), 3200, true);
  const trunks = batch(new T.CylinderGeometry(0.13, 0.25, 2.4, 7), 70, true);
  const crowns = batch(new T.IcosahedronGeometry(1, 1), 250, true);
  const batches = [grass, stones, trunks, crowns];
  const time = { value: 0 },
    gust = { value: 0 };
  grass.material.onBeforeCompile = (shader) => {
    shader.uniforms.uBladeTime = time;
    shader.uniforms.uBreeze = gust;
    shader.vertexShader =
      'uniform float uBladeTime; uniform float uBreeze;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
 transformed.x+=max(position.y,0.)*uBreeze*(.42+.24*sin(uBladeTime*2.+instanceMatrix[3].x));`,
      );
  };
  const pose = new T.Object3D(),
    tint = new T.Color();
  function add(mesh, x, y, z, w, h, d, color, yaw) {
    pose.position.set(x, y, z);
    pose.scale.set(w, h, d);
    pose.rotation.y = yaw;
    pose.updateMatrix();
    mesh.setMatrixAt(mesh.count, pose.matrix);
    mesh.setColorAt(mesh.count++, tint.set(color));
  }
  let version = -1;
  return (enabled, seconds, wind) => {
    time.value = seconds;
    gust.value = Math.max(-1, Math.min(1, wind / 5));
    group.visible = enabled && terrain.theme === themeFor('Wiese');
    if (!group.visible || version === terrain.geometry.attributes.position.version) return;
    version = terrain.geometry.attributes.position.version;
    for (const mesh of batches) mesh.count = 0;
    const rand = mulberry32(terrain.seed ^ 4171);
    // Die Anzahl Zufallszahlen je Kandidat bleibt auch nach einer Explosion gleich.
    for (let i = 0; i < 3200; i++) {
      const tree = i < 70,
        stone = !tree && i < 400;
      const x = (rand() - 0.5) * terrain.width,
        z = tree ? -5 - rand() * 12 : (rand() - 0.5) * terrain.depth;
      const size = 0.68 + 0.64 * rand(),
        a = rand() * 6.28,
        c = rand();
      if (Math.abs(z) < 1.4) continue;
      const y = terrain.heightAt(x, z);
      if (y < terrain.waterLevel + (stone ? 0.32 : 1.55) || terrain.normalAt(x, z).y < (stone ? 0.6 : 0.83)) continue;
      const k =
        Math.round((z + terrain.depth / 2) / terrain.cell) * terrain.vx +
        Math.round((x + terrain.width / 2) / terrain.cell);
      if (terrain.scorch[k] > 0.025) continue;
      if (tree) {
        add(trunks, x, y + 0.74 * size, z, size, size, size, 0x71442b, a);
        add(crowns, x, y + 2.6 * size, z, 1.4 * size, 1.32 * size, 1.26 * size, c < 0.5 ? 0x1e684c : 0x38773b, a);
        add(
          crowns,
          x - (0.53 + 0.53 * c) * size,
          y + (2.12 + c * 0.56) * size,
          z + 0.45,
          size,
          0.92 * size,
          size,
          0x60a342,
          a,
        );
        add(
          crowns,
          x + 0.52 * size,
          y + (2.92 + c * 0.65) * size,
          z + 0.25,
          size,
          size,
          size,
          c < 0.5 ? 0x8dbb38 : 0xa8c83e,
          a,
        );
      } else if (stone) {
        add(
          stones,
          x,
          y,
          z,
          (0.42 + c * 0.36) * size,
          (0.22 + c * 0.35) * size,
          0.42 * size,
          c < 0.5 ? 0x938776 : 0xb6ab8e,
          a,
        );
      } else {
        add(grass, x, y, z, size, size, size, c < 0.5 ? 0x558d2d : 0x9ac439, a);
        if (c > 0.89) add(stones, x, y + 0.27 * size, z, 0.1, 0.085, 0.1, c > 0.94 ? 0xffca39 : 0xfff6cf, a);
      }
    }
    for (const mesh of batches) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.boundingSphere = null;
    }
  };
}
