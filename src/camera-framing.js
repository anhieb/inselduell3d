import { MathUtils, Vector3 } from 'three';

export const CAMERA_STYLES = ['Dynamisch', 'Klassisch', 'Ruhig'];

/** Exponentielle Glättung unabhängig von der Bildrate. */
export function damping(rate, dt) {
  return 1 - Math.exp(-rate * Math.max(0, dt));
}

/** Weitwinkelreserve für schmale Fenster, begrenzt auf den Orbit-Zoombereich. */
export function aspectDistance(aspect) {
  return MathUtils.clamp(1.35 / Math.max(0.35, aspect), 1, 2);
}

/**
 * Vorausblick entlang der projizierten Flugrichtung. Geschwindigkeit ist in Welt-Einheiten
 * pro realer Sekunde; Sprünge der Zielposition (z. B. beim Bombenabwurf) werden begrenzt.
 */
export function flightFrame(point, velocity, aspect, airstrike = false) {
  const lead = new Vector3(velocity.x * 0.32, velocity.y * 0.17, 0).clampLength(0, 7);
  const look = point.clone().add(lead);
  const speed = Math.min(42, velocity.length());
  const distance = ((airstrike ? 34 : 24) + speed * 0.35) * aspectDistance(aspect);
  const offset = new Vector3(airstrike ? -0.35 : -0.12, airstrike ? 0.46 : 0.32, 1)
    .normalize()
    .multiplyScalar(distance);
  return { look, pos: look.clone().add(offset) };
}

/** Kleine Treffer werden näher gezeigt, große Explosionen erhalten mehr Bildraum. */
export function impactFrame(point, radius, aspect) {
  const distance = MathUtils.clamp(18 + radius * 2.4, 21, 43) * aspectDistance(aspect);
  const look = point.clone().add(new Vector3(0, Math.min(2.5, radius * 0.3), 0));
  const offset = new Vector3(-0.2, 0.43, 1).normalize().multiplyScalar(distance);
  return { look, pos: look.clone().add(offset) };
}

/** Wahrnehmbare Erschütterung am Einschlagsort, kaum Bewegung bei fernen Treffern. */
export function shakeStrength(distance, radius) {
  return MathUtils.clamp(radius / 6, 0, 1) * MathUtils.clamp(1 - distance / (radius * 6 + 30), 0, 1);
}
