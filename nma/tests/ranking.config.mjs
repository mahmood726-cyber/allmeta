import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';
export default defineConfig({
  testDir: '.', testMatch: 'ranking.spec.mjs',
  use: { browserName: 'chromium', baseURL: 'http://127.0.0.1:8088' },
  webServer: {
    command: 'python -m http.server 8088 --bind 127.0.0.1',
    cwd: fileURLToPath(new URL('../../', import.meta.url)),
    url: 'http://127.0.0.1:8088/nma/index.html',
  },
});
