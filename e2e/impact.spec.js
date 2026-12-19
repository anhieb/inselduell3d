import { test, expect } from '@playwright/test';
import { openGame, startFromMenu, expectNoErrors } from './helpers.js';

test('Effekte blockieren die Runde nach dem Feuerball nicht', async ({ page }) => {
  const errors = await openGame(page);
  await startFromMenu(page);
  const result = await page.evaluate(() => {
    const { fx, THREE, terrain } = game;
    fx.reset();
    const p = new THREE.Vector3(0, terrain.heightAt(0, 0) + 1, 0);
    fx.explosion(p, 4, 'mine');
    fx.splash(new THREE.Vector3(8, terrain.waterLevel, 0));
    fx.update(0.08);
    const active = fx.impact.mesh.count > 0 && fx.isBusy();
    fx.update(0.7);
    const released = !fx.isBusy();
    const ring = fx.impact.rings.some((r) => r.mesh.visible);
    fx.update(3);
    return { active, released, ring, left: fx.impact.mesh.count };
  });
  expect(result).toEqual({ active: true, released: true, ring: true, left: 0 });
  expectNoErrors(errors);
});
