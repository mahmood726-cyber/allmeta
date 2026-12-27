import { test, expect } from "@playwright/test";

// Typing a decimal comma into a number input dropped the comma: -0,35 was pooled as -35.
test("a typed decimal comma is kept and refused, never pooled 100 times too large", async ({ page }) => {
  await page.goto("/inspect-sr/index.html");
  await page.locator("#eff-est").pressSequentially("-0,35");
  await page.locator("#eff-se").pressSequentially("0,12");
  await expect(page.locator("#eff-est")).toHaveValue("-0,35");
  await expect(page.locator("#eff-se")).toHaveValue("0,12");
  await expect(page.locator("#pooled tr").first().locator("td").nth(1)).toHaveText("0");
  await expect(page.locator("#pool-excluded")).toContainText("type a decimal point");
});

test("a decimal point still pools, and survives a reload", async ({ page }) => {
  await page.goto("/inspect-sr/index.html");
  await page.locator("#eff-est").pressSequentially("-0.35");
  await page.locator("#eff-se").pressSequentially("0.12");
  await page.reload();
  await expect(page.locator("#eff-est")).toHaveValue("-0.35");
  await expect(page.locator("#pooled tr").first()).toContainText("-0.350");
});
