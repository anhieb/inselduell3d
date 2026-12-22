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

test('Kratersicht blendet stufenweise ein und aus, bei reduzierter Bewegung sofort', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const errors = await openGame(page, { query: '&reflect=0&bloom=0&shadows=0' });
  await startFromMenu(page);
  const levels = await page.evaluate(() => {
    const { renderer, scene, camera, active, terrain, state, params } = game;
    renderer.setAnimationLoop(null);
    const x = -11;
    terrain.explode(x, terrain.heightAt(x, 0), 0, 5);
    const y = terrain.heightAt(x, 0);
    active.pos.set(x, y, 0);
    state.views.get(active).update(0);
    camera.position.set(x, y + 6, 21);
    camera.lookAt(x, y + 1, 0);
    const gl = renderer.getContext();
    function draw(dt) {
      game.prepareCraterView(dt);
      renderer.render(scene, camera);
      const data = new Uint8Array(24 * 24 * 4);
      gl.readPixels(
        gl.drawingBufferWidth / 2 - 12,
        gl.drawingBufferHeight / 2 - 12,
        24,
        24,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        data,
      );
      return data;
    }
    params.freeSight = false;
    const closed = draw(0);
    params.freeSight = true;
    function changed(dt) {
      return draw(dt).filter((v, i) => Math.abs(v - closed[i]) > 10).length;
    }
    const half = changed(0.1);
    const full = changed(0.1);
    // Bei gleicher Geometrie nur die Sichtprüfung auf freie Sicht umstellen.
    const cast = terrain.raycast;
    terrain.raycast = () => null;
    const closing = changed(0.1);
    const end = changed(0.1);
    terrain.raycast = cast;
    return { half, full, closing, end };
  });
  expect(levels.half).toBeGreaterThan(0);
  expect(levels.full).toBeGreaterThan(levels.half);
  expect(levels.closing).toBe(levels.half);
  expect(levels.end).toBe(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const immediate = await page.evaluate(() => {
    const { renderer, scene, camera } = game;
    function image(dt) {
      game.prepareCraterView(dt);
      renderer.render(scene, camera);
      return renderer.domElement.toDataURL();
    }
    const first = image(0);
    const last = image(1);
    game.params.freeSight = false;
    return first === last && first !== image(0);
  });
  expect(immediate).toBe(true);
  expectNoErrors(errors);
});

test('Am Hang öffnet die Kratersicht kein Loch durch den Boden', async ({ page }) => {
  const errors = await openGame(page, { query: '&reflect=0&bloom=0&shadows=0' });
  await startFromMenu(page);
  const scenes = await page.evaluate(() => {
    const { renderer, scene, camera, terrain, active, params, state, windFx, THREE } = game;
    renderer.setAnimationLoop(null);
    windFx.mesh.visible = false;
    const gl = renderer.getContext();
    const w = gl.drawingBufferWidth;
    const h = gl.drawingBufferHeight;
    function draw(freeSight) {
      params.freeSight = freeSight;
      renderer.render(scene, camera);
      const data = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
      return data;
    }
    // Krater, daneben steht die Figur auf der ansteigenden Kraterwand (einmal links, einmal rechts).
    return [
      [-30, 4, -2.4],
      [10, 5, 2.5],
    ].map(([crater, radius, offset]) => {
      terrain.explode(crater, terrain.heightAt(crater, 0), 0, radius);
      const x = crater + offset;
      const y = terrain.heightAt(x, 0);
      active.pos.set(x, y, 0);
      state.views.get(active).update(0);
      camera.position.set(x, y + 4, 14);
      camera.lookAt(x, y + 1, 0);
      camera.updateMatrixWorld();
      const closed = draw(false);
      const open = draw(true);
      // Jeder veränderte Pixel gehört zum Sichtfenster. Sein Sehstrahl muss an der Figur (z = 0)
      // über dem Boden ankommen. Liegt er darunter, führt er durch die Erde.
      let visible = 0;
      let buried = 0;
      const ray = new THREE.Vector3();
      for (let i = 0; i < w * h; i++) {
        const k = i * 4;
        if (Math.abs(open[k] - closed[k]) + Math.abs(open[k + 1] - closed[k + 1]) < 12) continue;
        ray.set((((i % w) + 0.5) / w) * 2 - 1, ((Math.floor(i / w) + 0.5) / h) * 2 - 1, 0.5);
        ray.unproject(camera).sub(camera.position);
        ray.multiplyScalar(-camera.position.z / ray.z).add(camera.position);
        if (ray.y < terrain.heightAt(ray.x, 0) - 0.15) buried++;
        else visible++;
      }
      return { visible, buried };
    });
  });
  for (const { visible, buried } of scenes) {
    expect(visible).toBeGreaterThan(200);
    expect(buried).toBe(0);
  }
  expectNoErrors(errors);
});
