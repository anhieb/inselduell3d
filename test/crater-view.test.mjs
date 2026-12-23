import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Scene, ShaderLib, Vector3 } from 'three';
import { Terrain } from '../src/terrain.js';
import { planting } from '../src/planting.js';
import { biomes } from '../src/biomes.js';
import { advanceFade, floorLine, installCraterView, isCovered } from '../src/crater-view.js';

const eye = new Vector3(0, 5, 20);
const feet = new Vector3();
function covered(height) {
  const terrain = { raycast: Terrain.prototype.raycast, inBounds: () => true, heightAt: (_, z) => height(z) };
  return isCovered(terrain, eye, feet);
}
test('Kraterrand vor dem Wurm verdeckt ihn', () => {
  assert.equal(
    covered((z) => (Math.abs(z) > 3 ? 3 : 0)),
    true,
  );
});
test('Ebener Boden bleibt geschlossen', () => {
  assert.equal(
    covered(() => 0),
    false,
  );
});
test('Ein Hang hinter dem Wurm öffnet kein Sichtfenster', () => {
  assert.equal(
    covered((z) => Math.max(0, -z * 2)),
    false,
  );
});

test('Kratersicht öffnet und schließt in 200 ms unabhängig von der Bildrate', () => {
  for (const frames of [1, 6, 12, 24]) {
    let level = 0;
    for (let i = 0; i < frames; i++) level = advanceFade(level, true, 0.2 / frames);
    assert.ok(Math.abs(level - 1) < 1e-10);
    for (let i = 0; i < frames; i++) level = advanceFade(level, false, 0.2 / frames);
    assert.ok(level < 1e-10);
  }
  assert.equal(advanceFade(0, true, 0.1), 0.5);
  assert.equal(advanceFade(1, false, 0.1), 0.5);
});
test('Richtungswechsel setzt am aktuellen Stand an und lange Bilder bleiben begrenzt', () => {
  const level = advanceFade(0, true, 0.1);
  assert.equal(advanceFade(level, false, 0.05), 0.25);
  assert.equal(advanceFade(level, true, 1), 1);
  assert.equal(advanceFade(level, false, 1), 0);
});

// Bodenlinie auf dem Bildschirm: links beginnt sie bei der letzten Stützstelle, größere Werte liegen tiefer im Bild.
function lineOn(height) {
  const camera = new PerspectiveCamera(50, 16 / 9);
  camera.position.set(0, 6, 20);
  camera.lookAt(0, 1, 0);
  camera.updateMatrixWorld();
  return [...floorLine({ heightAt: height }, camera, new Vector3(0, height(0, 0), 0))];
}
test('Bodenlinie ist auf ebenem Boden waagerecht und liegt auf Höhe der Füße', () => {
  const line = lineOn(() => 0);
  assert.ok(line.every((y) => Math.abs(y - line[4]) < 1e-4));
  // Die Körpermitte liegt eine halbe Wurmhöhe über den Füßen.
  assert.ok(line[4] > 0.5 && line[4] < 1.2);
});
test('Bodenlinie folgt dem Hang neben der Figur', () => {
  const rising = lineOn((x) => Math.max(0, x));
  const mirrored = lineOn((x) => Math.max(0, -x));
  const flat = lineOn(() => 0);
  assert.ok(rising[0] < flat[0] - 1.5, 'rechts steigt der Boden');
  assert.ok(Math.abs(rising[8] - flat[8]) < 1e-4, 'links bleibt er eben');
  rising.forEach((y, i) => assert.ok(Math.abs(y - mirrored[8 - i]) < 1e-4));
});

test('Bewuchs bekommt den Ausschnitt, nur das Gras wiegt sich weiter im Wind', () => {
  const terrain = new Terrain({ seed: 4242 });
  const scene = new Scene();
  planting(scene, terrain);
  biomes(scene, terrain);
  const decor = scene.children.flatMap((group) => group.children);
  installCraterView(terrain, new PerspectiveCamera(), () => null, decor);
  const keys = decor.map(({ material }) => {
    const { vertexShader, fragmentShader } = material.isMeshBasicMaterial ? ShaderLib.basic : ShaderLib.standard;
    const shader = { uniforms: {}, vertexShader, fragmentShader };
    material.onBeforeCompile(shader, null);
    assert.equal(shader.fragmentShader.split('uFade)) discard;').length, 2, 'Ausschnitt genau einmal');
    assert.ok(shader.uniforms.uCrater);
    // Nur die erste Gruppe Instanzen ist Gras.
    assert.equal(shader.vertexShader.includes('uBladeTime'), decor[0].material === material);
    return material.customProgramCacheKey();
  });
  // Three.js teilt Shader mit gleichem Schlüssel. Gras braucht deshalb einen eigenen.
  assert.ok(keys.slice(1).every((key) => key !== keys[0]));
});
