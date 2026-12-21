// Web Audio mit synthetischen Effekten und lokalem Chorsample.
// Browser erlauben Audio erst nach einer Nutzeraktion. Deshalb wird der
// AudioContext beim ersten Tastendruck/Klick erzeugt (unlock()).
// ---------------------------------------------------------------------------

import { Soundscape } from './soundscape.js';

const audioKey = 'inselduell3d-audio';
export function mixLevels(input) {
  const levels = { music: 0.4, ambient: 0.5, effects: 1 };
  for (const key of Object.keys(levels)) {
    const value = input?.[key];
    if (Number.isFinite(value) && value >= 0 && value <= 1) levels[key] = value;
  }
  return levels;
}

export class Sound {
  constructor() {
    /** @type {AudioContext | null} */
    this.ctx = null;
    /** @type {AudioBuffer|null} */
    this.choirBuffer = null;
    /** @type {AudioBufferSourceNode|null} */
    this.voice = null;
    /** @type {GainNode | null} */
    this.master = null;
    this.volume = 0.6;
    this.mix = mixLevels(null);
    try {
      this.mix = mixLevels(JSON.parse(localStorage.getItem(audioKey) ?? 'null'));
    } catch {
      /* Speicher gesperrt */
    }
    /** @type {Soundscape|null} */
    this.scene = null;
    this.muted = false;
    /** @type {AudioBuffer | null} */
    this._noise = null;
    /** @type {{o: OscillatorNode, g: GainNode} | null} Ladeton (Oszillator, Lautstärke) */
    this._charge = null;
  }

  /** Bei der ersten Nutzeraktion aufrufen. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
    } catch {
      // Ein blockiertes Audiogerät darf den Start per Klick oder Tastatur nicht abbrechen.
      return;
    }
    document.addEventListener('visibilitychange', () => {
      const change = document.hidden ? this.ac.suspend() : this.ac.resume();
      void change.catch(() => {});
    });
    fetch(import.meta.env.BASE_URL + 'halleluja.wav')
      .then((r) => r.arrayBuffer())
      .then((bytes) => this.ac.decodeAudioData(bytes))
      .then((buffer) => {
        this.choirBuffer = buffer;
      })
      .catch(() => {
        /* Ersatzklang bei fehlender Datei */
      });
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    // Kompressor gegen Übersteuern, wenn mehrere Explosionen gleichzeitig laufen
    const comp = this.ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(this.ctx.destination);

    // 6 Sekunden weißes Rauschen als Grundmaterial für Explosion, Zischen, Wasser
    const len = this.ctx.sampleRate * 6;
    this._noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this._noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.scene = new Soundscape(this.ctx, this._noise, this.master);
    for (const key of ['music', 'ambient', 'effects']) this.scene[key].gain.value = this.mix[key];
  }

  setMix(key, value) {
    if (!Object.hasOwn(this.mix, key) || !Number.isFinite(value)) return;
    const level = Math.min(1, Math.max(0, value));
    this.mix[key] = level;
    if (this.scene) this.scene[key].gain.setTargetAtTime(level, this.ac.currentTime, 0.02);
    try {
      localStorage.setItem(audioKey, JSON.stringify(this.mix));
    } catch {
      /* Sitzung ohne Speicher */
    }
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.value = this.muted ? 0 : v;
  }

  toggleMute() {
    this.muted = !this.muted;
    this.setVolume(this.volume);
    return this.muted;
  }

  stopChoir() {
    this.voice?.stop();
    this.voice = null;
  }
  choir() {
    if (!this.ready) return;
    if (!this.choirBuffer) {
      this.tick();
      return;
    }
    this.stopChoir();
    const source = this.ac.createBufferSource();
    source.buffer = this.choirBuffer;
    const gain = this.ac.createGain();
    gain.gain.value = 0.65;
    source.connect(gain).connect(this.out);
    this.voice = source;
    source.onended = () => {
      if (this.voice === source) this.voice = null;
    };
    source.start();
  }
  get ready() {
    return !!this.ctx && this.ctx.state === 'running';
  }

  /** AudioContext. Nur nach "if (!this.ready) return" benutzen, dann ist er sicher vorhanden. */
  get ac() {
    return /** @type {AudioContext} */ (this.ctx);
  }

  /** Ausgang (Lautstärke). Gleiche Bedingung wie bei ac. */
  get out() {
    return /** @type {GainNode} */ (this.scene?.effects);
  }

  // -------------------------------------------------------------- Bausteine

  _env(gainNode, t, attack, peak, decay) {
    const g = gainNode.gain;
    g.setValueAtTime(0.0001, t);
    g.exponentialRampToValueAtTime(peak, t + attack);
    g.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  _noiseSource(t, duration) {
    const src = this.ac.createBufferSource();
    src.buffer = this._noise;
    src.start(t, Math.random() * 1.5, duration);
    return src;
  }

  _tone(type, f0, f1, t, duration, peak) {
    const o = this.ac.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + duration);
    const g = this.ac.createGain();
    this._env(g, t, 0.005, peak, duration);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + duration + 0.05);
  }

  // ----------------------------------------------------------------- Effekte

  /** Explosion: gefiltertes Rauschen (Knall + Grollen) und ein tiefer Sinus-"Wumms". */
  explosion(size = 1) {
    if (!this.ready) return;
    const t = this.ac.currentTime;
    const dur = 0.8 + size * 0.6;
    const src = this._noiseSource(t, dur);
    const lp = this.ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3000, t);
    lp.frequency.exponentialRampToValueAtTime(120, t + dur);
    const g = this.ac.createGain();
    this._env(g, t, 0.01, 1.2 * size, dur);
    src.connect(lp).connect(g).connect(this.out);
    const pitch = 0.93 + Math.random() * 0.14;
    this._tone('sine', 118 * pitch, 34, t, 0.55, 0.92 * size);
    this._tone('triangle', 190 * pitch, 49, t + 0.035, 0.35 + 0.18 * size, 0.34 * size);
    this._tone('sine', 78, 35, t + 0.12, 0.65, 0.28 * size);
  }

  /** Bazooka-Abschuss: kurzes, aufsteigendes Zischen. */
  launch() {
    if (!this.ready) return;
    const t = this.ac.currentTime;
    const src = this._noiseSource(t, 0.45);
    const bp = this.ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 2;
    bp.frequency.setValueAtTime(400, t);
    bp.frequency.exponentialRampToValueAtTime(2500, t + 0.35);
    const g = this.ac.createGain();
    this._env(g, t, 0.02, 0.7, 0.4);
    src.connect(bp).connect(g).connect(this.out);
    this._tone('triangle', 90, 60, t, 0.15, 0.4);
  }

  land(drop) {
    if (!this.ready || drop < 0.35) return;
    const strength = Math.min(1, drop / 5);
    this._tone('sine', 148, 57, this.ac.currentTime, 0.14, 0.09 + 0.2 * strength);
    this._tone('triangle', 420, 120, this.ac.currentTime, 0.06, 0.04 + 0.07 * strength);
  }

  /** Kiste aufgesammelt: zwei kurze, aufsteigende Töne. */
  pickup() {
    if (!this.ready) return;
    const t = this.ac.currentTime;
    this._tone('triangle', 520, 660, t, 0.1, 0.3);
    this._tone('triangle', 780, 1040, t + 0.09, 0.14, 0.3);
  }

  /** Schrotflinte: harter, kurzer Knall (Rauschen durch Hochpass) mit tiefem Schlag. */
  shotgun() {
    if (!this.ready) return;
    const t = this.ac.currentTime;
    const src = this._noiseSource(t, 0.35);
    const hp = this.ac.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 600;
    const g = this.ac.createGain();
    this._env(g, t, 0.002, 1.1, 0.3);
    src.connect(hp).connect(g).connect(this.out);
    this._tone('sine', 140, 50, t, 0.18, 0.8);
  }

  /** Granate werfen: kurzer "Schwupp"-Ton. */
  throw() {
    if (!this.ready) return;
    this._tone('triangle', 300, 700, this.ac.currentTime, 0.12, 0.25);
  }

  /** Abprallen: kurzes metallisches "Tock", Lautstärke je nach Aufprall. */
  bounce(strength = 5) {
    if (!this.ready) return;
    const v = Math.min(0.5, strength / 25);
    const t = this.ac.currentTime;
    this._tone('square', 900, 500, t, 0.04, v * 0.4);
    this._tone('sine', 220, 160, t, 0.08, v);
  }

  /** Wasser: Rauschen mit Hochpass, langsam abklingend. */
  splash() {
    if (!this.ready) return;
    const t = this.ac.currentTime;
    const src = this._noiseSource(t, 0.9);
    const hp = this.ac.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(1800, t);
    hp.frequency.exponentialRampToValueAtTime(500, t + 0.8);
    const g = this.ac.createGain();
    this._env(g, t, 0.03, 0.6, 0.8);
    src.connect(hp).connect(g).connect(this.out);
  }

  /** Aufladen: Ton steigt mit der Kraft. start/update/stop. */
  chargeStart() {
    if (!this.ready || this._charge) return;
    const o = this.ac.createOscillator();
    o.type = 'sawtooth';
    const lp = this.ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1200;
    const g = this.ac.createGain();
    g.gain.value = 0.08;
    o.connect(lp).connect(g).connect(this.out);
    o.frequency.value = 150;
    o.start();
    this._charge = { o, g };
  }

  chargeUpdate(power) {
    if (this._charge) this._charge.o.frequency.setTargetAtTime(150 + power * 650, this.ac.currentTime, 0.02);
  }

  chargeStop() {
    if (!this._charge) return;
    const { o, g } = this._charge;
    g.gain.setTargetAtTime(0.0001, this.ac.currentTime, 0.02);
    o.stop(this.ac.currentTime + 0.1);
    this._charge = null;
  }

  /** Wurm getroffen: tiefes "Uff" (Sägezahn durch Tiefpass, Tonhöhe fällt). */
  hurt() {
    if (!this.ready) return;
    const t = this.ac.currentTime;
    const o = this.ac.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(230 + Math.random() * 55, t);
    o.frequency.exponentialRampToValueAtTime(110, t + 0.25);
    const lp = this.ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    const g = this.ac.createGain();
    this._env(g, t, 0.01, 0.35, 0.25);
    o.connect(lp).connect(g).connect(this.out);
    o.start(t);
    o.stop(t + 0.3);
  }

  jump() {
    if (!this.ready) return;
    this._tone('sine', 260, 610, this.ac.currentTime, 0.17, 0.19);
    this._tone('triangle', 410, 820, this.ac.currentTime + 0.035, 0.11, 0.06);
  }

  /** Neue Runde: zwei kurze Töne. */
  turn() {
    if (!this.ready) return;
    const t = this.ac.currentTime;
    this._tone('triangle', 660, 660, t, 0.1, 0.25);
    this._tone('triangle', 990, 990, t + 0.12, 0.14, 0.25);
  }

  /** Letzte Sekunden der Runde: Ticken. */
  tick() {
    if (!this.ready) return;
    this._tone('square', 1500, 1400, this.ac.currentTime, 0.03, 0.12);
  }

  /** Sudden Death: tiefer, unheilvoller Ton. */
  alarm() {
    if (!this.ready) return;
    const t = this.ac.currentTime;
    for (let i = 0; i < 3; i++) this._tone('sawtooth', 220, 180, t + i * 0.35, 0.3, 0.2);
  }

  /** Spielende: kleine Fanfare (C-Dur-Dreiklang aufwärts). */
  fanfare() {
    if (!this.ready) return;
    const t = this.ac.currentTime;
    [523, 659, 784, 1047].forEach((f, i) => this._tone('triangle', f, f, t + i * 0.15, i === 3 ? 0.6 : 0.14, 0.3));
  }
}
