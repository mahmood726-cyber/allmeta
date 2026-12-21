import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium, expect } = require("@playwright/test");
const { sets } = require("../../../../crossed-ma/validate/profile-limits-reference.json");
const root = new URL("../../../../", import.meta.url);
const origin = "http://127.0.0.1:8000";

for (const { set, viScale, warning, allRows } of [
  { set: "g11", viScale: 1, warning: "a profile likelihood exceeds the fitted maximum: limit not reliable", allRows: true },
  { set: "g43", viScale: 0.7, warning: "a profile endpoint does not reach the likelihood cutoff: limit not reliable", allRows: false },
]) test(`${set} (vi x ${viScale}) shows and exports the unreliable-interval warning`, async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ acceptDownloads: true, serviceWorkers: "block" });
    // Serve this checkout from disk and block all external requests.
    await context.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      const file = new URL("." + url.pathname, root);
      if (!file.href.startsWith(root.href)) return route.abort();
      try { await route.fulfill({ path: fileURLToPath(file) }); }
      catch { await route.fulfill({ status: 404, body: "Not found" }); }
    });
    const page = await context.newPage();
    await page.goto(origin + "/crossed-ma/index.html");
    const d = sets[set];
    await page.locator("#almst-data").fill(["study,level,yi,vi", ...d.yi.map((y, i) =>
      [d.outer[i], d.inner[i], y, d.vi[i] * viScale].join(","))].join("\n"));
    await page.locator("#almst-outer").fill("study");
    await page.locator("#almst-inner").fill("level");
    await page.locator("#almst-struct").selectOption("HCS");
    await page.locator("#almst-fixed").selectOption("intercept");
    await page.locator("#almst-run").click();
    await expect(page.locator("#almst-status")).toHaveText("Fitted for the current input.");
    const rows = page.locator("#almst-params tbody tr");
    const paramCount = new Set(d.inner).size + 1;
    await expect(rows).toHaveCount(paramCount);
    for (let i = allRows ? 0 : paramCount - 1; i < paramCount; i++) {
      await expect(rows.nth(i)).toContainText(warning);
    }
    const pending = page.waitForEvent("download");
    await page.locator("#almst-csv").click();
    const csv = readFileSync(await (await pending).path(), "utf8");
    const exported = csv.split(/\r?\n/).filter(row => /^(variance|correlation),/.test(row));
    assert.equal(exported.length, paramCount);
    for (const row of allRows ? exported : exported.slice(-1)) {
      assert.ok(row.includes(warning), row);
    }
    await expect(page.locator("#almst-rcode")).not.toContainText("never above the page's");
  } finally {
    await browser.close();
  }
});
