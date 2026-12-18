// competing-risks-ma: page runs the engine, shows CIF next to 1-KM, refuses separated studies by name,
// clears stale results, and agrees with the R oracle on the built-in MGUS example.
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const oracle = JSON.parse(readFileSync(path.join(here, "..", "..", "competing-risks-ma", "tests", "fixtures", "oracle.json"), "utf8"));
const IGNORABLE = /frame-ancestors'? is ignored when delivered via (a <meta>|an HTML meta)|favicon/;

async function open(page, errors) {
  page.on("console", (m) => { if (m.type() === "error" && !IGNORABLE.test(m.text())) errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("/competing-risks-ma/index.html");
  await page.waitForFunction(() => !!window.__almCRMA && !!window.AlmCompetingRisks);
}

test("MGUS example: pooled CIF difference at 120 months and sHR match the R oracle; 1-KM shown beside CIF", async ({ page }) => {
  const errors = [];
  await open(page, errors);
  const set = oracle.sets.find((s) => s.id === "C1-mgus2");
  await page.selectOption("#f-est", "rd");
  await page.fill("#f-h", "120");
  await page.click("#btn-run");
  await expect(page.locator("#status")).toContainText("Done");
  const rd = await page.evaluate(() => window.__almCRMA.last().pooled.reml);
  const R = set.pooled["rd@120"].tight.reml;
  expect(Math.abs(rd.mu - R.mu)).toBeLessThan(5e-5);
  expect(Math.abs(rd.tau2 - R.tau2)).toBeLessThan(5e-5);
  await expect(page.locator("#tbl")).toContainText("1−KM arm 0");
  await expect(page.locator("#excluded")).toContainText("dx>=1990: arm 0: horizon beyond last follow-up");
  await expect(page.locator(".note").first()).toContainText("overestimates");

  await page.selectOption("#f-est", "sd");
  await expect(page.locator("#result")).toBeHidden();            // stale results cleared on a settings change
  await page.click("#btn-run");
  await expect(page.locator("#status")).toContainText("Done");
  const sd = await page.evaluate(() => window.__almCRMA.last().pooled.reml);
  expect(Math.abs(sd.mu - set.pooled.loghr_sd_tight.tight.reml.mu)).toBeLessThan(1e-4);
  await expect(page.locator("#cards")).toContainText("prediction interval");
  await page.click("#btn-r");
  await expect(page.locator("#rscript")).toHaveValue(/library\(cmprsk\)/);
  expect(errors).toEqual([]);
});

test("separated study is refused by name; bad input clears results and states the reason", async ({ page }) => {
  const errors = [];
  await open(page, errors);
  await page.click("#ex-sep");
  await page.click("#btn-run");
  await expect(page.locator("#excluded")).toContainText("S4-4: all events of interest in arm 0");
  const k = await page.evaluate(() => window.__almCRMA.last().pooled.k);
  expect(k).toBe(3);
  await page.fill("#src", "A,1,1,0\nA,-2,0,1");
  await page.click("#btn-run");
  await expect(page.locator("#status")).toContainText("time must be > 0");
  await expect(page.locator("#result")).toBeHidden();
  expect(await page.evaluate(() => window.__almCRMA.last())).toBeNull();
  expect(errors).toEqual([]);
});

test("aggregate input: per-study log sHR with SE pools like the IPD path", async ({ page }) => {
  const errors = [];
  await open(page, errors);
  await page.click("#btn-run");
  await expect(page.locator("#status")).toContainText("Done");
  const ipd = await page.evaluate(() => window.__almCRMA.last());
  const txt = ipd.studies.filter((s) => s.sd.ok).map((s) => `${s.label},${s.sd.yi},${Math.sqrt(s.sd.vi)}`).join("\n");
  await page.selectOption("#f-mode", "effects");
  await page.fill("#src", txt);
  await page.click("#btn-run");
  await expect(page.locator("#status")).toContainText("Done");
  const ag = await page.evaluate(() => window.__almCRMA.last().pooled.reml.mu);
  expect(Math.abs(ag - ipd.pooled.reml.mu)).toBeLessThan(1e-12);
  expect(errors).toEqual([]);
});
