import { createRenderer } from './graphics-start.js';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// ---------------------------------------------------------------------------
// Renderer und Post-Processing an einer Stelle.
//
// Mit Bloom wird das Bild erst in eine Textur gerendert und dann in mehreren
// Durchgängen ("Passes") bearbeitet:
//   RenderPass      Szene normal zeichnen (in HDR, also auch Helligkeiten über 1)
//   UnrealBloomPass sehr helle Stellen (Explosionen, Sonne, Raketenflamme) herausfiltern,
//                   weichzeichnen und wieder aufaddieren -> Leuchten
//   OutputPass      Tonemapping und Umrechnung in sRGB für den Bildschirm
// 4-fach Multisampling in der Render-Textur ersetzt das Antialiasing des Bildschirms.
// Ohne Bloom wird direkt auf den Bildschirm gezeichnet (schneller).
// ---------------------------------------------------------------------------

/**
 * Läuft die Grafik per Software (z. B. SwiftShader auf CI-Servern ohne Grafikkarte)?
 * Dort kostet jeder zusätzliche Pass spürbar Bilder pro Sekunde.
 * @param {THREE.WebGLRenderer} renderer
 */
export function isSoftwareRenderer(renderer) {
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
  return /swiftshader|llvmpipe|software/i.test(name);
}

/**
 * Teure Effekte (Bloom, Wasser-Spiegelung, Schatten) standardmäßig an, außer bei Software-Grafik.
 * Mit ?bloom=1 bzw. ?bloom=0 (oder ?reflect=..., ?shadows=...) in der Adresse lässt sich das erzwingen.
 * @param {string} search location.search
 * @param {boolean} software
 * @param {string} [key] Name in der Adresse
 */
export function effectDefault(search, software, key = 'bloom') {
  const q = new URLSearchParams(search).get(key);
  if (q !== null) return q !== '0';
  return !software;
}

/**
 * Render-Auflösung aus der Adresse (?scale=0.5): Anteil der Pixel je Richtung, 0.25 bis 1.
 * Das Bild wird kleiner gerechnet und auf Fenstergröße gestreckt. Das HUD (HTML) bleibt scharf.
 * Bei Software-Grafik wächst die Zeit zum Zeichnen mit der Zahl der Pixel: halbe Auflösung = ein Viertel der Pixel.
 * @param {string} search location.search
 */
export function renderScale(search) {
  const q = new URLSearchParams(search).get('scale');
  const v = Number(q);
  return q !== null && Number.isFinite(v) && v >= 0.25 && v <= 1 ? v : 1;
}

/**
 * @param {THREE.Scene} scene
 * @param {THREE.PerspectiveCamera} camera
 */
export function createRenderPipeline(scene, camera) {
  const renderer = createRenderer();
  let scale = renderScale(location.search);
  const pixelRatio = () => Math.min(window.devicePixelRatio, 2) * scale;
  renderer.setPixelRatio(pixelRatio());
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  // Statistik (Dreiecke, Draw-Calls) erst in render() zurücksetzen, damit sie bei
  // mehreren Passes das ganze Bild zählt und nicht nur den letzten Pass.
  renderer.info.autoReset = false;
  document.body.appendChild(renderer.domElement);

  const composer = new EffectComposer(
    renderer,
    new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, { type: THREE.HalfFloatType, samples: 4 }),
  );
  composer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.55, // Stärke
    0.35, // Radius
    0.9, // Schwelle: erst ab dieser Helligkeit leuchtet etwas
  );
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  return {
    renderer,
    composer,
    bloomPass,
    bloomByDefault: effectDefault(location.search, isSoftwareRenderer(renderer)),
    reflectionByDefault: effectDefault(location.search, isSoftwareRenderer(renderer), 'reflect'),
    // Schatten: Die Schattenkarte (2048 x 2048) wird jedes Bild neu gezeichnet. Auf Software-Grafik
    // kostet das gut 20 % der Bildrate (gemessen in Phase 11), deshalb dort standardmäßig aus.
    shadowsByDefault: effectDefault(location.search, isSoftwareRenderer(renderer), 'shadows'),

    /**
     * Schatten an oder aus. Die Materialien müssen dafür neu übersetzt werden.
     * @param {boolean} on
     */
    setShadows(on) {
      if (renderer.shadowMap.enabled === on) return;
      renderer.shadowMap.enabled = on;
      scene.traverse((o) => {
        const m = /** @type {any} */ (o).material;
        if (m) for (const mat of Array.isArray(m) ? m : [m]) mat.needsUpdate = true;
      });
    },
    get scale() {
      return scale;
    },

    /**
     * Render-Auflösung ändern (1 = volle Auflösung).
     * @param {number} s
     */
    setScale(s) {
      scale = s;
      renderer.setPixelRatio(pixelRatio());
      composer.setPixelRatio(pixelRatio());
      this.resize();
    },

    /** Ein Bild zeichnen, mit oder ohne Bloom. */
    render(dt, bloom) {
      renderer.info.reset();
      if (bloom) composer.render(dt);
      else renderer.render(scene, camera);
    },

    /** Fenstergröße hat sich geändert. */
    resize() {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
      composer.setSize(window.innerWidth, window.innerHeight);
    },
  };
}
