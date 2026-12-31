import { defineConfig, devices } from '@playwright/test';
import { fileURLToPath } from 'node:url';
// Bias-sensitivity panel on the nma page. Chromium and WebKit (Firefox is not run: it cannot start on the review machine).
//   npx playwright test -c nma-bama.config.mjs      (PW_CHANNEL=msedge to use a system Chromium)
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://127.0.0.1:8311').replace(/\/+$/, '');
const ALM_PORT = new URL(ALM_BASE_URL).port || '80';
export default defineConfig({
  testDir: '.', testMatch: 'nma-bama.spec.mjs',
  timeout: 90_000, workers: 1, retries: 0, expect: { timeout: 15_000 },
  use: { baseURL: ALM_BASE_URL, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], channel: process.env.PW_CHANNEL || undefined } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: {
    command: `python -m http.server ${ALM_PORT} --bind 127.0.0.1 --directory ../../../`,
    cwd: fileURLToPath(new URL('.', import.meta.url)),
    url: ALM_BASE_URL + '/nma/index.html', reuseExistingServer: false, stdout: 'ignore', stderr: 'ignore',
  },
});
