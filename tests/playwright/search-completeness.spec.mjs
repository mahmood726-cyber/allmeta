// New differentiator (from glp1-obesity-mbnma literature arm): registry-vs-
// literature search completeness — what a literature-only search misses.
import { test, expect } from "@playwright/test";

test("search completeness computes miss rate and categorises misses", async ({ page }) => {
  await page.goto("/search-completeness/index.html");
  expect(await page.evaluate(() => !!(window.AlmSearchCompleteness && window.AlmSearchCompleteness.assess))).toBe(true);

  await page.click("#btn-example");
  const r = await page.evaluate(() => window.__almSearchCompleteness.run());
  expect(r.ok).toBe(true);
  expect(r.n).toBe(6);
  expect(r.found).toBe(3);                 // 3 of the 6 linked PMIDs are in the search hits
  expect(r.missed).toBe(3);
  expect(r.sensitivity).toBeCloseTo(0.5, 6);
  expect(r.breakdown.ghost).toBe(1);       // NCT06041217 marked ghost
  expect(r.denominatorFactor).toBeCloseTo(2, 6);

  await expect(page.locator("#result")).toContainText("misses");
  await expect(page.locator("#result")).toContainText("Sensitivity");
  await expect(page.locator("#per-trial table")).toBeVisible();
  await expect(page.locator("#per-trial")).toContainText("ghost");
});

// Registry ids are case-insensitive: the page's ghost regex is /NCT\d{8}/gi, so a ghost typed in
// lower case must still be matched to the cohort entry, and one trial typed in two cases is one trial.
test("search completeness treats NCT ids case-insensitively", async ({ page }) => {
  await page.goto("/search-completeness/index.html");
  await page.waitForFunction(() => !!window.__almSearchCompleteness);
  const fill = async (cohort, hits, ghosts) => {
    await page.evaluate(([a, b, c]) => {
      for (const [id, v] of [["f-cohort", a], ["f-hits", b], ["f-ghosts", c]]) {
        const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }, [cohort, hits, ghosts]);
    return page.evaluate(() => window.__almSearchCompleteness.run());
  };
  // lower-case ghost vs upper-case cohort entry -> ghost, not "no-link"
  let r = await fill("NCT03611582, 33567185\nNCT06041217", "33567185", "nct06041217");
  expect(r.n).toBe(2);
  expect(r.breakdown.ghost).toBe(1);
  expect(r.breakdown.noLink).toBe(0);
  await expect(page.locator("#per-trial")).toContainText("ghost");
  // same trial typed twice in different case -> counted once
  r = await fill("NCT06041217\nnct06041217", "", "NCT06041217");
  expect(r.n).toBe(1);
  expect(r.missed).toBe(1);
  expect(r.breakdown.ghost).toBe(1);
});
