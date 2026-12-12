// Same suite, three engines: Chromium (bundled, or a system channel via PW_CHANNEL=chrome|msedge),
// Firefox and WebKit. Used for the [B3] fixes, which must pass in all three.
//   npx playwright test -c playwright.three-browsers.config.mjs <spec files>
// Timeouts are longer than the base config's 30 s: page loads on a busy machine exceeded it.
import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config.mjs';

const channel = process.env.PW_CHANNEL || undefined;

export default defineConfig({
  ...base,
  fullyParallel: true,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], channel } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
