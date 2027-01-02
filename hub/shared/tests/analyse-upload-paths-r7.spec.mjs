// Input sweep r7: the browser file picker, driven with real workbooks (.xlsm, several sheets, formulas with no stored result).
import { test, expect } from "@playwright/test";
import { fileURLToPath } from "node:url";
const base = (process.env.ALM_BASE_URL || "http://localhost:8088") + "/analyse-my-data/";
const F = (n) => fileURLToPath(new URL("./fixtures/" + n, import.meta.url));
const errors = new WeakMap();
test.beforeEach(async ({ page }) => { const L = []; errors.set(page, L); page.on("pageerror", (e) => L.push(e.message)); await page.goto(base); });
test.afterEach(async ({ page }) => { expect(errors.get(page)).toEqual([]); });
test("a macro-enabled .xlsm reads exactly as the same table saved as .xlsx", async ({ page }) => {
  await page.locator("#file").setInputFiles(F("r7-base.xlsx")); await expect(page.locator("#sheet-note")).toContainText('sheet "Data"');
  const a = await page.locator("#data").inputValue();
  await page.locator("#file").setInputFiles(F("r7-base.xlsm")); await expect(page.locator("#sheet-note")).toContainText('sheet "Data"');
  expect(await page.locator("#data").inputValue()).toBe(a); await expect(page.locator("#out")).toContainText("Effect sizes with standard errors");
});
test("a workbook with a notes sheet first opens on the sheet that holds the data, and the sheet list is shown", async ({ page }) => {
  await page.locator("#file").setInputFiles(F("r7-multi.xlsx"));
  await expect(page.locator("#sheet-note")).toContainText('sheet "Primary"'); await expect(page.locator("#sheet-row")).toBeVisible();
  await expect(page.locator("#sheet option")).toHaveText(["Notes", "Primary", "Sensitivity"]);
  await page.locator("#sheet").selectOption("2"); await expect(page.locator("#data")).toHaveValue(/A\t0\.9\t0\.1/);
});
test("formulas that have no stored result are named on the page, not read as empty in silence", async ({ page }) => {
  await page.locator("#file").setInputFiles(F("r7-formula.xlsx"));
  await expect(page.locator("#sheet-note")).toContainText("6 cells hold formulas that have no stored result");
});
test("decimal commas typed as text in a workbook are named, not read as thousands", async ({ page }) => {
  await page.locator("#file").setInputFiles(F("r7-comma.xlsx")); await expect(page.locator("#out")).toContainText("Decimal commas found");
});
test("a hidden column in a workbook is named on the page when the file is opened", async ({ page }) => {
  await page.locator("#file").setInputFiles(F("r8-hidden-col.xlsx"));
  await expect(page.locator("#sheet-note")).toContainText("hidden in the sheet but included here: 'SE (old, wrong)' (C)");
});
