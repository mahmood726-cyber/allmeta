// Browser checks for refined-tsa/: the built-in example runs, the page agrees with the engine under node, a bad input
// is refused and clears stale results, the RTSA conventions reproduce the RTSA-validated RIS, and a living update keeps
// earlier looks.
import { test, expect } from "@playwright/test";

const IGNORABLE = [/favicon/i, /frame-ancestors'? is ignored when delivered via (a <meta>|an HTML meta)/i];

async function ready(page) {
  await page.waitForFunction(() => document.body.dataset.ready === "1", null, { timeout: 240_000 });
}
async function rerun(page) {
  await page.evaluate(() => { document.body.dataset.ready = "0"; });
  await page.click("#btn-run");
  await ready(page);
}

function watch(page) {
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error" && !IGNORABLE.some((r) => r.test(m.text()))) errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  return errors;
}

test("example runs; RTSA conventions give RTSA's information size; a refused input clears the results", async ({ page }) => {
  const errors = watch(page);
  await page.goto("/refined-tsa/index.html");
  await ready(page);
  await expect(page.locator("#looks tbody tr")).toHaveCount(16);
  await expect(page.locator("#summary")).toContainText("RIS used");

  // RTSA conventions + per-side spending: lee2004 with RTSA defaults gives HARIS 11966 (RTSA 0.2.2, see the fixture)
  await page.selectOption("#f-profile", "rtsa");
  await page.selectOption("#f-conv", "per-side");
  await rerun(page);
  const ris = await page.evaluate(() => window.__refinedTsaLast && window.__refinedTsaLast.RIS);
  expect(ris).toBe(11966);
  const pi = await page.evaluate(() => { const r = window.__refinedTsaLast; return r.meta.pi && r.meta.pi.df; });
  expect(pi).toBe(15);

  // a refused input clears the previous table
  await page.fill("#src", "Bad, 0, 10, 0, 10");
  await rerun(page);
  await expect(page.locator("#status")).toContainText("Not computed");
  await expect(page.locator("#looks tbody tr")).toHaveCount(0);
  expect(await page.evaluate(() => window.__refinedTsaLast)).toBeNull();
  expect(errors).toEqual([]);
});

test("living update: adding a trial keeps earlier boundaries", async ({ page }) => {
  test.setTimeout(900_000);   // the lock and the update each recompute the analysis on the main thread
  const errors = watch(page);
  await page.goto("/refined-tsa/index.html");
  await ready(page);

  // living update: lock at 10 trials, add one, earlier boundaries unchanged
  await page.fill("#src", [
    "Dundee 1986, 3, 25, 12, 25", "Gieron 1993, 11, 30, 19, 30", "Allen 1994, 9, 23, 10, 23", "Andrzejowski 1996, 11, 18, 12, 18",
    "Ferrera-Love 1996, 1, 30, 1, 30", "Ho 1996, 1, 30, 13, 30", "Duggal 1998, 69, 122, 80, 122", "Alkaissi 1999, 9, 20, 7, 20",
    "Harmon 1999, 7, 44, 16, 39", "Agarwal 2000, 18, 100, 20, 100"].join("\n"));
  await page.selectOption("#f-adj", "D2");
  await rerun(page);
  await page.locator("details summary", { hasText: "Living update" }).click();
  await page.click("#btn-lock");
  const before = await page.evaluate(() => window.__refinedTsaLast.bounds.filter((b) => b.index !== null).map((b) => [b.index, b.upper]));
  await page.fill("#f-new", "Harmon 2000, 4, 47, 6, 47");
  await page.click("#btn-add");
  await expect(page.locator("#looks tbody tr")).toHaveCount(11);
  const after = await page.evaluate(() => window.__refinedTsaLast.bounds.filter((b) => b.index !== null).map((b) => [b.index, b.upper]));
  for (const [i, u] of before) expect(after.find((x) => x[0] === i)[1]).toBe(u);
  expect(errors).toEqual([]);
});

test("stale results clear on edit; harm is not called efficacy; a one-sided boundary sits on the tested side", async ({ page }) => {
  await page.goto("/refined-tsa/index.html");
  await ready(page);
  await page.fill("#src", "S1,80,100,40,100\nS2,180,300,100,300");
  await expect(page.locator("#looks tbody tr")).toHaveCount(0);
  await expect(page.locator("#status")).toContainText("Inputs changed");
  await page.selectOption("#f-adj", "fixed");
  await rerun(page);
  await expect(page.locator("#summary")).toContainText("opposite direction");
  await expect(page.locator("#summary")).not.toContainText("Efficacy boundary crossed");

  await page.fill("#src", "S1,5,100,40,100\nS2,5,100,40,100");
  await page.selectOption("#f-side", "1");
  await rerun(page);
  await expect(page.locator("#summary")).toContainText("Efficacy boundary crossed at look 2");
  // z = -6.495 against a boundary of -3.252: same sign in the table
  const cells = await page.locator("#looks tbody tr").nth(1).locator("td").allInnerTexts();
  expect(Number(cells[3])).toBeLessThan(0);
  expect(Number(cells[4])).toBeCloseTo(-3.252, 2);
});
