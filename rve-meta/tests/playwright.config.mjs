import { defineConfig } from '@playwright/test';

const baseURL = process.env.ALM_BASE_URL || 'http://127.0.0.1:8088';
export default defineConfig({
  testDir: '../..',
  testMatch: ['rve-meta/tests/*.spec.mjs', 'hub/shared/tests/rve-meta-*.spec.mjs', 'hub/shared/tests/rve-rho-tipping.spec.mjs'],
  outputDir: './test-results',
  use: { baseURL, browserName: 'chromium', channel: process.env.PW_CHANNEL || undefined },
  webServer: {
    command: `python -m http.server ${new URL(baseURL).port || 80} --bind 127.0.0.1 --directory .`,
    cwd: '../..',
    url: baseURL,
    reuseExistingServer: process.env.ALM_REUSE_SERVER === '1',
  },
});
