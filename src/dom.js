// ---------------------------------------------------------------------------
// Kleine Hilfe für HTML-Overlays (HUD, Menüs).
//
// querySelector liefert null, wenn es das Element nicht gibt. Das passiert hier nur bei einem
// Programmierfehler (das HTML wird im selben Modul erzeugt). Statt später "Cannot read properties
// of null" gibt es dann sofort eine Meldung mit dem gesuchten Selektor.
// ---------------------------------------------------------------------------

/**
 * @param {ParentNode} root
 * @param {string} selector
 * @returns {HTMLElement}
 */
export function $(root, selector) {
  const el = root.querySelector(selector);
  if (!(el instanceof HTMLElement)) throw new Error(`Element "${selector}" fehlt`);
  return el;
}
