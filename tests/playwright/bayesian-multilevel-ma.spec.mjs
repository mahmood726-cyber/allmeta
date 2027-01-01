// Bayesian three-level meta-analysis page: example fit agrees with the exact reference, refusals clear stale results,
// SE input is equivalent to variance input, prior changes recompute, no console errors.
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.join(here, "..", "..", "bayesian-multilevel-ma", "tests", "fixtures");
const exact = JSON.parse(readFileSync(path.join(fixtures, "exact-oracle.json"), "utf8")).exact;
const corpus = JSON.parse(readFileSync(path.join(fixtures, "corpus.json"), "utf8")).corpus;
const APP = "/bayesian-multilevel-ma/index.html";
const CSP_META = /frame-ancestors'? is ignored when delivered via (a <meta>|an HTML meta)/;

function watchConsole(page) {
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error" && !CSP_META.test(m.text())) errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  return errors;
}
async function ready(page) {
  await expect(page.locator("#status, #refusal").filter({ hasText: /Computed in|Not computed/ }).first()).toBeVisible();
}
const rowsText = (rows, f = (r) => r.v) => rows.map((r) => `${r.cluster}, ${r.y}, ${f(r)}`).join("\n");

test("example (Konstantopoulos 2011) matches the exact reference and renders every panel", async ({ page }) => {
  const errors = watchConsole(page);
  await page.goto(APP);
  await ready(page);
  const r = await page.evaluate(() => window.__almBML());
  const ref = exact.K_P1;
  expect(r.ok).toBe(true);
  expect(Math.abs(r.mu.mean - ref.mu_mean)).toBeLessThan(1e-5);
  expect(Math.abs(r.sigmaBetween.hi - ref.sb_q975)).toBeLessThan(1e-5);
  expect(Math.abs(r.predictive.newCluster.lo - ref.pnew_q025)).toBeLessThan(1e-5);
  await expect(page.locator("#post-table tbody tr")).toHaveCount(5);
  await expect(page.locator("#pred-table tbody tr")).toHaveCount(2);
  await expect(page.locator("#reml-table")).toContainText("t(k");
  await expect(page.locator("#mu-plot svg")).toBeVisible();
  await expect(page.locator("#rcode")).toHaveValue(/rma\.mv\(yi, vi, random = ~ 1 \| cluster\/es_id/);
  expect(errors).toEqual([]);
});

test("single-cluster data are refused with a reason and the previous result is cleared", async ({ page }) => {
  const errors = watchConsole(page);
  await page.goto(APP);
  await ready(page);
  await expect(page.locator("#results")).toBeVisible();
  await page.fill("#src", rowsText(corpus.S3));
  await page.click("#btn-run");
  await expect(page.locator("#refusal")).toContainText("Only one cluster");
  await expect(page.locator("#results")).toBeHidden();
  expect(await page.evaluate(() => window.__almBML().ok)).toBe(false);
  await page.fill("#src", "a, 0.1, 0.02\na, 0.2, -1\nb, 0.3, 0.02");
  await page.click("#btn-run");
  await expect(page.locator("#refusal")).toContainText("must be a positive number");
  expect(errors).toEqual([]);
});

test("standard-error input gives the same posterior as variance input", async ({ page }) => {
  await page.goto(APP);
  await ready(page);
  await page.fill("#src", rowsText(corpus.S2));
  await page.click("#btn-run");
  await expect(page.locator("#status")).toContainText("Computed in");
  const a = await page.evaluate(() => window.__almBML().mu.mean);
  expect(Math.abs(a - exact.S2_P1.mu_mean)).toBeLessThan(1e-5);
  await page.fill("#src", rowsText(corpus.S2, (r) => Math.sqrt(r.v)));
  await page.selectOption("#f-col3", "se");
  await page.click("#btn-run");
  await expect(page.locator("#status")).toContainText("Computed in");
  const b = await page.evaluate(() => window.__almBML().mu.mean);
  expect(Math.abs(a - b)).toBeLessThan(1e-9);
});

test("inverse-gamma priors recompute and the R export switches to MCMCglmm", async ({ page }) => {
  await page.goto(APP);
  await ready(page);
  for (const p of ["sb", "sw"]) {
    await page.selectOption(`#f-${p}-type`, "invgamma");
    await page.fill(`#f-${p}-scale`, "0.05");
    await page.fill(`#f-${p}-df`, "2");
  }
  await page.click("#btn-run");
  await expect(page.locator("#status")).toContainText("Computed in");
  const r = await page.evaluate(() => window.__almBML());
  expect(Math.abs(r.mu.mean - exact.K_P4.mu_mean)).toBeLessThan(1e-5);
  await expect(page.locator("#rcode")).toHaveValue(/MCMCglmm\(yi ~ 1/);
});

test("changing any input clears the result, so it never sits beside data it was not computed from", async ({ page }) => {
  await page.goto(APP);
  await ready(page);
  const edits = [
    () => page.fill("#src", rowsText(corpus.S2)),
    () => page.selectOption("#f-col3", "se"),
    () => page.fill("#f-sb-scale", "5"),
    () => page.selectOption("#f-sw-type", "halfcauchy"),
    () => page.selectOption("#f-mu-type", "flat"),
    () => page.selectOption("#f-cluster", { index: 1 }),
  ];
  for (const edit of edits) {
    await page.click("#btn-run");
    await expect(page.locator("#status")).toContainText("Computed in");
    await edit();
    await expect(page.locator("#results")).toBeHidden();
    await expect(page.locator("#status")).toContainText("press Compute posterior");
    expect(await page.evaluate(() => window.__almBML().ok)).toBe(false);
  }
  await page.click("#btn-run");   // the cluster just chosen is the one predicted
  await expect(page.locator("#status")).toContainText("Computed in");
  expect(await page.evaluate(() => window.__almBML().predictive.existingCluster.cluster))
    .toBe(await page.locator("#f-cluster").inputValue());
});

test("a blank prior mean for mu is refused, not read as 0", async ({ page }) => {
  await page.goto(APP);
  await ready(page);
  await page.fill("#f-mu-mean", "");
  await page.click("#btn-run");
  await expect(page.locator("#refusal")).toContainText("mu prior needs a finite mean");
  await expect(page.locator("#results")).toBeHidden();
});
