import { test, expect } from '@playwright/test';
import { openGame, startFromMenu, expectNoErrors } from './helpers.js';

test('Pausenmenü nennt die Quelle des Chorklangs, Links sind per Tastatur erreichbar', async ({ page, context }) => {
  // Der Test bleibt ohne Netzwerk: fremde Adressen beantwortet er selbst.
  await context.route(/freesound|creativecommons/, (route) => route.fulfill({ contentType: 'text/html', body: 'ok' }));
  const errors = await openGame(page);
  await startFromMenu(page);
  await page.keyboard.press('Escape');

  const credits = page.locator('#menu .credits');
  await expect(credits).toContainText('Capella Ducis');
  await expect(credits).toContainText('klankbeeld / Freesound.org');
  await expect(credits).toContainText('gekürzt');
  const source = credits.getByRole('link', { name: 'choir HALLELUJAH.wav' });
  await expect(source).toHaveAttribute('href', 'https://freesound.org/people/klankbeeld/sounds/189961/');
  const license = credits.getByRole('link', { name: 'CC BY 4.0' });
  await expect(license).toHaveAttribute('href', 'https://creativecommons.org/licenses/by/4.0/');

  // Vom letzten Knopf weiter zu den Links und von dort zurück zum ersten Knopf
  await page.locator('[data-act="main"]').focus();
  await page.keyboard.press('Tab');
  await expect(source).toBeFocused();
  await expect(source).toBeInViewport();
  // Enter öffnet einen neuen Tab, die Partie bleibt in der Pause.
  const [popup] = await Promise.all([page.waitForEvent('popup'), page.keyboard.press('Enter')]);
  expect(popup.url()).toBe('https://freesound.org/people/klankbeeld/sounds/189961/');
  await popup.close();
  expect(await page.evaluate(() => game.menu.screen)).toBe('pause');
  await page.keyboard.press('Tab');
  await expect(license).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-act="resume"]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#menu')).toBeHidden();
  expectNoErrors(errors);
});
