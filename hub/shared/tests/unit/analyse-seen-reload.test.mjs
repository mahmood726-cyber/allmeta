// Moe B4: after a reload the plan said "Nothing has been calculated for you to see yet" about data whose result had been shown.
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
const ROOT = resolve(fileURLToPath(new URL("../../../../", import.meta.url)));
const data = "Study\tEffect\tSE\na\t-0.5\t0.2\nb\t-0.4\t0.15\nc\t-0.7\t0.25\nd\t-0.2\t0.1";
test("a reload remembers that this data's result was seen, and a different table does not inherit it", async () => {
  const browser = await chromium.launch();
  try {
    const page = await (await browser.newContext()).newPage();
    await page.route("**/*", (r) => { const u = new URL(r.request().url()); return r.fulfill({ path: resolve(ROOT, decodeURIComponent(u.pathname).replace(/^\//, "")) }).catch(() => r.abort()); });
    const url = "file:///" + ROOT.replace(/\\/g, "/") + "/analyse-my-data/index.html";
    await page.goto(url); await page.fill("#data", data); await page.click("#go"); await page.waitForTimeout(1500);
    assert.ok(await page.evaluate(() => document.querySelector("#out").innerText.includes("Pooled")), "a result was shown");
    await page.reload(); await page.fill("#data", data); await page.click("#go-plan"); await page.waitForTimeout(1500);
    const t = await page.evaluate(() => document.querySelector("#out").innerText);
    assert.doesNotMatch(t, /Nothing has been calculated/); assert.match(t, /already seen a result/);
    await page.fill("#data", data.replace("-0.2\t0.1", "-0.3\t0.1")); await page.click("#go-plan"); await page.waitForTimeout(1500);
    assert.match(await page.evaluate(() => document.querySelector("#out").innerText), /Nothing has been calculated/);
  } finally { await browser.close(); }
});
