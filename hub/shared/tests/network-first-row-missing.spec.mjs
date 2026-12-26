// A first row whose numbers are missing (NA, NaN, N/A, ".") or junk ("0.1x") is a data row to refuse, not a header to skip.
// Before the fix each page dropped it without a word when it came first, but refused the same row anywhere else.
import { test, expect } from "@playwright/test";

const run = async (page, path, box, text) => { await page.goto(path); await page.locator(box).fill(text); await page.locator("#btn-run").click(); };
const tri = "A, B, 0.1, 0.1\nA, C, 0.8, 0.1\nB, C, 0.45, 0.1";

for (const bad of ["NA, NA", "NaN, NaN", "N/A, N/A", "0.1x, 0.1x", "Not reported, Not reported", "N.R., N.R.", "ND, ND", "NR, not stated"]) {
  test(`global inconsistency: a first row "A, B, ${bad}" is refused by line`, async ({ page }) => {
    await run(page, "/nma-global-inconsistency/index.html", "#src", `A, B, ${bad}\n${tri}`);
    await expect(page.locator("body")).toContainText("Line 1");
    expect(await page.evaluate(() => window._almLastNgi())).toBeNull();
  });
}

test("global inconsistency: a real header row is still skipped", async ({ page }) => {
  await run(page, "/nma-global-inconsistency/index.html", "#src", `treat1, treat2, logOR, seTE\n${tri}`);
  const r = await page.evaluate(() => window._almLastNgi());
  expect(r).not.toBeNull(); expect(r.dDf).toBe(1);
});

for (const [path, fn] of [["/cross-network/index.html", "__almLastCrossNetwork"], ["/cross-design/index.html", "__almLastCrossDesign"]]) {
  test(`${path}: a first row with NaN numbers is refused by line`, async ({ page }) => {
    await run(page, path, "#src", "A, NaN, NaN, rct\nB, -0.1, 0.01, rct\nC, -0.2, 0.02, obs");
    await expect(page.locator("#results tbody")).toContainText("Line 1");
    expect(await page.evaluate((f) => window[f](), fn)).toBeNull();
  });
}

test("multi-outcome NMA: a first row with every outcome NaN is refused by line", async ({ page }) => {
  await page.goto("/multi-outcome-nma/index.html");
  const rest = await page.locator("#src").inputValue();
  await run(page, "/multi-outcome-nma/index.html", "#src", "S0, A, B, NaN, NaN, NaN, NaN\n" + rest);
  await expect(page.locator("body")).toContainText("Line 1");
  expect(await page.evaluate(() => window.__almLastMultiOutcomeNMA())).toBeNull();
});

test("quantile-ma: a first row with NaN estimates is refused by line", async ({ page }) => {
  await page.goto("/quantile-ma/index.html");
  await page.fill("#f-quantiles", "0.25, 0.5, 0.75");
  await page.fill("#f-data", "S0, NaN, NaN, NaN, NaN, NaN, NaN\n" + Array.from({ length: 3 }, (_, i) => `S${i + 1}, -1, 0.2, -2, 0.2, -3, 0.2`).join("\n"));
  await page.click("#btn-run");
  await expect(page.locator("#result")).toContainText("Line 1");
});
