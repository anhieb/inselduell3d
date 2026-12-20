import { test, expect } from '@playwright/test';
import { openGame, expectNoErrors } from './helpers.js';
test('Inselwahl per Tastatur und Neustart mit derselben Zufallskarte', async ({ page }) => {
  const errors = await openGame(page);
  const choices = page.locator('#menu [data-key="theme"] button');
  await expect(choices).toHaveCount(7);
  await choices.nth(5).click();
  await page.keyboard.press('ArrowRight');
  await expect(choices.last()).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => !game.menu.open);
  const state = () =>
    page.evaluate(() => [
      game.params.theme,
      game.terrain.seed,
      game.terrain.theme.shape.profile,
      game.terrain.heightAt(0, 0),
    ]);
  const before = await state();
  expect(before[0]).toBe('Zufall');
  await page.evaluate(() => game.params.restart());
  expect(await state()).toEqual(before);
  expectNoErrors(errors);
});
