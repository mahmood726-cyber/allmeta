import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.mjs',
  outputDir: './.browser-results',
  use: { browserName: 'chromium', channel: process.env.PW_CHANNEL || 'msedge' },
  webServer: {
    command: 'python -m http.server 8088 --bind 127.0.0.1',
    cwd: fileURLToPath(new URL('../../', import.meta.url)),
    port: 8088,
    reuseExistingServer: false,
  },
});
