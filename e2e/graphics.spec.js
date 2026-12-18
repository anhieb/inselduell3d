import { test, expect } from '@playwright/test';

test('Ohne WebGL 2 bleibt ein verständlicher Hinweis mit Tastaturfokus', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === 'webgl2' ? null : original.call(this, type, ...args);
    };
  });
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('WebGL 2');
  await expect(page.getByRole('button', { name: 'Erneut laden' })).toBeFocused();
});

test('Wiesenmaterial wechselt ohne Neustart und folgt dem Krater', async ({ page }) => {
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?debug&seed=4242&scale=0.5&meadow=1');
  await page.waitForFunction(() => window.game?.terrain.material.customProgramCacheKey() === 'meadow-1');
  const before = await page.evaluate(() => {
    const t = game.terrain;
    const y = t.heightAt(0, 0);
    t.explode(0, y, 0, 4);
    return y;
  });
  await page.waitForFunction(() => game.terrain.geometry.attributes.scorch.version >= 2);
  expect(await page.evaluate(() => game.terrain.heightAt(0, 0))).toBeLessThan(before);
  await page.evaluate(() => {
    game.params.meadow = false;
  });
  await page.waitForFunction(() => game.terrain.material.customProgramCacheKey() === 'original-heat');
  await page.evaluate(() => {
    game.params.meadow = true;
  });
  await page.waitForFunction(() => game.terrain.material.customProgramCacheKey() === 'meadow-1');
  expect(errors).toEqual([]);
});

test('Archipel folgt dem Wasserstand und lässt sich bei Nacht abschalten', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('/?debug&seed=4242&scale=0.5&panorama=1');
  await page.waitForFunction(() => window.game?.scene.getObjectByName('Archipel')?.visible);
  await page.evaluate(() => {
    game.setHour(22);
    game.world.setWaterLevel(1.5, true);
  });
  await page.waitForFunction(() => game.scene.getObjectByName('Archipel').position.y === 1.5);
  await page.evaluate(() => {
    game.params.panorama = false;
  });
  await page.waitForFunction(
    () => !game.scene.getObjectByName('Archipel').visible && !game.env.skyMaterial.uniforms.uPanorama.value,
  );
  await page.evaluate(() => {
    game.params.panorama = true;
    game.setHour(15);
  });
  await page.waitForFunction(
    () => game.scene.getObjectByName('Archipel').visible && game.env.skyMaterial.uniforms.uPanorama.value,
  );
  expect(errors).toEqual([]);
});
