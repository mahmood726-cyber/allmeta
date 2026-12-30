// Moe U2: opening another entry discarded plan changes that had not been run, without a word.
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
const ROOT = resolve(fileURLToPath(new URL("../../../../", import.meta.url)));
const d1 = "Study\tEffect\tSE\na\t-0.5\t0.2\nb\t-0.4\t0.15\nc\t-0.7\t0.25\nd\t-0.2\t0.1", d2 = d1.replace("-0.2\t0.1", "-0.3\t0.1");
async function setup(browser) {
  const page = await (await browser.newContext()).newPage();
  await page.route("**/*", (r) => { const u = new URL(r.request().url()); return r.fulfill({ path: resolve(ROOT, decodeURIComponent(u.pathname).replace(/^\//, "")) }).catch(() => r.abort()); });
  await page.goto("file:///" + ROOT.replace(/\\/g, "/") + "/analyse-my-data/index.html");
  await page.fill("#outcome-name", "Out A"); await page.fill("#data", d1); await page.click("#go"); await page.waitForTimeout(1200);
  await page.click("text=Add another outcome"); await page.waitForTimeout(300);
  await page.fill("#outcome-name", "Out B"); await page.fill("#data", d2); await page.click("#go-plan"); await page.waitForTimeout(1200);
  return page;
}
test("plan changes that were not run need a second click before another entry replaces them", async () => {
  const browser = await chromium.launch();
  try {
    const page = await setup(browser);
    await (await page.$("#plan-list input[type=checkbox]:not([disabled])")).click();
    await (await page.$('#review button:has-text("Open")')).click(); await page.waitForTimeout(400);
    assert.equal(await page.inputValue("#data"), d2, "first click must not replace the table");
    assert.match(await page.evaluate(() => document.querySelector("#review").innerText), /Discard the plan changes you have not run/);
    await (await page.$('#review button:has-text("Discard")')).click(); await page.waitForTimeout(600);
    assert.equal(await page.inputValue("#data"), d1);
  } finally { await browser.close(); }
});
test("with nothing changed since the plan was proposed, Open works at once", async () => {
  const browser = await chromium.launch();
  try {
    const page = await setup(browser);
    await (await page.$('#review button:has-text("Open")')).click(); await page.waitForTimeout(600);
    assert.equal(await page.inputValue("#data"), d1);
  } finally { await browser.close(); }
});
