import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '../..',
  testMatch: [
    'cinema/tests/bus.spec.mjs',
    'transitivity/tests/bus.spec.mjs',
    'hub/shared/tests/cinema-from-data.spec.mjs',
    'tests/playwright/transitivity.spec.mjs',
  ],
  workers: 1,
  reporter: 'list',
  outputDir: '../../.repair-browser-results',
  use: { baseURL: 'http://127.0.0.1:8099', headless: true },
  webServer: {
    command: 'python -m http.server 8099 --bind 127.0.0.1',
    cwd: '../..',
    url: 'http://127.0.0.1:8099/cinema/index.html',
    reuseExistingServer: false,
  },
});
