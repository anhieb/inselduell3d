import { test, expect } from '@playwright/test';
import { openGame, startFromMenu, freezeTurnTimer, expectNoErrors } from './helpers.js';

test('Brandung aktualisiert sich nach Geländeschaden und Überflutung', async ({ page }) => {
  const errors = await openGame(page, { query: '&coast=1&reflect=1' });
  await startFromMenu(page);
  await freezeTurnTimer(page);
  await page.waitForFunction(() => game.water.coast.uniforms.uGround.value?.version > 0);
  const old = await page.evaluate(() => {
    const t = game.terrain,
      c = game.water.coast;
    const previous = c.uniforms.uGround.value.version;
    t.explode(0, t.heightAt(0, 0), 0, 5);
    game.world.setWaterLevel(1.3, true);
    c.splash({ x: 0, z: 20 }, 2);
    return previous;
  });
  await page.waitForFunction(
    (v) => game.water.coast.uniforms.uGround.value.version > v && game.water.mesh.position.y === 1.3,
    old,
  );
  expect(await page.evaluate(() => game.water.coast.uniforms.uRingsUsed.value)).toBeGreaterThan(0);
  await page.evaluate(() => {
    game.params.restart();
  });
  await page.waitForFunction(
    () => game.water.coast.uniforms.uRingsUsed.value === 0 && game.water.mesh.position.y === 0,
  );
  expectNoErrors(errors);
});

test('Grafikprofile lassen die laufende Partie bestehen', async ({ page }) => {
  const errors = await openGame(page);
  await startFromMenu(page);
  await freezeTurnTimer(page);
  const seed = await page.evaluate(() => game.terrain.seed);
  await page.getByRole('button', { name: /Inselduell3D – Einstellungen/ }).click();
  const profile = page.getByRole('combobox', { name: 'Grafikprofil' });
  await profile.selectOption({ label: 'Sparsam' });
  await page.waitForFunction(() => !game.water.coast.uniforms.uCoast.value && !game.renderer.shadowMap.enabled);
  await profile.selectOption({ label: 'Mittel' });
  await page.waitForFunction(() => game.water.coast.uniforms.uCoast.value && game.renderer.shadowMap.enabled);
  expect(await page.evaluate(() => game.terrain.seed)).toBe(seed);
  expectNoErrors(errors);
});
