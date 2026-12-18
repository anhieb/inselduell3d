// ---------------------------------------------------------------------------
// Speicher auf der Grafikkarte freigeben. three.js räumt Geometrien und Materialien
// nicht von selbst auf: Wer ein Objekt endgültig entfernt, muss dispose() aufrufen.
// ---------------------------------------------------------------------------

/**
 * Alle Geometrien und Materialien eines Objekts und seiner Kinder freigeben.
 * @param {import('three').Object3D} root
 */
export function disposeTree(root) {
  root.traverse((o) => {
    // Nicht jedes Object3D hat Geometrie und Material (z. B. Gruppen), deshalb prüfen
    const mesh = /** @type {import('three').Mesh} */ (o);
    if (mesh.geometry) mesh.geometry.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const m of mats) m.dispose();
  });
}
