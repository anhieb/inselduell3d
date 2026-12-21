import { test, expect } from '@playwright/test';
import { openGame, expectNoErrors } from './helpers.js';

test('Ton im Menü, getrennte Regler, Stummschaltung und erneuter Start', async ({ page }) => {
  const errors = await openGame(page);
  await page.locator('[data-key="theme"] [data-value="Winter"]').click();
  await page.waitForFunction(() => game.sound.scene?.player && game.sound.ready);
  await page.evaluate(() => {
    const sound = game.sound;
    sound.setMix('music', 0.15);
    sound.setMix('ambient', 0);
  });
  await page.waitForFunction(() => game.sound.scene.ambient.gain.value < 0.001);
  expect(await page.evaluate(() => game.sound.scene.effects.gain.value)).toBe(1);
  await page.keyboard.press('KeyM');
  expect(await page.evaluate(() => game.sound.master.gain.value)).toBe(0);
  await page.keyboard.press('KeyM');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => !game.menu.open && !game.sound.scene.player);
  await page.keyboard.press('Escape');
  await page.locator('[data-act="main"]').click();
  await page.waitForFunction(() => !!game.sound.scene.player);
  await page.reload();
  await page.waitForFunction(() => window.game?.menu.open);
  expect(await page.evaluate(() => game.sound.mix)).toEqual({ music: 0.15, ambient: 0, effects: 1 });
  expectNoErrors(errors);
});

test('Spielstart per Tastatur ohne Browserspeicher und Audiogerät', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 480 });
  await page.addInitScript(() => {
    for (const key of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(window, key, {
        get() {
          throw new DOMException('Gesperrt', 'SecurityError');
        },
      });
    }
    window.AudioContext = class {
      constructor() {
        throw new DOMException('Kein Audiogerät', 'NotSupportedError');
      }
    };
  });
  const errors = await openGame(page);
  await expect(page.locator('[data-act="start"]')).toBeFocused();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => !game.menu.open && game.tm.phase === 'aim' && !!game.active);
  expect(await page.evaluate(() => game.sound.ready)).toBeFalsy();
  expectNoErrors(errors);
});
