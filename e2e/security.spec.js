// @ts-check
import { test, expect } from '@playwright/test';
import { openGame, startFromMenu, freezeTurnTimer, shoot, expectNoErrors } from './helpers.js';

// ---------------------------------------------------------------------------
// Sicherheits-Tests im Browser: Content Security Policy und SBOM im fertigen Build.
// ---------------------------------------------------------------------------

test('Content Security Policy: aktiv, blockiert Inline-Skripte, kein Verstoß im normalen Spiel', async ({ page }) => {
  // Jeden CSP-Verstoß mitschreiben, bevor die Seite irgendetwas lädt
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', (e) =>
      window.__cspViolations.push(`${e.violatedDirective} ${e.blockedURI}`),
    );
  });
  const errors = await openGame(page);

  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp).toContain("script-src 'self'");
  expect(csp).toContain("object-src 'none'");

  // Normales Spielen darf keinen einzigen Verstoß auslösen
  await startFromMenu(page);
  await freezeTurnTimer(page);
  await shoot(page, 0.4);
  await page.waitForFunction(() => !game.launcher.shot);
  expect(await page.evaluate(() => window.__cspViolations)).toEqual([]);
  expectNoErrors(errors);

  // Gegenprobe: ein eingeschleustes Inline-Skript wird blockiert
  await page.evaluate(() => {
    const s = document.createElement('script');
    s.textContent = 'window.__injected = true;';
    document.body.appendChild(s);
  });
  await page.waitForFunction(() => window.__cspViolations.length > 0);
  expect(await page.evaluate(() => window.__injected)).toBeUndefined();
});

test('SBOM wird mit dem Spiel ausgeliefert und listet die Laufzeit-Pakete', async ({ request }) => {
  const res = await request.get('/sbom.cdx.json');
  expect(res.ok()).toBe(true);
  const bom = await res.json();
  expect(bom.bomFormat).toBe('CycloneDX');
  const names = bom.components.map((c) => c.name);
  expect(names).toEqual(expect.arrayContaining(['three', 'lil-gui']));
  expect(names).not.toContain('vite'); // Entwicklungswerkzeuge gehören nicht ins Spiel
});
