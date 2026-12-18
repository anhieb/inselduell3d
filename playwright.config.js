// @ts-check
import { defineConfig, devices } from '@playwright/test';

// ---------------------------------------------------------------------------
// End-to-End-Tests: Playwright startet das fertig gebaute Spiel (vite preview)
// und bedient es in einem echten Chromium wie ein Mensch.
//
// WebGL läuft hier per Software (SwiftShader), weil CI-Server keine Grafikkarte
// haben. Das ist langsam (wenige Bilder pro Sekunde), daher die großzügigen Zeitlimits.
// ---------------------------------------------------------------------------

export default defineConfig({
  testDir: './e2e',
  timeout: 180_000, // pro Test
  // toHaveScreenshot: Lokal sind die Bilder bitgenau gleich. Kleine Toleranz für andere Rechner
  // (SwiftShader kann je nach Prozessor minimal anders runden). Die Standardwerte von Playwright
  // (Farbtoleranz 0.2) waren zu großzügig: eine leicht geänderte Grasfarbe fiel nicht auf.
  // Mit diesen Werten fällt sie auf (geprüft in Phase 11).
  expect: { timeout: 60_000, toHaveScreenshot: { threshold: 0.02, maxDiffPixelRatio: 0.005 } },
  fullyParallel: false,
  workers: 1, // Software-Rendering braucht viel CPU, parallele Browser würden sich ausbremsen
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    viewport: { width: 960, height: 540 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 960, height: 540 },
        launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
      },
    },
  ],
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
