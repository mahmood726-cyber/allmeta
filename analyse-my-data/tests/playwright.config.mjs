import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../', import.meta.url));
export default defineConfig({
  testDir: root,
  testMatch: ['analyse-my-data/tests/*.spec.mjs', 'hub/shared/tests/analyse*.spec.mjs'],
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:8088', browserName: 'chromium' },
  webServer: {
    command: 'python -m http.server 8088 --bind 127.0.0.1',
    cwd: root, port: 8088, reuseExistingServer: false
  }
});
