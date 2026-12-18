import { WEAPONS, WEAPON_ORDER, ammoLeft } from './weapons.js';
import { $ } from './dom.js';

// ---------------------------------------------------------------------------
// Waffenmenü: Rechtsklick (ohne Ziehen) oder Taste B öffnet eine Übersicht aller Waffen
// mit Symbol, Restmunition und kurzer Erklärung. Auswahl per Klick oder Zahlentaste 1-8.
//
// Wie menu.js kennt es keine Spiellogik: Es zeigt an und meldet die Wahl über onSelect.
// Ob die Wahl erlaubt ist (Munition, Waffe gesperrt), entscheidet der Launcher.
// ---------------------------------------------------------------------------

const STYLE = `
  #weapons { position: fixed; left: 50%; bottom: 84px; transform: translateX(-50%); display: none; gap: 8px;
             flex-wrap: wrap; justify-content: center; width: min(600px, calc(100vw - 24px)); box-sizing: border-box;
             padding: 10px; border-radius: 14px; background: rgba(10, 18, 28, 0.88); z-index: 15;
             font-family: system-ui, sans-serif; color: #fff; box-shadow: 0 10px 30px rgba(0,0,0,0.4); }
  #weapons.open { display: flex; }
  #weapons button { position: relative; width: 132px; padding: 10px 8px 9px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.14);
                    background: rgba(255,255,255,0.05); color: #fff; font: inherit; cursor: pointer; text-align: center; }
  #weapons button:hover:not(:disabled) { background: rgba(255,255,255,0.14); }
  #weapons button.on { border-color: #ffc94a; background: rgba(255, 201, 74, 0.16); }
  #weapons button:disabled { opacity: 0.35; cursor: default; }
  #weapons svg { width: 40px; height: 40px; display: block; margin: 0 auto 4px; }
  #weapons .n { font-weight: 600; font-size: 14px; }
  #weapons .a { font-size: 12px; color: #ffd36b; margin-top: 2px; }
  #weapons .i { font-size: 11px; color: #a9b6c6; margin-top: 4px; line-height: 1.3; }
  #weapons .k { position: absolute; margin: -6px 0 0 -2px; font-size: 11px; color: #a9b6c6; }
`;

export class WeaponMenu {
  /** @param {{onSelect: (weaponId: string) => void}} o */
  constructor(o) {
    this.o = o;
    this.isOpen = false;
    const style = document.createElement('style');
    style.textContent = STYLE;
    document.head.appendChild(style);
    this.el = document.createElement('div');
    this.el.id = 'weapons';
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', 'Waffenmenü');
    document.body.appendChild(this.el);
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation()); // nicht zur Kamera durchreichen
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /**
   * @param {object} team Team mit Munition
   * @param {string} currentId aktuell gewählte Waffe
   * @param {boolean} locked Waffe für diese Runde festgelegt (nach erstem Schrotflinten-Schuss)
   */
  open(team, currentId, locked = false) {
    this.isOpen = true;
    this.el.innerHTML = '';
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
    this.el.classList.add('open');
    const current = this.el.querySelector('button.on:not(:disabled)') ?? this.el.querySelector('button:not(:disabled)');
    if (current instanceof HTMLElement) current.focus({ preventScroll: true });
  }

  close() {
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
    return false;
  }
}
