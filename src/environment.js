import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Himmel, Sonne/Mond, Licht, Schatten, Nebel und Wolken - gesteuert über die Tageszeit.
//
// Wolken: kein Bild und keine Objekte, sondern prozedural im Himmels-Shader berechnet.
//   1. Die Blickrichtung wird auf eine gedachte Wolkenebene über der Insel projiziert (d.xz / d.y).
//   2. Dort liefert "fraktales Rauschen" (fbm: mehrere Lagen Value-Noise, jede doppelt so fein
//      und halb so stark) eine Wolkendichte zwischen 0 und 1.
//   3. Ein Schwellwert (Bewölkung) entscheidet, wo Wolke ist. Die Farbe folgt der Tageszeit.
//   4. Die Wolkenebene wird jeden Frame verschoben: langsam von selbst, dazu mit dem Wind.
// ---------------------------------------------------------------------------

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uHorizon;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uNight;
  uniform bool uPanorama;
  uniform vec2 uCloudOffset;
  uniform float uCloudCover;
  uniform vec3 uCloudLit;
  uniform vec3 uCloudShade;
  varying vec3 vDir;

  // Pseudo-Zufall fuer einen Gitterpunkt (GLSL-Kommentare bleiben ASCII)
  float hash2(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  // Value-Noise: Zufallswerte an Gitterpunkten, weich dazwischen interpoliert
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash2(i);
    float b = hash2(i + vec2(1.0, 0.0));
    float c = hash2(i + vec2(0.0, 1.0));
    float e = hash2(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, e, f.x), f.y);
  }

  // Fraktales Rauschen: 5 Lagen, jede doppelt so fein und halb so stark
  float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 5; i++) {
      v += amp * vnoise(p);
      p = p * 2.03 + vec2(1.7, 9.2);
      amp *= 0.5;
    }
    return v;
  }

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.1));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  void main() {
    vec3 d = normalize(vDir);
    float t = clamp(d.y, 0.0, 1.0);
    vec3 col = mix(uHorizon, uTop, pow(t, 0.5));

    if(uPanorama){
      float dusk=1.0-smoothstep(0.0,0.38,abs(uSunDir.y));
      vec3 zenith=mix(vec3(.035,.32,.78),vec3(.016,.043,.14),uNight);
      zenith=mix(zenith,vec3(.19,.125,.38),dusk);
      col=mix(uHorizon,zenith,smoothstep(0.,.54,t)*.86);
      col+=dusk*vec3(.38,.095,.023)*smoothstep(.0,.075,t)*(1.-smoothstep(.08,.38,t));
      vec3 moonDir=normalize(vec3(.52-uSunDir.x*.30,.075+.015*uNight,-1.));
      float distMoon=length(d-moonDir);
      col+=uNight*vec3(.28,.44,.74)*exp(-11.*distMoon);
      col=mix(col,vec3(.85,.93,1.),(1.-smoothstep(.040,.043,distMoon))*uNight);
    }
    // Sonnenscheibe + Glow
    float s = max(dot(d, normalize(uSunDir)), 0.0);
    col += uSunColor * (pow(s, 900.0) * 4.0 + pow(s, 24.0) * 0.25);

    // Sterne, nur nachts und oberhalb des Horizonts
    float star = step(0.9975, hash(floor(d * 180.0))) * smoothstep(0.02, 0.25, d.y) * uNight;
    col += vec3(star);

    // Wolken auf einer gedachten Ebene ueber der Insel
    if (d.y > 0.0 && uCloudCover > 0.0) {
      vec2 uv = d.xz / (d.y + 0.25) * 1.2 + uCloudOffset;
      if(uPanorama) uv=uv*vec2(1.55,2.1)+vec2(1.7,-.5);
      float n = fbm(uv * 0.55) * 0.75 + fbm(uv * 1.4 + 3.0) * 0.25;
      float dens = smoothstep(1.0 - uCloudCover, 1.0 - uCloudCover + 0.16, n);
      if(uPanorama) dens=mix(dens,smoothstep(.57-uCloudCover*.40,.70-uCloudCover*.40,n)*smoothstep(.0,.47,uCloudCover),.68);
      dens *= smoothstep(0.0, 0.07, d.y); // direkt am Horizont ausblenden (dort liegt der Nebel)
      // dicke Stellen (hohes Rauschen) dunkler, Seite zur Sonne heller
      float light = clamp(1.0 - (n - 0.45) * 1.6 + pow(s, 6.0) * 0.6, 0.0, 1.0);
      vec3 cloud = mix(uCloudShade, uCloudLit, light);
      col = mix(col, cloud, dens * 0.95);
    }

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const SKY = {
  day: { top: new THREE.Color('#2f6fc9'), horizon: new THREE.Color('#bfdcf5') },
  dusk: { top: new THREE.Color('#3a4a8c'), horizon: new THREE.Color('#ff9a62') },
  night: { top: new THREE.Color('#02040c'), horizon: new THREE.Color('#0c1630') },
};

const CLOUD_DRIFT = 0.004; // Grunddrift der Wolken (Ebene-Einheiten pro Sekunde)
const CLOUD_WIND = 0.012; // zusätzliche Drift pro Windstärke-Einheit
const CLOUD_DAY = new THREE.Color('#ffffff');
const CLOUD_NIGHT = new THREE.Color('#2a3348');

const SUN_LOW = new THREE.Color('#ff8c4a');
const SUN_HIGH = new THREE.Color('#fff2d6');
const MOON = new THREE.Color('#8fa6ff');

function smooth(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export class Environment {
  constructor(scene, { shadowExtent = 100, fogNear = 90, fogFar = 330 } = {}) {
    this.scene = scene;
    this.top = new THREE.Color();
    this.horizon = new THREE.Color();
    this._sunDir = new THREE.Vector3();
    this._lightDir = new THREE.Vector3();

    // Himmelskuppel (folgt der Kamera, siehe main.js)
    this.skyMaterial = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      toneMapped: false, // Horizontfarbe soll exakt der Nebelfarbe entsprechen (Nebel wird nach dem Tonemapping gemischt)
      uniforms: {
        uTop: { value: new THREE.Color() },
        uHorizon: { value: new THREE.Color() },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uSunColor: { value: new THREE.Color() },
        uNight: { value: 0 },
        uPanorama: { value: true },
        uCloudOffset: { value: new THREE.Vector2() },
        uCloudCover: { value: 0.5 },
        uCloudLit: { value: new THREE.Color() },
        uCloudShade: { value: new THREE.Color() },
      },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), this.skyMaterial);
    this.sky.renderOrder = -1;
    this.sky.frustumCulled = false;
    scene.add(this.sky);

    // Umgebungslicht (Himmel oben, Boden unten) + eine Lichtquelle mit Schatten
    this.hemi = new THREE.HemisphereLight(0xbfd8ff, 0x5a4a38, 0.9);
    scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xfff2d6, 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const cam = this.sun.shadow.camera;
    cam.left = -shadowExtent;
    cam.right = shadowExtent;
    cam.top = shadowExtent;
    cam.bottom = -shadowExtent;
    cam.near = 1;
    cam.far = 400;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.06;
    this.sun.target.position.set(0, 5, 0);
    scene.add(this.sun, this.sun.target);

    scene.fog = new THREE.Fog(0xbfdcf5, fogNear, fogFar);

    /** Werte, die andere Objekte (Wasser, Effekte) brauchen */
    this.state = {
      lightDir: this._lightDir,
      lightColor: new THREE.Color(),
      horizon: this.horizon,
      lightLevel: 1,
    };
    this.setHour(15);
  }

  /** Bewölkung 0 (klar) bis 1 (bedeckt). */
  get cloudCover() {
    return this.skyMaterial.uniforms.uCloudCover.value;
  }

  set cloudCover(v) {
    this.skyMaterial.uniforms.uCloudCover.value = Math.min(1, Math.max(0, v));
  }

  /** Aktuelle Verschiebung der Wolkenebene (für Tests und Debug). */
  get cloudOffset() {
    return this.skyMaterial.uniforms.uCloudOffset.value;
  }

  /**
   * Wolken ziehen lassen: langsame Grunddrift plus Wind.
   * Positiver Wind (nach rechts) verschiebt die Wolken nach rechts. Weil der Shader die Ebene
   * mit +Offset abtastet, wandert das Muster dafür in Richtung -Offset: deshalb das Minus.
   */
  updateClouds(dt, wind = 0) {
    this.cloudOffset.x -= (CLOUD_DRIFT + wind * CLOUD_WIND) * dt;
    this.cloudOffset.y -= CLOUD_DRIFT * 0.3 * dt;
  }

  /** hour: 0..24 (6 = Sonnenaufgang, 12 = Mittag, 18 = Sonnenuntergang, 0 = Mitternacht) */
  setHour(hour, panorama = true) {
    this.hour = hour;
    const a = ((hour - 6) / 12) * Math.PI;
    const elev = Math.sin(a); // Sonnenhöhe: +1 Mittag, 0 Horizont, -1 Mitternacht
    const azim = Math.cos(a);
    const sunDir = this._sunDir.set(azim, elev, 0.55).normalize();

    // Himmelsfarben: Tag <-> Dämmerung <-> Nacht
    for (const key of ['top', 'horizon']) {
      const out = this[key];
      if (elev >= 0) out.copy(SKY.dusk[key]).lerp(SKY.day[key], smooth(0, 0.4, elev));
      else out.copy(SKY.dusk[key]).lerp(SKY.night[key], smooth(0, 0.3, -elev));
    }

    // Die Sonne beleuchtet das Gelände bis knapp unter den Horizont (Abendrot, passend zum Himmel),
    // danach übernimmt ein schwaches Mondlicht aus der Gegenrichtung.
    const sunMode = elev > -0.08;
    const dayAmt = smooth(-0.06, 0.22, elev);
    const nightAmt = smooth(0, 0.3, -elev);
    const moonAmt = smooth(-0.1, -0.4, elev);
    const intensity = sunMode ? 3.4 * dayAmt : 0.55 * moonAmt;
    if (sunMode)
      this._lightDir.set(azim, Math.max(elev, 0.05), 0.55).normalize(); // nie von unten beleuchten
    else this._lightDir.set(-azim, -elev, 0.55).normalize();

    this.sun.position.copy(this._lightDir).multiplyScalar(150).add(this.sun.target.position);
    this.sun.intensity = intensity;
    if (sunMode) this.sun.color.copy(SUN_LOW).lerp(SUN_HIGH, smooth(0, 0.35, elev));
    else this.sun.color.copy(MOON);

    const hemiDay = smooth(-0.4, 0.3, elev); // Himmelslicht reicht in die Dämmerung hinein
    // Umgebungslicht wird in three.js schwächer gewichtet als Sonnenlicht, daher die hohen Werte
    this.hemi.intensity = 0.3 + 1.2 * hemiDay;
    this.hemi.color.copy(this.horizon).lerp(this.top, 0.5);
    this.hemi.groundColor.setRGB(0.35, 0.28, 0.2).multiplyScalar(0.2 + 0.8 * hemiDay);

    // Kühles Fülllicht in den Schatten, warme Sonnenflächen. Die Nacht bleibt unverändert.
    if (panorama) {
      this.hemi.color.b *= 1 + 0.15 * hemiDay;
      this.hemi.groundColor.b += 0.085 * hemiDay;
      this.hemi.groundColor.r -= 0.055 * hemiDay;
      this.sun.color.b *= 1 - 0.075 * smooth(0, 0.35, elev);
    }
    this.scene.fog.color.copy(this.horizon);

    const u = this.skyMaterial.uniforms;
    u.uTop.value.copy(this.top);
    u.uHorizon.value.copy(this.horizon);
    u.uSunDir.value.copy(sunDir);
    u.uSunColor.value
      .copy(SUN_LOW)
      .lerp(SUN_HIGH, smooth(0, 0.35, elev))
      .multiplyScalar(smooth(-0.15, 0.05, elev));
    u.uNight.value = nightAmt;
    // Wolkenfarbe: tagsüber weiß, in der Dämmerung von der tiefen Sonne angestrahlt, nachts dunkel
    u.uCloudLit.value
      .copy(SUN_LOW)
      .lerp(CLOUD_DAY, smooth(0.05, 0.45, elev))
      .lerp(CLOUD_NIGHT, nightAmt);
    u.uCloudShade.value.copy(this.horizon).lerp(this.top, 0.5).multiplyScalar(0.62);

    this.state.lightColor.copy(this.sun.color).multiplyScalar(intensity / 3.4);
    this.state.lightLevel = 0.18 + 0.82 * hemiDay;
  }
}
