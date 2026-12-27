// AMSTAR 2 (Shea 2017, BMJ 358:j4008): the form offers "No meta-analysis
// conducted" ONLY for items 11, 12 and 15. Every other item is Yes / Partial
// yes / No. An "NA" on any other item is therefore not a valid answer: it must
// count as UNRATED (overall "Not rated"), never as satisfied. Previously
// all-16-NA returned "High" and NA on critical items 2,4,7,9,13 counted as met.
import { test, expect } from "@playwright/test";

const NA_ITEMS = ["11", "12", "15"];
const ALL = Array.from({ length: 16 }, (_, i) => String(i + 1));
const allY = () => Object.fromEntries(ALL.map((k) => [k, "Y"]));

test.describe("amstar-2 NA validity", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/amstar-2/index.html");
    await page.waitForFunction(() => typeof window.__almAmstar === "function");
  });
  const run = (page, s) => page.evaluate((x) => window.__almAmstar(x), s);

  test("all 16 items NA is Not rated, not High", async ({ page }) => {
    const o = await run(page, Object.fromEntries(ALL.map((k) => [k, "NA"])));
    expect(o.rating).toBe("Not rated");
    expect(o.unrated).toBe(13); // 16 minus the three items where NA is legitimate
  });

  test("NA on the three items that allow it, rest Yes, is High", async ({ page }) => {
    const o = await run(page, { ...allY(), 11: "NA", 12: "NA", 15: "NA" });
    expect(o).toMatchObject({ critical: 0, nonc: 0, unrated: 0, rating: "High" });
  });

  test("NA on item 2 (critical, no NA option) with the rest Yes is Not rated", async ({ page }) => {
    const o = await run(page, { ...allY(), 2: "NA" });
    expect(o.rating).toBe("Not rated");
    expect(o.unrated).toBe(1);
  });

  for (const k of ALL.filter((x) => !NA_ITEMS.includes(x))) {
    test(`NA on item ${k} alone leaves the review Not rated`, async ({ page }) => {
      const o = await run(page, { ...allY(), [k]: "NA" });
      expect(o.rating).toBe("Not rated");
    });
  }

  test("NA on critical 2,4,7,9,13 is not silently High", async ({ page }) => {
    const o = await run(page, { ...allY(), 2: "NA", 4: "NA", 7: "NA", 9: "NA", 13: "NA" });
    expect(o.rating).toBe("Not rated");
  });

  test("the UI offers NA only on items 11, 12 and 15", async ({ page }) => {
    for (const k of ALL) {
      const vals = await page.locator(`select[data-num="${k}"] option`).evaluateAll((os) => os.map((o) => o.value));
      if (NA_ITEMS.includes(k)) expect(vals, `item ${k}`).toContain("NA");
      else expect(vals, `item ${k}`).not.toContain("NA");
    }
  });
});
