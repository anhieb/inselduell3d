import { test, expect } from '@playwright/test';
import { openGame, expectNoErrors } from './helpers.js';

test('Tutorial führt bis zum Wurf, Training setzt die Insel zurück', async ({ page }) => {
  const errors = await openGame(page);
  await page.getByRole('button', { name: 'Tutorial' }).click();
  const tip = page.locator('#coach');
  await expect(tip).toContainText('1/3');
  const seed = await page.evaluate(() => game.terrain.seed);
  await page.keyboard.down('ArrowUp');
  await expect(tip).toContainText('2/3');
  await page.keyboard.up('ArrowUp');
  await page.keyboard.press('b');
  await page.keyboard.press('2');
  await expect(tip).toContainText('3/3');
  await page.keyboard.down('Space');
  await expect(tip).toContainText('loslassen');
  await page.keyboard.up('Space');
  await expect(tip).toContainText('Tutorial geschafft');
  await expect(tip).toContainText('Versuch 1', { timeout: 120000 });
  expect(
    await page.evaluate(() => [game.terrain.seed, game.launcher.weaponId, game.active === game.worms[0], game.tm.wind]),
  ).toEqual([seed, 'grenade', true, 0]);
  await page.keyboard.press('Escape');
  await page.locator('[data-act="main"]').click();
  await page.locator('[data-key="turnTime"] [data-value="60"]').click();
  await page.locator('[data-act="start"]').click();
  await expect(tip).toBeHidden();
  expect(await page.evaluate(() => game.tm.rules.turnTime)).toBe(60);
  expectNoErrors(errors);
});
test('Freies Training hat alle Waffen und lässt sich mit R zurücksetzen', async ({ page }) => {
  const errors = await openGame(page);
  await page.getByRole('button', { name: 'Freies Training' }).click();
  await expect(page.locator('#coach')).toContainText('Ohne Zeitlimit');
  expect(
    await page.evaluate(
      () => game.tm.timeLeft === Infinity && Object.values(game.active.team.ammo).every((v) => v === Infinity),
    ),
  ).toBe(true);
  await page.evaluate(() => game.active.damage(30));
  await page.keyboard.press('r');
  expect(await page.evaluate(() => game.active.hp)).toBe(150);
  expectNoErrors(errors);
});
