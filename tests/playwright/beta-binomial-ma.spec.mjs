// beta-binomial-ma page: default example, a real dataset checked against the committed R oracle, refusal with
// stale results cleared, and no console errors.
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const ORACLE = JSON.parse(readFileSync(path.join(here, "..", "..", "beta-binomial-ma", "tests", "fixtures", "oracle.json"), "utf8"));

test("beta-binomial page fits, matches the oracle, refuses separation and clears stale results", async ({ page }) => {
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("/beta-binomial-ma/index.html");
  await page.waitForFunction(() => !!window.__almLastBetaBinomial);

  // default example: 6 studies, 3 double-zero, kept
  await expect(page.locator("#summary")).toContainText("3 double-zero, kept");
  const d = await page.evaluate(() => window.__almLastBetaBinomial);
  expect(d.k).toBe(6);
  expect(Math.abs(d.theta - ORACLE.fits.syn_dz.ind.b1)).toBeLessThan(1e-5);

  // real dataset: rosiglitazone CV death (dat.nissen2007), 42 studies, 19 double-zero
  await page.click("#btn-example");
  await page.waitForFunction(() => window.__almLastBetaBinomial && window.__almLastBetaBinomial.k === 42);
  const n = await page.evaluate(() => window.__almLastBetaBinomial);
  const I = ORACLE.fits.nissen_death.ind;
  expect(n.double_zero).toBe(19);
  expect(Math.abs(n.theta - I.b1)).toBeLessThan(1e-5);
  expect(Math.abs(n.rho - I.rho)).toBeLessThan(1e-5);
  expect(Math.abs(n.profile.lo - I.prof_lo)).toBeLessThan(1e-4);
  expect(Math.abs(n.profile.hi - I.prof_hi)).toBeLessThan(1e-4);
  await expect(page.locator("#results tbody tr")).toHaveCount(7);
  await expect(page.locator("#rscript")).toContainText("betabin(");

  // separation: refused with a reason, previous results cleared
  await page.fill("#src", "A, 0, 20, 2, 20\nB, 0, 30, 1, 30\nC, 0, 25, 3, 26");
  await page.click("#btn-run");
  await expect(page.locator("[data-refused]")).toContainText("Zero events in every treatment arm");
  await expect(page.locator("#results tbody tr")).toHaveCount(0);
  expect(await page.evaluate(() => window.__almLastBetaBinomial)).toBeNull();
  await expect(page.locator("#rscript")).toHaveText("");

  // non-integer count: refused, nothing rounded
  await page.fill("#src", "A, 1.5, 20, 2, 20\nB, 1, 30, 3, 30");
  await page.click("#btn-run");
  await expect(page.locator("[data-refused]")).toContainText("not a whole number");

  expect(errors).toEqual([]);
});
