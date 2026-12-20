// End-to-End-Test: Luftschlag durch einen Menschen (Phase 5, Schritt 18)
import { test, expect } from '@playwright/test';
import { openGame, startFromMenu, freezeTurnTimer, totalHp, expectNoErrors } from './helpers.js';

test('Luftschlag: im Waffenmenü wählen, Ziel setzen, anfordern - Bomben treffen, Munition ist danach leer', async ({
  page,
}) => {
  const errors = await openGame(page);
  await startFromMenu(page, { worms: 1 });
  await freezeTurnTimer(page);
  await page.evaluate(() => (game.tm.wind = 0));

  // Luftschlag über das Waffenmenü wählen (Taste B, dann 6)
  await page.keyboard.press('KeyB');
  await page.keyboard.press('Digit6');
  expect(await page.evaluate(() => game.launcher.weaponId)).toBe('airstrike');

  // Zielmarkierung per Pfeiltaste bewegen: der Wurm selbst bleibt stehen
  const before = await page.evaluate(() => ({
    x: game.active.pos.x,
    t: game.launcher.ensureTarget(game.active, game.terrain),
  }));
  await page.keyboard.down('ArrowRight');
  await page.waitForFunction((t) => game.launcher.targetX > t + 1, before.t);
  await page.keyboard.up('ArrowRight');
  expect(await page.evaluate(() => game.active.pos.x)).toBeCloseTo(before.x, 5);

  // Ziel genau auf den Gegner setzen (wie ein Mausklick) und anfordern
  await page.evaluate(() => {
    const enemy = game.worms.find((w) => w.team !== game.active.team);
    game.launcher.setTarget(enemy.pos.x, game.terrain);
  });
  const hp0 = await totalHp(page);
  await page.keyboard.press('Space');
  await page.waitForFunction(() => game.launcher.shot?.weapon.id === 'airstrike');
  await page.waitForFunction(() => !!game.sound.scene?.engine);
  await page.waitForFunction(() => !game.launcher.shot);
  expect(await page.evaluate(() => game.sound.scene.engine)).toBeNull();
  expect(await totalHp(page)).toBeLessThan(hp0);
  expect(await page.evaluate(() => game.worms.find((w) => !w.team.ai).team.ammo.airstrike)).toBe(0);
  expectNoErrors(errors);
});
