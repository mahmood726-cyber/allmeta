// gosh-metareg: a refused run (k < 3, k > 18, minimum subset size above k) used to leave the previous median, SD,
// sign verdict and scatter on screen next to the refusal. A slope below 0.0005 (e.g. per calendar year) showed as 0.000.
import { test, expect } from "@playwright/test";

async function compute(page, src, minK = "4") {
  await page.fill("#src", src); await page.fill("#min-k", minK); await page.click("#btn-run");
}
const rows = (k, slope = 0.01) => Array.from({ length: k }, (_, i) => `${(0.1 + slope * i * 10 + (i % 3) * 0.02).toFixed(5)}, ${0.1 + i / 100}, ${i * 10}, S${i + 1}`).join("\n");

test("a refused run clears the summary, the plot and the export", async ({ page }) => {
  await page.goto("/gosh-metareg/index.html");
  for (const [src, minK, msg] of [[rows(2), "4", "Need at least 3"], [rows(19), "4", "k ≤ 18"], [rows(5), "9", "No subsets"]]) {
    await compute(page, rows(6), "4");
    await expect(page.locator("#m-n")).toHaveText(/^\d+$/);
    await expect(page.locator("#m-b")).not.toHaveText("—");
    await compute(page, src, minK);
    await expect(page.locator("#m-n")).toContainText(msg);
    for (const id of ["#m-b", "#m-sd", "#m-sign"]) await expect(page.locator(id)).toHaveText("—");
    await expect(page.locator("#plot circle")).toHaveCount(0);
    expect(await page.evaluate(() => window.__almLastMetaregGosh())).toBeNull();
  }
});

test("a small slope is shown with significant digits, not as 0.000", async ({ page }) => {
  await page.goto("/gosh-metareg/index.html");
  // effect rises by 0.0004 per year of publication
  await compute(page, Array.from({ length: 6 }, (_, i) => `${(0.2 + 0.0004 * 5 * i + (i % 2) * 0.0003).toFixed(5)}, 0.1, ${2000 + 5 * i}`).join("\n"), "4");
  await expect(page.locator("#m-n")).toHaveText(/^\d+$/);
  const b = await page.locator("#m-b").textContent();
  expect(b).not.toBe("0.000");
  expect(Math.abs(parseFloat(b) - 0.0004)).toBeLessThan(0.0001);
});
