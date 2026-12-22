import { Vector3, Vector4 } from 'three';
import { WORM } from './worm.js';

// Körperproben von unten nach oben. Der freie Kern umfasst Kopf und Füße.
// Der äußere Rand läuft in einem festen Bildschirmraster aus.
const samples = [0.22, 0.5, 0.85];
const inner = 1.35,
  outer = 2.45;
const floorFade = 0.22; // weicher Abschluss knapp oberhalb der Füße
const clearance = 0.55; // Abstand vor der Figur, damit der Standplatz erhalten bleibt

const duration = 0.2; // Sekunden für einen vollständigen Übergang

/** Bei einem Richtungswechsel am aktuellen Zwischenstand weiterblenden. */
export function advanceFade(level, covered, dt) {
  const step = dt / duration;
  return covered ? Math.min(1, level + step) : Math.max(0, level - step);
}

/** Liegt vor mindestens zwei Körperpunkten Gelände? Eine einzelne streifende Kante reicht nicht. */
export function isCovered(terrain, eye, feet) {
  const direction = new Vector3();
  let hits = 0;
  for (const fraction of samples) {
    direction.subVectors(feet, eye);
    direction.y += fraction * WORM.height;
    if (terrain.raycast(eye, direction, direction.length() - clearance)) hits++;
  }
  return hits >= 2;
}

// vViewPosition zeigt vom Fragment zur Kamera. Auf die Tiefe der Figur projizieren,
// damit der Ausschnitt auch bei anderem Zoom und gedrehter Kamera mitwandert.
const aperture = `
if (uCrater.z > 0.0 && vViewPosition.z < uCrater.z - ${clearance} && vCraterY > uCrater.w) {
  vec2 delta = vViewPosition.xy * (uCrater.z / vViewPosition.z) - uCrater.xy;
  float edge = smoothstep(${inner}, ${outer}, length(delta));
  edge = max(edge, smoothstep(uFoot - ${floorFade}, uFoot, delta.y));
  float pattern = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(0.06711,0.00584))));
  if (pattern >= mix(1.0, edge, uFade)) discard;
}`;

/**
 * @param {import('./terrain.js').Terrain} terrain
 * @param {import('three').PerspectiveCamera} camera
 * @param {() => import('three').Vector3 | null} getFeet
 */
export function installCraterView(terrain, camera, getFeet) {
  const { mesh, material } = terrain;
  const center = new Vector3();
  const foot = { value: 0 };
  const crater = { value: new Vector4() };
  const fade = { value: 0 };
  let elapsed = duration;
  let previousFeet = null;
  const surface = material.onBeforeCompile;
  // Gemeinsamer Zusatz für beide Oberflächen. Die Define ergänzt den Three.js-Cache-Schlüssel.
  material.defines = { ...material.defines, CRATER_VIEW: 1 };
  material.onBeforeCompile = (shader, renderer) => {
    surface.call(material, shader, renderer);
    shader.uniforms.uCrater = crater;
    shader.uniforms.uFoot = foot;
    shader.uniforms.uFade = fade;
    shader.vertexShader =
      'varying float vCraterY;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvCraterY=position.y;');
    shader.fragmentShader =
      'varying float vCraterY; uniform vec4 uCrater; uniform float uFoot, uFade;\n' +
      shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        '#include <clipping_planes_fragment>\n' + aperture,
      );
  };
  mesh.onBeforeRender = (_renderer, _scene, view) => {
    crater.value.z = 0;
    if (view !== camera) return; // Wasserspiegelung zeichnet die geschlossene Insel
    const feet = getFeet();
    // Nur die Hauptkamera verbraucht den Zeitschritt. Einzelbilder ohne Spielschleife
    // zeigen direkt den Endzustand, auch bei angehaltener Animation.
    const dt = elapsed;
    elapsed = duration;
    if (feet !== previousFeet) fade.value = 0;
    previousFeet = feet;
    if (!feet) return;
    center.copy(feet);
    center.y += WORM.height / 2;
    center.applyMatrix4(camera.matrixWorldInverse).negate();
    if (center.z <= camera.near) {
      fade.value = 0;
      return;
    }
    fade.value = advanceFade(fade.value, isCovered(terrain, camera.position, feet), dt);
    if (fade.value > 0) {
      crater.value.set(center.x, center.y, center.z, feet.y);
      // Unterhalb des projizierten Standpunkts wäre die Rückseite der Insel offen.
      const depth = center.z;
      const offset = center.y;
      center.copy(feet).applyMatrix4(camera.matrixWorldInverse);
      foot.value = (center.y / center.z) * depth - offset;
    }
  };
  return (dt, reduced) => {
    elapsed = reduced ? duration : dt;
  };
}
