// [B4] poth/: a semicolon-separated decimal-comma list ("92,5;A") must be refused by line with no POTH shown
// (before the fix it was read as 92 % with the treatment "5;A"), and the decimal-point list must still give
// the base-R value. Reference: tests/fixtures/b4-poth-semicolon-reference.json.
// Run: cd tests/playwright && npx playwright test -c b4.config.mjs b4-poth-semicolon
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REF = JSON.parse(fs.readFileSync(path.join(HERE, "..", "fixtures", "b4-poth-semicolon-reference.json"), "utf8"));

test.beforeEach(async ({ page }) => {
  await page.goto("/poth/index.html");
  await expect(page.locator("#out .big")).toBeVisible();   // the example has rendered
});

for (const id of ["pct3", "frac6"]) {
  const c = REF.cases.find((x) => x.id === id);
  test(`${id}: pasted semicolon decimal-comma list is refused naming the lines; no POTH shown`, async ({ page }) => {
    await page.fill("#data", c.text);
    const out = page.locator("#out");
    await expect(out).toContainText("Not computed");
    await expect(out).toContainText(c.labels.map((_, i) => "line " + (i + 1)).join(", "));
    await expect(out).toContainText(/decimal comma/i);
    await expect(page.locator("#out .big")).toHaveCount(0);
    await expect(page.locator("#export-json")).toBeDisabled();
  });
  test(`${id} control: the same values with decimal points show the base-R POTH`, async ({ page }) => {
    await page.fill("#data", c.intended.map((v, i) => v + ", " + c.labels[i]).join("\n"));
    await expect(page.locator("#out .big")).toHaveText(c.display);
    await expect(page.locator("#out")).toContainText("n = " + c.n + " treatments");
    await expect(page.locator("#out")).not.toContainText("Not computed");
  });
}
