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
    oval(color, 0, 0.235, -0.03, 0.412, 0.192, 0.382);
    oval(cream, 0, 0.26, -0.026, 0.061, 0.17, 0.383);
    oval(ink, 0, 0.217, 0.289, 0.39, 0.042, 0.18);
    oval(color, 0, 0.242, 0.293, 0.386, 0.034, 0.18);
    for (const side of [-1, 1]) {
      const x = side * 0.174;
      oval(ink, side * 0.387, 0.012, -0.056, 0.073, 0.14, 0.13);
      oval(color, side * 0.433, 0.01, -0.05, 0.048, 0.095, 0.095);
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
      oval(0x12162c, s * 0.174, 0, 0.41, 0.068, 0.091, 0.028);
      oval(0xffffff, s * 0.174 - 0.019, 0.034, 0.438, 0.023, 0.025, 0.009);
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
    oval(color, 0.15, 1.135, 0, 0.302, 0.109, 0.302);
    oval(ink, 0.15, 1.058, 0, 0.269, 0.035, 0.262);
    oval(color, -0.11, 1.138, 0, 0.106, 0.099, 0.098);
  });
  const ribbon = model(body, 'Schalenden', (oval) => {
    oval(color, -0.21, 0.025, 0, 0.26, 0.067, 0.039, -0.14);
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
export function animatePilot(p, w, time, walk, held, charge, hit, kick, won, threat, reduce) {
  const t = reduce ? 0 : time;
  const fly = !w.onGround;
  const alarm = hit > 0 || threat || fly;
  const bob = won && !reduce ? 0.08 * Math.abs(Math.sin(t * 5)) : 0;
  const blink = (time + p.variant * 0.58) % 3.82;
  // Bei steilem Zielen den Kopf etwas zurücknehmen, damit die Augen frei bleiben.
  const tube = held === 'bazooka' || held === 'homing' || held === 'shotgun';
  const steep = tube ? T.MathUtils.smoothstep(p.pivot.rotation.z, 0.72, 1.43) : 0;
  p.head.position.set(
    0.13 - 0.137 * steep - 0.115 * kick - 0.069 * hit,
    1.49 + 0.017 * Math.sin(t * 2.6) + bob - 0.052 * charge - 0.07 * hit,
    0,
  );
  const angle =
    held && !['airstrike', 'teleport', 'dynamite'].includes(held) ? Math.min(1.35, Math.max(-0.9, w.aim)) : 0;
  const yaw = 0.57 + (held ? 0.07 : 0.15 * Math.sin(t * 1.41));
  p.head.rotation.set(
    -angle * 0.205 - 0.075 + hit * 0.22,
    w.facing > 0 ? yaw : Math.PI - yaw,
    w.facing * (walk * 0.07 + 0.12 * kick),
    'YXZ',
  );
  p.eyes.scale.y =
    hit > 0.49 ? 0.07 : !reduce && blink < 0.14 ? Math.max(0.05, Math.abs(blink - 0.07) / 0.07) : 1 - 0.29 * charge;
  p.pupils.position.set(
    w.facing * (held ? 0.039 : 0.023 * Math.sin(t * 1.85)),
    0.034 * Math.sin(angle) + (alarm ? 0.018 : 0),
    0,
  );
  p.mouth.visible = alarm;
  p.smile.visible = !alarm;
  p.ribbon.rotation.z = 0.1 * Math.sin(t * 4.4) + walk * 0.19 + kick * 0.22;
  p.scarf.position.y = bob * 0.36;
  for (let i = 0; i < 2; i++) {
    const hand = p.hands[i],
      s = i ? 1 : -1;
    if (held) {
      const long = held === 'bazooka' || held === 'shotgun' || held === 'homing';
      const x = long ? (i ? 0.46 : 0.1) : i ? 0.32 : 0.13;
      const y = long ? (i ? -0.088 : -0.145) : -0.084;
      hand.position
        .set(x, y, w.facing * (i ? -0.079 : 0.078))
        .applyQuaternion(p.pivot.quaternion)
        .add(p.pivot.position);
      hand.rotation.z = p.pivot.rotation.z;
    } else {
      const up = won || alarm;
      hand.position.set(
        (up ? 0.29 : 0.12) + s * 0.093 * walk - 0.1 * kick,
        (up ? 1.32 : 0.78) + 0.054 * Math.sin(t * 3 + s) + bob,
        s * (up ? 0.396 : 0.271),
      );
      hand.rotation.z = up ? 1.15 : -0.57 + walk * s * 0.33;
    }
  }
}
