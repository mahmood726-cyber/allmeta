// Page-level checks of the 2026-12 integration (REML profile, effect-scale sizing, SSR panels, design inconsistency,
// probabilistic bias, prior elicitation) in Chromium, Firefox and WebKit. ALM_BASE_URL: an already-running static server
// (ALM_REUSE_SERVER=1); otherwise http-server on :8080 from the repo root.
import { defineConfig, devices } from "@playwright/test";
const base = (process.env.ALM_BASE_URL || "http://127.0.0.1:8080").replace(/\/+$/, "");
export default defineConfig({
  testDir: ".",
  testMatch: "integrate-30dec.spec.mjs",
  timeout: 90_000,
  expect: { timeout: 8_000 },
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: { baseURL: base, headless: true, screenshot: "off", video: "off", acceptDownloads: true },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
  webServer: process.env.ALM_REUSE_SERVER ? undefined : { command: "npx http-server ../.. -p 8080 -c-1 --silent", url: "http://127.0.0.1:8080/index.html", reuseExistingServer: true, timeout: 30_000 },
});
