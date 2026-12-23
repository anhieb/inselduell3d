// Visuelle Regressionstests: Ein Bild der Szene wird mit einem gespeicherten Referenzbild verglichen.
// Ändert sich die Grafik (Farben, Licht, Schatten, Shader), schlägt der Test fehl und Playwright
// legt ein Differenzbild ab (test-results/.../*-diff.png).
//
// Damit ein Bild bei jedem Lauf gleich ist, wird alles Zufällige und Zeitabhängige festgelegt:
// Startwert der Insel, Tageszeit, Wolken, Wellen, Atem-Animation der Würmer. Die Spielschleife
// wird angehalten und genau ein Bild gezeichnet.
//
// Referenzbilder neu erzeugen (nach einer gewollten Änderung der Grafik):
//   npx playwright test visual --update-snapshots
// Die Bilder gelten für Linux mit Software-Grafik (SwiftShader), wie in der Pipeline.
import { test, expect } from '@playwright/test';
import { openGame, startFromMenu, expectNoErrors } from './helpers.js';

const SEED = 4242;

/**
 * Feste Szene herstellen und ein Bild zeichnen.
 * @param {import('@playwright/test').Page} page
 * @param {{hour: number, camera: number[], look: number[], crater?: number[]}} o
 */
async function renderFixed(page, o) {
  const png = await page.evaluate(
    ({ hour, camera, look, crater }) => {
      const g = /** @type {any} */ (window).game;
      g.renderer.setAnimationLoop(null); // Spielschleife anhalten
      // HTML-Overlays (HUD, Leiste, FPS) ausblenden: Verglichen wird nur das 3D-Bild.
      // Der Ausschnitt des Canvas enthielte sonst auch Text, der darüber liegt.
      document.body.classList.add('in-menu');
      g.setHour(hour);
      g.windFx.mesh.visible = false; // Teilchen haben zufällige Startplätze
      // Ohne Wolken: Ihr Rauschen beruht auf fract(sin(x) * 43758), und sin() liefert für große x auf
      // verschiedenen Prozessoren leicht andere Werte. Der Himmel sah deshalb auf GitHub anders aus als
      // auf dem Rechner, auf dem die Referenzbilder entstanden sind. Geprüft werden Insel, Licht und Wasser.
      g.env.cloudCover = 0;
      if (crater) g.terrain.explode(crater[0], crater[1], 0, crater[2]); // frischer Krater mit Glut
      for (const view of g.state.views.values()) {
        view._time = 0; // Atem-Animation
        view.weapon = null;
        view.update(0);
      }
      g.camera.position.set(camera[0], camera[1], camera[2]);
      g.camera.lookAt(look[0], look[1], look[2]);
      g.camera.updateMatrixWorld();
      g.water.update(3, g.camera); // feste Wellenzeit
      g.water.disableReflection();
      g.renderer.render(g.scene, g.camera);
      // Sofort im selben Frame lesen, bevor der Browser den WebGL-Puffer
      // verwirft. Der Bildvergleich bleibt unabhängig vom Compositor.
      return g.renderer.domElement.toDataURL('image/png').split(',')[1];
    },
    { hour: o.hour, camera: o.camera, look: o.look, crater: o.crater ?? null },
  );
  return Buffer.from(png, 'base64');
}

test.describe('Bildvergleich', () => {
  test.beforeEach(async ({ page }) => {
    // Volle Auflösung und Schatten, damit auch feine Grafikfehler auffallen
    await openGame(page, { query: '&pilots=0&coast=0&panorama=0&meadow=0&scale=1&shadows=1&bloom=0&reflect=0' });
    await startFromMenu(page, { worms: 2 });
    // Gleiche Insel wie immer: Startwert setzen und neu starten, dann warten, bis alle Würmer liegen
    await page.evaluate((seed) => {
      game.terrain.seed = seed;
      game.params.restart();
    }, SEED);
    await page.waitForFunction(() => game.tm.phase === 'aim' && game.worms.every((w) => w.onGround));
    // Fadenkreuz, Flugbahn und Himmel stellt erst die Spielschleife ein. renderFixed hält sie an, deshalb
    // muss vorher ein Bild des neuen Spiels gezeichnet sein. Sonst fehlen sie auf manchen Rechnern im Foto.
    const drawn = await page.evaluate(() => game.renderer.info.render.frame);
    await page.waitForFunction((n) => game.renderer.info.render.frame > n, drawn);
  });

  test('Insel am Tag', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const image = await renderFixed(page, { hour: 15, camera: [-4, 22, 70], look: [0, 3, 0] });
    expect(image).toMatchSnapshot('insel-tag.png', { threshold: 0.02, maxDiffPixelRatio: 0.005 });
    expectNoErrors(errors);
  });

  test('Krater mit Glut bei Nacht', async ({ page }) => {
    const image = await renderFixed(page, { hour: 22, camera: [0, 16, 30], look: [0, 4, 0], crater: [0, 8, 6] });
    expect(image).toMatchSnapshot('krater-nacht.png', { threshold: 0.02, maxDiffPixelRatio: 0.005 });
  });

  test('Felshang und Strand im Nahbild', async ({ page }) => {
    const errors = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await page.evaluate(() => {
      game.params.meadow = true;
    });
    await page.waitForFunction(() => game.terrain.material.customProgramCacheKey() === 'meadow-1');
    const image = await renderFixed(page, { hour: 15, camera: [15, 11, 24], look: [7, 7, 6] });
    expectNoErrors(errors);
    expect(image).toMatchSnapshot('felshang.png', { threshold: 0.02, maxDiffPixelRatio: 0.005 });
  });
});
