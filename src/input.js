// ---------------------------------------------------------------------------
// Tastatur und Maus.
//
// Zwei Arten von Eingaben:
//   gehaltene Tasten  -> isDown() / axis(), werden jeden Frame abgefragt (laufen, zielen)
//   einzelne Drücke  -> onPress / onRelease, lösen genau einmal etwas aus (springen, Waffe)
// Input weiß nichts über Würmer oder Regeln. Was eine Taste bewirkt, legt main.js fest.
// ---------------------------------------------------------------------------

/** Tasten, die ein fokussierter Knopf oder Link selbst behandelt (Tastatur-Bedienung der Menüs) */
const BUTTON_KEYS = ['Tab', 'Space', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

const PREVENT_DEFAULT = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Backspace', 'Tab'];

/** Breite des Randstreifens in Pixeln, in dem die Maus die Kamera verschiebt */
export const EDGE_MARGIN = 24;

/**
 * Steht die Maus am linken oder rechten Bildschirmrand? (Kamera verschieben)
 * @param {number | null} x Mausposition in Pixeln (null = Maus nicht über dem Spiel)
 * @param {number} width Fensterbreite
 * @returns {-1 | 0 | 1}
 */
export function edgeDirection(x, width, margin = EDGE_MARGIN) {
  if (x === null || width <= margin * 4) return 0;
  if (x < margin) return -1;
  if (x > width - margin) return 1;
  return 0;
}

export class Input {
  /**
   * @param {HTMLElement} canvas
   * @param {object} handlers
   * @param {(code: string) => void} [handlers.onPress]   Taste neu gedrückt (ohne Wiederholung)
   * @param {(code: string) => void} [handlers.onRelease] Taste losgelassen
   * @param {(x: number, y: number) => void} [handlers.onClick] Klick ohne Ziehen, in Normalized Device Coordinates (-1..1)
   * @param {() => void} [handlers.onRightClick] Rechtsklick ohne Ziehen (Rechts-Ziehen verschiebt die Kamera)
   * @param {() => void} [handlers.onFirstInteraction] erste Taste/erster Klick (z.B. Audio freischalten)
   */
  constructor(canvas, handlers = {}) {
    this.held = new Set();
    this.handlers = handlers;
    this._pointerDown = null;
    /** Mausposition über dem Spiel (x in Pixeln) oder null; nur echte Maus, kein Touch */
    this.mouseX = null;

    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      // Fokus auf einem Knopf oder Link (Menü, Waffenmenü): Tab, Leertaste, Enter und Pfeile bedienen den Knopf
      // wie überall im Browser und gehen nicht ans Spiel. Esc und Zifferntasten schon.
      const control = e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement;
      if (control && BUTTON_KEYS.includes(e.code)) return;
      if (PREVENT_DEFAULT.includes(e.code)) e.preventDefault();
      if (e.repeat) this.held.add(e.code);
      else this.press(e.code);
    });
    window.addEventListener('keyup', (e) => this.release(e.code));
    window.addEventListener('blur', () => {
      this.held.clear();
      this.mouseX = null;
    });
    canvas.addEventListener('pointermove', (e) => {
      this.mouseX = e.pointerType === 'mouse' ? e.clientX : null;
    });
    // Maus verlässt das Spiel (auch auf ein Menü oder die Einstellungsleiste): kein Randscrollen
    canvas.addEventListener('pointerleave', () => (this.mouseX = null));

    canvas.addEventListener('contextmenu', (e) => e.preventDefault()); // kein Browser-Menü über dem Spiel
    canvas.addEventListener('pointerdown', (e) => {
      this._pointerDown = { x: e.clientX, y: e.clientY };
      handlers.onFirstInteraction?.();
    });
    canvas.addEventListener('pointerup', (e) => {
      const start = this._pointerDown;
      this._pointerDown = null;
      if (!start) return;
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5) return; // war ein Ziehen (Kamera)
      if (e.button === 2) return handlers.onRightClick?.();
      if (e.button !== 0) return;
      handlers.onClick?.((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    });
  }

  /**
   * Taste drücken: von der Tastatur oder von einem Bildschirmknopf (touch.js).
   * @param {string} code z. B. 'Space', 'ArrowLeft'
   */
  press(code) {
    if (this.held.has(code)) return; // schon gedrückt (z. B. zwei Finger auf demselben Knopf)
    this.held.add(code);
    this.handlers.onFirstInteraction?.();
    this.handlers.onPress?.(code);
  }

  /** @param {string} code */
  release(code) {
    if (!this.held.delete(code)) return;
    this.handlers.onRelease?.(code);
  }

  isDown(...codes) {
    return codes.some((c) => this.held.has(c));
  }

  /** -1, 0 oder +1: Maus am linken bzw. rechten Rand des Fensters */
  edge() {
    return edgeDirection(this.mouseX, window.innerWidth);
  }

  /** -1, 0 oder +1 aus zwei Tastengruppen, z.B. axis(['ArrowLeft','KeyA'], ['ArrowRight','KeyD']). */
  axis(negative, positive) {
    return (this.isDown(...positive) ? 1 : 0) - (this.isDown(...negative) ? 1 : 0);
  }
}
