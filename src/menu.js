import { humanCount, buildTeams } from './teams.js';
import { MENU_OPTIONS } from './prefs.js';
import { $ } from './dom.js';
// ---------------------------------------------------------------------------
// Startmenü und Pausenmenü (HTML-Overlay über dem 3D-Bild).
//
// Das Menü kennt keine Spiellogik. Es sammelt nur Einstellungen ein und meldet
// über Callbacks, was der Spieler gewählt hat. Was dann passiert, entscheidet main.js.
// ---------------------------------------------------------------------------

const CONTROLS = [
  ['<kbd>←</kbd> <kbd>→</kbd>', 'laufen'],
  ['<kbd>↑</kbd> <kbd>↓</kbd>', 'zielen'],
  ['<kbd>Leertaste</kbd>', 'halten = Kraft aufladen, loslassen = Schuss'],
  ['<kbd>Tab</kbd>', 'nächste Waffe'],
  ['<kbd>B</kbd> / Rechtsklick', 'Waffenmenü (Pfeile + Enter, 1–9 oder Klick)'],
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

// Fremde Inhalte im Spiel. Die Lizenz CC BY 4.0 verlangt Urheber, Lizenz und einen Hinweis auf Änderungen.
// Eigener Tab: Ein Klick auf einen Link soll die laufende Partie nicht beenden.
const link = (url, text) => `<a href="${url}" target="_blank" rel="noopener">${text}</a>`;
const CREDITS = `Chorbombe: „${link('https://freesound.org/people/klankbeeld/sounds/189961/', 'choir HALLELUJAH.wav')}“,
  Chor Capella Ducis, Aufnahme klankbeeld / Freesound.org,
  Lizenz ${link('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0')}. Bearbeitet: gekürzt und umgewandelt.`;

/** Haben alle KI-Teams dieselbe Stärke? Sonst ist in der Zeile "KI-Stärke" nichts markiert. */
const allSame = (list) => list.every((l) => l === list[0]);

export class Menu {
  /**
   * @param {object} o
   * @param {import('./prefs.js').MenuSettings} o.settings Startwerte
   * @param {string} [o.notice] Hinweis im Startmenü (z.B. Probleme mit settings.json)
   * @param {(settings) => void} o.onStart    "Spiel starten"
   * @param {(guided:boolean) => void} o.onPractice
   * @param {() => void} o.onResume           "Weiter"
   * @param {() => void} o.onRestart          "Neu starten" (gleiche Insel)
   * @param {() => void} o.onNewIsland        "Neue Insel"
   * @param {() => void} o.onMainMenu         "Hauptmenü"
   */
  constructor(o) {
    this.o = o;
    this.settings = { ...o.settings };
    this.screen = null; // 'start' | 'pause' | null

    this.el = document.createElement('div');
    this.el.id = 'menu';
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-modal', 'true');
    this.el.setAttribute('aria-labelledby', 'menu-heading');
    document.body.appendChild(this.el);
    // Klicks im Menü sollen nicht zur Kamera durchdringen
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
    // Enter startet das Spiel auch dann, wenn gerade ein Auswahlknopf den Fokus hat (Leertaste wählt aus)
    this.el.addEventListener('keydown', (e) => {
      if (e.code === 'Tab') {
        const buttons = this.el.querySelectorAll('button:enabled, a[href]');
        const first = buttons[0],
          last = buttons[buttons.length - 1];
        if (e.target === (e.shiftKey ? first : last)) {
          e.preventDefault();
          const next = e.shiftKey ? last : first;
          if (next instanceof HTMLElement) next.focus();
        }
      }
      if (e.target instanceof HTMLButtonElement && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) {
        const group = e.target.closest('.seg');
        if (!group) return;
        e.preventDefault();
        const choices = Array.from(group.querySelectorAll('button'));
        const delta = e.code === 'ArrowRight' ? 1 : -1;
        choices[(choices.indexOf(e.target) + delta + choices.length) % choices.length].click();
      }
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
    if (el instanceof HTMLElement) {
      el.focus({ preventScroll: true });
      if (el.closest('.options')) el.scrollIntoView({ block: 'nearest' });
    }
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
    const scroll = this.el.querySelector('.options')?.scrollTop ?? 0;
    this.el.innerHTML = `
      <h1 id="menu-heading">Inselduell<span>3D</span></h1>
      <div class="card setup">
        <h2>Neue Partie</h2>
        <div class="options">
        <div class="notice" hidden></div>
        <div class="row"><div class="label">Modus</div><div class="seg" data-key="mode"></div></div>
        <div class="row"><div class="label">Teams</div><div class="seg" data-key="teams"></div></div>
        <div class="row"><div class="label">Insel</div><div class="seg" data-key="theme"></div></div>
        <div class="row"><div class="label">KI-Stärke</div><div class="seg" data-key="difficulty"></div></div>
        <div class="ai-levels"></div>
        <div class="row"><div class="label">LP pro Wurm</div><div class="seg" data-key="maxHp"></div></div>
        <div class="row"><div class="label">Zugzeit (s)</div><div class="seg" data-key="turnTime"></div></div>
        <div class="row"><div class="label">Flut ab Zug</div><div class="seg" data-key="suddenDeathTurn"></div></div>
        <div class="row"><div class="label">Würmer pro Team</div><div class="seg" data-key="wormsPerTeam"></div></div>
        </div><div class="actions"><button class="primary" data-act="start">Spiel starten</button>
        <div class="practice-actions"><button data-act="tutorial">Tutorial</button><button data-act="training">Freies Training</button><button data-act="intro">Intro</button></div></div>
        <div class="hint">Tab · Einstellung wechseln &nbsp; ← → · Auswählen &nbsp; Enter · Start</div>
      </div>`;
    if (this.o.notice) {
      const n = /** @type {HTMLElement} */ ($(this.el, '.notice'));
      n.textContent = this.o.notice;
      n.hidden = false;
    }
    // Individuelle Startwerte aus settings.json bleiben ebenfalls auswählbar.
    const options = { ...MENU_OPTIONS };
    for (const key of ['turnTime', 'maxHp', 'suddenDeathTurn']) {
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
    for (const button of this.el.querySelectorAll('[data-key="difficulty"] button')) {
      if (button instanceof HTMLButtonElement) button.disabled = noAi;
    }
    $(this.el, '.options').scrollTop = scroll;
    for (const action of ['tutorial', 'training']) {
      $(this.el, '[data-act="' + action + '"]').addEventListener('click', () => {
        this.hide();
        this.o.onPractice(action === 'tutorial');
      });
    }
    $(this.el, '[data-act="start"]').addEventListener('click', () => this._start());
  }

  _renderPause() {
    const rows = CONTROLS.map(([k, t]) => `<tr><td>${k}</td><td>${t}</td></tr>`).join('');
    this.el.innerHTML = `
      <div class="card pause">
        <h2 id="menu-heading">Pause</h2>
        <div class="actions">
          <button class="primary" data-act="resume">Weiter (Esc)</button>
          <button data-act="restart">Gleiche Insel neu starten</button>
          <button data-act="island">Neue Insel</button>
          <button data-act="main">Hauptmenü</button>
        </div>
        <div class="help"><h3>Steuerung</h3><table>${rows}</table>
        <div class="credits"><h3>Quellen</h3><p>${CREDITS}</p></div></div>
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
