import { defineConfig, devices } from '@playwright/test';
import { fileURLToPath } from 'node:url';
// Cross-engine run of rare-events-glmm-parity.spec.mjs (chromium, firefox, webkit).
// The base playwright.config.mjs has a Chromium-only project; this config exists so the spec's
// console-error filter is exercised on every engine's wording of the CSP meta warning.
// Set ALM_BASE_URL to serve and test this checkout on your own port; ALM_REUSE_SERVER=1 to reuse a running server.
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://127.0.0.1:8115').replace(/\/+$/, '');
const ALM_PORT = new URL(ALM_BASE_URL).port || '80';

export default defineConfig({
  testDir: '.',
  testMatch: 'rare-events-glmm-parity.spec.mjs',
  workers: 1,
  timeout: 300_000,
  use: {
    baseURL: ALM_BASE_URL,
    navigationTimeout: 240_000,
    actionTimeout: 120_000,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], launchOptions: { timeout: 300_000 } } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], launchOptions: { timeout: 300_000 } } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], launchOptions: { timeout: 300_000 } } },
  ],
  webServer: {
    // Same static server as playwright.config.mjs (no undeclared npm dependency); cwd is this config's own
    // directory so ../../../ is the repository root whichever directory Playwright is started from.
    command: `python -m http.server ${ALM_PORT} --bind 127.0.0.1 --directory ../../../`,
    url: ALM_BASE_URL + '/rare-events-glmm/index.html',
    cwd: fileURLToPath(new URL('.', import.meta.url)),
    stdout: 'ignore',
    stderr: 'ignore',
    reuseExistingServer: process.env.ALM_REUSE_SERVER === '1',
    timeout: 120_000,
  },
});
