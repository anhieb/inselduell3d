import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Ninja-Seil: Werte und das Abschießen des Seils.
//
// Abschießen: wie die Schrotflinte ein Strahl in Zielrichtung. Trifft er das Gelände
// innerhalb der Reichweite, hakt sich das Seil dort ein (Ankerpunkt).
//
// Schwingen (in worm.js, _updateRope): Der Wurm ist ein Pendel.
//   1. Schwerkraft und Schwung (Pfeiltasten) ändern die Geschwindigkeit.
//   2. Der Wurm bewegt sich.
//   3. Ist er weiter vom Anker entfernt als die Seillänge, wird er auf den Kreis um den
//      Anker zurückgesetzt, und der Teil der Geschwindigkeit, der vom Anker wegzeigt, fällt weg.
//      Das ist die "Zwangsbedingung" Seillänge. Ein Seil kann nur ziehen, nicht drücken:
//      Ist der Wurm näher am Anker, hängt das Seil durch und er fällt frei.
// ---------------------------------------------------------------------------

export const ROPE = {
  maxLength: 20, // Reichweite beim Abschießen
  minLength: 1.5, // kürzer lässt sich das Seil nicht einziehen
  swingAccel: 9, // Schwung durch die Pfeiltasten (Einheiten/s²)
  reelSpeed: 6, // Ein-/Ausfahren (Einheiten/s)
  damping: 0.04, // leichte Dämpfung pro Sekunde (Luftwiderstand)
  offset: 0.9, // das Seil hängt an der Körpermitte, nicht an den Füßen
};

/**
 * Seil abschießen.
 * @param {THREE.Vector3} from Befestigungspunkt am Wurm
 * @param {THREE.Vector3} dir Zielrichtung
 * @param {import('./terrain.js').Terrain} terrain
 * @returns {{anchor: THREE.Vector3, length: number} | null} null = nichts getroffen
 */
export function fireRope(from, dir, terrain, maxLength = ROPE.maxLength) {
  const d = dir.clone().normalize();
  const p = new THREE.Vector3();
  for (let s = 0.5; s <= maxLength; s += 0.1) {
    p.copy(from).addScaledVector(d, s);
    if (p.y <= terrain.waterLevel) return null; // Wasser: kein Halt
    if (p.y <= terrain.heightAt(p.x, p.z)) {
      if (s < ROPE.minLength) return null; // zu nah, das wäre kein Pendel
      return { anchor: p.clone(), length: s };
    }
  }
  return null;
}
