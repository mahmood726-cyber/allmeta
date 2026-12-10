// Three-browser config for the [B4] bug-fix specs (network meta-analysis bundle).
// Run: cd tests/playwright && npx playwright test -c b4.config.mjs
// Every [B4] PR adds this same file byte for byte, so the PRs merge in any order.
import { defineConfig, devices } from "@playwright/test";
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');
const ALM_PORT = new URL(ALM_BASE_URL).port || '80';

export default defineConfig({
  testDir: ".",
  testMatch: /b4-.*\.spec\.mjs$/,
  timeout: 45_000,
  expect: { timeout: 5_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"], ["json", { outputFile: "artifacts/b4-report.json" }]],
  use: { baseURL: ALM_BASE_URL, trace: "retain-on-failure", screenshot: "only-on-failure", video: "off" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
  webServer: {
    command: `npx http-server ../.. -p ${ALM_PORT} -c-1 --silent`,
    url: ALM_BASE_URL + "/index.html",
    reuseExistingServer: process.env.ALM_REUSE_SERVER === '1',
    timeout: 30_000,
  },
});
