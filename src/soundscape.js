// Eigene Partitur, acht Takte in 6/8. Die Schleife wird einmal als Mono-PCM
// berechnet. Dadurch hängt das Timing der Musik nicht von der Bildrate ab.
export function menuMusic(rate = 22050) {
  const beat = 0.32;
  const bars = [
    [50, 66, 69, 74, 0, 73, 69],
    [45, 64, 69, 71, 0, 0, 64],
    [47, 66, 0, 69, 71, 74, 0],
    [43, 67, 0, 0, 62, 64, 0],
    [50, 66, 69, 76, 0, 74, 73],
    [42, 69, 0, 66, 0, 64, 0],
    [43, 62, 67, 71, 69, 0, 64],
    [45, 66, 64, 0, 62, 0, 0],
  ];
  const pcm = new Float32Array(Math.round(rate * beat * 6 * bars.length));
  function pluck(step, note, level) {
    const offset = Math.round(step * beat * rate);
    const omega = 2 * Math.PI * 440 * 2 ** ((note - 69) / 12);
    for (let i = 0; i < rate * 1.6; i++) {
      const t = i / rate,
        phase = t * omega;
      const env = Math.min(1, t * 120) * Math.exp(-4 * t) * Math.min(1, (1.6 - t) * 20);
      pcm[(offset + i) % pcm.length] +=
        level * env * (Math.sin(phase) + 0.23 * Math.sin(phase * 2.002) + 0.09 * Math.sin(phase * 3));
    }
  }
  bars.forEach(([root, ...line], bar) => {
    pluck(bar * 6, root, 0.12);
    pluck(bar * 6 + 3, root + 7, 0.075);
    line.forEach((note, i) => {
      if (note) pluck(bar * 6 + i, note, 0.085);
    });
  });
  return pcm;
}

const climates = {
  Tropen: { surf: 0.19, air: 660, birds: true },
  Vulkan: { surf: 0.078, air: 330, birds: false },
  Felsen: { surf: 0.18, air: 890, birds: false },
  Wiese: { surf: 0.15, air: 490, birds: true },
  Wüste: { surf: 0.062, air: 1100, birds: false },
  Winter: { surf: 0.095, air: 270, birds: false },
};

export function weather(theme, wind, maxWind) {
  const climate = climates[theme] ?? climates.Wiese;
  const strength = maxWind > 0 ? Math.min(1, Math.abs(wind) / maxWind) : 0;
  return { ...climate, cutoff: climate.air * (1 + strength), gust: 0.035 + strength * 0.19 };
}

/** @param {AudioContext} ac */
function loop(ac, buffer, output, speed = 1) {
  const source = ac.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.playbackRate.value = speed;
  source.connect(output);
  source.start();
  return source;
}

export class Soundscape {
  /** @param {AudioContext} ac */
  constructor(ac, noise, master) {
    this.ac = ac;
    const bus = () => {
      const g = ac.createGain();
      g.connect(master);
      return g;
    };
    this.effects = bus();
    this.music = bus();
    this.ambient = bus();
    this.themeGain = ac.createGain();
    this.themeGain.gain.value = 0;
    this.themeGain.connect(this.music);
    const notes = menuMusic();
    const buffer = ac.createBuffer(1, notes.length, 22050);
    buffer.getChannelData(0).set(notes);
    this.song = buffer;
    /** @type {AudioBufferSourceNode|null} */
    this.player = null;
    const layer = (hz, speed) => {
      const filter = ac.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 0.58;
      filter.frequency.value = hz;
      const gain = ac.createGain();
      gain.gain.value = 0;
      filter.connect(gain).connect(this.ambient);
      loop(ac, noise, filter, speed);
      return { filter, gain: gain.gain };
    };
    this.surf = layer(800, 0.79);
    this.wind = layer(400, 0.53);
    this.foam = layer(3100, 1.13);
    this.nextCall = ac.currentTime + 6;
    this.nextUpdate = 0;
    this.screen = '';
    /** @type {ReturnType<Soundscape['motor']>|null} */
    this.engine = null;
  }

  // Kurzer, zweistimmiger Ruf mit einem leiseren Nachklang.
  gull(t) {
    const ac = this.ac;
    for (const delay of [0, 0.32]) {
      const o = ac.createOscillator(),
        g = ac.createGain();
      const start = t + delay,
        hz = delay ? 790 : 920;
      o.frequency.setValueAtTime(hz, start);
      o.frequency.linearRampToValueAtTime(hz * 1.35, start + 0.07);
      o.frequency.exponentialRampToValueAtTime(hz * 0.82, start + 0.29);
      g.gain.setValueAtTime(0, start);
      g.gain.linearRampToValueAtTime(delay ? 0.014 : 0.023, start + 0.055);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.31);
      o.connect(g).connect(this.ambient);
      o.start(start);
      o.stop(start + 0.32);
    }
  }

  motor() {
    const ac = this.ac;
    const motor = ac.createOscillator(),
      rotor = ac.createOscillator();
    motor.type = 'sawtooth';
    const filter = ac.createBiquadFilter(),
      gain = ac.createGain(),
      pan = ac.createStereoPanner();
    filter.frequency.value = 380;
    gain.gain.value = 0;
    rotor.frequency.value = 17;
    const pulse = ac.createGain();
    pulse.gain.value = 0.28;
    const chop = ac.createGain();
    rotor.connect(pulse).connect(chop.gain);
    motor.connect(filter).connect(chop).connect(gain).connect(pan).connect(this.effects);
    motor.start();
    rotor.start();
    return { motor, rotor, gain, pan };
  }

  update(screen, theme, wind, maxWind, plane) {
    const t = this.ac.currentTime;
    const fade = (param, value, seconds = 0.15) => param.setTargetAtTime(value, t, seconds);
    if (screen !== this.screen) {
      this.screen = screen;
      if (screen === 'start') {
        this.player = loop(this.ac, this.song, this.themeGain);
        fade(this.themeGain.gain, 1, 0.25);
      } else if (this.player) {
        fade(this.themeGain.gain, 0, 0.045);
        this.player.stop(t + 0.3);
        this.player = null;
      }
    }
    if (plane && !screen) {
      const engine = (this.engine ??= this.motor());
      // Abstand zur Mitte des Abwurfbereichs, in Flugrichtung gemessen.
      const x = (plane.plane.position.x - plane.drops[Math.floor(plane.drops.length / 2)].pos.x) / 32;
      fade(engine.pan.pan, 0.85 * Math.tanh(x), 0.05);
      fade(engine.motor.frequency, 84 - 16 * Math.tanh(x * plane.dir), 0.06);
      fade(engine.gain.gain, 0.32 / (1 + x * x), 0.07);
    } else if (this.engine) {
      fade(this.engine.gain.gain, 0, 0.04);
      this.engine.motor.stop(t + 0.26);
      this.engine.rotor.stop(t + 0.26);
      this.engine = null;
    }
    if (t < this.nextUpdate) return;
    this.nextUpdate = t + 0.1;
    const { surf, cutoff, gust, birds } = weather(theme, wind, maxWind);
    const level = screen === 'pause' ? 0.18 : 1;
    const wave = 0.52 + 0.31 * Math.sin(t * 0.91) + 0.16 * Math.sin(t * 1.61);
    fade(this.surf.gain, level * surf * wave);
    fade(this.foam.gain, level * surf * 0.28 * wave ** 2);
    fade(this.wind.filter.frequency, cutoff, 0.6);
    fade(this.wind.gain, level * gust * (0.68 + 0.24 * Math.sin(t * 0.55) + 0.08 * Math.sin(t * 2.1)));
    if (t >= this.nextCall) {
      if (birds && screen !== 'pause') this.gull(t);
      this.nextCall = t + 15 + Math.random() * 18;
    }
  }
}
