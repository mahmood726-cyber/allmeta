// quantile-ma: the profile plot must not depend on the order the quantiles were typed in.
//   ALM_PLAYWRIGHT_CORE=<dir of playwright(-core)> node --test quantile-ma/tests/plot-order.test.cjs
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), path = require("path");
let chromium = null;
try { chromium = require(process.env.ALM_PLAYWRIGHT_CORE || "playwright").chromium; } catch (e) { /* skipped below */ }
const skip = !chromium && "needs playwright (ALM_PLAYWRIGHT_CORE)";
const URL_ = "file://" + path.resolve(__dirname, "../index.html");

async function plotX(page, quantiles, rows) {
  await page.fill("#f-quantiles", quantiles);
  await page.fill("#f-data", rows);
  return page.evaluate(() => ({
    cx: [...document.querySelectorAll("#plot circle")].map((c) => +c.getAttribute("cx")),
    d: document.querySelector("#plot path").getAttribute("d"),
  }));
}

test("quantiles typed out of order give the same plot as ascending order", { skip }, async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(URL_);
    const asc = await plotX(page, "0.1, 0.5, 0.9", "A,-3,0.8,-7.5,0.6,-12.5,0.9\nB,-2.5,0.9,-7,0.7,-12,1\nC,-3.5,1,-8,0.8,-13,1.1");
    const mixed = await plotX(page, "0.9, 0.1, 0.5", "A,-12.5,0.9,-3,0.8,-7.5,0.6\nB,-12,1,-2.5,0.9,-7,0.7\nC,-13,1.1,-3.5,1,-8,0.8");
    assert.ok(mixed.cx.every((x) => x > 0 && x < 520), "points outside the 520-wide plot: " + mixed.cx);
    assert.deepStrictEqual(mixed.cx, asc.cx);
    assert.strictEqual(mixed.d, asc.d);
  } finally { await browser.close(); }
});
