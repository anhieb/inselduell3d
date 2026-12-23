import { Vector3, Vector4 } from 'three';
import { WORM } from './worm.js';

// Körperproben von unten nach oben. Der freie Kern umfasst Kopf und Füße.
// Der äußere Rand läuft in einem festen Bildschirmraster aus.
const samples = [0.22, 0.5, 0.85];
const inner = 1.35,
  outer = 2.45;
const floorFade = 0.22; // weicher Abschluss knapp oberhalb des Bodens
const floorSteps = 9; // Stützstellen der Bodenlinie über die ganze Breite des Ausschnitts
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

const point = new Vector3();
const right = new Vector3();

/**
 * Bodenlinie an der Figur in den Koordinaten des Ausschnitts (0 = Körpermitte, größer = tiefer im Bild).
 * Liegt ein Sehstrahl dort unter dem Boden, wäre hinter dem Ausschnitt Erde und kein freier Krater:
 * Man sähe durch die Insel hindurch. Unterhalb der Linie bleibt das Gelände deshalb geschlossen.
 * @param {{heightAt: (x: number, z: number) => number}} terrain
 * @param {import('three').PerspectiveCamera} camera
 * @param {import('three').Vector3} feet
 * @param {Float32Array} [line] Werte vom rechten zum linken Bildrand des Ausschnitts
 */
export function floorLine(terrain, camera, feet, line = new Float32Array(floorSteps)) {
  right.setFromMatrixColumn(camera.matrixWorld, 0);
  point.copy(feet);
  point.y += WORM.height / 2;
  point.applyMatrix4(camera.matrixWorldInverse);
  const { x, y, z } = point;
  for (let i = 0; i < floorSteps; i++) {
    const wanted = outer * (1 - (2 * i) / (floorSteps - 1));
    let side = wanted;
    // Höher liegender Boden ist näher an der Kamera und rückt im Bild nach außen. In drei
    // Schritten die Stelle finden, die im Bild genau an der gewünschten Position liegt.
    for (let n = 0; n < 3; n++) {
      point.copy(feet).addScaledVector(right, side);
      point.y = terrain.heightAt(point.x, point.z);
      point.applyMatrix4(camera.matrixWorldInverse);
      if (point.z > -camera.near) break;
      side += wanted - ((point.x / point.z) * z - x);
    }
    // Boden auf Höhe der Kamera: Ausschnitt an dieser Stelle ganz schließen.
    line[i] = point.z > -camera.near ? -outer : y - (point.y / point.z) * z;
  }
  return line;
}

// vViewPosition zeigt vom Fragment zur Kamera. Auf die Tiefe der Figur projizieren,
// damit der Ausschnitt auch bei anderem Zoom und gedrehter Kamera mitwandert.
const aperture = `
if (uCrater.z > 0.0 && vViewPosition.z < uCrater.z - ${clearance} && vCraterY > uCrater.w) {
  vec2 delta = vViewPosition.xy * (uCrater.z / vViewPosition.z) - uCrater.xy;
  float edge = smoothstep(${inner}, ${outer}, length(delta));
  float slot = clamp(delta.x / ${outer} * 0.5 + 0.5, 0.0, 1.0) * ${floorSteps - 1}.0;
  int slotIndex = min(int(slot), ${floorSteps - 2});
  float ground = mix(uFloor[slotIndex], uFloor[slotIndex + 1], slot - float(slotIndex));
  edge = max(edge, smoothstep(ground - ${floorFade}, ground, delta.y));
  float pattern = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(0.06711,0.00584))));
  if (pattern >= mix(1.0, edge, uFade)) discard;
}`;

/**
 * Ausschnitt in einen Three.js-Shader einsetzen.
 * @param {object} shader
 * @param {object} uniforms gemeinsame Werte für Gelände und Bewuchs
 * @param {string} chunk Baustein des Vertex-Shaders, nach dem die Welthöhe feststeht
 * @param {string} height GLSL-Ausdruck für die Welthöhe
 */
function addAperture(shader, uniforms, chunk, height) {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader =
    'varying float vCraterY;\n' + shader.vertexShader.replace(chunk, `${chunk}\nvCraterY=${height};`);
  shader.fragmentShader =
    `varying float vCraterY; uniform vec4 uCrater; uniform float uFade, uFloor[${floorSteps}];\n` +
    shader.fragmentShader.replace(
      '#include <clipping_planes_fragment>',
      '#include <clipping_planes_fragment>\n' + aperture,
    );
}

/**
 * Bewuchs und Steine stehen auf dem ausgeblendeten Gelände und würden sonst vor der Figur schweben.
 * @param {import('three').InstancedMesh[]} meshes
 * @param {object} uniforms
 */
function cutDecor(meshes, uniforms) {
  // Erst nach dem Gelände zeichnen: Es bestimmt für jede Kamera, ob der Ausschnitt offen ist.
  for (const mesh of meshes) mesh.renderOrder = 1;
  for (const material of new Set(meshes.map((mesh) => /** @type {import('three').Material} */ (mesh.material)))) {
    const own = material.onBeforeCompile;
    // Three.js teilt Shader mit gleichem Schlüssel. Ohne den eigenen Quelltext darin
    // bekämen Steine den Wind-Shader des Grases oder umgekehrt.
    material.customProgramCacheKey = () => 'crater-view ' + own.toString();
    material.onBeforeCompile = (shader, renderer) => {
      own.call(material, shader, renderer);
      addAperture(
        shader,
        uniforms,
        '#include <project_vertex>',
        '(modelMatrix * instanceMatrix * vec4(transformed, 1.0)).y',
      );
      // Einfache Materialien (Glut) kennen die Blickposition nicht, der Ausschnitt braucht sie.
      if (/** @type {any} */ (material).isMeshBasicMaterial) {
        shader.vertexShader =
          'varying vec3 vViewPosition;\n' +
          shader.vertexShader.replace(
            '#include <project_vertex>',
            '#include <project_vertex>\nvViewPosition = -mvPosition.xyz;',
          );
        shader.fragmentShader = 'varying vec3 vViewPosition;\n' + shader.fragmentShader;
      }
    };
  }
}

/**
 * @param {import('./terrain.js').Terrain} terrain
 * @param {import('three').PerspectiveCamera} camera
 * @param {() => import('three').Vector3 | null} getFeet
 * @param {import('three').InstancedMesh[]} [decor] Bewuchs und Steine auf dem Gelände
 */
export function installCraterView(terrain, camera, getFeet, decor = []) {
  const { mesh, material } = terrain;
  const center = new Vector3();
  const floor = { value: new Float32Array(floorSteps) };
  const crater = { value: new Vector4() };
  const fade = { value: 0 };
  const uniforms = { uCrater: crater, uFloor: floor, uFade: fade };
  let elapsed = duration;
  let previousFeet = null;
  const surface = material.onBeforeCompile;
  // Gemeinsamer Zusatz für beide Oberflächen. Die Define ergänzt den Three.js-Cache-Schlüssel.
  material.defines = { ...material.defines, CRATER_VIEW: 1 };
  material.onBeforeCompile = (shader, renderer) => {
    surface.call(material, shader, renderer);
    addAperture(shader, uniforms, '#include <begin_vertex>', 'position.y');
  };
  cutDecor(decor, uniforms);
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
      floorLine(terrain, camera, feet, floor.value);
    }
  };
  return (dt, reduced) => {
    elapsed = reduced ? duration : dt;
  };
}
