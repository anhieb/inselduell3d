// End-to-End-Tests für Phase 5: externe Einstellungen, Wind und Leuchteffekt.
import { WIND_BOX } from '../src/wind.js';
import { test, expect } from '@playwright/test';
import { openGame, startFromMenu, expectNoErrors, freezeTurnTimer } from './helpers.js';

test('settings.json wird beim Start gelesen, ungueltige Werte werden gemeldet', async ({ page }) => {
  // Statt der echten Datei liefert der Test eine eigene aus (der Server wird nicht angefasst).
  // windMax 999 ist absichtlich ungültig.
  const warnings = [];
  page.on('console', (m) => m.type() === 'warning' && m.text().includes('settings.json') && warnings.push(m.text()));
  const errors = await openGame(page, { settings: { rules: { turnTime: 12, windMax: 999 }, worm: { maxHp: 175 } } });

  // Hinweis im Startmenü, Details in der Konsole
  await expect(page.locator('#menu .notice')).toContainText('1 Wert(e) ignoriert');
  expect(warnings.join('\n')).toContain('windMax');

  await startFromMenu(page);
  const s = await page.evaluate(() => ({ turn: game.tm.rules.turnTime, hp: game.worms[0].hp }));
  expect(s).toEqual({ turn: 12, hp: 175 });
  expectNoErrors(errors);
});

test('Leuchteffekt (Bloom) und Windteilchen laufen ohne Fehler', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?debug&bloom=1&scale=0.5&seed=4242'); // Bloom erzwingen (auf Software-Grafik sonst aus)
  await page.waitForFunction(() => window.game && game.menu.open);
  expect(await page.evaluate(() => game.params.bloom)).toBe(true);
  await startFromMenu(page);

  // Wind auf stark nach rechts stellen: die Teilchen müssen im Mittel nach rechts wandern
  const { x0, t0 } = await page.evaluate(() => {
    game.tm.wind = 2;
    return { x0: Array.from(game.windFx.positions.filter((_, i) => i % 3 === 0)), t0: game.windFx.time };
  });
  await page.waitForFunction((t0) => game.windFx.time > t0 + 1.5, t0);
  const x1 = await page.evaluate(() => Array.from(game.windFx.positions.filter((_, i) => i % 3 === 0)));
  // Bei einem Kameraschwenk werden Teilchen am Rand um eine Kastenbreite
  // versetzt. Die kürzeste gerichtete Strecke misst die wirkliche Bewegung.
  const width = 2 * WIND_BOX.halfX;
  const moved = x1.filter((x, i) => {
    const dx = x - x0[i];
    return dx - width * Math.round(dx / width) > 0;
  }).length;
  expect(moved).toBe(x0.length);

  // Es wurde wirklich gerendert (Statistik zählt alle Passes eines Bildes)
  expect(await page.evaluate(() => game.renderer.info.render.triangles)).toBeGreaterThan(10_000);
  expectNoErrors(errors);
});

test('Kiste: fällt am Fallschirm, der Wurm sammelt sie ein und bekommt Lebenspunkte', async ({ page }) => {
  const errors = await openGame(page, { settings: { crates: { chance: 1 } } });
  await startFromMenu(page, { worms: 1 });
  await page.evaluate(() => {
    game.tm.rules.turnTime = 9999;
    game.tm.timeLeft = 9999;
    game.active.hp = 50;
    // Kiste erzwingen und direkt über dem aktiven Wurm abwerfen
    for (let i = 0; i < 200 && game.crates.list.length === 0; i++) game.crates.maybeDrop(game.terrain, []);
    const c = game.crates.list[0];
    c.type = 'health';
    c.pos.x = game.active.pos.x;
    c.pos.y = game.active.pos.y + 6;
  });
  await page.waitForFunction(() => game.crates.list.length === 0);
  expect(await page.evaluate(() => game.active.hp)).toBe(75);
  expectNoErrors(errors);
});

test('Drei Teams, nur KI: Teamzeichen im HUD, die Partie läuft ohne Menschen', async ({ page }) => {
  test.slow(); // drei KI-Züge auf Software-Grafik
  const errors = await openGame(page);
  await startFromMenu(page, { mode: 'Nur KI', teams: 3, worms: 1, difficulty: 'leicht' });

  const rows = page.locator('#teams .t span');
  await expect(rows).toHaveText(['● KI 1', '▲ KI 2', '■ KI 3']);
  expect(await page.evaluate(() => game.worms.length)).toBe(3);
  // Lebenspunkte: Schriftfarbe passend zur Teamfarbe (dunkel auf Gelb)
  const fg = await page.evaluate(() =>
    getComputedStyle(document.querySelectorAll('.wlabel .hp')[2]).getPropertyValue('color'),
  );
  expect(fg).toBe('rgb(17, 24, 32)');

  // Niemand drückt eine Taste: die KI spielt selbst, reihum
  await page.waitForFunction(() => game.tm.turnNumber >= 3 || game.tm.phase === 'over', null, { timeout: 600_000 });
  expectNoErrors(errors);
});

test('Barrierefreiheit: große Schrift und Wackeln aus werden gemerkt', async ({ page }) => {
  const errors = await openGame(page);
  await startFromMenu(page); // im Startmenü ist die Einstellungsleiste ausgeblendet
  // Über die Einstellungsleiste (lil-gui), wie ein Spieler es tun würde. Angesprochen über Rolle und
  // Beschriftung (wie ein Screenreader), nicht über CSS-Klassen: die heißen je nach lil-gui-Version anders.
  await page.getByRole('button', { name: /Inselduell3D – Einstellungen/ }).click();
  await page.getByRole('checkbox', { name: 'Große Schrift' }).check();
  await page.getByRole('checkbox', { name: 'Bildschirmwackeln' }).uncheck();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('inselduell3d-a11y')))).toEqual({
    bigUi: true,
    shake: false,
  });
  expect(await page.evaluate(() => document.body.classList.contains('big-ui'))).toBe(true);

  await page.reload();
  await page.waitForFunction(() => window.game && game.menu.open);
  const s = await page.evaluate(() => ({
    big: document.body.classList.contains('big-ui'),
    shake: game.rig.shakeEnabled,
  }));
  expect(s).toEqual({ big: true, shake: false });
  expectNoErrors(errors);
});

test('Startmenü merkt sich die Einstellungen nach dem Neuladen', async ({ page }) => {
  const errors = await openGame(page);
  await startFromMenu(page, { mode: 'Nur KI', teams: 3, difficulty: 'schwer', worms: 1 });
  await page.reload();
  await page.waitForFunction(() => window.game && window.game.menu.open);
  const on = (key) => page.locator(`#menu [data-key="${key}"] button.on`);
  await expect(on('mode')).toHaveText('Nur KI');
  await expect(on('teams')).toHaveText('3');
  await expect(on('difficulty')).toHaveText('schwer');
  await expect(on('wormsPerTeam')).toHaveText('1');
  expectNoErrors(errors);
});

test('Menüs lassen sich ganz mit der Tastatur bedienen', async ({ page }) => {
  const errors = await openGame(page);
  // Startmenü: Fokus liegt auf "Spiel starten", Shift+Tab geht zurück in die Auswahl
  await expect(page.locator('#menu [data-act="start"]')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  const four = page.locator('#menu [data-key="wormsPerTeam"] [data-value="4"]');
  await expect(four).toBeFocused();
  await page.keyboard.press('Space');
  await expect(four).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#menu [data-key="wormsPerTeam"]')).toHaveAttribute('role', 'group');
  await page.keyboard.press('Enter'); // startet, obwohl ein Auswahlknopf den Fokus hat
  await page.waitForFunction(() => !game.menu.open && game.tm.phase === 'aim');
  expect(await page.evaluate(() => game.worms.length)).toBe(8);

  // Waffenmenü: B öffnet es mit Fokus auf der aktuellen Waffe, Tab + Leertaste wählt die nächste
  await page.keyboard.press('KeyB');
  const current = page.locator('#weapons button[data-weapon="bazooka"]');
  await expect(current).toBeFocused();
  await expect(current).toHaveAttribute('aria-label', /Bazooka, unbegrenzt/);
  await page.keyboard.press('Tab');
  const next = await page.evaluate(() => document.activeElement?.getAttribute('data-weapon'));
  await page.keyboard.press('Space');
  await expect(page.locator('#weapons')).not.toHaveClass(/open/);
  expect(await page.evaluate(() => game.launcher.weapon.id)).toBe(next);
  // Danach gehen Tasten wieder ans Spiel, nicht an einen versteckten Knopf
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  expectNoErrors(errors);
});

test('Kamera: Maus am Bildschirmrand verschiebt den Ausschnitt', async ({ page }) => {
  const errors = await openGame(page);
  await startFromMenu(page);
  await freezeTurnTimer(page);
  const x0 = await page.evaluate(() => game.rig.controls.target.x);
  const { width, height } = page.viewportSize() ?? { width: 1280, height: 720 };
  await page.mouse.move(width / 2, height / 2);
  await page.mouse.move(3, height / 2); // linker Rand
  await page.waitForFunction((start) => game.rig.controls.target.x < start - 3, x0, { timeout: 60_000 });
  // Lange am Rand: Am Ende der Insel ist Schluss, nicht endlos aufs Meer hinaus
  const limit = await page.evaluate(() => game.rig.panLimit);
  await page.waitForFunction((l) => game.rig.controls.target.x <= -l + 0.01, limit, { timeout: 60_000 });
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => game.rig.controls.target.x)).toBeGreaterThanOrEqual(-limit - 0.01);

  // Zurück in die Mitte: Die Kamera kommt zur Ruhe und bleibt dann stehen.
  // (Nicht sofort messen: Auf schnellen und langsamen Rechnern liegen zwischen Mausbewegung und
  // nächstem Bild unterschiedlich viele Millisekunden. Gemessen wird erst, wenn sie steht.)
  await page.mouse.move(width / 2, height / 2);
  await expect
    .poll(
      async () => {
        const a = await page.evaluate(() => game.rig.controls.target.x);
        await page.waitForTimeout(300);
        const b = await page.evaluate(() => game.rig.controls.target.x);
        return Math.abs(b - a);
      },
      { timeout: 30_000, message: 'Kamera kommt nicht zur Ruhe' },
    )
    .toBeLessThan(0.05);
  const x1 = await page.evaluate(() => game.rig.controls.target.x);
  await page.waitForTimeout(1500);
  const x2 = await page.evaluate(() => game.rig.controls.target.x);
  expect(Math.abs(x2 - x1)).toBeLessThan(0.2);
  expectNoErrors(errors);
});

test('KI-Stärke je Team: eigene Zeile je KI-Team, wird im Spiel benutzt und gemerkt', async ({ page }) => {
  const errors = await openGame(page);
  const menu = page.locator('#menu');
  await menu.locator('[data-key="mode"]').getByRole('button', { name: 'Nur KI', exact: true }).click();
  await menu.locator('[data-key="teams"]').getByRole('button', { name: '3', exact: true }).click();
  await expect(menu.locator('.sub-row')).toHaveCount(3);
  await menu.locator('[data-key="ai1"]').getByRole('button', { name: 'schwer', exact: true }).click();
  await menu.locator('[data-key="ai2"]').getByRole('button', { name: 'leicht', exact: true }).click();
  // Gemischte Stärken: in der Zeile für alle ist nichts markiert
  await expect(menu.locator('[data-key="difficulty"] button.on')).toHaveCount(0);
  await menu.getByRole('button', { name: 'Spiel starten' }).click();
  await page.waitForFunction(() => !game.menu.open && game.tm.phase === 'aim');
  expect(await page.evaluate(() => game.world.teams.map((t) => t.difficulty))).toEqual(['mittel', 'schwer', 'leicht']);

  await page.reload();
  await page.waitForFunction(() => window.game && window.game.menu.open);
  await expect(menu.locator('[data-key="ai1"] button.on')).toHaveText('schwer');
  // Die Zeile "KI-Stärke" stellt wieder alle gleich ein
  await menu.locator('[data-key="difficulty"]').getByRole('button', { name: 'leicht', exact: true }).click();
  await expect(menu.locator('.sub-row button.on')).toHaveText(['leicht', 'leicht', 'leicht']);
  expectNoErrors(errors);
});

test('Inselduell3D übernimmt alte Einstellungen und bevorzugt neue Werte', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('worms3d-menu', JSON.stringify({ teams: 3 }));
    localStorage.setItem('worms3d-a11y', JSON.stringify({ cameraStyle: 'Ruhig' }));
  });
  const errors = await openGame(page);
  const teams = page.locator('#menu [data-key="teams"] button.on');
  await expect(teams).toHaveText('3');
  expect(await page.evaluate(() => game.params.cameraStyle)).toBe('Ruhig');
  await page.evaluate(() => {
    localStorage.setItem('inselduell3d-menu', JSON.stringify({ teams: 4 }));
    localStorage.setItem('inselduell3d-a11y', JSON.stringify({ cameraStyle: 'Klassisch' }));
  });
  await page.reload();
  await expect(teams).toHaveText('4');
  expect(await page.evaluate(() => game.params.cameraStyle)).toBe('Klassisch');
  expectNoErrors(errors);
});

test('Partielänge: Lebenspunkte und Flut gelten für beide Teams und bleiben gespeichert', async ({ page }) => {
  const errors = await openGame(page);
  const button = (key, value) => page.locator(`#menu [data-key="${key}"] [data-value="${value}"]`);
  await expect(button('maxHp', 150)).toHaveAttribute('aria-pressed', 'true');
  await expect(button('suddenDeathTurn', 20)).toHaveAttribute('aria-pressed', 'true');
  await button('maxHp', 200).click();
  await button('suddenDeathTurn', 30).click();
  await startFromMenu(page);
  expect(await page.evaluate(() => game.worms.map((w) => w.hp))).toEqual([200, 200, 200, 200]);
  expect(await page.evaluate(() => game.tm.rules.suddenDeathTurn)).toBe(30);
  await page.reload();
  await expect(button('maxHp', 200)).toHaveAttribute('aria-pressed', 'true');
  await expect(button('suddenDeathTurn', 30)).toHaveAttribute('aria-pressed', 'true');
  expectNoErrors(errors);
});

test('Schmales Fenster: Pfeilauswahl, Startknopf und freie Sicht auf Teamwerte', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 690 });
  const errors = await openGame(page);
  await expect(page.locator('[data-act="start"]')).toBeFocused();
  // Die neuen Übungsmodi liegen zwischen Startknopf und dem Rücksprung zur Moduswahl.
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-act="tutorial"]')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-act="training"]')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-act="intro"]')).toBeFocused();
  await page.keyboard.press('Tab');
  const mode = page.locator('[data-key="mode"] button');
  await expect(mode.first()).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(mode.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-key="difficulty"] button').first()).toBeDisabled();
  await page.locator('[data-key="teams"] [data-value="4"]').click();
  await expect(page.locator('[data-act="start"]')).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Enter');
  await expect(page.locator('#teams b')).toHaveText(['300', '300', '300', '300']);
  const teams = await page.locator('#teams').boundingBox();
  const settings = await page.locator('.lil-gui.lil-root').boundingBox();
  expect(teams.x + teams.width).toBeLessThanOrEqual(settings.x);
  await expect(page.locator('#turn .wind b')).not.toBeEmpty();
  expectNoErrors(errors);
});
