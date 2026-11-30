// System Chrome, own server on this checkout, never a reused server.
import { defineConfig } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://127.0.0.1:18282').replace(/\/+$/, '');
const PORT = new URL(ALM_BASE_URL).port;
export default defineConfig({
  testDir: '.',
  testMatch: 'batch1.spec.mjs',
  timeout: 90_000,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: { baseURL: ALM_BASE_URL, channel: 'chrome', headless: true },
  webServer: {
    command: `python -m http.server ${PORT} --bind 127.0.0.1 --directory ../..`,
    url: ALM_BASE_URL + '/influence/index.html',
    reuseExistingServer: false,
    stdout: 'ignore', stderr: 'ignore',
  },
});
