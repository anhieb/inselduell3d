// ---------------------------------------------------------------------------
// Touch-Steuerung: Bildschirmknöpfe für Handy und Tablet.
//
// Jeder Knopf "drückt" eine Taste über input.press()/release(). Die Spiellogik merkt also keinen
// Unterschied zur Tastatur: Feuer gedrückt halten lädt die Kraft auf, Loslassen schießt.
// Mehrere Finger gleichzeitig gehen (z. B. laufen und zielen), weil jeder Knopf seinen eigenen
// Pointer festhält (setPointerCapture).
//
// Sichtbar auf Geräten mit grobem Zeiger (Finger) oder mit ?touch=1 in der Adresse.
// Zielen auf den Luftschlag/Teleporter: einfach auf die Insel tippen (wie Mausklick).
// ---------------------------------------------------------------------------

const STYLE = `
  #touch { position: fixed; inset: auto 0 0 0; display: none; justify-content: space-between; align-items: flex-end;
           padding: 0 14px 14px; pointer-events: none; z-index: 12; font-family: system-ui, sans-serif; }
  body.touch #touch { display: flex; }
  body.in-menu #touch { display: none; }
  #touch .pad { display: grid; gap: 8px; pointer-events: auto; }
  #touch .move { grid-template-columns: repeat(3, 58px); grid-template-rows: repeat(2, 58px); }
  #touch .act { grid-template-columns: repeat(2, 64px); grid-template-rows: 56px 76px; }
  #touch button { border: 1px solid rgba(255,255,255,0.25); border-radius: 14px; background: rgba(10,20,30,0.55);
                  color: #fff; font: 600 22px/1 system-ui, sans-serif; touch-action: none; user-select: none;
                  -webkit-user-select: none; }
  #touch button.down { background: rgba(255, 201, 74, 0.45); }
  #touch .fire { grid-column: 1 / span 2; background: rgba(176, 58, 46, 0.7); font-size: 18px; }
  /* Unten links liegt sonst der Hinweis "Esc: Pause"; die Knöpfe gehen vor */
  body.touch #hud, body.touch #fps { display: none; } /* Esc-Hinweis und FPS lägen unter den Knöpfen */
`;

/** Knöpfe: Beschriftung, Taste, Platz im Raster (Spalte/Zeile) */
const MOVE = [
  { label: '▲', code: 'ArrowUp', title: 'höher zielen', col: 2, row: 1 },
  { label: '◀', code: 'ArrowLeft', title: 'nach links', col: 1, row: 2 },
  { label: '▼', code: 'ArrowDown', title: 'tiefer zielen', col: 2, row: 2 },
  { label: '▶', code: 'ArrowRight', title: 'nach rechts', col: 3, row: 2 },
  { label: 'II', code: 'Escape', title: 'Pause', col: 1, row: 1 }, // kein ⏸: fehlt in vielen Handy-Schriften
  { label: '⤒', code: 'Enter', title: 'Sprung', col: 3, row: 1 },
];
const ACT = [
  { label: '☰', code: 'KeyB', title: 'Waffen', col: 1, row: 1 },
  { label: '↶', code: 'Backspace', title: 'Salto rückwärts', col: 2, row: 1 },
  { label: 'Feuer', code: 'Space', title: 'halten = laden, loslassen = Schuss', col: 1, row: 2, cls: 'fire' },
];

/**
 * Soll die Touch-Steuerung gezeigt werden?
 * @param {string} search location.search
 * @param {boolean} coarsePointer Gerät mit Finger statt Maus
 */
export function touchEnabled(search, coarsePointer) {
  const q = new URLSearchParams(search).get('touch');
  if (q !== null) return q !== '0';
  return coarsePointer;
}

/**
 * @param {{press: (code: string) => void, release: (code: string) => void}} input
 * @param {boolean} enabled
 */
export function createTouchControls(input, enabled) {
  const style = document.createElement('style');
  style.textContent = STYLE;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.id = 'touch';
  root.addEventListener('contextmenu', (e) => e.preventDefault()); // langes Drücken: kein Menü

  const pad = (items, cls) => {
    const el = document.createElement('div');
    el.className = `pad ${cls}`;
    for (const it of items) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = it.label;
      b.title = it.title;
      b.setAttribute('aria-label', it.title);
      b.dataset.code = it.code;
      if (it.cls) b.classList.add(it.cls);
      b.style.gridColumn = it.cls ? '' : String(it.col);
      b.style.gridRow = String(it.row);
      const down = (e) => {
        e.preventDefault();
        e.stopPropagation(); // nicht als Klick/Kamera-Ziehen auf dem Spielfeld werten
        try {
          b.setPointerCapture(e.pointerId); // Finger darf vom Knopf rutschen, ohne loszulassen
        } catch {
          /* Zeiger schon weg (sehr kurzes Tippen): dann eben ohne */
        }
        b.classList.add('down');
        input.press(it.code);
      };
      const up = () => {
        if (!b.classList.contains('down')) return;
        b.classList.remove('down');
        input.release(it.code);
      };
      b.addEventListener('pointerdown', down);
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      b.addEventListener('lostpointercapture', up);
      el.appendChild(b);
    }
    return el;
  };
  root.append(pad(MOVE, 'move'), pad(ACT, 'act'));
  document.body.appendChild(root);
  document.body.classList.toggle('touch', enabled);
  return {
    root,
    /** @param {boolean} on */
    setEnabled(on) {
      document.body.classList.toggle('touch', on);
    },
  };
}
