// Moe U3: the plan route gave less help than the quick route for several results from one study (no cluster-robust check).
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
const ROOT = resolve(fileURLToPath(new URL("../../../../", import.meta.url)));
const d = "Study\tEffect\tSE\nA\t-0.5\t0.2\nA\t-0.45\t0.22\nB\t-0.4\t0.15\nB\t-0.35\t0.17\nC\t-0.7\t0.25\nC\t-0.6\t0.2\nD\t-0.2\t0.1\nD\t-0.25\t0.12";
for (const [name, button] of [["quick route", "#go"], ["plan route", "#go-plan"]]) {
  test(`${name}: repeated studies get the cluster-robust check`, async () => {
    const browser = await chromium.launch();
    try {
      const page = await (await browser.newContext()).newPage();
      await page.route("**/*", (r) => r.fulfill({ path: fileURLToPath(r.request().url()) }).catch(() => r.abort())); // a path made from the URL, so it also works off Windows
      await page.goto(pathToFileURL(resolve(ROOT, "analyse-my-data/index.html")).href);
      await page.fill("#data", d); await page.click(button); await page.waitForTimeout(1500);
      if (button === "#go-plan") { const run = await page.$('button:has-text("Run")'); if (run) { await run.click(); await page.waitForTimeout(2500); } }
      assert.ok(await page.evaluate(() => !!document.querySelector("#cluster-check")));
    } finally { await browser.close(); }
  });
}
