import { humanCount, buildTeams } from './teams.js';
import { MENU_OPTIONS } from './prefs.js';
import { $ } from './dom.js';
// ---------------------------------------------------------------------------
// Startmenü und Pausenmenü (HTML-Overlay über dem 3D-Bild).
//
// Das Menü kennt keine Spiellogik. Es sammelt nur Einstellungen ein und meldet
// über Callbacks, was der Spieler gewählt hat. Was dann passiert, entscheidet main.js.
// ---------------------------------------------------------------------------

const STYLE = `
  #menu { position: fixed; inset: 0; display: none; align-items: center; justify-content: center;
          background: rgba(5, 12, 22, 0.45); font-family: system-ui, sans-serif; color: #fff; z-index: 20; }
  #menu.open { display: flex; }
  #menu .card { width: min(440px, calc(100vw - 32px)); max-height: calc(100vh - 32px); overflow-y: auto;
                background: rgba(12, 22, 34, 0.92); border-radius: 14px; padding: 26px 28px;
                box-shadow: 0 12px 40px rgba(0, 0, 0, 0.45); }
  #menu h1 { margin: 0; font-size: min(40px, 10vw); letter-spacing: 0.5px; }
  #menu h1 span { color: #ffd36b; }
  #menu h2 { margin: 0 0 14px; font-size: 26px; }
  #menu .sub { margin: 4px 0 20px; color: #a9b6c6; font-size: 14px; }
  #menu .row { margin: 0 0 14px; }
  #menu .label { font-size: 12px; text-transform: uppercase; letter-spacing: 0.8px; color: #a9b6c6; margin-bottom: 6px; }
  #menu .seg { display: flex; gap: 6px; }
  #menu .seg button { flex: 1; padding: 8px 6px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.18);
                      background: transparent; color: #fff; font: inherit; font-size: 14px; cursor: pointer; }
  #menu .seg button.on { background: #3d8bff; border-color: #3d8bff; font-weight: 600; }
  #menu .seg.disabled { opacity: 0.35; pointer-events: none; }
  #menu .sub-row { margin: -6px 0 10px 18px; }
  #menu .sub-row .label { font-size: 12px; }
  #menu .sub-row .seg button { padding: 4px 6px; font-size: 13px; }
  #menu .actions { display: flex; flex-direction: column; gap: 8px; margin-top: 20px; }
  #menu .actions button { padding: 11px; border-radius: 9px; border: 0; font: inherit; font-size: 15px; cursor: pointer;
                          background: rgba(255,255,255,0.1); color: #fff; }
  #menu .actions button.primary { background: #ffd36b; color: #1a1a1a; font-weight: 700; font-size: 17px; }
  #menu .actions button:hover { filter: brightness(1.12); }
  #menu table { width: 100%; border-collapse: collapse; font-size: 13px; }
  #menu td { padding: 4px 0; vertical-align: top; }
  #menu td:first-child { white-space: nowrap; padding-right: 12px; }
  #menu kbd { background: rgba(255,255,255,0.16); border-radius: 4px; padding: 1px 6px; font-family: inherit; font-size: 12px; }
  #menu .hint { margin-top: 14px; font-size: 12px; color: #a9b6c6; text-align: center; }
  /* Wenig Höhe (Handy quer): kompakter, damit "Spiel starten" ohne Scrollen sichtbar bleibt */
  @media (max-height: 740px) and (min-width: 560px), (max-height: 520px) {
    #menu .card { padding: 14px 18px; width: min(560px, calc(100vw - 24px)); }
    #menu h1 { font-size: 26px; }
    #menu .sub, #menu .hint { display: none; }
    #menu .row { margin: 0 0 7px; display: flex; align-items: center; gap: 10px; }
    #menu .label { margin: 0; width: 84px; flex: none; }
    #menu .seg { flex: 1; }
    #menu .seg button { padding: 5px 4px; }
    #menu .actions { margin-top: 8px; }
  }
  #menu .notice { margin-top: 10px; padding: 7px 10px; border-radius: 7px; font-size: 12px;
                  background: rgba(255, 184, 77, 0.15); color: #ffd08a; }
`;

const CONTROLS = [
  ['<kbd>←</kbd> <kbd>→</kbd>', 'laufen'],
  ['<kbd>↑</kbd> <kbd>↓</kbd>', 'zielen'],
  ['<kbd>Leertaste</kbd>', 'halten = Kraft aufladen, loslassen = Schuss'],
  ['<kbd>Tab</kbd>', 'nächste Waffe'],
  ['<kbd>B</kbd> / Rechtsklick', 'Waffenmenü (dann <kbd>1</kbd>–<kbd>8</kbd> oder Klick)'],
  ['Luftschlag, Teleporter', '<kbd>←</kbd> <kbd>→</kbd> oder Mausklick = Ziel, <kbd>Leertaste</kbd> = auslösen'],
  [
    'Ninja-Seil',
    '<kbd>Leertaste</kbd> einhaken/loslassen, <kbd>←</kbd> <kbd>→</kbd> schwingen, <kbd>↑</kbd> <kbd>↓</kbd> Länge',
  ],
  ['<kbd>Enter</kbd> / <kbd>⌫</kbd>', 'Sprung / Salto rückwärts'],
  ['<kbd>Q</kbd> <kbd>E</kbd> oder Maus an den Rand', 'Kamera nach links / rechts'],
  ['<kbd>F</kbd>', 'Kamera zum aktiven Wurm'],
  ['<kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd>', 'Seitenansicht / schräg / Übersicht'],
  ['Mausrad', 'zoomen (dorthin, wo die Maus steht)'],
  ['Maus ziehen', 'links: drehen · Mausrad oder rechts gedrückt: verschieben'],
  ['<kbd>M</kbd>', 'Ton an / aus'],
  ['<kbd>Esc</kbd>', 'Pause und Hilfe'],
];

/** Haben alle KI-Teams dieselbe Stärke? Sonst ist in der Zeile "KI-Stärke" nichts markiert. */
const allSame = (list) => list.every((l) => l === list[0]);

export class Menu {
  /**
   * @param {object} o
   * @param {import('./prefs.js').MenuSettings} o.settings Startwerte
   * @param {string} [o.notice] Hinweis im Startmenü (z.B. Probleme mit settings.json)
   * @param {(settings) => void} o.onStart    "Spiel starten"
   * @param {() => void} o.onResume           "Weiter"
   * @param {() => void} o.onRestart          "Neu starten" (gleiche Insel)
   * @param {() => void} o.onNewIsland        "Neue Insel"
   * @param {() => void} o.onMainMenu         "Hauptmenü"
   */
  constructor(o) {
    this.o = o;
    this.settings = { ...o.settings };
    this.screen = null; // 'start' | 'pause' | null

    const style = document.createElement('style');
    style.textContent = STYLE;
    document.head.appendChild(style);
    this.el = document.createElement('div');
    this.el.id = 'menu';
    document.body.appendChild(this.el);
    // Klicks im Menü sollen nicht zur Kamera durchdringen
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
    // Enter startet das Spiel auch dann, wenn gerade ein Auswahlknopf den Fokus hat (Leertaste wählt aus)
    this.el.addEventListener('keydown', (e) => {
      if (
        e.code === 'Enter' &&
        this.screen === 'start' &&
        e.target instanceof HTMLElement &&
        e.target.closest('.seg')
      ) {
        e.preventDefault();
        this._start();
      }
    });
  }

  get open() {
    return this.screen !== null;
  }

  showStart() {
    this.screen = 'start';
    document.body.classList.add('in-menu');
    this._renderStart();
    this.el.classList.add('open');
    this._focus('[data-act="start"]');
  }

  showPause() {
    this.screen = 'pause';
    this._renderPause();
    this.el.classList.add('open');
    this._focus('[data-act="resume"]');
  }

  hide() {
    this.screen = null;
    document.body.classList.remove('in-menu');
    this.el.classList.remove('open');
    // Fokus nicht in einem versteckten Knopf lassen, sonst landen Tasten dort statt im Spiel
    if (document.activeElement instanceof HTMLElement && this.el.contains(document.activeElement)) {
      document.activeElement.blur();
    }
  }

  /** Tastatur-Fokus auf einen Knopf setzen (Screenreader lesen ihn vor, Enter/Leertaste lösen ihn aus). */
  _focus(selector) {
    const el = this.el.querySelector(selector);
    if (el instanceof HTMLElement) el.focus({ preventScroll: true });
  }

  /** Tastatur im Menü: Enter startet, Esc schließt die Pause. Gibt true zurück, wenn die Taste verbraucht wurde. */
  handleKey(code) {
    if (this.screen === 'start' && code === 'Enter') {
      this._start();
      return true;
    }
    if (this.screen === 'pause' && code === 'Escape') {
      this.hide();
      this.o.onResume();
      return true;
    }
    return this.open;
  }

  // ----------------------------------------------------------------- intern

  _start() {
    this.hide();
    this.o.onStart({ ...this.settings });
  }

  _renderStart() {
    const s = this.settings;
    this.el.innerHTML = `
      <div class="card">
        <h1>Inselduell<span>3D</span></h1>
        <div class="sub">Rundenbasiertes Artillerie-Spiel mit zerstörbarer Insel</div>
        <div class="row"><div class="label">Modus</div><div class="seg" data-key="mode"></div></div>
        <div class="row"><div class="label">Teams</div><div class="seg" data-key="teams"></div></div>
        <div class="row"><div class="label">Insel</div><div class="seg" data-key="theme"></div></div>
        <div class="row"><div class="label">KI-Stärke</div><div class="seg" data-key="difficulty"></div></div>
        <div class="ai-levels"></div>
        <div class="row"><div class="label">Lebenspunkte pro Wurm</div><div class="seg" data-key="maxHp"></div></div>
        <div class="row"><div class="label">Flut ab Zug</div><div class="seg" data-key="suddenDeathTurn"></div></div>
        <div class="row"><div class="label">Würmer pro Team</div><div class="seg" data-key="wormsPerTeam"></div></div>
        <div class="actions"><button class="primary" data-act="start">Spiel starten</button></div>
        <div class="hint">Tab und Leertaste: auswählen · Enter: starten · Esc im Spiel: Pause und Steuerung</div>
        <div class="notice" hidden></div>
      </div>`;
    if (this.o.notice) {
      const n = /** @type {HTMLElement} */ ($(this.el, '.notice'));
      n.textContent = this.o.notice;
      n.hidden = false;
    }
    // Individuelle Startwerte aus settings.json bleiben ebenfalls auswählbar.
    const options = { ...MENU_OPTIONS };
    for (const key of ['maxHp', 'suddenDeathTurn']) {
      const initial = this.o.settings[key];
      if (initial !== undefined && !options[key].includes(initial)) options[key] = [...options[key], initial];
    }
    // Mehrere KI-Teams: zusätzlich eine Zeile je Team (die Zeile "KI-Stärke" stellt alle gleichzeitig ein)
    const aiTeams = buildTeams(s.mode, s.teams).filter((t) => t.ai);
    const levels = aiTeams.map((_, k) => s.aiLevels?.[k] ?? s.difficulty);
    s.aiLevels = levels;
    if (aiTeams.length >= 2) {
      $(this.el, '.ai-levels').innerHTML = aiTeams
        .map(
          (t, k) =>
            `<div class="row sub-row"><div class="label">${t.symbol} ${t.name}</div><div class="seg" data-key="ai${k}"></div></div>`,
        )
        .join('');
    }
    for (const seg of this.el.querySelectorAll('.seg')) {
      if (!(seg instanceof HTMLElement)) continue;
      const key = seg.dataset.key;
      if (!key) continue;
      seg.setAttribute('role', 'group');
      seg.setAttribute('aria-label', seg.previousElementSibling?.textContent ?? key);
      const perTeam = /^ai(\d)$/.exec(key); // Zeile für ein einzelnes KI-Team
      const current = perTeam ? levels[Number(perTeam[1])] : s[key];
      for (const value of perTeam ? options.difficulty : options[key]) {
        const b = document.createElement('button');
        b.textContent = value;
        b.dataset.value = String(value);
        const on = perTeam ? current === value : s[key] === value && (key !== 'difficulty' || allSame(levels));
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', String(on)); // Screenreader: "gedrückt"
        b.addEventListener('click', () => {
          if (perTeam) levels[Number(perTeam[1])] = value;
          else s[key] = value;
          if (key === 'difficulty') s.aiLevels = levels.map(() => value); // alle KI-Teams gleich
          this._renderStart(); // neu zeichnen, damit Auswahl und Sperren stimmen
          this._focus(`[data-key="${key}"] [data-value="${value}"]`); // Tastatur-Fokus bleibt auf dem Knopf
        });
        seg.appendChild(b);
      }
    }
    // KI-Stärke ist bedeutungslos, wenn kein Team von der KI gespielt wird (zu zweit mit 2 Teams)
    const noAi = humanCount(s.mode) >= s.teams;
    $(this.el, '[data-key="difficulty"]').classList.toggle('disabled', noAi);
    $(this.el, '[data-key="difficulty"]').setAttribute('aria-disabled', String(noAi));
    $(this.el, '[data-act="start"]').addEventListener('click', () => this._start());
  }

  _renderPause() {
    const rows = CONTROLS.map(([k, t]) => `<tr><td>${k}</td><td>${t}</td></tr>`).join('');
    this.el.innerHTML = `
      <div class="card">
        <h2>Pause</h2>
        <div class="label">Steuerung</div>
        <table>${rows}</table>
        <div class="actions">
          <button class="primary" data-act="resume">Weiter (Esc)</button>
          <button data-act="restart">Gleiche Insel neu starten</button>
          <button data-act="island">Neue Insel</button>
          <button data-act="main">Hauptmenü</button>
        </div>
      </div>`;
    const act = (name, fn) =>
      $(this.el, `[data-act="${name}"]`).addEventListener('click', () => {
        this.hide();
        fn();
      });
    act('resume', this.o.onResume);
    act('restart', this.o.onRestart);
    act('island', this.o.onNewIsland);
    $(this.el, '[data-act="main"]').addEventListener('click', () => this.o.onMainMenu());
  }
}
