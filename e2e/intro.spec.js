import { test, expect } from '@playwright/test';
import { openGame, expectNoErrors } from './helpers.js';

test('Intro mit Ton, Abbruch, Wiederholung und Rückkehr ins Menü', async ({ page }) => {
  const errors = await openGame(page, { query: '&intro=1' });
  const dialog = page.locator('#intro');
  await expect(dialog).toBeVisible();
  await page.getByRole('button', { name: 'Ton an' }).click();
  await expect(dialog.locator('.listen')).toHaveText('Ton aus');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.locator('[data-act="start"]')).toBeFocused();
  await page.evaluate(() => game.renderer.setAnimationLoop(null));
  await page.locator('[data-act="intro"]').click();
  await expect(dialog).toBeVisible();
  const result = await page.evaluate(() => {
    const g = game;
    const before = () =>
      JSON.stringify([
        g.tm.timeLeft,
        g.worms.map((w) => [w.hp, w.pos]),
        g.terrain.geometry.attributes.position.version,
      ]);
    const initial = before();
    g.intro.update(0);
    g.intro.update(13.8);
    const flash = g.fx.isBusy();
    g.intro.update(7);
    return [initial === before(), flash, g.intro.active, g.fx.isBusy()];
  });
  expect(result).toEqual([true, true, false, false]);
  await expect(page.locator('[data-act="start"]')).toBeFocused();
  expectNoErrors(errors);
});
test('Intro läuft einmal pro Tab und respektiert reduzierte Bewegung', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('[data-act="start"]')).toBeFocused();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  // Der erste Besuch hat den Kamerastil Ruhig gespeichert. Für den zweiten Fall zurücksetzen.
  await page.evaluate(() => localStorage.removeItem('inselduell3d-a11y'));
  await page.reload();
  await page.locator('#intro .skip').click();
  await page.reload();
  await expect(page.locator('[data-act="start"]')).toBeFocused();
  await expect(page.locator('#intro')).toBeHidden();
});
