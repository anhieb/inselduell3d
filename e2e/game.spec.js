// @ts-check
import { test, expect } from '@playwright/test';
import { openGame, startFromMenu, freezeTurnTimer, skipTurn, shoot, totalHp, expectNoErrors } from './helpers.js';

// ---------------------------------------------------------------------------
// End-to-End-Tests: das fertige Spiel im Browser, bedient über Tastatur und Maus.
// Ergänzen die Logik-Tests in test/ um alles, was dort nicht prüfbar ist:
// Menü, Eingabe, Zusammenspiel aller Module, Rendering ohne Fehler.
// ---------------------------------------------------------------------------

test('Startmenü erscheint, Auswahl wird übernommen, Spiel startet', async ({ page }) => {
  const errors = await openGame(page);

  await expect(page.locator('#menu')).toBeVisible();
  await expect(page).toHaveTitle('Inselduell3D');
  await expect(page.locator('#menu h1')).toHaveText('Inselduell3D');
  // Im Menü steht das Spiel still
  const t0 = await page.evaluate(() => game.tm.timeLeft);
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => game.tm.timeLeft)).toBe(t0);

  await startFromMenu(page, { difficulty: 'schwer', worms: 3 });
  expect(await page.evaluate(() => game.worms.length)).toBe(6);
  expect(await page.evaluate(() => game.params.difficulty)).toBe('schwer');
  await expect(page.locator('#turn')).toContainText('zielt');
  // Das 3D-Bild wird gezeichnet (Dreiecke im letzten Frame)
  expect(await page.evaluate(() => game.renderer.info.render.triangles)).toBeGreaterThan(10_000);
  expectNoErrors(errors);
});

test('Spieler zielt und schießt mit der Bazooka, danach ist die KI dran', async ({ page }) => {
  const errors = await openGame(page);
  await startFromMenu(page);
  await freezeTurnTimer(page);

  const aim0 = await page.evaluate(() => game.active.aim);
  await page.keyboard.down('ArrowUp');
  await page.waitForFunction((a) => game.active.aim > a + 0.3, aim0);
  await page.keyboard.up('ArrowUp');

  // Waffe in der Hand und Flugbahn-Vorschau sichtbar
  expect(await page.evaluate(() => game.state.views.get(game.active)._weapons.bazooka.visible)).toBe(true);
  expect(await page.evaluate(() => game.scene.children.some((c) => c.isPoints && c.visible))).toBe(true);

  await shoot(page, 0.5);
  expect(await page.evaluate(() => game.launcher.shot.weapon.id)).toBe('bazooka');
  await page.waitForFunction(() => game.tm.turnNumber === 2 && game.tm.phase === 'aim');
  expect(await page.evaluate(() => game.active.team.ai)).toBe(true);
  expectNoErrors(errors);
});

test('Pause mit Esc: Zeit steht, Aufladen wird abgebrochen, Weiterspielen klappt', async ({ page }) => {
  const errors = await openGame(page);
  await startFromMenu(page);

  await page.keyboard.down('Space');
  await page.waitForFunction(() => game.launcher.power > 0.2);
  await page.keyboard.press('Escape');
  await page.keyboard.up('Space');

  await expect(page.locator('#menu h2')).toHaveText('Pause');
  expect(await page.evaluate(() => game.launcher.charging)).toBe(false);
  expect(await page.evaluate(() => game.launcher.shot)).toBe(null);
  const t0 = await page.evaluate(() => game.tm.timeLeft);
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => game.tm.timeLeft)).toBe(t0);

  await page.keyboard.press('Escape');
  await expect(page.locator('#menu')).toBeHidden();
  await page.waitForFunction((t) => game.tm.timeLeft < t, t0);
  expectNoErrors(errors);
});

test('KI-Zug: der Computer zielt, schießt und beendet seine Runde', async ({ page }) => {
  // Ein KI-Zug dauert rund 10 s Spielzeit (Nachdenken, Zielen, Laden, Flug, Kamera). Ohne Grafikkarte
  // läuft das Spiel hier mit ca. 1 Bild/s, das sind über 3 Minuten echte Zeit: dreifaches Zeitlimit.
  test.slow();
  const errors = await openGame(page);
  await startFromMenu(page, { difficulty: 'schwer' });
  await skipTurn(page); // Spieler-Runde überspringen
  expect(await page.evaluate(() => game.active.team.ai)).toBe(true);
  const hp0 = await totalHp(page);

  await page.waitForFunction(() => game.ai.phase === 'charge' || !!game.launcher.shot);
  await page.waitForFunction(() => game.tm.turnNumber === 3 || game.tm.phase === 'over');
  // Auf "schwer" trifft die KI fast immer: es muss Schaden entstanden sein
  expect(await totalHp(page)).toBeLessThan(hp0);
  expectNoErrors(errors);
});

test('Granate: Waffenwechsel mit Tab, Zünder-Countdown, Explosion', async ({ page }) => {
  const errors = await openGame(page);
  await startFromMenu(page);
  await freezeTurnTimer(page);

  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => game.launcher.weaponId)).toBe('grenade');
  await expect(page.locator('#turn .weapon')).toHaveText('Granate');

  await page.keyboard.down('ArrowUp');
  await page.waitForFunction(() => game.active.aim > 0.7);
  await page.keyboard.up('ArrowUp');
  await shoot(page, 0.4);
  await expect(page.locator('.fuse')).toBeVisible();
  await page.waitForFunction(() => !game.launcher.shot);
  await page.waitForFunction(() => game.tm.phase === 'retreat' || game.tm.turnNumber > 1);
  expectNoErrors(errors);
});

test('Spielende: Sieger wird angezeigt, N startet ein neues Spiel', async ({ page }) => {
  const errors = await openGame(page);
  await startFromMenu(page);

  await page.evaluate(() => game.worms.filter((w) => w.team.ai).forEach((w) => w.damage(999)));
  await skipTurn(page);
  await page.waitForFunction(() => game.tm.phase === 'over');
  await expect(page.locator('#over')).toContainText('Team Spieler gewinnt!');
  // Statistik: je Team eine Zeile, der Schaden an den zwei KI-Würmern zählt für den Spieler
  const rows = page.locator('#over table.stats tbody tr');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).locator('td').nth(1)).toHaveText('300');
  await expect(rows.nth(0).locator('td').nth(3)).toHaveText('2');
  await expect(page.locator('#over .best')).toContainText('Bester Wurm');

  await page.keyboard.press('KeyN');
  await page.waitForFunction(() => game.tm.phase === 'aim' && game.tm.turnNumber === 1);
  await expect(page.locator('#over')).toBeHidden();
  expect(await totalHp(page)).toBe(600);
  expectNoErrors(errors);
});

test('Ohne ?debug gibt es keinen Zugriff auf window.game', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#menu')).toBeVisible();
  expect(await page.evaluate(() => typeof window.game)).toBe('undefined');
});

test('KI setzt den geplanten Schuss nach Fokusverlust und Pause fort', async ({ page }) => {
  test.slow();
  const errors = await openGame(page, { query: '&seed=1&scale=0.35&reflect=0&bloom=0&shadows=0' });
  await startFromMenu(page, { mode: 'Nur KI', worms: 1 });

  // Noch im selben Bild pausieren, damit die KI nicht vor dem Fokusverlust feuert.
  const before = await page.waitForFunction(() => {
    const { charging, power, targetPower } = game.launcher;
    if (!charging || power <= 0) return false;
    window.dispatchEvent(new Event('blur'));
    return [power, targetPower];
  });
  const charge = () => page.evaluate(() => [game.launcher.power, game.launcher.targetPower]);
  await expect(page.locator('#menu h2')).toHaveText('Pause');
  expect(await charge()).toEqual(await before.jsonValue());
  expect(await page.evaluate(() => game.sound._charge)).toBeNull();

  await page.keyboard.press('Escape');
  await page.waitForFunction(() => game.launcher.turnShots > 0);
  expect(await page.evaluate(() => game.tm.turnNumber)).toBe(1);
  expectNoErrors(errors);
});
