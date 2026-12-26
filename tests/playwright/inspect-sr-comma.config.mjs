import { defineConfig } from "@playwright/test";
// ALM_BASE_URL points at a static server for the repo root (default :8080, started here unless ALM_REUSE_SERVER=1).
const base = (process.env.ALM_BASE_URL || "http://127.0.0.1:8080").replace(/\/+$/, "");
export default defineConfig({
  testDir: ".", testMatch: "inspect-sr-comma.spec.mjs", timeout: 45_000, expect: { timeout: 5_000 },
  workers: 1, retries: 0, reporter: [["list"]],
  use: { baseURL: base, locale: "en-US", headless: true, screenshot: "off", video: "off" },
  webServer: { command: `npx http-server ../.. -p ${new URL(base).port || 80} -c-1 --silent`, url: base + "/index.html", reuseExistingServer: process.env.ALM_REUSE_SERVER === "1", timeout: 30_000 },
});
