// System-Chrome config for the RoB 2 domain-5 short-circuit spec.
// ALM_BASE_URL points at an already-running static server (ALM_REUSE_SERVER=1);
// otherwise Playwright starts http-server on :8080 from the repo root.
import { defineConfig } from "@playwright/test";

const base = (process.env.ALM_BASE_URL || "http://127.0.0.1:8080").replace(/\/+$/, "");

export default defineConfig({
  testDir: ".",
  testMatch: "rob2-d5-shortcircuit.spec.mjs",
  timeout: 45_000,
  expect: { timeout: 5_000 },
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: { baseURL: base, channel: "chrome", headless: true, screenshot: "off", video: "off" },
  webServer: process.env.ALM_REUSE_SERVER
    ? undefined
    : {
        command: "npx http-server ../.. -p 8080 -c-1 --silent",
        url: "http://127.0.0.1:8080/index.html",
        reuseExistingServer: true,
        timeout: 30_000,
      },
});
