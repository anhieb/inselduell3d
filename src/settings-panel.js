import { CAMERA_STYLES } from './camera-framing.js';
import { applyProfile, PROFILES } from './quality.js';
import GUI from 'lil-gui';
import { DIFFICULTY } from './ai.js';
import { MODES, MAX_TEAMS } from './teams.js';
import { THEME_OPTIONS } from './themes.js';

// ---------------------------------------------------------------------------
// Einstellungsleiste oben rechts (lil-gui).
//
// Die Leiste kennt das Spiel nicht: Sie ändert Werte in "params" und ruft für alles,
// was sofort wirken soll, eine der übergebenen Aktionen auf (wie die Hooks beim Launcher).
// ---------------------------------------------------------------------------

/**
 * @param {Record<string, any>} params die Einstellungswerte (werden direkt geändert)
 * @param {object} on Aktionen
 * @param {(newIsland: boolean) => void} on.startGame
 * @param {() => void} on.environment Tageszeit geändert
 * @param {(v: number) => void} on.turnTime
 * @param {(v: number) => void} on.suddenDeathTurn
 * @param {(v: number) => void} on.clouds
 * @param {(v: number) => void} on.volume
 * @param {(key:string,v:number)=>void} on.mix
 * @param {(v: number) => void} on.waterLevel
 * @param {(v: boolean) => void} on.wireframe
 * @param {(key: string) => void} on.accessibility Geänderte Option
 * @param {(v: number) => void} on.renderScale Render-Auflösung geändert
 * @param {(v: boolean) => void} on.shadows Schatten an/aus
 */
export function createSettingsPanel(params, on) {
  const gui = new GUI({ title: 'Inselduell3D – Einstellungen' });
  gui.add(params, 'newGame').name('Neues Spiel, neue Insel (N)');
  gui
    .add(params, 'mode', MODES)
    .name('Modus')
    .onChange(() => on.startGame(false));
  gui
    .add(params, 'theme', THEME_OPTIONS)
    .name('Insel')
    .onChange(() => on.startGame(true));
  gui
    .add(params, 'teams', 2, MAX_TEAMS, 1)
    .name('Teams')
    .onFinishChange(() => on.startGame(false));
  gui
    .add(params, 'difficulty', Object.keys(DIFFICULTY))
    .name('KI-Stärke')
    .onChange(() => (params.aiLevels = undefined)); // gilt dann für alle KI-Teams
  gui.add(params, 'restart').name('Gleiche Insel neu starten');
  gui
    .add(params, 'wormsPerTeam', 1, 4, 1)
    .name('Würmer pro Team')
    .onFinishChange(() => on.startGame(false));
  gui.add(params, 'turnTime', 10, 90, 5).name('Rundenzeit (s)').onFinishChange(on.turnTime);
  gui.add(params, 'suddenDeathTurn', 2, 40, 1).name('Flut ab Zug').onFinishChange(on.suddenDeathTurn);
  gui.add(params, 'hour', 0, 24, 0.1).name('Tageszeit (h)').onChange(on.environment);
  gui.add(params, 'clouds', 0, 1, 0.05).name('Bewölkung').onChange(on.clouds);
  const preset = { name: 'Manuell' };
  const select = gui
    .add(preset, 'name', ['Manuell', ...Object.keys(PROFILES)])
    .name('Grafikprofil')
    .onChange((name) => {
      applyProfile(name, params, on);
      for (const c of gui.controllersRecursive()) c.updateDisplay();
    });
  gui.onChange(({ property }) => {
    if (Object.hasOwn(PROFILES.Mittel, property)) {
      preset.name = 'Manuell';
      select.updateDisplay();
    }
  });
  gui.add(params, 'meadow').name('Bodendetails');
  gui.add(params, 'plants').name('Inseldekoration');
  gui.add(params, 'panorama').name('Himmel und Inseln').onChange(on.environment);
  gui.add(params, 'pilots').name('Fliegerfiguren');
  gui.add(params, 'coast').name('Brandung und Flachwasser');
  gui.add(params, 'bloom').name('Leuchteffekt (Bloom)');
  gui.add(params, 'reflection').name('Wasser spiegelt');
  gui
    .add(params, 'renderScale', { 'voll (100 %)': 1, '75 %': 0.75, 'halb (50 %)': 0.5 })
    .name('Auflösung')
    .onChange(on.renderScale);
  gui.add(params, 'shadows').name('Schatten').onChange(on.shadows);
  gui.add(params, 'slowmo').name('Zeitlupe bei K.o.');
  gui.add(params, 'volume', 0, 1, 0.05).name('Lautstärke (M = stumm)').onChange(on.volume);

  const audio = gui.addFolder('Ton');
  for (const [key, label] of Object.entries({ music: 'Menümusik', ambient: 'Umgebung', effects: 'Spieleffekte' })) {
    audio
      .add(params, key, 0, 1, 0.05)
      .name(label)
      .onChange((v) => on.mix(key, v));
  }
  audio.close();
  const fCamera = gui.addFolder('Kamera');
  fCamera
    .add(params, 'cameraStyle', CAMERA_STYLES)
    .name('Kamerastil')
    .onChange(() => on.accessibility('cameraStyle'));
  fCamera
    .add(params, 'freeSight')
    .name('Freie Sicht im Krater')
    .onChange(() => on.accessibility('freeSight'));
  fCamera.add(params, 'camSide').name('Seite (1)');
  fCamera.add(params, 'camAngled').name('Schräg (2)');
  fCamera.add(params, 'camTop').name('Übersicht (3)');
  fCamera.close();

  const fA11y = gui.addFolder('Barrierefreiheit');
  fA11y
    .add(params, 'bigUi')
    .name('Große Schrift')
    .onChange(() => on.accessibility('bigUi'));
  fA11y
    .add(params, 'shake')
    .name('Bildschirmwackeln')
    .onChange(() => on.accessibility('shake'));
  fA11y
    .add(params, 'edgePan')
    .name('Kamera am Bildschirmrand')
    .onChange(() => on.accessibility('edgePan'));

  const fDebug = gui.addFolder('Debug');
  const waterCtrl = fDebug.add(params, 'waterLevel', -3, 12, 0.1).name('Wasserstand').onChange(on.waterLevel);
  fDebug.add(params, 'wireframe').name('Drahtgitter').onChange(on.wireframe);
  fDebug.add(params, 'debugClick').name('Klick = Explosion');
  fDebug.add(params, 'perf').name('Leistung anzeigen');
  fDebug.close();
  gui.close(); // eingeklappt: Spielen geht über das Startmenü

  return {
    gui,
    /** Anzeige aller Regler aktualisieren (nachdem params von außen geändert wurde). */
    refresh() {
      for (const c of gui.controllersRecursive()) c.updateDisplay();
    },
    /** Nur den Wasserstand-Regler aktualisieren (ändert sich im Spiel oft). */
    refreshWaterLevel() {
      waterCtrl.updateDisplay();
    },
  };
}
