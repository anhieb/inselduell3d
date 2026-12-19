import { test, expect } from '@playwright/test';
import { openGame, startFromMenu, freezeTurnTimer, expectNoErrors } from './helpers.js';

test('Kamera folgt einem Flugobjekt, hält Abstand zum Boden und gibt Kontrolle zurück', async ({ page }) => {
  const errors = await openGame(page);
  await startFromMenu(page);
  await freezeTurnTimer(page);
  const result = await page.evaluate(() => {
    const { rig, THREE, camera } = game;
    game.renderer.setAnimationLoop(null);
    const object = new THREE.Object3D();
    object.position.set(0, 20, 0);
    rig.follow(object, 'bazooka');
    for (let i = 0; i < 60; i++) {
      object.position.x += 0.25;
      rig.update(1 / 60);
    }
    const lead = rig.goalLook.x > object.position.x;
    const floor = rig.floor(camera.position.x, camera.position.z);
    const above = camera.position.y >= floor;
    rig.impact(object.position, 4);
    for (let i = 0; i < 115; i++) rig.update(1 / 60);
    const next = new THREE.Vector3(-25, 10, 0);
    rig.track(() => next);
    const retargeted = rig.goalLook.distanceTo(next) < 0.01;
    for (let i = 0; i < 300; i++) rig.update(1 / 60);
    return { lead, above, retargeted, mode: rig.mode, manual: rig.controls.enabled };
  });
  expect(result).toEqual({ lead: true, above: true, retargeted: true, mode: 'orbit', manual: true });
  expectNoErrors(errors);
});

test('Übersicht und ruhiger Kamerastil geben manuelle Kontrolle', async ({ page }) => {
  const errors = await openGame(page);
  await startFromMenu(page);
  await freezeTurnTimer(page);
  await page.keyboard.press('3');
  await page.waitForFunction(() => game.rig.mode === 'orbit' && game.rig.trackFn === null);
  const result = await page.evaluate(() => {
    const { rig, THREE } = game;
    const object = new THREE.Object3D();
    object.position.set(2, 20, 0);
    rig.setStyle('Dynamisch');
    rig.follow(object);
    rig.setStyle('Ruhig');
    rig.follow(object);
    rig.impact(object.position, 4);
    rig.addShake(1);
    rig.update(1 / 60);
    return { mode: rig.mode, manual: rig.controls.enabled, shake: rig.shake };
  });
  expect(result).toEqual({ mode: 'orbit', manual: true, shake: 0 });
  await page.keyboard.press('f');
  expect(await page.evaluate(() => typeof game.rig.trackFn)).toBe('function');
  await page.waitForFunction(
    () => game.rig.mode === 'orbit' && game.camera.position.distanceTo(game.rig.controls.target) < 35,
  );
  expectNoErrors(errors);
});
