import { defineConfig, devices } from "@playwright/test";
// One origin for the page server: set ALM_BASE_URL to serve and test this checkout on your own port.
const ALM_BASE_URL = (process.env.ALM_BASE_URL || "http://127.0.0.1:8101").replace(/\/+$/, "");
const ALM_PORT = new URL(ALM_BASE_URL).port || "80";
const common = { baseURL: ALM_BASE_URL, headless: true, screenshot: "off", video: "off",
                 navigationTimeout: 240_000, actionTimeout: 120_000, launchOptions: { timeout: 300_000 } };
export default defineConfig({
  testDir: ".", testMatch: "beta-binomial-ma.spec.mjs", timeout: 300_000, expect: { timeout: 60_000 },
  workers: 1, retries: 0, reporter: [["list"]],
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], ...common } },
    { name: "firefox", use: { ...devices["Desktop Firefox"], ...common } },
    { name: "webkit", use: { ...devices["Desktop Safari"], ...common } },
  ],
  webServer: { command: `npx http-server ../.. -p ${ALM_PORT} -c-1 --silent`, url: ALM_BASE_URL + "/beta-binomial-ma/index.html",
               reuseExistingServer: process.env.ALM_REUSE_SERVER === "1", timeout: 120_000 },
});
