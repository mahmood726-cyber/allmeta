// Browser check of the optional RoBMA-PSMA panel on robma/index.html: the default 4-model view is unchanged, the
// 36-model ensemble computed in the browser equals the same engine run under Node bit for bit (to 1e-12), and it
// agrees with the R cubature reference for the page example (development fixture) within the registered tolerances.
import { test, expect } from "@playwright/test";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const E = require(path.join(HERE, "..", "..", "shared", "robma-psma.js"));
const DEV = JSON.parse(readFileSync(path.join(HERE, "..", "..", "robma", "tests", "fixtures", "oracle-psma-dev.json"), "utf8"));
const EXAMPLE = DEV.datasets.find(d => d.name === "dev-example");
const BENIGN = /frame-ancestors'? is ignored when delivered via (a <meta>|an HTML meta)|ERR_CONNECTION/;

function collectErrors(page) {
  const errs = [];
  page.on("console", m => { if (m.type() === "error" && !BENIGN.test(m.text())) errs.push(m.text()); });
  page.on("pageerror", e => errs.push(String(e)));
  return errs;
}

test("default 4-model view is unchanged and the bias panel is idle", async ({ page }) => {
  const errs = collectErrors(page);
  await page.goto("/robma/index.html");
  await page.waitForFunction(() => typeof window._almLastRoBMA === "function" && window._almLastRoBMA());
  const o = await page.evaluate(() => window._almLastRoBMA());
  expect(o.k).toBe(8);
  expect(o.marginal.H1FE).toBeCloseTo(8.7430312e-4, 9);           // the pre-existing R integrate() parity value
  expect(await page.inputValue("#ens-mode")).toBe("core");
  expect(await page.evaluate(() => window.__almPSMAResult())).toBeNull();
  await expect(page.locator("#psma-body tr")).toHaveCount(0);
  expect(errs).toEqual([]);
});

test("RoBMA-PSMA in the browser equals the Node engine and the R reference for the page example", async ({ page }) => {
  const errs = collectErrors(page);
  await page.goto("/robma/index.html");
  await page.waitForFunction(() => typeof window._almLastRoBMA === "function" && window._almLastRoBMA());
  await page.selectOption("#ens-mode", "psma");
  await page.waitForFunction(() => window.__almPSMAResult && window.__almPSMAResult(), null, { timeout: 240_000 });
  const r = await page.evaluate(() => window.__almPSMAResult());
  await expect(page.locator("#psma-body tr")).toHaveCount(36);
  await expect(page.locator("#ml-body tr")).toHaveCount(6);
  await expect(page.locator("#psma-headline")).toContainText("Publication bias: BF");

  const node = E.psma(EXAMPLE.yi, EXAMPLE.sei);
  expect(r.models.length).toBe(36);
  r.models.forEach((m, j) => {
    expect(Math.abs(m.logML - node.models[j].logML)).toBeLessThan(1e-12);
    expect(Math.abs(m.logML - EXAMPLE.ensemble.models[j].logML)).toBeLessThanOrEqual(0.01);
    expect(Math.abs(m.postProb - EXAMPLE.ensemble.models[j].postProb)).toBeLessThanOrEqual(0.005);
  });
  for (const x of ["effect", "hetero", "bias"]) {
    expect(Math.abs(r.inclusion[x].logBf - EXAMPLE.ensemble.logBf[x])).toBeLessThanOrEqual(0.02);
  }
  expect(Math.abs(r.muMA - EXAMPLE.ensemble.muMA)).toBeLessThanOrEqual(0.005);
  // the 4-model result was not touched by running the bias ensemble
  expect((await page.evaluate(() => window._almLastRoBMA())).k).toBe(8);
  // editing the data clears the bias ensemble (no stale result)
  await page.fill("#f-data", "A, .1, .2\nB, .3, .25\nC, .5, .18\nD, .2, .3");
  expect(await page.evaluate(() => window.__almPSMAResult())).toBeNull();
  await expect(page.locator("#psma-body tr")).toHaveCount(0);
  expect(errs).toEqual([]);
});
