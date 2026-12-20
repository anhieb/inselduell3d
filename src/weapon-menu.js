import { WEAPONS, WEAPON_ORDER, ammoLeft } from './weapons.js';
import { $ } from './dom.js';

// ---------------------------------------------------------------------------
// Waffenmenü: Rechtsklick (ohne Ziehen) oder Taste B öffnet eine Übersicht aller Waffen
// mit Symbol, Restmunition und kurzer Erklärung. Auswahl per Klick Pfeile und Enter oder Zahlentaste 1–9.
//
// Wie menu.js kennt es keine Spiellogik: Es zeigt an und meldet die Wahl über onSelect.
// Ob die Wahl erlaubt ist (Munition, Waffe gesperrt), entscheidet der Launcher.
// ---------------------------------------------------------------------------

const STYLE = `

 #weapons {width:min(528px,96vw);max-height:94dvh;box-sizing:border-box;padding:12px;border:1px solid #53667c;border-radius:18px;background:#101e30f7;color:white;font:14px system-ui;box-shadow:0 12px 48px #0006;overflow:auto}
 #weapons::backdrop {background:#06122566}
 #weapons.open {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px}
 #weapons header,#weapons footer {grid-column:1/-1;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:2px 4px}
 #weapons header {font-weight:750;font-size:17px}
 #weapons small,#weapons footer {font:12px system-ui;color:#c5d6e8}
 #weapons button {position:relative;cursor:pointer;background:#203349;color:#fff;border:1px solid #405469;border-radius:10px;padding:8px 4px;font:inherit;overflow-wrap:anywhere}
 #weapons button.on {background:#244a59;border-color:#65d7df}
 #weapons button:hover:enabled {background:#37516a}
 #weapons button:focus {outline:2px solid #ffcf61;outline-offset:-2px;background:#423b30}
 #weapons button:disabled {opacity:.46;cursor:default}
 #weapons svg {width:clamp(26px,7vh,46px);display:block;margin:auto}
 #weapons .n {font-weight:650;font-size:clamp(11px,3vw,14px)}
 #weapons .a,#weapons .k {position:absolute;top:6px;right:8px;font-size:12px;color:#ffda80}
 #weapons .k {left:8px;right:auto;color:#b1c7db}
 #weapons .i {font-size:11px;color:#c5d6e8;margin:3px 4px;line-height:1.25}
 #equipped {position:fixed;right:12px;bottom:46px;display:grid;grid-template-columns:auto auto auto;gap:2px 12px;align-items:center;background:#101e30ec;color:white;padding:9px 14px;border:1px solid #ffffff36;border-radius:12px;font:600 15px system-ui;pointer-events:none}
 #equipped svg {width:38px;grid-row:span 2}
 #equipped strong {color:#ffd36b}
 #equipped small {grid-column:2/-1;color:#bad1e3;font:12px system-ui}
 body.touch #equipped {bottom:166px}
 body.in-menu #equipped,#equipped[hidden],body:has(#weapons.open) #equipped {display:none}
 @media(max-height:460px),(max-width:440px){#weapons .i {display:none} #weapons button {padding:4px} #weapons {gap:4px;padding:7px} #weapons svg{width:26px} #weapons footer{font-size:11px}}
`;

export class WeaponMenu {
  /** @param {{onSelect: (weaponId: string) => void}} o */
  constructor(o) {
    this.o = o;
    this.isOpen = false;
    const style = document.createElement('style');
    style.textContent = STYLE;
    document.head.appendChild(style);
    this.panel = document.createElement('div');
    this.panel.id = 'equipped';
    this.panel.hidden = true;
    document.body.appendChild(this.panel);
    this.el = document.createElement('dialog');
    this.el.addEventListener('cancel', (e) => {
      e.preventDefault();
      this.close();
    });
    this.el.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }[e.code];
      if (!step) return;
      e.preventDefault();
      const buttons = Array.from(this.el.querySelectorAll('button'));
      let index = buttons.findIndex((b) => b === document.activeElement);
      for (let i = 0; i < buttons.length; i++) {
        index = (index + step + buttons.length) % buttons.length;
        const b = buttons[index];
        if (!b.disabled) {
          b.focus();
          break;
        }
      }
    });
    this.el.id = 'weapons';
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', 'Waffenmenü');
    document.body.appendChild(this.el);
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation()); // nicht zur Kamera durchreichen
    this.el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      this.close();
    });
    this.el.addEventListener('click', (e) => {
      if (e.target === this.el) this.close();
    });
  }

  /**
   * @param {object} team Team mit Munition
   * @param {string} currentId aktuell gewählte Waffe
   * @param {boolean} locked Waffe für diese Runde festgelegt (nach erstem Schrotflinten-Schuss)
   */
  open(team, currentId, locked = false) {
    this.isOpen = true;
    this.el.innerHTML = '<header>Waffenmenü<small>1–9 · Direktwahl</small></header>';
    WEAPON_ORDER.forEach((id, i) => {
      const w = WEAPONS[id];
      const left = ammoLeft(team, id);
      const b = document.createElement('button');
      b.dataset.weapon = id;
      b.classList.toggle('on', id === currentId);
      b.disabled = left <= 0 || (locked && id !== currentId);
      b.innerHTML = `<span class="k">${i + 1}</span><svg viewBox="0 0 32 32" aria-hidden="true">${w.icon ?? ''}</svg>
        <div class="n"></div><div class="a"></div><div class="i"></div>`;
      $(b, '.n').textContent = w.name;
      $(b, '.a').textContent = Number.isFinite(left) ? `${left}x` : '∞';
      $(b, '.i').textContent = w.info ?? '';
      // Screenreader: Name, Munition und Beschreibung in einem Satz statt einzelner Kästchen
      b.setAttribute(
        'aria-label',
        `${w.name}, ${Number.isFinite(left) ? `${left} Schuss` : 'unbegrenzt'}. ${w.info ?? ''}`,
      );
      b.setAttribute('aria-pressed', String(id === currentId));
      b.addEventListener('click', () => this.select(id));
      this.el.appendChild(b);
    });
    this.el.insertAdjacentHTML(
      'beforeend',
      '<footer><span>← ↑ ↓ → Auswahl</span><span>Enter · Wählen</span><span>Esc · Zurück</span></footer>',
    );
    this.el.classList.add('open');
    this.el.showModal();
    const current = this.el.querySelector('button.on:not(:disabled)') ?? this.el.querySelector('button:not(:disabled)');
    if (current instanceof HTMLElement) current.focus({ preventScroll: true });
  }

  showEquipped(id, team, canChoose) {
    this.panel.hidden = !team;
    if (!team) return;
    const left = ammoLeft(team, id);
    const key = `${id}/${left}/${team.ai}/${canChoose}`;
    if (this.panel.dataset.key === key) return;
    this.panel.dataset.key = key;
    const w = WEAPONS[id];
    this.panel.innerHTML = `<svg viewBox="0 0 32 32" aria-hidden="true">${w.icon}</svg><span>${w.name}</span><strong>${Number.isFinite(left) ? left + '×' : '∞'}</strong><small>${canChoose ? 'B · Waffenmenü' : team.ai ? 'KI am Zug' : 'Ausgerüstet'}</small>`;
  }
  close() {
    this.el.close();
    this.isOpen = false;
    this.el.classList.remove('open');
    if (document.activeElement instanceof HTMLElement && this.el.contains(document.activeElement)) {
      document.activeElement.blur();
    }
  }

  select(id) {
    this.close();
    this.o.onSelect(id);
  }

  /**
   * Tastatur, solange das Menü offen ist. Gibt true zurück, wenn die Taste verbraucht wurde.
   * @param {string} code
   */
  handleKey(code) {
    if (!this.isOpen) return false;
    if (code === 'Escape' || code === 'KeyB') {
      this.close();
      return true;
    }
    const m = /^Digit([1-9])$/.exec(code);
    if (m) {
      const id = WEAPON_ORDER[Number(m[1]) - 1];
      const btn = id && this.el.querySelector(`[data-weapon="${id}"]`);
      if (btn instanceof HTMLButtonElement && !btn.disabled) this.select(id);
      return true;
    }
    return true;
  }
}
