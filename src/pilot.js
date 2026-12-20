import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Runde Fliegerbrillen und Kappen. Jedes starre Teil erhält seine Farbe
// pro Vertex, damit viele kleine Details gemeinsam gezeichnet werden.
function model(parent, name, build) {
  const pieces = [];
  function oval(color, x, y, z, w, h, d, tilt = 0) {
    const shape =
      Math.max(w, h, d) > 0.3
        ? new T.SphereGeometry(1, 16, 10).toNonIndexed()
        : new T.SphereGeometry(1, 10, 7).toNonIndexed();
    shape.scale(w, h, d).rotateZ(tilt).translate(x, y, z);
    const c = new T.Color(color);
    const values = new T.Float32BufferAttribute(new Float32Array(shape.attributes.position.count * 3), 3);
    for (let i = 0; i < values.count; i++) values.setXYZ(i, c.r, c.g, c.b);
    shape.setAttribute('color', values);
    pieces.push(shape);
  }
  build(oval);
  const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.65 });
  material.emissive.setHex(0x080609);
  const mesh = new T.Mesh(mergeGeometries(pieces), material);
  mesh.name = name;
  parent.add(mesh);
  for (const p of pieces) p.dispose();
  return mesh;
}
const ink = 0x172137,
  gold = 0xffbb49,
  cream = 0xfff3d9;

export function makePilot(body, pivot, team, name) {
  const head = new T.Group();
  head.name = 'Pilot';
  body.add(head);
  const color = team.color;
  const variant = Math.max(0, team.names?.indexOf(name) ?? 0) % 4;
  const cap = model(head, 'Kappe und Brillenrahmen', (oval) => {
    oval(0xffaf92, 0, 0, 0, 0.395, 0.362, 0.355);
    oval(ink, 0, 0.196, -0.03, 0.421, 0.205, 0.39);
    oval(color, 0, 0.245, -0.03, 0.421, 0.209, 0.382);
    oval(cream, 0, 0.277, -0.026, 0.073, 0.181, 0.388);
    oval(ink, 0, 0.217, 0.289, 0.39, 0.042, 0.18);
    oval(color, 0, 0.242, 0.293, 0.386, 0.034, 0.18);
    for (const side of [-1, 1]) {
      const x = side * 0.174;
      oval(ink, side * 0.387, 0.012, -0.056, 0.073, 0.14, 0.13);
      oval(color, side * 0.433, 0.01, -0.05, 0.054, 0.112, 0.107);
      oval(ink, x, 0.049, 0.294, 0.193, 0.181, 0.092);
      oval(gold, x, 0.049, 0.316, 0.172, 0.158, 0.084);
      oval(0xed796b, side * 0.238, -0.12, 0.245, 0.068, 0.035, 0.038);
    }
    oval(ink, 0, 0.058, 0.348, 0.061, 0.032, 0.044);
    if (variant === 0) oval(gold, 0, 0.425, -0.035, 0.061, 0.046, 0.06);
    if (variant === 1) oval(cream, -0.23, 0.38, 0, 0.054, 0.15, 0.065, 0.66);
    if (variant === 2) for (const side of [-1, 1]) oval(gold, 0.27 * side, 0.36, 0, 0.072, 0.118, 0.074, -side * 0.5);
    if (variant === 3) oval(color, 0, 0.423, -0.1, 0.105, 0.094, 0.1);
  });
  cap.castShadow = true;
  const eyes = new T.Group();
  eyes.position.y = 0.049;
  head.add(eyes);
  model(eyes, 'Augen', (oval) => {
    for (const s of [-1, 1]) oval(0xfffef9, 0.174 * s, 0, 0.349, 0.144, 0.129, 0.072);
  });
  const pupils = model(eyes, 'Blick', (oval) => {
    for (const s of [-1, 1]) {
      oval(0x12162c, s * 0.174, 0, 0.41, 0.075, 0.097, 0.028);
      oval(0xffffff, s * 0.174 - 0.019, 0.034, 0.438, 0.028, 0.03, 0.009);
    }
  });
  const smile = new T.Mesh(
    new T.TubeGeometry(
      new T.QuadraticBezierCurve3(
        new T.Vector3(-0.111, -0.143, 0.311),
        new T.Vector3(0.012, -0.249, 0.309),
        new T.Vector3(0.118, -0.134, 0.31),
      ),
      12,
      0.016,
      6,
      false,
    ),
    new T.MeshBasicMaterial({ color: 0x50202c }),
  );
  head.add(smile);
  const mouth = model(head, 'Staunen', (oval) => oval(0x441e30, 0, -0.165, 0.324, 0.057, 0.073, 0.025));
  const scarf = model(body, 'Halstuch', (oval) => {
    oval(color, 0.15, 1.135, 0, 0.323, 0.133, 0.323);
    oval(ink, 0.15, 1.058, 0, 0.269, 0.035, 0.262);
    oval(color, -0.11, 1.138, 0, 0.106, 0.099, 0.098);
  });
  const ribbon = model(body, 'Schalenden', (oval) => {
    oval(color, -0.21, 0.025, 0, 0.29, 0.084, 0.039, -0.14);
    oval(color, -0.147, -0.088, 0, 0.19, 0.05, 0.039, 0.41);
  });
  ribbon.position.set(-0.101, 1.126, 0);
  const hands = [-1, 1].map((s) =>
    model(body, 'Handschuh', (oval) => {
      oval(ink, -0.066, -0.021, 0, 0.089, 0.111, 0.104);
      oval(color, -0.064, -0.021, s * 0.01, 0.078, 0.099, 0.108);
      oval(cream, 0.025, 0, 0, 0.118, 0.106, 0.107);
      oval(cream, 0.047, 0.063, s * 0.058, 0.061, 0.066, 0.059);
    }),
  );
  return { head, eyes, pupils, smile, mouth, scarf, ribbon, hands, pivot, variant };
}

// Nur die Darstellung liest diese Werte. Blick und Handpositionen werden in
// lokalen Koordinaten bestimmt und haben keinen Einfluss auf die Ballistik.
/** @param {import('./motion.js').Motion} m */
export function animatePilot(p, w, time, held, charge, hit, won, threat, reduce, m, lift) {
  const t = reduce ? 0 : time;
  const { kick, walk, jump, defeat, release, cheer } = m;
  const alarm = !won && (hit > 0 || threat || !w.onGround || m.startle > 0.08);
  const sad = defeat > 0.25;
  const tube = held === 'bazooka' || held === 'homing' || held === 'shotgun';
  const steep = tube ? T.MathUtils.smoothstep(p.pivot.rotation.z, 0.72, 1.43) : 0;
  const windup = !reduce && (held === 'grenade' || held === 'choir') ? charge : 0;
  p.head.position.set(0.13 - 0.137 * steep + m.bend - 0.069 * hit - 0.09 * windup, 1.49 + lift - 0.052 * charge, 0);
  const angle =
    held && held !== 'airstrike' && held !== 'teleport' && held !== 'dynamite'
      ? T.MathUtils.clamp(w.aim, -0.9, 1.35)
      : 0;
  const yaw = 0.57 + (held ? 0.07 : 0.15 * Math.sin(t * 1.41)) - 0.2 * defeat;
  p.head.rotation.set(
    -angle * 0.205 - 0.075 + hit * 0.22 + 0.46 * defeat - 0.15 * jump - 0.2 * cheer,
    w.facing > 0 ? yaw : Math.PI - yaw,
    w.facing * (walk * 0.09 + 0.14 * kick - 0.14 * release + 0.12 * windup),
    'YXZ',
  );
  // Zweiter kurzer Lidschlag nach jedem dritten Blinzeln.
  const cycle = (time + p.variant * 0.58) % 11.46;
  const blink =
    cycle < 0.35 ? Math.min(Math.abs(cycle - 0.07), Math.abs(cycle - 0.28)) : Math.abs((cycle % 3.82) - 0.07);
  p.eyes.scale.y =
    hit > 0.49
      ? 0.07
      : sad
        ? 0.47
        : alarm
          ? 1.12
          : (!reduce ? T.MathUtils.clamp(blink / 0.07, 0.05, 1) : 1) * (1 - 0.29 * charge);
  p.pupils.position.set(
    w.facing * (held ? 0.039 : 0.023 * Math.sin(t * 1.85)),
    0.034 * Math.sin(angle) + (alarm ? 0.018 : 0) - 0.027 * defeat,
    0,
  );
  p.mouth.visible = alarm && !sad;
  p.smile.visible = !p.mouth.visible;
  p.smile.rotation.z = sad ? Math.PI : 0;
  p.smile.position.y = sad ? -0.34 : 0;
  p.ribbon.rotation.z = 0.1 * Math.sin(t * 4.4) + walk * 0.19 + kick * 0.22 - 0.5 * jump + 0.3 * release;
  p.scarf.position.y = lift * 0.74;
  p.scarf.position.x = m.bend * 0.72;
  p.ribbon.position.y = 1.126 + lift * 0.74;
  p.ribbon.position.x = -0.101 + m.bend * 0.72;
  for (let i = 0; i < 2; i++) {
    const hand = p.hands[i],
      s = i ? 1 : -1;
    if (held) {
      const x = tube ? (i ? 0.46 : 0.1) : i ? 0.32 : 0.13;
      const y = tube ? (i ? -0.088 : -0.145) : -0.084;
      hand.position
        .set(x, y, w.facing * (i ? -0.079 : 0.078))
        .applyQuaternion(p.pivot.quaternion)
        .add(p.pivot.position);
      hand.rotation.z = p.pivot.rotation.z;
    } else if (won) {
      const pump = reduce ? 0 : Math.sin(m.cheerTime * 10 + s * 0.65);
      hand.position.set(0.13 + s * 0.52, 1.44 + 0.21 * pump, s * (0.29 + 0.06 * cheer));
      hand.rotation.z = 1.32 + 0.34 * pump;
    } else if (release > 0) {
      // Wurfhand schwingt nach vorn, die freie Hand gleicht die Bewegung aus.
      hand.position.set(
        0.12 + release * (i ? 0.79 : -0.33),
        0.78 + release * (i ? 0.32 + 0.45 * Math.sin(w.aim) : 0.2),
        s * (0.271 + 0.11 * release),
      );
      hand.rotation.z = -0.57 + release * (i ? 1.1 : -0.55);
    } else {
      const up = alarm && !sad;
      hand.position.set(
        (up ? 0.12 + s * 0.41 : 0.12) + s * 0.13 * walk - 0.1 * kick - 0.055 * defeat,
        (up ? 1.29 - 0.18 * jump : 0.78) + 0.054 * Math.sin(t * 3 + s) + lift * 0.5 - 0.13 * defeat,
        s * (up ? 0.396 : 0.271),
      );
      hand.rotation.z = up ? 1.15 - 0.3 * jump : -0.57 + walk * s * 0.48 - 0.68 * defeat;
    }
  }
}
