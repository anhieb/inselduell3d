// End-to-End-Test: Waffenmenü und Schrotflinte (Phase 8)
import { test, expect } from '@playwright/test';
import { openGame, startFromMenu, freezeTurnTimer, expectNoErrors } from './helpers.js';

test('Waffenmenü: B öffnet, Zahl wählt; Schrotflinte schießt zweimal, dann Rückzug', async ({ page }) => {
  const errors = await openGame(page);
  await startFromMenu(page, { worms: 1 });
  await freezeTurnTimer(page);

  await page.keyboard.press('KeyB');
  await expect(page.locator('#weapons')).toBeVisible();
  await expect(page.locator('#weapons button')).toHaveCount(9);
  await page.keyboard.press('Digit4');
  await expect(page.locator('#weapons')).toBeHidden();
  expect(await page.evaluate(() => game.launcher.weaponId)).toBe('shotgun');

  // Erster Schuss: sofort, ohne Aufladen. Danach wieder Zielphase mit einem Schuss übrig.
  await page.keyboard.press('Space');
  await page.waitForFunction(() => !!game.launcher.shot || game.launcher.turnShots === 1);
  await page.waitForFunction(() => !game.launcher.shot && game.tm.phase === 'aim');
  expect(await page.evaluate(() => game.launcher.shotsLeft)).toBe(1);

  // Waffe ist jetzt gesperrt: im Menü sind alle anderen Waffen deaktiviert
  await page.keyboard.press('KeyB');
  await expect(page.locator('#weapons button:not([disabled])')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('#weapons')).toBeHidden();
  expect(await page.evaluate(() => game.menu.open)).toBe(false); // Esc schloss nur das Waffenmenü

  await page.keyboard.press('Space');
  await page.waitForFunction(() => game.tm.phase === 'retreat' || game.tm.phase === 'settle');
  expectNoErrors(errors);
});

test('Ninja-Seil: einhaken, Seil einziehen, loslassen', async ({ page }) => {
  const errors = await openGame(page);
  await startFromMenu(page, { worms: 1 }); // feste Insel über ?seed (openGame)
  await page.waitForFunction(() => game.tm.phase === 'aim' && game.active.onGround);
  await freezeTurnTimer(page);
  // Wurm auf einen flachen Platz stellen, von dem aus ein Hang in Reichweite liegt.
  // Auf einem Abhang würde der Wurm wegrutschen, bevor die Leertaste kommt (so ist der Test
  // einmal gescheitert). Deshalb nur flache Plätze, und gezielt wird erst, wenn der Wurm steht.
  const found = await page.evaluate(() => {
    const T = game.terrain;
    const flat = (x) => Math.abs(T.heightAt(x + 0.6, 0) - T.heightAt(x - 0.6, 0)) < 0.25;
    const wallAhead = (x, h) => {
      for (const f of [1, -1]) {
        for (let a = 0.5; a < 1.4; a += 0.05) {
          for (let s = 3; s < 18; s += 0.2) {
            const px = x + Math.cos(a) * f * s;
            const py = h + 0.9 + Math.sin(a) * s;
            if (py <= T.heightAt(px, 0)) {
              if (py - h > 5) return true;
              break;
            }
          }
        }
      }
      return false;
    };
    for (let x = -55; x < 55; x += 0.5) {
      const h = T.heightAt(x, 0);
      if (h < T.waterLevel + 1 || !flat(x) || !wallAhead(x, h)) continue;
      const w = game.active;
      w.pos.set(x, h, 0);
      w.vel.set(0, 0, 0);
      return true;
    }
    return false;
  });
  expect(found).toBe(true);
  // Warten, bis der Wurm steht, dann vom echten Platz aus zielen
  await page.waitForFunction(() => game.active.onGround && Math.abs(game.active.vel.x) < 1e-3);
  const aimed = await page.evaluate(() => {
    const T = game.terrain;
    const w = game.active;
    const p = w.ropePoint;
    for (const f of [1, -1]) {
      for (let a = 0.5; a < 1.4; a += 0.05) {
        for (let s = 3; s < 18; s += 0.2) {
          const px = p.x + Math.cos(a) * f * s;
          const py = p.y + Math.sin(a) * s;
          if (py <= T.heightAt(px, 0)) {
            if (py - w.pos.y > 5) {
              w.facing = f;
              w.aim = a;
              return true;
            }
            break;
          }
        }
      }
    }
    return false;
  });
  expect(aimed).toBe(true);

  await page.keyboard.press('KeyB');
  await page.keyboard.press('Digit7');
  expect(await page.evaluate(() => game.launcher.weaponId)).toBe('rope');
  await page.keyboard.press('Space');
  await page.waitForFunction(() => !!game.active.rope);
  const len0 = await page.evaluate(() => game.active.rope.length);

  await page.keyboard.down('ArrowUp'); // einziehen
  await page.waitForFunction((l) => game.active.rope && game.active.rope.length < l - 1, len0);
  await page.keyboard.up('ArrowUp');

  await page.keyboard.press('Space'); // loslassen
  await page.waitForFunction(() => game.active.rope === null);
  expect(await page.evaluate(() => game.tm.phase)).toBe('aim'); // das Seil kostet keine Runde
  expectNoErrors(errors);
});

test('Ninja-Seil: Loslassen geht auch nach einem Waffenwechsel', async ({ page }) => {
  const errors = await openGame(page);
  await startFromMenu(page, { worms: 1 });
  await page.waitForFunction(() => game.tm.phase === 'aim' && game.active.onGround);
  await freezeTurnTimer(page);
  await page.keyboard.press('KeyB');
  await page.keyboard.press('Digit7');
  expect(await page.evaluate(() => game.launcher.weaponId)).toBe('rope');
  // Das Einhaken per Leertaste prüft der Test darüber. Hier reicht ein fester Punkt am Boden daneben.
  await page.evaluate(() => {
    const w = game.active;
    const anchor = w.pos.clone();
    anchor.x += 4;
    anchor.y = game.terrain.heightAt(anchor.x, 0);
    w.attachRope({ anchor, length: w.ropePoint.distanceTo(anchor) });
  });

  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => game.launcher.weapon.tool ?? false)).toBe(false);
  expect(await page.evaluate(() => !!game.active.rope)).toBe(true); // der Wechsel allein löst nichts

  await page.keyboard.press('Space');
  await page.waitForFunction(() => game.active.rope === null, null, { timeout: 10_000 });
  const after = await page.evaluate(() => ({
    phase: game.tm.phase,
    shot: !!game.launcher.shot,
    charging: game.launcher.charging,
    turnShots: game.launcher.turnShots,
  }));
  expect(after).toEqual({ phase: 'aim', shot: false, charging: false, turnShots: 0 });
  expectNoErrors(errors);
});

test('Wasser-Spiegelung läuft ohne Fehler (auf Software-Grafik erzwungen)', async ({ page }) => {
  const errors = await openGame(page, { query: '&reflect=1' });
  expect(await page.evaluate(() => game.params.reflection)).toBe(true);
  await startFromMenu(page);
  await page.waitForFunction(() => game.water.material.uniforms.uReflect.value === 1);
  expect(await page.evaluate(() => !!game.water.material.uniforms.uReflection.value)).toBe(true);
  expectNoErrors(errors);
});

test('Chorbombe mit Pfeilen auswählen, mit Enter bestätigen und werfen', async ({ page }) => {
  const errors = await openGame(page);
  await startFromMenu(page, { worms: 1 });
  await freezeTurnTimer(page);
  const key = (code) => page.keyboard.press(code);
  await key('b');
  await key('ArrowRight');
  await key('ArrowDown');
  // Im Test ist Dynamit (Platz 5) leer. Der Fokus springt weiter auf Platz 8.
  await expect(page.locator('[data-weapon="teleport"]')).toBeFocused();
  await key('Escape');
  await expect(page.locator('#equipped')).toContainText('Bazooka');
  await key('b');
  await key('ArrowDown');
  await key('ArrowDown');
  await key('ArrowRight');
  await key('ArrowRight');
  await expect(page.locator('[data-weapon="choir"]')).toBeFocused();
  await key('Enter');
  await expect(page.locator('#equipped')).toContainText('Chorbombe');
  await page.waitForFunction(() => game.sound.choirBuffer && game.active.onGround);
  await page.evaluate(() => {
    game.active.aim = 0.65;
  });
  await key('Space');
  await page.waitForFunction(() => game.launcher.shot?.timeLeft !== undefined);
  expect(await page.evaluate(() => !!game.sound.voice)).toBe(true);
  await expect(page.locator('#equipped strong')).toHaveText('0×');
  await page.waitForFunction(() => !game.launcher.shot);
  expectNoErrors(errors);
});

test('Waffenwahl behält die individuelle Kamera bis zum aktiven Zielen', async ({ page }) => {
  const errors = await openGame(page);
  await startFromMenu(page, { worms: 1 });
  await freezeTurnTimer(page);
  await page.waitForFunction(() => game.active.onGround && game.tm.canFire && game.rig.mode === 'orbit');
  await page.evaluate(() => {
    const { rig, THREE } = game;
    rig.track(rig.trackFn, false);
    rig.place(rig.trackFn(), new THREE.Vector3(-5, 7, 19));
  });
  const pose = () =>
    page.evaluate(() => {
      const { camera, rig } = game;
      return [
        ...camera.position.toArray(),
        ...camera.quaternion.toArray(),
        ...rig.controls.target.toArray(),
        camera.zoom,
        camera.fov,
      ].map((v) => Math.round(v * 10000));
    });
  const before = await pose();
  for (const [key, id] of [
    ['Digit6', 'airstrike'],
    ['Digit1', 'bazooka'],
    ['Digit8', 'teleport'],
  ]) {
    await page.keyboard.press('KeyB');
    await page.keyboard.press(key);
    await page.waitForFunction(
      (w) => game.launcher.weaponId === w && (w === 'bazooka' || game.launcher.targetX !== null),
      id,
    );
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    expect(await pose()).toEqual(before);
  }
  await page.keyboard.down('ArrowRight');
  await page.waitForFunction(() => Math.abs(game.rig.controls.target.x - game.active.pos.x) > 0.5);
  await page.keyboard.up('ArrowRight');
  expect(await page.evaluate(() => game.camera.position.distanceTo(game.rig.controls.target))).toBeCloseTo(
    Math.hypot(5, 7, 19),
    5,
  );
  expectNoErrors(errors);
});
