// [B4] poth/: the "Decimal mark" control (Auto / Point / Comma). Supersedes PR #818.
// Auto (default): "0,92;Drug A" or "0,92 Drug A" shows no POTH and a message naming the line with both
// readings; choosing Comma computes the base-R value, choosing Point computes today's reading.
// Valid decimal-point input ("100,5; active") is never refused: Point computes it exactly as before.
// Reference: tests/fixtures/b4-poth-decimal-mark-reference.json.
// Run: cd tests/playwright && npx playwright test -c b4.config.mjs b4-poth-decimal-mark
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REF = JSON.parse(fs.readFileSync(path.join(HERE, "..", "fixtures", "b4-poth-decimal-mark-reference.json"), "utf8"));
const refCase = (id) => REF.cases.find((x) => x.id === id);

test.beforeEach(async ({ page }) => {
  await page.goto("/poth/index.html");
  await expect(page.locator("#out .big")).toBeVisible();   // the example has rendered
  await expect(page.locator("#decimal-mark")).toHaveValue("auto");
});

for (const id of ["frac6_semicolon", "frac6_space"]) {
  const c = refCase(id);
  test(`${id}: Auto asks, naming the line and both readings; Comma then gives the base-R POTH`, async ({ page }) => {
    await page.fill("#data", c.text);
    const out = page.locator("#out");
    await expect(out).toContainText("Not computed");
    await expect(out).toContainText(/ambiguous/i);
    await expect(out).toContainText("line 1");
    await expect(out).toContainText(c.comma.labels[0]);
    await expect(out).toContainText(c.point.labels[0]);
    await expect(page.locator("#out .big")).toHaveCount(0);
    await expect(page.locator("#export-json")).toBeDisabled();
    await page.selectOption("#decimal-mark", "comma");
    await expect(page.locator("#out .big")).toHaveText(c.comma.display);
    await expect(out).toContainText("n = " + c.n + " treatments");
    await expect(page.locator("#export-json")).toBeEnabled();
  });
}

test("numbered_semicolon: valid decimal-point input is not refused; Point gives today's reading", async ({ page }) => {
  const c = refCase("numbered_semicolon");
  await page.fill("#data", c.text);
  await expect(page.locator("#out")).toContainText(/ambiguous/i);
  await page.selectOption("#decimal-mark", "point");
  await expect(page.locator("#out .big")).toHaveText(c.point.display);
  await expect(page.locator("#out")).toContainText(c.point.labels[0]);
  await expect(page.locator("#out")).not.toContainText("Not computed");
});

test("ordinary decimal-point list: Auto computes at once, as before", async ({ page }) => {
  await page.fill("#data", "0.92, Drug A\n0.74, Drug B\n0.55, Drug C\n0.41, Drug D\n0.23, Drug E\n0.15, Drug F");
  await expect(page.locator("#out .big")).toHaveText(refCase("frac6_semicolon").comma.display);
  await expect(page.locator("#out")).not.toContainText(/ambiguous/i);
});
