import { test, expect } from '@playwright/test';
import { openGame, startFromMenu, freezeTurnTimer, expectNoErrors } from './helpers.js';
test('Fliegerfiguren lassen sich im laufenden Spiel wechseln', async ({ page }) => {
  const errors = await openGame(page);
  await startFromMenu(page);
  await freezeTurnTimer(page);
  await page.getByRole('button', { name: /Inselduell3D – Einstellungen/ }).click();
  const models = page.getByRole('checkbox', { name: 'Fliegerfiguren' });
  await expect(models).toBeChecked();
  const before = await page.evaluate(() => [game.active.name, game.active.aim, game.active.hp, game.tm.turnNumber]);
  await models.uncheck();
  await page.waitForFunction(
    () => game.state.views.get(game.active)._head.visible && !game.state.views.get(game.active).pilot.head.visible,
  );
  await models.check();
  await page.waitForFunction(
    () => game.state.views.get(game.active).pilot.head.visible && !game.state.views.get(game.active)._head.visible,
  );
  expect(await page.evaluate(() => [game.active.name, game.active.aim, game.active.hp, game.tm.turnNumber])).toEqual(
    before,
  );
  expectNoErrors(errors);
});
