import { createIntro } from './intro.js';
import { archipelago } from './archipelago.js';
import { planting } from './planting.js';
import { installMeadow } from './meadow.js';
import { installCraterView } from './crater-view.js';
import * as THREE from 'three';
import { Terrain } from './terrain.js';
import { Water } from './water.js';
import { Environment } from './environment.js';
import { Practice } from './practice.js';
import { CameraRig } from './camera.js';
import { CAMERA_STYLES, aspectDistance } from './camera-framing.js';
import { Effects } from './effects.js';
import { WormView } from './worm-view.js';
import { Hud } from './hud.js';
import { WORM } from './worm.js';
import { RULES } from './game.js';
import { AimIndicator } from './aim.js';
import { WEAPONS, ammoLeft } from './weapons.js';
import { TargetMarker } from './airstrike.js';
import { CrateViews } from './crate-view.js';
import { MineViews } from './mine-view.js';
import { BarrelViews } from './barrel-view.js';
import { RopeView } from './rope-view.js';
import { Graves } from './graves.js';
import { Input } from './input.js';
import { Sound } from './sound.js';
import { Menu } from './menu.js';
import { WeaponMenu } from './weapon-menu.js';
import { loadSettings } from './config.js';
import { WindParticles } from './wind.js';
import { createRenderPipeline } from './render-pipeline.js';
import { createSettingsPanel } from './settings-panel.js';
import { loadMenuSettings, saveMenuSettings } from './prefs.js';
import { createControls } from './controls.js';
import { buildTeams, assignDifficulty } from './teams.js';
import { biomes } from './biomes.js';
import { resolveTheme } from './themes.js';
import { createTouchControls, touchEnabled } from './touch.js';
import { SlowMotion, lethalNear } from './slowmo.js';
import { expectedBlastDamage } from './ai.js';
import { FrameStats } from './perf.js';
import { World } from './world.js';

// ---------------------------------------------------------------------------
// main.js verbindet den Spielkern (world.js) mit Bild, Klang und Eingabe:
//   1. Darstellung, Klang, Menüs und Eingabe erzeugen
//   2. Ereignisse des Kerns in Effekte, Klänge und Anzeigen übersetzen
//   3. die Bildschleife: Eingabe lesen, Kern in festen Schritten rechnen, zeichnen
// Regeln, Physik und KI stehen im Kern und in dessen Modulen.
// ---------------------------------------------------------------------------

// --------------------------------------------------------- Einstellungen laden
// Vor allem anderen: settings.json überschreibt die Standardwerte (siehe config.js).
// Top-level await: das Modul wartet hier, bis die Datei gelesen ist.
const settingsReport = await loadSettings();
for (const w of settingsReport.warnings) console.warn(`[settings.json] ${w}`);

// ------------------------------------------------------------------ Grafik
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.5, 2500);
const display = createRenderPipeline(scene, camera); // Renderer, Bloom, Größenänderung
const renderer = display.renderer;

const terrain = new Terrain({ seed: 7 });
const syncMeadow = installMeadow(terrain);
const updateIslands = archipelago(scene);
const stillHorizon = window.matchMedia('(prefers-reduced-motion: reduce)');
const syncBiomes = biomes(scene, terrain);
const syncPlants = planting(scene, terrain);
scene.add(terrain.mesh);
const env = new Environment(scene);
const water = new Water({ level: terrain.waterLevel, floorY: terrain.floorY });
scene.add(water.group);
const fx = new Effects(scene, terrain);
const windFx = new WindParticles();
scene.add(windFx.mesh);

const rig = new CameraRig(camera, renderer.domElement);
rig.floor = (x, z) =>
  Math.max(terrain.waterLevel, terrain.inBounds(x, z) ? terrain.heightAt(x, z) : terrain.waterLevel) + 2;
rig.panLimit = terrain.width / 2; // Kamera nicht weiter als bis zum Inselrand schieben
const hud = new Hud(camera);
const aimIndicator = new AimIndicator(scene);
const targetMarker = new TargetMarker(scene);
const crateViews = new CrateViews(scene);
const mineViews = new MineViews(scene);
const barrelViews = new BarrelViews(scene);
const ropeView = new RopeView(scene);
const sound = new Sound();
// Die Menüknöpfe fangen Eingaben vor der Spielsteuerung ab.
for (const type of ['keydown', 'pointerdown', 'click']) {
  window.addEventListener(
    type,
    function unlockMenuAudio(event) {
      if (event.target instanceof Element && event.target.closest('#intro')) return;
      sound.unlock();
      window.removeEventListener(type, unlockMenuAudio, true);
    },
    true,
  );
}
const graves = new Graves(scene);
const perf = new FrameStats(); // Zeit pro Bild je Abschnitt (Anzeige mit ?perf)
const slowmo = new SlowMotion(); // Zeitlupe bei tödlichen Treffern

// ---------------------------------------------------------------- Spielkern
const world = new World(terrain);
const launcher = world.launcher;
const CAMERA_OFFSET = new THREE.Vector3(-4, 12, 34); // Startblick: leicht schräg von vorne oben

// Fester Startwert aus der Adresse (?seed=4242): jede Insel ist dann dieselbe (für Tests und Vorführungen)
const urlSeed = Number(new URLSearchParams(location.search).get('seed'));
const FIXED_SEED = Number.isInteger(urlSeed) && urlSeed > 0 ? urlSeed : null;

// Zustand der Darstellung (der Spielzustand selbst steht im Kern)
const state = {
  /** @type {Map<import('./worm.js').Worm, WormView>} */
  views: new Map(), // Wurm -> Darstellung
  paused: true, // Startmenü oder Pause offen: Simulation steht
  get active() {
    return world.active;
  },
  get tm() {
    return world.tm;
  },
  get worms() {
    return world.worms;
  },
};

// ------------------------------------------------------------ Einstellungen
const params = {
  freeSight: true,
  hour: 15,
  wormsPerTeam: 2,
  maxHp: WORM.maxHp,
  teams: 2,
  theme: 'Wiese',
  turnTime: RULES.turnTime,
  waterLevel: terrain.waterLevel,
  volume: sound.volume,
  ...sound.mix,
  suddenDeathTurn: RULES.suddenDeathTurn,
  wireframe: false,
  bloom: display.bloomByDefault,
  reflection: display.reflectionByDefault,
  clouds: 0.5,
  slowmo: true, // Zeitlupe bei tödlichen Treffern
  bigUi: false,
  perf: location.search.includes('perf'), // Leistungsanzeige
  renderScale: display.scale, // Render-Auflösung (1 = voll)
  shadows: display.shadowsByDefault,
  meadow: new URLSearchParams(location.search).get('meadow') !== '0',
  plants:
    new URLSearchParams(location.search).get('plants') !== '0' &&
    new URLSearchParams(location.search).get('meadow') !== '0',
  pilots: new URLSearchParams(location.search).get('pilots') !== '0',
  coast: new URLSearchParams(location.search).get('coast') !== '0',
  panorama: new URLSearchParams(location.search).get('panorama') !== '0',
  shake: rig.shakeEnabled,
  cameraStyle: rig.style,
  edgePan: true, // Kamera verschiebt sich, wenn die Maus am Bildschirmrand steht
  debugClick: false,
  mode: 'Gegen KI',
  difficulty: 'mittel',
  /** @type {string[] | undefined} Stärke je KI-Team (Startmenü); fehlt sie, gilt difficulty */
  aiLevels: undefined,
  newGame: () => startGame(true),
  restart: () => startGame(false),
  camSide: () => {
    rig.track(focusPoint, false);
    rig.presetAround('side', focusPoint());
  },
  camAngled: () => {
    rig.track(focusPoint, false);
    rig.presetAround('angled', focusPoint());
  },
  camTop: () => {
    rig.track(null, false);
    rig.preset('top');
  },
};

// Barrierefreiheit: im Browser merken (wenn der Speicher gesperrt ist, gelten einfach die Standardwerte)
const A11Y_KEY = 'inselduell3d-a11y';
// Nur bewusst gesetzte Optionen merken. Systemvorgaben beim nächsten Start neu auswerten.
const selected = {};
try {
  const saved = JSON.parse(localStorage.getItem(A11Y_KEY) ?? localStorage.getItem('worms3d-a11y') ?? '{}');
  if (typeof saved.bigUi === 'boolean') selected.bigUi = saved.bigUi;
  if (CAMERA_STYLES.includes(saved.cameraStyle)) selected.cameraStyle = saved.cameraStyle;
  if (typeof saved.shake === 'boolean') selected.shake = saved.shake;
  if (typeof saved.edgePan === 'boolean') selected.edgePan = saved.edgePan;
  if (typeof saved.freeSight === 'boolean') selected.freeSight = saved.freeSight;
} catch {
  /* kein Zugriff auf localStorage: Standardwerte */
}
Object.assign(params, selected);
function applyAccessibility(key = '') {
  document.body.classList.toggle('big-ui', params.bigUi);
  rig.shakeEnabled = params.shake;
  rig.setStyle(params.cameraStyle);
  if (!key) return;
  selected[key] = params[key];
  try {
    localStorage.setItem(A11Y_KEY, JSON.stringify(selected));
  } catch {
    /* nicht speicherbar: gilt nur für diese Sitzung */
  }
}
applyAccessibility();

function applyEnvironment() {
  env.setHour(params.hour, params.panorama);
  water.setLighting(env.state);
  fx.lightLevel = env.state.lightLevel;
  windFx.setLightLevel(env.state.lightLevel);
}
applyEnvironment();

const panel = createSettingsPanel(params, {
  startGame,
  environment: applyEnvironment,
  turnTime: (v) => (world.tm.rules.turnTime = v),
  suddenDeathTurn: (v) => (world.tm.rules.suddenDeathTurn = v),
  clouds: (v) => (env.cloudCover = v),
  volume: (v) => sound.setVolume(v),
  mix: (key, v) => sound.setMix(key, v),
  waterLevel: (v) => world.setWaterLevel(v, true),
  wireframe: (v) => (terrain.material.wireframe = v),
  accessibility: applyAccessibility,
  renderScale: (v) => display.setScale(v),
  shadows: (v) => display.setShadows(v),
});
display.setShadows(params.shadows);

// Startmenü: zuletzt gewählte Einstellungen aus dem Browser (geprüft, siehe prefs.js)
Object.assign(
  params,
  loadMenuSettings({
    mode: params.mode,
    teams: params.teams,
    theme: params.theme,
    difficulty: params.difficulty,
    turnTime: params.turnTime,
    wormsPerTeam: params.wormsPerTeam,
    maxHp: params.maxHp,
    suddenDeathTurn: params.suddenDeathTurn,
    aiLevels: params.aiLevels,
  }),
);
/** @type {Practice|null} */
let practice = null;
const coach = document.createElement('aside');
coach.id = 'coach';
coach.hidden = true;
coach.setAttribute('role', 'status');
document.body.appendChild(coach);
const menu = new Menu({
  settings: {
    mode: params.mode,
    teams: params.teams,
    theme: params.theme,
    difficulty: params.difficulty,
    turnTime: params.turnTime,
    wormsPerTeam: params.wormsPerTeam,
    maxHp: params.maxHp,
    suddenDeathTurn: params.suddenDeathTurn,
    aiLevels: params.aiLevels,
  },
  notice: settingsReport.warnings.length
    ? `settings.json: ${settingsReport.warnings.length} Wert(e) ignoriert – Details in der Konsole (F12)`
    : '',
  onPractice(guided) {
    practice = new Practice(guided);
    rig.controls.autoRotate = false;
    startGame(true);
    resume();
  },
  onStart(settings) {
    practice = null;
    Object.assign(params, settings);
    saveMenuSettings(settings);
    panel.refresh();
    rig.controls.autoRotate = false;
    startGame(true);
    resume();
  },
  onResume: () => resume(),
  onRestart: () => {
    startGame(false);
    resume();
  },
  onNewIsland: () => {
    startGame(true);
    resume();
  },
  onMainMenu: () => showMainMenu(),
});

hud.overEl.addEventListener('click', (e) => {
  if (!(e.target instanceof HTMLButtonElement) || menu.open || world.tm.phase !== 'over') return;
  if (e.target.dataset.action === 'main') showMainMenu();
  else startGame(e.target.dataset.action === 'island');
});

function pause() {
  if (state.paused) return;
  state.paused = true;
  // Die KI wartet auf ihre geplante Schusskraft. Nur manuelles Aufladen abbrechen.
  if (!world.active?.team.ai) launcher.stopCharge();
  sound.chargeStop();
  input.held.clear();
  sound.stopChoir();
  weaponMenu.close();
  coach.hidden = true;
  menu.showPause();
}

function resume() {
  if (launcher.charging && world.active?.team.ai) {
    sound.chargeStart();
    sound.chargeUpdate(launcher.power);
  }
  state.paused = false;
  world.acc = 0;
  input.held.clear();
}

/** Hauptmenü: Insel im Hintergrund, Kamera dreht sich langsam, Spiel steht. */
function showMainMenu() {
  hud.gameOver(undefined);
  practice = null;
  coach.hidden = true;
  state.paused = true;
  launcher.stopCharge();
  rig.track(null);
  // Insel schräg von oben, etwas näher als die Übersicht; dreht sich langsam um die Mitte
  rig.place(new THREE.Vector3(0, 2, 0), new THREE.Vector3(-38, 30, 52));
  rig.controls.autoRotate = !stillHorizon.matches && params.cameraStyle !== 'Ruhig';
  rig.controls.autoRotateSpeed = 0.6;
  menu.showStart();
}

// ------------------------------------------------------------- Spielstart
let activeTheme = 'Wiese';
function startGame(newIsland) {
  sound.stopChoir();
  const seed = newIsland ? (FIXED_SEED ?? 1 + Math.floor(Math.random() * 9998)) : terrain.seed;
  const teams = practice ? buildTeams('Zu zweit', 2) : buildTeams(params.mode, params.teams);
  if (practice) {
    teams[0].name = 'Training';
    teams[1].name = 'Ziel';
    teams[1].names = ['Ziel'];
  }
  assignDifficulty(teams, params.difficulty, params.aiLevels); // Stärke je KI-Team (Startmenü)
  activeTheme = resolveTheme(practice ? menu.settings.theme : params.theme, seed);
  world.start({
    seed,
    teams,
    ...(practice ? { mines: 0, barrels: 0, crates: false } : {}),
    wormsPerTeam: practice ? 1 : params.wormsPerTeam,
    maxHp: practice ? 150 : params.maxHp,
    theme: activeTheme,
    turnTime: params.turnTime,
    suddenDeathTurn: params.suddenDeathTurn,
  });
  if (practice) {
    hud.message('', 0);
    practice.prepare(world);
  }
  handleWorldEvents(); // z. B. altes Geschoss aus der Szene nehmen
  water.coast.reset();
  fx.reset();
  water.setTheme(terrain.theme);
  syncWater();
  hud.setFuse(null);
  slowmo.reset();

  for (const view of state.views.values()) {
    scene.remove(view.mesh);
    view.dispose();
  }
  state.views.clear();
  for (const w of world.worms) {
    const view = new WormView(w);
    view.detailed = params.pilots;
    view.reduce = stillHorizon.matches;
    view.update(0);
    scene.add(view.mesh);
    state.views.set(w, view);
  }
  graves.clear();
  crateViews.clear();
  mineViews.clear();
  barrelViews.clear();
  hud.setWorms(world.worms, world.teams);
  hud.gameOver(undefined);
  const offset =
    params.cameraStyle === 'Dynamisch'
      ? new THREE.Vector3(-3.5, 9.5, 27).multiplyScalar(aspectDistance(camera.aspect))
      : CAMERA_OFFSET;
  rig.place(focusPoint() ?? new THREE.Vector3(0, 8, 0), offset);
}

/** Waffenname mit Restmunition, z.B. "Luftschlag (1x)". */
function weaponLabel(weapon, team) {
  const n = ammoLeft(team, weapon.id);
  const name = Number.isFinite(n) ? `${weapon.name} (${n}x)` : weapon.name;
  // Schrotflinte: verbleibende Schüsse dieser Runde anzeigen
  return weapon.shots > 1 && weapon === launcher.weapon ? `${name} · ${launcher.shotsLeft} Schuss` : name;
}

function focusPoint() {
  // Erst eine bewusste Zielbewegung löst die Verfolgung der Markierung aus.
  if (
    world.active &&
    world.tm?.canFire &&
    launcher.weapon.aim === 'target' &&
    launcher.targetAdjusted &&
    launcher.targetX !== null &&
    !launcher.shot
  ) {
    const x = launcher.targetX;
    return new THREE.Vector3(x, Math.max(terrain.heightAt(x, 0), terrain.waterLevel) + 1.2, 0);
  }
  return world.active ? world.active.pos.clone().add(new THREE.Vector3(0, 1.2, 0)) : null;
}

/** Wasserfläche und Regler an den Wasserstand des Kerns anpassen (nur bei Änderung). */
function syncWater() {
  if (params.waterLevel === terrain.waterLevel && water.mesh.position.y === terrain.waterLevel) return;
  params.waterLevel = terrain.waterLevel;
  water.setLevel(terrain.waterLevel);
  panel.refreshWaterLevel();
}

// ---------------------------------------------------------------- Ereignisse
/** Ereignisse des Spielkerns in Effekte, Klänge, Kamera und Anzeigen übersetzen. */
function handleWorldEvents() {
  for (const e of world.takeEvents()) {
    switch (e.type) {
      case 'fire': {
        const w = e.shot.weapon;
        practice?.fired(w.id);
        const shooter = world.active && state.views.get(world.active);
        shooter?.motion.fire(w.id);
        scene.add(e.shot.mesh);
        rig.follow(e.shot.focus ?? e.shot.mesh, w.id); // Luftschlag: Blickpunkt wandert vom Flugzeug zu den Bomben
        if (w.fireSound !== 'airstrike') sound[w.fireSound ?? 'launch']?.();
        if (w.fireMessage) hud.message(w.fireMessage, 1.3);
        break;
      }
      case 'shotEnd': {
        scene.remove(e.shot.mesh);
        hud.setFuse(null);
        const t = e.result.type;
        // Eine manuell gewählte Perspektive während des Flugs respektieren.
        if (rig.mode === 'follow') {
          if (['done', 'terrain', 'worm', 'explode', 'water'].includes(t)) {
            rig.impact(e.result.point, e.shot.weapon.radius || 2.5);
            if (t === 'water') rig.holdTimer = 0.9;
          } else rig.release();
        }
        break;
      }
      case 'shotRemoved':
        scene.remove(e.shot.mesh);
        break;
      case 'explosion':
        for (const [w, view] of state.views) {
          if (w.alive) view.motion.blast(w.pos.distanceTo(e.point), e.radius);
        }
        fx.explosion(e.point, e.radius, e.source);
        sound.explosion(e.radius / 4.5);
        rig.shakeAt(e.point, e.radius);
        break;
      case 'splash':
        water.coast.splash(e.point, e.size);
        fx.splash(e.point, e.size);
        sound.splash();
        break;
      case 'bounce':
        sound.bounce(e.strength);
        break;
      case 'charge':
        if (e.state === 'start') sound.chargeStart();
        else if (e.state === 'stop') sound.chargeStop();
        else sound.chargeUpdate(e.state);
        break;
      case 'tick':
      case 'mineArmed':
        sound.tick();
        break;
      case 'land':
        sound.land(e.drop);
        break;
      case 'wormDamage':
        for (const [w, view] of state.views) if (w === e.worm) view.hit = 1;
        hud.popup(`-${e.amount}`, e.worm.head, e.kind === 'fall' ? '#ffd36b' : '#ff6b5a');
        sound.hurt();
        break;
      case 'drown':
        water.coast.splash(e.worm.pos);
        fx.splash(new THREE.Vector3(e.worm.pos.x, terrain.waterLevel, 0));
        sound.splash();
        hud.message(`${e.worm.name} ist ertrunken`);
        break;
      case 'wormDeath':
        graves.add(e.pos, e.worm.team.color); // explodiert ist er schon (Ereignis 'explosion')
        hud.message(`${e.worm.name} ist aus dem Spiel`);
        break;
      case 'crate':
        onCrateEvent(e.event);
        break;
      case 'aiWeapon':
        hud.message(`${e.worm.name} nimmt die ${e.name}`, 1.5);
        break;
      case 'turnStart': {
        weaponMenu.close();
        rig.track(focusPoint);
        if (practice) break;
        sound.turn();
        slowmo.reset(); // jede Runde darf es wieder eine Zeitlupe geben
        const wind = e.wind === 0 ? 'windstill' : `Wind ${e.wind > 0 ? '→' : '←'} ${Math.abs(e.wind).toFixed(1)}`;
        hud.message(`Runde ${e.turn}: ${e.worm.name} (${e.worm.team.name}) ist dran · ${wind}`, 2.5);
        break;
      }
      case 'turnEnd':
        weaponMenu.close();
        if (e.reason === 'timeout') hud.message('Zeit abgelaufen', 1.5);
        if (e.suddenDeathStarts) {
          hud.message('Sudden Death! Ab jetzt steigt das Wasser nach jeder Runde', 3.5);
          sound.alarm();
        }
        break;
      case 'over':
        if (practice) break;
        for (const [w, view] of state.views) view.won = w.alive && w.team === e.winner;
        aimIndicator.hide();
        targetMarker.hide();
        hud.gameOver(e.winner, e.summary, (id) => WEAPONS[id]?.name ?? id);
        sound.fanfare();
        break;
    }
  }
}

/** Ereignisse der Kisten: Abwurf, Aufsammeln, Zerstörung, Untergang. */
function onCrateEvent(e) {
  const name = e.crate.type === 'health' ? 'Lebenspunkte' : 'Munition';
  if (e.type === 'drop') {
    hud.message(`Eine Kiste fällt vom Himmel (${name})`, 2);
  } else if (e.type === 'collect') {
    sound.pickup();
    if (e.crate.type === 'health') hud.popup(`+${e.amount}`, e.worm.head, '#6be08b');
    else hud.message(`${e.worm.name} findet einen Luftschlag`, 2);
  } else if (e.type === 'destroyed') {
    fx.spawnDebris(e.crate.center, 10, [0x8a6a44, 0x5d4a30], 6);
  } else if (e.type === 'sunk') {
    water.coast.splash(e.crate.pos, 1.2);
    fx.splash(new THREE.Vector3(e.crate.pos.x, terrain.waterLevel, 0), 1.2);
  }
}

// ------------------------------------------------------------------ Eingabe
const weaponMenu = new WeaponMenu({ onSelect: (id) => controls.chooseWeapon(id) });
const controls = createControls({
  state,
  launcher,
  terrain,
  camera,
  rig,
  hud,
  sound,
  menu,
  weaponMenu,
  params,
  actions: {
    resetPractice: () => {
      if (practice) {
        practice.weapon = launcher.weaponId;
        startGame(false);
      }
    },
    pause,
    startGame,
    detonate: (p, r, d) => world.detonate(p, r, d),
    focusPoint,
    weaponLabel,
  },
});
const input = new Input(renderer.domElement, {
  onFirstInteraction: () => sound.unlock(), // Browser erlauben Audio erst nach einer Nutzeraktion
  onPress: controls.onPress,
  onRelease: controls.onRelease,
  onClick: controls.onClick,
  onRightClick: controls.onRightClick,
});
// Bildschirmknöpfe auf Handy/Tablet (oder mit ?touch=1)
createTouchControls(
  input,
  touchEnabled(location.search, typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches),
);

// Fenster verliert den Fokus (z.B. Alt+Tab): automatisch pausieren
window.addEventListener('blur', () => {
  if (!menu.open) pause();
});

window.addEventListener('resize', () => display.resize());

// -------------------------------------------------------------- Hauptschleife
const fpsEl = document.getElementById('fps');
const timer = new THREE.Timer();
timer.connect(document); // pausiert beim Tab-Wechsel, vermeidet riesige dt-Sprünge
let fpsFrames = 0;
let fpsTime = 0;

/**
 * Ein Bild Spielzeit: Eingabe lesen, Kern in festen Schritten rechnen (world.advance), Darstellung anpassen.
 * @param {number} dt Spielzeit dieses Bildes (Zeitlupe schon eingerechnet)
 */
function simulate(dt) {
  fx.density = params.renderScale < 1 ? 0.4 : params.bloom ? 1 : 0.7;
  controls.update(dt, input); // Eingabe des Menschen: gilt für alle Schritte dieses Bildes
  // Die nächste Runde wartet, solange Kamera oder Explosion noch etwas zeigen
  world.holdTurn = rig.mode === 'follow' || rig.mode === 'impact' || fx.isBusy();
  world.advance(dt, handleWorldEvents);
  if (practice) {
    if (world.tm.phase === 'over' || world.tm.turnNumber > 1) {
      practice.finish(world);
      startGame(false);
    }
    if (world.active) practice.observe(world.active.aim, launcher.weaponId);
    const title = practice.guided
      ? practice.step === 3
        ? 'Tutorial geschafft · Freies Training'
        : 'Tutorial'
      : 'Training';
    const text = title + ' — ' + practice.hint(launcher.weaponId, launcher.charging);
    if (coach.textContent !== text) coach.textContent = text;
    coach.hidden = false;
  }
  updateViews(dt);
}

/** Darstellung an den Zustand des Kerns anpassen (einmal pro Bild). */
let singingShot = null;
function updateViews(dt) {
  const tm = world.tm;
  const shot = launcher.shot;
  if (!shot) singingShot = null;
  if (shot) {
    if (shot.weapon.id === 'choir' && shot.timeLeft !== undefined && singingShot !== shot) {
      singingShot = shot;
      sound.choir();
    }
    if (shot.weapon.usesWind) fx.trail(shot.trailPoints ?? [shot.pos], dt, shot.weapon.id);
    if (shot.timeLeft !== undefined) hud.setFuse(shot.pos, shot.timeLeft);
  }
  for (const [w, view] of state.views) {
    view.weapon = w === world.active && tm.canFire ? launcher.weaponId : null;
    view.detailed = params.pilots;
    view.reduce = stillHorizon.matches;
    view.charge = w === world.active && launcher.charging ? launcher.power : 0;
    view.threat =
      !!shot?.pos && ['grenade', 'choir'].includes(shot.weapon.id) && shot.pos.distanceToSquared(w.pos) < 16;
    view.update(dt);
  }
  graves.update(dt, terrain);
  crateViews.sync(dt, world.crates.list);
  mineViews.sync(dt, world.mines.list);
  barrelViews.sync(dt, world.barrels.list);
  ropeView.update(world.active);
  syncWater();

  const a = world.active;
  if (tm.canFire && a?.alive && a.onGround && launcher.weapon.aim === 'target') {
    // Luftschlag: Zielmarkierung statt Fadenkreuz (auch bei der KI sichtbar - man sieht sie zielen)
    aimIndicator.hide();
    targetMarker.show(launcher.ensureTarget(a, terrain), terrain);
  } else if (tm.canFire && a?.alive && a.onGround && launcher.weapon.aim === 'drop') {
    targetMarker.hide(); // Dynamit: kein Zielen
    aimIndicator.hide();
  } else if (tm.canFire && a?.alive && a.onGround) {
    targetMarker.hide();
    aimIndicator.show(a, launcher.charging ? launcher.power : 0);
    // Vorschau nur für Menschen: die KI braucht sie nicht, und man soll ihren Plan nicht vorab sehen
    aimIndicator.showPath(a, launcher.weapon, launcher.previewPower(a), terrain);
  } else {
    aimIndicator.hide();
    targetMarker.hide();
  }

  fx.update(dt);
  env.updateClouds(dt, tm.wind);
  windFx.update(dt, tm.wind, rig.controls.target.x);
}

/**
 * Würde ein Einschlag des fliegenden Geschosses genau hier einen Wurm ausschalten?
 * Der Schütze zählt erst nach 0,5 s mit (die Rakete startet direkt neben ihm), Waffen mit Zünder
 * (Granate, Dynamit) erst kurz vor der Explosion: Sie liegen oft lange neben einem Wurm.
 */
function shotIsLethal() {
  const shot = launcher.shot;
  if (!shot?.weapon.damage || !shot.pos || shot.weapon.ray) return false;
  if (shot.timeLeft !== undefined && shot.timeLeft > 0.8) return false;
  const worms = world.worms.filter((w) => w !== shot.owner || shot.age > 0.5);
  return lethalNear(shot.pos, worms, shot.weapon.radius, shot.weapon.damage, expectedBlastDamage);
}

function frame(timestamp) {
  timer.update(timestamp);
  const realDt = timer.getDelta();
  const dt = Math.min(realDt, 0.05); // dt deckeln: bei Rucklern lieber langsamer als sprunghaft

  // Zeitlupe: Spielzeit langsamer, Kamera und Wasser laufen in echter Zeit weiter
  slowmo.enabled = params.slowmo;
  const scale = state.paused ? 1 : slowmo.update(Math.min(realDt, 0.1), shotIsLethal());
  document.body.classList.toggle('slowmo', scale < 0.99);

  perf.begin('Logik');
  if (!state.paused) simulate(dt * scale);
  perf.end('Logik');
  if (sound.ready) {
    const shot = launcher.shot;
    sound.scene?.update(
      intro.active ? 'intro' : menu.screen,
      menu.screen === 'start' ? resolveTheme(menu.settings.theme, terrain.seed) : activeTheme,
      world.tm.wind,
      world.tm.rules.windMax,
      shot?.weapon.fireSound === 'airstrike' ? shot : null,
    );
  }
  if (intro.active) intro.update(realDt);
  else rig.update(dt);
  env.sky.position.copy(camera.position);
  const light = fx.flash;
  water.coast.uniforms.uFlare.value.set(
    light.position.x,
    light.position.y,
    light.position.z,
    Math.min(2, light.intensity / 180),
  );
  water.coast.sync(terrain, params.coast, state.paused ? 0 : dt * scale);
  water.update(timer.getElapsed(), camera);
  const a = world.active;
  hud.update(dt, world.worms, world.tm.canMove ? a : null);
  weaponMenu.showEquipped(
    launcher.weaponId,
    a?.alive ? a.team : null,
    !!a && !a.team.ai && world.tm.canFire && !launcher.charging,
  );
  hud.setTurn(world.tm, a ? weaponLabel(launcher.weapon, a.team) : launcher.weapon.name);

  // Spiegelung zuerst: das Wasser braucht das Spiegelbild dieses Bildes
  perf.begin('Zeichnen');
  env.skyMaterial.uniforms.uPanorama.value = params.panorama;
  updateIslands(
    params.panorama,
    camera,
    terrain.waterLevel,
    dt,
    env.skyMaterial.uniforms.uNight.value,
    stillHorizon.matches,
    Math.min(1, env.sun.intensity / 3.4),
  );
  syncMeadow(params.meadow);
  syncBiomes(params.plants);
  syncPlants(params.plants, timer.getElapsed(), world.tm.wind);
  if (params.reflection) water.renderReflection(renderer, scene, camera);
  else water.disableReflection();
  prepareCraterView(realDt);
  display.render(dt, params.bloom);
  perf.end('Zeichnen');
  perf.tick(dt);

  // Echte Zeit zählen, nicht die gedeckelte Spielzeit: sonst zeigt ein langsamer Rechner
  // immer "20 FPS" an (1 Bild / 0,05 s), egal wie langsam er wirklich ist (Fehler bis Phase 11).
  fpsFrames++;
  fpsTime += realDt;
  if (fpsTime >= 0.5) {
    let text = `${Math.round(fpsFrames / fpsTime)} FPS`;
    if (params.perf) {
      // CPU-Zeit je Abschnitt (die Grafikkarte arbeitet parallel, siehe perf.js) und Draw Calls
      const peak = perf.get('Logik')?.peak ?? 0;
      text += ` · ${perf.format(['Logik', 'Zeichnen'])} · Spitze Logik ${peak.toFixed(0)} ms`;
      text += ` · ${renderer.info.render.calls} Draw Calls`;
    }
    if (fpsEl) fpsEl.textContent = text;
    fpsFrames = 0;
    fpsTime = 0;
  }
}

const intro = createIntro({ camera, rig, menu, world, fx, sound, terrain });
const decor = scene.children
  .filter((group) => group.name === 'Wiesenbewuchs' || group.name === 'Inseldekoration')
  .flatMap((group) => /** @type {THREE.InstancedMesh[]} */ (group.children));
const craterFeet = () => {
  if (!params.freeSight || intro.active || menu.open || rig.mode !== 'orbit' || rig._overview) return null;
  return world.tm.canMove && world.active?.alive ? world.active.pos : null;
};
const setCraterStep = installCraterView(terrain, camera, craterFeet, decor);
function prepareCraterView(dt) {
  setCraterStep(dt, stillHorizon.matches || params.cameraStyle === 'Ruhig');
}
menu.el.addEventListener('click', (event) => {
  if (event.target instanceof HTMLElement && event.target.closest('[data-act="intro"]')) intro.play();
});

// Debug-Zugriff in der Browser-Konsole (F12), nur beim Entwickeln oder mit ?debug in der Adresse.
// Beispiel: game.world.detonate(new game.THREE.Vector3(0, 8, 0), 5, 40)
if (import.meta.env.DEV || location.search.includes('debug')) {
  window.game = {
    prepareCraterView,
    intro,
    THREE,
    scene,
    camera,
    renderer,
    terrain,
    water,
    env,
    fx,
    windFx,
    bloomPass: display.bloomPass,
    world,
    launcher,
    crates: world.crates,
    mines: world.mines,
    barrels: world.barrels,
    stats: world.stats,
    ai: world.ai,
    perf,
    /** Tageszeit setzen inkl. Licht für Wasser, Effekte und Wind (für Tests) */
    setHour(h) {
      params.hour = h;
      applyEnvironment();
    },
    rig,
    hud,
    params,
    sound,
    input,
    state,
    menu,
    WEAPONS,
  };
  for (const key of ['tm', 'worms', 'active']) Object.defineProperty(window.game, key, { get: () => world[key] });
}

startGame(FIXED_SEED !== null); // Insel und Würmer für den Hintergrund des Startmenüs
showMainMenu();
const query = new URLSearchParams(location.search);
let autoplay = !query.has('debug') && !stillHorizon.matches && params.cameraStyle !== 'Ruhig';
try {
  autoplay &&= !sessionStorage.getItem('inselduell3d-intro');
  if (autoplay && !query.has('intro')) sessionStorage.setItem('inselduell3d-intro', '1');
} catch {
  /* Start bleibt auch ohne Speicher möglich. */
}
if (query.has('intro') ? query.get('intro') === '1' : autoplay) intro.play();
renderer.setAnimationLoop(frame);
