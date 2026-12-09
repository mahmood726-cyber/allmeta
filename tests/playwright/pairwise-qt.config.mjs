// Browser smoke for the Student-t quantile fix in two Pairwise Pro builds (Pairwiseai/QT_FIX_PROTOCOL.md).
import { defineConfig, devices } from "@playwright/test";
// One origin for the page server: set ALM_BASE_URL to serve and test this checkout on your own port.
const ALM_BASE_URL = (process.env.ALM_BASE_URL || "http://127.0.0.1:8112").replace(/\/+$/, "");
const ALM_PORT = new URL(ALM_BASE_URL).port || "80";

export default defineConfig({
  testDir: ".",
  testMatch: "pairwise-qt.spec.mjs",
  timeout: 300_000,
  expect: { timeout: 120_000 },
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: { baseURL: ALM_BASE_URL, headless: true, screenshot: "off", video: "off",
    navigationTimeout: 240_000, actionTimeout: 120_000, launchOptions: { timeout: 300_000 } },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], launchOptions: { timeout: 300_000 } } },
    { name: "firefox", use: { ...devices["Desktop Firefox"], launchOptions: { timeout: 300_000 } } },
    { name: "webkit", use: { ...devices["Desktop Safari"], launchOptions: { timeout: 300_000 } } },
  ],
  webServer: {
    command: `npx http-server ../.. -p ${ALM_PORT} -c-1 --silent`,
    url: ALM_BASE_URL + "/shared/ma-core.js",
    reuseExistingServer: process.env.ALM_REUSE_SERVER === "1",
    timeout: 60_000,
  },
});
