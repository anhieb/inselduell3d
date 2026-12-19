// End-to-End-Tests für Phase 12: Touch-Steuerung, Teleporter, Gelände-Themen.
import { test, expect } from '@playwright/test';
import { openGame, startFromMenu, freezeTurnTimer, expectNoErrors, shoot } from './helpers.js';

/** Knopf gedrückt halten (echte Zeiger-Ereignisse, wie ein Finger) */
async function hold(page, locator, ms) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('Knopf nicht sichtbar');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(ms);
  await page.mouse.up();
}

test('Touch: Knöpfe laufen lassen und schießen (Feuer halten, loslassen)', async ({ page }) => {
  const errors = await openGame(page, { query: '&touch=1' });
  await startFromMenu(page);
  await freezeTurnTimer(page);
  await expect(page.locator('#touch')).toBeVisible();
  await expect(page.locator('#hud')).toBeHidden(); // "Esc: Pause" braucht man ohne Tastatur nicht

  const x0 = await page.evaluate(() => game.active.pos.x);
  await hold(page, page.getByRole('button', { name: 'nach rechts' }), 2500);
  await page.waitForFunction((x) => Math.abs(game.active.pos.x - x) > 0.3, x0);

  await page.mouse.move(0, 0);
  await hold(page, page.getByRole('button', { name: /halten = laden/ }), 1500);
  await page.waitForFunction(() => game.tm.phase !== 'aim'); // Schuss ist raus
  expectNoErrors(errors);
});

test('Teleporter: Ziel antippen, Wurm springt dorthin; Insel-Thema Winter', async ({ page }) => {
  const errors = await openGame(page);
  const menu = page.locator('#menu');
  await menu.locator('[data-key="theme"]').getByRole('button', { name: 'Winter', exact: true }).click();
  await startFromMenu(page);
  await freezeTurnTimer(page);
  expect(await page.evaluate(() => game.params.theme)).toBe('Winter');

  // Ziel: ein Stück Land weit weg vom Wurm
  const target = await page.evaluate(() => {
    const T = game.terrain;
    const w = game.active;
    for (let d = 20; d < 60; d += 1)
      for (const x of [w.pos.x + d, w.pos.x - d]) if (Math.abs(x) < 55 && T.heightAt(x, 0) > T.waterLevel + 2) return x;
    return null;
  });
  expect(target).not.toBeNull();
  await page.keyboard.press('KeyB');
  await page.keyboard.press('Digit8');
  expect(await page.evaluate(() => game.launcher.weaponId)).toBe('teleport');
  await page.evaluate((x) => game.launcher.setTarget(x, game.terrain), target);
  await page.keyboard.press('Space');
  await page.waitForFunction((x) => Math.abs(game.active.pos.x - x) < 0.5, target);
  await page.waitForFunction(() => game.tm.phase === 'retreat' || game.tm.phase === 'settle');
  expect(await page.evaluate(() => game.active.hp)).toBe(150);
  expectNoErrors(errors);
});

test('Zeitlupe: ein tödlicher Treffer läuft verlangsamt, danach normal weiter', async ({ page }) => {
  const errors = await openGame(page);
  await startFromMenu(page, { worms: 1 });
  await freezeTurnTimer(page);
  // Gegner mit wenig Lebenspunkten direkt vor den Spieler stellen, flach auf ihn zielen
  await page.evaluate(() => {
    const me = game.active;
    const enemy = game.worms.find((w) => w.team !== me.team);
    const x = me.pos.x + me.facing * 6;
    enemy.pos.set(x, game.terrain.heightAt(x, 0), 0);
    enemy.hp = 5;
    me.aim = Math.atan2(game.terrain.heightAt(x, 0) - me.pos.y, 6);
    window.__slowmoSeen = false;
    const check = () => {
      if (document.body.classList.contains('slowmo')) window.__slowmoSeen = true;
      if (!window.__slowmoSeen) requestAnimationFrame(check);
    };
    check();
  });
  await shoot(page, 0.2);
  await page.waitForFunction(() => window.__slowmoSeen);
  await page.waitForFunction(() => !document.body.classList.contains('slowmo') && !game.launcher.shot);
  expectNoErrors(errors);
});
