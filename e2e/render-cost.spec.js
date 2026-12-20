import { test, expect } from '@playwright/test';
import { openGame, startFromMenu, expectNoErrors } from './helpers.js';

test('Übersicht mit 16 Würmern behält nach Neustarts dieselbe Ressourcenanzahl', async ({ page }) => {
  const errors = await openGame(page, { query: '&reflect=0&bloom=0&shadows=0' });
  await startFromMenu(page, { teams: 4, worms: 4 });
  const rows = await page.evaluate(() => {
    const { camera, renderer, scene, params } = game;
    renderer.setAnimationLoop(null);
    // Ein direkter Renderdurchgang. Kein Postprocessing, keine Zeitmessung auf dem CI-Rechner.
    return Array.from({ length: 4 }, () => {
      params.restart();
      camera.position.set(0, 35, 110);
      camera.lookAt(0, 5, 0);
      renderer.info.reset();
      renderer.render(scene, camera);
      const { calls, triangles } = renderer.info.render;
      const { geometries, textures } = renderer.info.memory;
      return { worms: game.worms.length, calls, triangles, geometries, textures };
    });
  });
  console.log('Übersicht', rows[0]);
  expect(rows[0].worms).toBe(16);
  expect(rows[0].triangles).toBeGreaterThan(100000);
  expect(rows[0].calls).toBeLessThan(260);
  for (const row of rows.slice(1)) {
    expect(row.geometries).toBe(rows[0].geometries);
    expect(row.textures).toBe(rows[0].textures);
  }
  expectNoErrors(errors);
});
