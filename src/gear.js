import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Je starrem Bauteil ein Mesh mit Vertexfarben. Alle Maße sind lokal
// zum vorhandenen Drehpunkt. Diese Modelle kennen keine Spielphysik.
const navy = 0x203046,
  steel = 0x677e91,
  cream = 0xfff0cc,
  red = 0xe03c26,
  gold = 0xffb52c,
  cyan = 0x44effa,
  teal = 0x00899c;

function kit(name) {
  const parts = [];
  function add(shape, c, x, y, z, rz = 0, rx = 0) {
    const g = shape.index ? shape.toNonIndexed() : shape;
    g.rotateZ(rz).rotateX(rx).translate(x, y, z);
    g.deleteAttribute('uv');
    const color = new T.Color(c);
    const a = new T.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3);
    for (let i = 0; i < a.count; i++) a.setXYZ(i, color.r, color.g, color.b);
    g.setAttribute('color', a);
    parts.push(g);
  }
  function box(c, x, y, z, w, h, d, rz = 0, rx = 0) {
    add(new T.BoxGeometry(w, h, d), c, x, y, z, rz, rx);
  }
  function oval(c, x, y, z, w, h, d, rz = 0, rx = 0) {
    add(new T.SphereGeometry(1, 16, 10).scale(w, h, d), c, x, y, z, rz, rx);
  }
  function tube(c, x, y, z, r, len, tip = r) {
    add(new T.CylinderGeometry(tip, r, len, 20), c, x, y, z, -Math.PI / 2);
  }
  function disk(c, x, y, z, r, len, top = r) {
    add(new T.CylinderGeometry(top, r, len, 16), c, x, y, z);
  }
  function ring(c, x, y, z, r, thick, rx = 0) {
    add(new T.TorusGeometry(r, thick, 6, 20), c, x, y, z, 0, rx);
  }
  function finish() {
    const mesh = new T.Mesh(
      mergeGeometries(parts),
      new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.09 }),
    );
    mesh.name = name;
    mesh.castShadow = true;
    for (const p of parts) p.dispose();
    return mesh;
  }
  return { box, oval, tube, disk, ring, finish };
}

export function aircraft() {
  const root = new T.Group();
  root.name = 'Küstenflieger';
  const { box, oval, tube, disk, finish } = kit('Rumpf');
  // Zugespitztes Heck und breite Motorhaube
  tube(red, -0.61, 0, 0, 0.18, 4.35, 0.76);
  oval(red, 1.52, 0, 0, 0.73, 0.756, 0.756);
  tube(navy, 1.96, 0, 0, 0.66, 0.29, 0.6);
  tube(gold, 2.13, 0, 0, 0.603, 0.13, 0.56);
  tube(navy, 2.27, 0, 0, 0.49, 0.21, 0.37);
  tube(steel, 2.43, 0, 0, 0.15, 0.25);
  // Windschutzscheibe, Streben und Reflex
  oval(navy, 0.54, 0.56, 0, 0.89, 0.583, 0.48);
  oval(0x2785a6, 0.54, 0.597, 0, 0.825, 0.535, 0.463);
  oval(navy, 0.37, 0.59, 0, 0.065, 0.561, 0.48);
  oval(cream, 0.91, 0.94, 0, 0.165, 0.052, 0.31, -0.34);
  oval(red, -2.36, 0.41, 0, 0.44, 0.95, 0.102, 0.32);
  oval(gold, -2.54, 1.09, 0, 0.283, 0.211, 0.106, 0.32);
  oval(navy, -2.24, 0, 0, 0.57, 0.086, 1.54);
  tube(cream, -1.62, 0, 0, 0.317, 0.35, 0.365);
  tube(navy, -1.36, 0, 0, 0.352, 0.14, 0.379);
  for (const s of [-1, 1]) {
    // Farbige Randbögen und Kokarden auf beiden Seiten
    oval(gold, 0.44, -0.16, s * 1.95, 1.05, 0.157, 2.33, 0, -s * 0.065);
    oval(red, 0.44, -0.014, s * 3.92, 0.616, 0.098, 0.39, 0, -s * 0.065);
    disk(navy, 0.45, 0.048, s * 3, 0.405, 0.088);
    disk(cream, 0.45, 0.099, s * 3, 0.29, 0.022);
    disk(red, 0.45, 0.12, s * 3, 0.164, 0.023);
    oval(cream, -0.36, 0.03, s * 0.51, 0.353, 0.294, 0.072);
    oval(navy, -0.36, 0.03, s * 0.549, 0.246, 0.21, 0.065);
    oval(gold, -0.36, 0.03, s * 0.606, 0.129, 0.117, 0.037);
    for (let i = 0; i < 4; i++) box(navy, 1.17 + 0.154 * i, 0.03, s * 0.724, 0.067, 0.265, 0.065, -0.21);
  }
  root.add(finish());
  const prop = kit('Propeller');
  prop.oval(gold, 0.087, 0, 0, 0.28, 0.244, 0.244);
  for (let i = 0; i < 3; i++) {
    const a = (i * 2 * Math.PI) / 3;
    prop.oval(navy, 0, 0.744 * Math.cos(a), 0.744 * Math.sin(a), 0.074, 0.678, 0.127, 0, a);
    prop.oval(cream, 0, 1.287 * Math.cos(a), 1.287 * Math.sin(a), 0.078, 0.126, 0.089, 0, a);
  }
  const rotor = prop.finish();
  rotor.position.x = 2.49;
  root.add(rotor);
  return { root, rotor };
}

export function handModel(id) {
  const { box, oval, tube, disk, ring, finish } = kit(id);
  switch (id) {
    case 'bazooka':
    case 'homing': {
      const smart = id === 'homing';
      tube(smart ? teal : 0x63833e, 0.23, 0, 0, 0.122, 1.05);
      tube(navy, -0.31, 0, 0, 0.172, 0.18, 0.13);
      tube(steel, -0.412, 0, 0, 0.146, 0.032);
      tube(navy, 0.79, 0, 0, 0.151, 0.18, 0.173);
      tube(steel, 0.886, 0, 0, 0.177, 0.034);
      tube(0x101723, 0.908, 0, 0, 0.132, 0.016);
      for (const x of [-0.16, 0.54, 0.66]) tube(smart ? cyan : gold, x, 0, 0, 0.131, 0.054);
      box(navy, 0.095, -0.14, 0, 0.109, 0.215, 0.095, -0.13);
      box(navy, 0.23, 0.139, 0, 0.138, 0.081, 0.09);
      tube(navy, 0.246, 0.218, 0, 0.067, 0.327);
      tube(smart ? cyan : gold, 0.418, 0.218, 0, 0.071, 0.04);
      if (smart)
        for (const z of [-0.125, 0.125]) {
          box(navy, 0.31, 0, z, 0.275, 0.154, 0.034);
          box(cyan, 0.31, 0, z * 1.16, 0.203, 0.074, 0.022);
        }
      break;
    }
    case 'choir':
      oval(0x303268, 0.34, 0, 0, 0.215, 0.215, 0.215);
      disk(gold, 0.34, 0, 0, 0.222, 0.035);
      ring(gold, 0.34, 0.3, 0, 0.135, 0.021);
      break;
    case 'grenade':
      oval(0x477245, 0.34, 0, 0, 0.181, 0.206, 0.181);
      for (const y of [-0.078, 0.027, 0.107]) disk(navy, 0.34, y, 0, 0.184 - Math.abs(y) * 0.22, 0.024);
      disk(steel, 0.34, 0.211, 0, 0.079, 0.085);
      ring(gold, 0.262, 0.245, 0, 0.065, 0.015);
      box(gold, 0.441, 0.144, 0, 0.037, 0.24, 0.052, 0.54);
      break;
    case 'shotgun':
      oval(0x9d4826, -0.119, -0.057, 0, 0.265, 0.094, 0.077, 0.155);
      box(steel, 0.18, 0, 0, 0.304, 0.151, 0.162);
      for (const s of [-1, 1]) {
        tube(navy, 0.594, 0.031, s * 0.056, 0.056, 0.676);
        tube(steel, 0.908, 0.031, s * 0.056, 0.064, 0.06);
        tube(0x121418, 0.942, 0.031, s * 0.056, 0.043, 0.012);
      }
      box(0xb65a23, 0.506, -0.052, 0, 0.302, 0.105, 0.147);
      for (let j = 0; j < 4; j++) box(gold, 0.405 + j * 0.063, -0.046, 0, 0.017, 0.087, 0.154);
      break;
    case 'dynamite':
      for (const x of [0.21, 0.32, 0.43]) disk(red, x, 0.029, 0, 0.059, 0.391);
      for (const y of [-0.064, 0.122]) box(navy, 0.32, y, 0, 0.345, 0.051, 0.131);
      box(gold, 0.362, 0.294, 0, 0.025, 0.173, 0.025, -0.55);
      oval(0xff6922, 0.408, 0.369, 0, 0.044, 0.049, 0.044);
      break;
    case 'rope':
      tube(steel, 0.26, 0, 0, 0.08, 0.54);
      tube(gold, 0.526, 0, 0, 0.096, 0.073);
      ring(navy, 0.218, 0, 0, 0.142, 0.043);
      for (const s of [-1, 1]) box(navy, 0.626, s * 0.089, 0, 0.206, 0.043, 0.06, -s * 0.85);
      break;
    case 'airstrike':
      box(navy, 0.304, 0.018, 0, 0.214, 0.345, 0.146);
      disk(steel, 0.36, 0.33, 0, 0.019, 0.326);
      oval(red, 0.36, 0.5, 0, 0.036, 0.036, 0.036);
      for (const s of [-1, 1]) {
        box(0x70e69a, 0.304, 0.1, s * 0.075, 0.154, 0.083, 0.012);
        for (let i = 0; i < 3; i++) box(steel, 0.304, -0.009 - i * 0.037, s * 0.077, 0.135, 0.015, 0.013);
      }
      break;
    case 'teleport':
      disk(navy, 0.3, -0.069, 0, 0.127, 0.234);
      disk(gold, 0.3, 0.052, 0, 0.156, 0.057);
      oval(cyan, 0.3, 0.242, 0, 0.103, 0.124, 0.103);
      ring(teal, 0.3, 0.242, 0, 0.181, 0.026);
      ring(0x83ffff, 0.3, 0.242, 0, 0.169, 0.018, Math.PI / 2);
      break;
    default:
      throw new Error('Unbekannte Ausrüstung ' + id);
  }
  return finish();
}

export function trim(type, size = 1) {
  const { box, disk, oval, finish } = kit(type);
  if (type === 'barrel') {
    for (const y of [0.034, 0.27, 0.837, 0.978]) disk(navy, 0, y, 0, 0.472, 0.056);
    disk(steel, 0, 1.008, 0, 0.419, 0.03);
    disk(navy, 0.215, 1.04, 0, 0.083, 0.043);
    for (const s of [-1, 1]) {
      box(gold, 0, 0.55, s * 0.456, 0.352, 0.352, 0.024, Math.PI / 4);
      box(navy, 0, 0.59, s * 0.474, 0.057, 0.168, 0.02);
      box(navy, 0, 0.448, s * 0.474, 0.056, 0.049, 0.02);
    }
  } else if (type === 'mine') {
    disk(navy, 0, 0.044, 0, 0.392, 0.078);
    disk(gold, 0, 0.137, 0, 0.35, 0.048);
    disk(navy, 0, 0.179, 0, 0.244, 0.049);
    for (let i = 0; i < 8; i++)
      oval(steel, 0.293 * Math.sin((i * Math.PI) / 4), 0.176, 0.293 * Math.cos((i * Math.PI) / 4), 0.033, 0.03, 0.033);
  } else if (type === 'crate') {
    for (const s of [-1, 1]) {
      for (const d of [-1, 1]) {
        box(0x724022, s * 0.448, 0.5, d * 0.448, 0.13, 1.03, 0.13);
        for (const y of [0.067, 0.927]) box(steel, s * 0.449, y, d * 0.449, 0.163, 0.143, 0.163);
      }
      for (const y of [0.06, 0.94]) {
        box(0xb6743a, 0, y, 0.45 * s, 1, 0.119, 0.122);
        box(0xb6743a, 0.45 * s, y, 0, 0.122, 0.119, 1);
      }
      box(navy, s * 0.31, 1, 0, 0.067, 0.033, 0.98);
    }
  } else {
    for (const y of [-0.316, 0.28]) disk(gold, 0, y, 0, 0.147, 0.05);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      box(navy, 0.191 * Math.cos(a), -0.283, 0.191 * Math.sin(a), i % 2 ? 0.04 : 0.15, 0.234, i % 2 ? 0.15 : 0.04);
    }
  }
  const mesh = finish();
  mesh.scale.setScalar(size);
  return mesh;
}
