import { Coast, coastGLSL, coastColor } from './coast.js';
import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Wasser mit eigenem Shader (GLSL)
//
// Vertex-Shader:   verschiebt die Gitterpunkte mit 3 überlagerten Sinuswellen
// Fragment-Shader: berechnet die Normale analytisch aus 6 Wellen (Ableitung der
//                  Sinusfunktionen), daraus Fresnel-Reflexion des Himmels,
//                  Sonnenglanz (Specular), Tiefenfarbe, Nebel und Transparenz.
// Die Wasserfläche folgt der Kamera (in Rasterschritten), damit sie nie endet.
//
// Spiegelung (optional, renderReflection): Eine zweite Kamera wird an der Wasseroberfläche
// gespiegelt und rendert Insel und Himmel "von unten" in eine Textur. Der Fragment-Shader
// liest diese Textur an der Stelle, an der der Bildpunkt aus Sicht der Spiegelkamera liegt
// (projektive Texturierung), und verschiebt die Leseposition ein wenig mit den Wellen.
// ---------------------------------------------------------------------------

const VERT = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorld;

  float waves(vec2 p, float t) {
    float h = 0.0;
    h += 0.26 * sin(dot(p, vec2( 0.88,  0.47)) * 0.34 + t * 1.00);
    h += 0.17 * sin(dot(p, vec2(-0.35,  0.94)) * 0.55 + t * 1.35);
    h += 0.07 * sin(dot(p, vec2( 0.71, -0.71)) * 0.85 + t * 1.90);
    return h;
  }

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    wp.y += waves(wp.xz, uTime);
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uLightDir;
  uniform vec3 uLightColor;
  uniform vec3 uDeep;
  uniform vec3 uShallow;
  uniform vec3 uSky;
  uniform vec3 uFogColor;
  uniform vec2 uFogRange;
  uniform float uLight;
  uniform sampler2D uReflection;
  uniform mat4 uTexMatrix;
  uniform float uReflect;
  varying vec3 vWorld;

  ${coastGLSL}
  // Gradient einer Sinuswelle amp*sin(dot(p,dir)*freq + t*speed) nach p
  vec2 waveGrad(vec2 p, vec2 dir, float freq, float speed, float amp) {
    return dir * (amp * freq * cos(dot(p, dir) * freq + uTime * speed));
  }

  void main() {
    vec2 p = vWorld.xz;
    vec2 g = vec2(0.0);
    g += waveGrad(p, vec2( 0.88,  0.47), 0.34, 1.00, 0.26);
    g += waveGrad(p, vec2(-0.35,  0.94), 0.55, 1.35, 0.17);
    g += waveGrad(p, vec2( 0.71, -0.71), 0.85, 1.90, 0.07);
    g += waveGrad(p, vec2( 0.20,  0.98), 1.90, 2.60, 0.035);
    g += waveGrad(p, vec2(-0.95,  0.31), 3.10, 3.40, 0.020);
    g += waveGrad(p, vec2( 0.60,  0.80), 5.20, 4.30, 0.010);

    float crest=0.;
    if(uCoast && uRingsUsed>0) crest=rings(p,g);
    vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
    vec3 V = normalize(cameraPosition - vWorld);
    // Auch nach oben begrenzen: Durch Rundung kann das Skalarprodukt knapp ueber 1 liegen. Dann waere
    // 1.0 - ndv negativ, pow() ungueltig (NaN), und Bloom wuerde das ganze Bild loeschen.
    float ndv = clamp(dot(N, V), 0.0, 1.0);

    // Fresnel (Schlick): flacher Blickwinkel = mehr Spiegelung des Himmels
    float fres = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);

    vec3 body = mix(uDeep, uShallow, pow(1.0 - ndv, 1.5)) * uLight;
    // Was das Wasser spiegelt: ohne Spiegelung nur die Himmelsfarbe, mit Spiegelung das echte Bild
    vec3 mirror = uSky;
    if (uReflect > 0.5) {
      vec4 tc = uTexMatrix * vec4(vWorld, 1.0);
      vec2 uv = tc.xy / tc.w + N.xz * 0.035; // Wellen verzerren das Spiegelbild
      mirror = mix(uSky, texture2D(uReflection, uv).rgb, 0.9);
    }
    vec3 col = mix(body, mirror, fres);

    // Sonnenglanz
    vec3 R = reflect(-uLightDir, N);
    float spec = pow(max(dot(R, V), 0.0), 140.0);
    col += uLightColor * spec * 2.0;

    float alpha = clamp(0.58 + 0.35 * fres + spec, 0.0, 1.0);

    ${coastColor}
    // Nebel-Staerke Richtung Horizont (gleiche Werte wie scene.fog)
    float fd = length(vWorld - cameraPosition);
    float fog = smoothstep(uFogRange.x, uFogRange.y, fd);
    alpha = mix(alpha, 1.0, fog);

    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    // Nebel zuletzt mischen - genau wie die eingebauten three.js-Materialien, sonst passen Wasser
    // und Terrain am Horizont nicht zusammen. uFogColor liegt dabei im selben Farbraum wie das
    // Ergebnis an dieser Stelle (siehe onBeforeRender in der Klasse).
    gl_FragColor.rgb = mix(gl_FragColor.rgb, uFogColor, fog);
  }
`;

export class Water {
  constructor({ level = 0, floorY = -10, size = 700, segments = 300, fogNear = 90, fogFar = 330 } = {}) {
    this.coast = new Coast();
    this.size = size;
    this.step = size / segments;
    this._refl = null; // Spiegelung: wird beim ersten renderReflection() angelegt
    this.group = new THREE.Group();

    // Meeresboden unter dem Wasser: gleiche Farbe/Material wie die Tiefe des Terrains,
    // dadurch geht die Insel nahtlos in den Ozean über (keine Kante scheint durch).
    this.floor = new THREE.Mesh(
      new THREE.PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#0e4a63', roughness: 0.95, metalness: 0 }),
    );
    this.floor.position.y = floorY;
    this.floor.frustumCulled = false;
    this.group.add(this.floor);
    const geometry = new THREE.PlaneGeometry(size, size, segments, segments);
    geometry.rotateX(-Math.PI / 2);

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        ...this.coast.uniforms,
        uTime: { value: 0 },
        uLightDir: { value: new THREE.Vector3(0, 1, 0) },
        uLightColor: { value: new THREE.Color(1, 1, 1) },
        uDeep: { value: new THREE.Color('#0b4a6e') },
        uShallow: { value: new THREE.Color('#2aa6b4') },
        uSky: { value: new THREE.Color('#bfdcf5') },
        uFogColor: { value: new THREE.Color('#bfdcf5') },
        uFogRange: { value: new THREE.Vector2(fogNear, fogFar) },
        uLight: { value: 1 },
        uReflection: { value: null },
        uTexMatrix: { value: new THREE.Matrix4() },
        uReflect: { value: 0 },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
    });
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.position.y = level;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    // Farbraum der Nebelfarbe passend zum Ziel wählen (so macht es three.js auch für scene.fog):
    //   direkt auf den Bildschirm -> sRGB (colorspace_fragment hat schon umgerechnet)
    //   in eine Render-Textur (Bloom) -> linear (Umrechnung passiert erst im OutputPass)
    this._horizon = new THREE.Color('#bfdcf5');
    this.mesh.onBeforeRender = (renderer) => {
      const space = renderer.getRenderTarget() === null ? renderer.outputColorSpace : THREE.LinearSRGBColorSpace;
      this._horizon.getRGB(this.material.uniforms.uFogColor.value, space);
    };
    this.group.add(this.mesh);
  }

  /**
   * Wasserfarben eines Themas (themes.js). Der Meeresboden bekommt die Tiefenfarbe des Geländes,
   * damit die Insel nahtlos ins Meer übergeht.
   * @param {{water: {deep: string, shallow: string}, palette: {deep: string}}} theme
   */
  setTheme(theme) {
    const u = this.material.uniforms;
    u.uDeep.value.set(theme.water.deep);
    u.uShallow.value.set(theme.water.shallow);
    /** @type {THREE.MeshStandardMaterial} */ (this.floor.material).color.set(theme.palette.deep);
  }

  setLevel(y) {
    this.mesh.position.y = y;
  }

  /** Licht/Himmel/Nebel von der Environment-Klasse übernehmen. */
  setLighting(state) {
    const u = this.material.uniforms;
    u.uLightDir.value.copy(state.lightDir);
    u.uLightColor.value.copy(state.lightColor);
    u.uSky.value.copy(state.horizon);
    this._horizon.copy(state.horizon); // Nebelfarbe wird in onBeforeRender umgerechnet
    u.uLight.value = state.lightLevel;
  }

  /**
   * Spiegelbild für dieses Bild rendern (nach dem Vorbild von three.js "Reflector").
   * Kostet einen zweiten Durchgang durch die Szene, deshalb in halber Auflösung und abschaltbar.
   * @param {THREE.WebGLRenderer} renderer
   * @param {THREE.Scene} scene
   * @param {THREE.PerspectiveCamera} camera
   */
  renderReflection(renderer, scene, camera) {
    const r = (this._refl ??= createReflectionState());
    const u = this.material.uniforms;
    const level = this.mesh.position.y;
    const size = renderer.getDrawingBufferSize(r.tmpSize);
    const w = Math.max(1, Math.floor(size.x / 2));
    const h = Math.max(1, Math.floor(size.y / 2));
    if (r.target.width !== w || r.target.height !== h) r.target.setSize(w, h);

    // Kamera unter Wasser (passiert praktisch nie): keine Spiegelung
    if (camera.position.y <= level + 0.05) {
      u.uReflect.value = 0;
      return;
    }
    // 1. Kamera-Position und Blickziel an der Ebene y = level spiegeln
    const cam = r.camera;
    cam.position.copy(camera.position);
    cam.position.y = 2 * level - camera.position.y;
    const look = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).add(camera.position);
    look.y = 2 * level - look.y;
    cam.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    cam.up.y = -cam.up.y;
    cam.lookAt(look);
    cam.far = camera.far;
    cam.updateMatrixWorld();
    cam.projectionMatrix.copy(camera.projectionMatrix);

    // 2. Matrix, mit der der Shader einen Weltpunkt in Textur-Koordinaten (0..1) umrechnet
    r.texMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    r.texMatrix.multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);

    // 3. Schräge Schnittebene: alles unter der Wasseroberfläche wird nicht mitgespiegelt
    //    (Technik von Eric Lengyel, wie im Reflector von three.js)
    r.plane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, level, 0));
    r.plane.applyMatrix4(cam.matrixWorldInverse);
    const clip = new THREE.Vector4(r.plane.normal.x, r.plane.normal.y, r.plane.normal.z, r.plane.constant);
    const pm = cam.projectionMatrix.elements;
    const q = new THREE.Vector4(
      (Math.sign(clip.x) + pm[8]) / pm[0],
      (Math.sign(clip.y) + pm[9]) / pm[5],
      -1,
      (1 + pm[10]) / pm[14],
    );
    clip.multiplyScalar(2 / clip.dot(q));
    pm[2] = clip.x;
    pm[6] = clip.y;
    pm[10] = clip.z + 1;
    pm[14] = clip.w;

    // 4. Szene ohne das Wasser selbst in die Textur rendern
    const prevTarget = renderer.getRenderTarget();
    const prevShadow = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false; // Schatten wurden schon für die Hauptkamera berechnet
    this.mesh.visible = false;
    renderer.setRenderTarget(r.target);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.setRenderTarget(prevTarget);
    this.mesh.visible = true;
    renderer.shadowMap.autoUpdate = prevShadow;

    u.uReflection.value = r.target.texture;
    u.uTexMatrix.value.copy(r.texMatrix);
    u.uReflect.value = 1;
  }

  /** Spiegelung aus: das Wasser spiegelt wieder nur die Himmelsfarbe. */
  disableReflection() {
    this.material.uniforms.uReflect.value = 0;
  }

  update(time, camera) {
    this.material.uniforms.uTime.value = time;
    // Der Wasserteppich wandert mit der Kamera, aber nur in Gitterschritten
    // (so "schwimmen" die Wellen-Vertices nicht).
    this.mesh.position.x = Math.round(camera.position.x / this.step) * this.step;
    this.mesh.position.z = Math.round(camera.position.z / this.step) * this.step;
    this.floor.position.x = camera.position.x;
    this.floor.position.z = camera.position.z;
  }
}

/** Render-Textur, Spiegelkamera und Hilfsobjekte (einmal angelegt, jedes Bild wiederverwendet). */
function createReflectionState() {
  return {
    // HalfFloat: helle Stellen (Sonne) bleiben über 1 und leuchten im Wasser mit Bloom
    target: new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType }),
    camera: new THREE.PerspectiveCamera(),
    texMatrix: new THREE.Matrix4(),
    plane: new THREE.Plane(),
    tmpSize: new THREE.Vector2(),
  };
}
