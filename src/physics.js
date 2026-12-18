// ---------------------------------------------------------------------------
// Physikalische Konstanten an genau einer Stelle (Single Source of Truth).
// Spiel und KI-Vorhersage müssen mit denselben Werten rechnen, sonst trifft die
// KI daneben. Deshalb importieren alle Module diese Werte, statt Zahlen zu wiederholen.
// ---------------------------------------------------------------------------

export const PHYSICS = {
  gravity: 18, // Fallbeschleunigung in Einheiten/s^2 (Geschosse, Würmer, Trümmer, Grabsteine)
  substep: 1 / 120, // größter Integrationsschritt in s (verhindert "Tunneln" schneller Objekte)
  blastReach: 1.6, // Explosionen wirken bis Radius * blastReach (Schaden und Rückstoß)
};

/**
 * Anteil der vollen Wirkung einer Explosion in diesem Abstand: 1 im Zentrum, 0 ab radius * blastReach.
 * Gilt für Schaden und Rückstoß im Spiel (worm.js) und für die Vorhersage der KI (ai.js).
 * @param {number} dist Abstand zum Explosionszentrum
 * @param {number} radius Explosionsradius der Waffe
 */
export function blastFactor(dist, radius) {
  const reach = radius * PHYSICS.blastReach;
  return dist >= reach ? 0 : 1 - dist / reach;
}
