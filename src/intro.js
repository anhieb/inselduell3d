import { Vector3 } from 'three';

export const duration = 20;
function ease(t) {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

// Zwei verdeckte Schnitte trennen Küste, Nahaufnahme und Logo.
export function introFrame(t) {
  const blackout = Math.max(1 - ease(t / 1.35), ...[11.8, 15.9].map((cut) => 1 - ease(Math.abs(t - cut) / 0.38)));
  return { blackout, title: ease((t - 16) / 0.9), exit: ease((t - 19.15) / 0.85) };
}

export function fly(camera, t, hero) {
  const p = camera.position;
  if (t < 11.8) {
    const u = t / 11.8,
      rise = ease((t - 2) / 8);
    p.set(-54 + 94 * u, 2.4 + 22 * rise, 116 - 91 * ease(u));
    camera.lookAt(-26 + 47 * u, -37 + 45 * ease((t - 1.6) / 4.7), 64 * (1 - ease(t / 6)));
  } else if (t < 15.9) {
    const u = (t - 11.8) / 4.1;
    const distance = (6 + 4 * u) * Math.max(1, 0.95 / camera.aspect);
    p.set(hero.x - 1.6 + 3 * u, hero.y + 2.25 + u * 1.6, distance);
    camera.lookAt(hero.x + 0.85, hero.y + 1, 0);
  } else {
    const u = ease((t - 15.9) / 4.1);
    p.set(-22 - 16 * u, 39 - 7 * u, 66 - 14 * u);
    camera.lookAt(0, 2, 0);
  }
}

// Eigene kurze Partitur. Beim späten Einschalten nur die verbleibenden Takte spielen.
function score(sound, elapsed) {
  const ac = sound.ac;
  const bus = ac.createGain();
  bus.connect(sound.scene.music);
  const voices = /** @type {OscillatorNode[]} */ ([]);
  const chords = [
    [38, 57, 62, 66],
    [34, 53, 62, 65],
    [41, 57, 60, 65],
    [36, 55, 60, 64],
    [38, 57, 62, 69],
  ];
  chords.forEach((notes, bar) => {
    notes.forEach((note, i) => {
      const start = bar * 4 + i * 0.18;
      const end = bar * 4 + 3.98;
      if (end - elapsed < 0.12) return;
      const a = ac.currentTime + Math.max(0, start - elapsed);
      const b = ac.currentTime + end - elapsed;
      const osc = ac.createOscillator(),
        gain = ac.createGain();
      osc.type = i === 3 ? 'triangle' : 'sine';
      osc.frequency.value = 440 * 2 ** ((note - 69) / 12);
      gain.gain.setValueAtTime(0, a);
      gain.gain.linearRampToValueAtTime(i === 0 ? 0.12 : 0.058, a + Math.min(0.48, (b - a) * 0.4));
      gain.gain.exponentialRampToValueAtTime(0.0001, b);
      osc.connect(gain).connect(bus);
      osc.start(a);
      osc.stop(b);
      voices.push(osc);
    });
  });
  return () => {
    bus.gain.setTargetAtTime(0, ac.currentTime, 0.015);
    for (const voice of voices) voice.stop(ac.currentTime + 0.09);
    setTimeout(() => bus.disconnect(), 150);
  };
}

export function createIntro({ camera, rig, menu, world, fx, sound, terrain }) {
  const film = document.createElement('dialog');
  film.id = 'intro';
  film.setAttribute('aria-label', 'Inselduell3D – Intro');
  film.innerHTML =
    '<div class="film-title">Inselduell<span>3D</span></div><div class="film-controls"><button type="button" class="listen"></button><button type="button" class="skip" autofocus>Überspringen</button></div><div class="progress"></div>';
  document.body.append(film);
  const skip = /** @type {HTMLButtonElement} */ (film.querySelector('.skip'));
  const listen = /** @type {HTMLButtonElement} */ (film.querySelector('.listen'));
  let time = 0,
    fired = false,
    first = true;
  const hero = new Vector3();
  let stopMusic = /** @type {null|(()=>void)} */ (null);
  function finish() {
    if (!film.open) return;
    stopMusic?.();
    stopMusic = null;
    fx.reset();
    rig.place(new Vector3(0, 2, 0), new Vector3(-38, 30, 52));
    menu.el.style.removeProperty('opacity');
    film.close();
    menu.el.querySelector('[data-act="start"]')?.focus({ preventScroll: true });
  }
  skip.onclick = finish;
  film.oncancel = (event) => {
    event.preventDefault();
    finish();
  };
  function toggle() {
    const enable = !sound.ready || sound.muted;
    sound.unlock();
    if (sound.muted === enable) sound.toggleMute();
  }
  listen.onclick = toggle;
  film.onkeydown = (e) => {
    e.stopPropagation();
    if (e.code === 'Escape' || e.code === 'KeyM') {
      e.preventDefault();
      if (!e.repeat) (e.code === 'Escape' ? finish : toggle)();
    }
  };
  function update(dt) {
    if (!film.open) return;
    if (!first && !document.hidden) time += dt;
    first = false;
    if (time >= duration) {
      finish();
      return;
    }
    if (sound.ready && !stopMusic) stopMusic = score(sound, time);
    const label = sound.ready && !sound.muted ? 'Ton aus' : 'Ton an';
    if (listen.textContent !== label) listen.textContent = label;
    fly(camera, time, hero);
    if (!fired && time >= 13.65 && time < 15.9) {
      fired = true;
      const x = hero.x + 2.35;
      fx.explosion(new Vector3(x, Math.max(hero.y, terrain.heightAt(x, 0)) + 0.5, 0), 1.85);
      sound.explosion(0.52);
    } else if (fired) fx.update(Math.min(dt, 0.1));
    const { blackout, title, exit } = introFrame(time);
    film.style.setProperty('--fade', String(blackout));
    film.style.setProperty('--title', String(title));
    film.style.setProperty('--progress', String(time / duration));
    film.style.opacity = String(1 - ease((time - 18.5) / 0.65));
    menu.el.style.opacity = String(exit);
  }
  function play() {
    if (film.open || menu.screen !== 'start') return;
    const living = world.worms.filter((w) => w.alive);
    hero.copy((living[0] ?? world.worms[0]).pos);
    if (!living.length) hero.set(0, terrain.heightAt(0, 0), 0);
    time = 0;
    fired = false;
    first = true;
    fx.reset();
    film.showModal();
    update(0);
    first = true;
  }
  return {
    play,
    update,
    get active() {
      return film.open;
    },
  };
}
