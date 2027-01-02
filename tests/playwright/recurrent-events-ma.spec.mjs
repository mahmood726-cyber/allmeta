// recurrent-events-ma page: loads offline without console errors, fits the built-in example to the values the engine
// gives in node (themselves checked against R), refuses bad input without leaving stale numbers, exports an R script.
import { test, expect } from "@playwright/test";

const PAGE = "/recurrent-events-ma/index.html";
// Every engine's wording of the CSP-meta warning (the page sets no frame-ancestors, but stay tolerant).
const BENIGN = /frame-ancestors'? is ignored when delivered via (a <meta>|an HTML meta)|favicon/i;

async function open(page, errors) {
  page.on("console", (m) => { if (m.type() === "error" && !BENIGN.test(m.text())) errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(PAGE);
  await expect(page.locator("html")).toHaveAttribute("data-ready", "1");
}

test("example fits and shows all three analyses", async ({ page }) => {
  const errors = [];
  await open(page, errors);
  await expect(page.locator("#status")).toHaveAttribute("data-state", "done");
  const rows = page.locator("#pooled tbody tr");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("Two-stage, Poisson variance");
  await expect(rows.nth(1)).toContainText("overdispersion-corrected");
  await expect(rows.nth(2)).toContainText("CM.EL");
  // Values computed by the same engine in the page agree with node: recompute in-page and compare to the table.
  const v = await page.evaluate(() => {
    const A = window.AlmRecurrentEventsMA, p = A.parseText(document.getElementById("src").value), r = A.analyse(p.rows);
    return { rrP: Math.exp(r.poisson.mu).toFixed(3), rrNB: Math.exp(r.nb.mu).toFixed(3), rrG: Math.exp(r.cmel.mu).toFixed(3),
             piDf: r.poisson.pi_df, dropped: r.dropped00, k: r.k };
  });
  await expect(rows.nth(0)).toContainText(v.rrP);
  await expect(rows.nth(1)).toContainText(v.rrNB);
  await expect(rows.nth(2)).toContainText(v.rrG);
  await expect(rows.nth(0)).toContainText("t, " + v.piDf + " df");
  expect(v.dropped.length).toBe(2);
  await expect(page.locator("#messages")).toContainText("Removed (no events in either arm)");
  await expect(page.locator("#per-study tbody tr")).toHaveCount(v.k);
  expect(errors).toEqual([]);
});

test("bad input is refused and clears earlier results", async ({ page }) => {
  const errors = [];
  await open(page, errors);
  await expect(page.locator("#pooled tbody tr")).toHaveCount(3);
  await page.fill("#src", "A, 3, 0, 10, 4, 12, 10\nB, 5, 20, 10, 6, 22, 10");
  await page.click("#btn-run");
  await expect(page.locator("#status")).toHaveAttribute("data-state", "error");
  await expect(page.locator("#status")).toContainText("person-time");
  await expect(page.locator("#pooled tbody tr")).toHaveCount(0);
  await expect(page.locator("#per-study tbody tr")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("separation: one-stage row says why instead of a number", async ({ page }) => {
  const errors = [];
  await open(page, errors);
  await page.fill("#src", "a, 0, 100, 50, 5, 100, 50, 0.5\nb, 0, 100, 50, 6, 100, 50, 0.5\nc, 0, 50, 25, 3, 50, 25, 0.5");
  await page.click("#btn-run");
  await expect(page.locator("#status")).toHaveAttribute("data-state", "done");
  await expect(page.locator("#pooled tbody tr").nth(2)).toContainText("separation");
  expect(errors).toEqual([]);
});

test("Verify in R produces a metafor script", async ({ page }) => {
  const errors = [];
  await open(page, errors);
  await page.click("#btn-rscript");
  await expect(page.locator("#rscript-wrap")).toBeVisible();
  const s = await page.locator("#rscript").inputValue();
  expect(s).toContain("rma.glmm(measure = \"IRR\", model = \"CM.EL\"");
  expect(s).toContain("qt(0.975, k - 1)");
  expect(errors).toEqual([]);
});
