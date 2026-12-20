import * as T from 'three';

// Die Wirbelsäule ist für alle Figuren gleich. Nur die Bewegung ist individuell.
const spine = new T.CatmullRomCurve3([
  new T.Vector3(-0.62, 0.14, 0),
  new T.Vector3(-0.3, 0.16, 0),
  new T.Vector3(0, 0.24, 0),
  new T.Vector3(0.16, 0.55, 0),
  new T.Vector3(0.18, 0.95, 0),
  new T.Vector3(0.12, 1.3, 0),
]);
export const neck = spine.getPoint(1);
const count = 14;
const parts = Array.from({ length: count }, (_, i) => {
  const u = i / (count - 1);
  return { u, base: spine.getPoint(u), radius: 0.12 + 0.11 * Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.5) };
});

// Alle Segmente teilen sich Geometrie, Material und einen Zeichenaufruf.
export class Body extends T.InstancedMesh {
  constructor(geometry, material) {
    super(geometry, material, count);
    this.castShadow = true;
    this.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.pose = new T.Matrix4();
  }
  animate(m, lift) {
    for (let i = 0; i < count; i++) {
      const { u, base, radius } = parts[i];
      const wave = Math.sin(m.phase - u * 5);
      const y = base.y + (Math.max(0, wave) * m.stride * 0.128 * (1 - u) + lift * u * u);
      const x = base.x + (0.088 * m.stride * (1 - u) * Math.cos(m.phase - u * 5) + m.bend * u * u);
      this.pose.makeScale(radius, radius, radius).setPosition(x, y, base.z);
      this.setMatrixAt(i, this.pose);
    }
    this.instanceMatrix.needsUpdate = true;
    this.boundingSphere = null;
  }
}
