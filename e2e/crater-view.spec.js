import { test, expect } from '@playwright/test';
import { openGame, startFromMenu, expectNoErrors } from './helpers.js';

test('Im Krater ist die aktive Figur durch den vorderen Rand sichtbar', async ({ page }) => {
  const errors = await openGame(page, { query: '&reflect=0&bloom=0&shadows=0' });
  await startFromMenu(page);
  const pixels = await page.evaluate(() => {
    const { renderer, scene, camera, terrain, active, params, state } = game;
    renderer.setAnimationLoop(null);
    const mesh = state.views.get(active).mesh;
    const x = -11;
    terrain.explode(x, terrain.heightAt(x, 0), 0, 5);
    const y = terrain.heightAt(x, 0);
    active.pos.set(x, y, 0);
    state.views.get(active).update(0);
    camera.position.set(x, y + 6, 21);
    camera.lookAt(x, y + 1, 0);
    const gl = renderer.getContext();
    // Nur Pixel zählen, die tatsächlich von der Figur stammen.
    function sample(visible) {
      mesh.visible = visible;
      renderer.render(scene, camera);
      const data = new Uint8Array(48 * 48 * 4);
      gl.readPixels(
        gl.drawingBufferWidth / 2 - 24,
        gl.drawingBufferHeight / 2 - 24,
        48,
        48,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        data,
      );
      return data;
    }
    function count() {
      const background = sample(false);
      const image = sample(true);
      return image.filter((v, i) => Math.abs(v - background[i]) > 10).length;
    }
    const normal = count();
    // Die untersten sechs Pixelzeilen des Ausschnitts liegen unter den Füßen.
    const floor = sample(true).slice(0, 6 * 48 * 4);
    params.freeSight = false;
    const off = count();
    const original = sample(true);
    return { normal, off, floorIntact: floor.every((v, i) => original[i] === v) };
  });
  expect(pixels.off).toBe(0);
  expect(pixels.normal).toBeGreaterThan(60);
  expect(pixels.floorIntact).toBe(true);
  expectNoErrors(errors);
});
