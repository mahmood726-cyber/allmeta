// crossed-ma "leave-one-cluster-out" panel: the chosen column is the one left out, and a table made
// from an earlier fit does not stay on screen (or in the CSV) beside a new fit.
import { test, expect } from '@playwright/test';

async function open(page) {
  await page.goto('/crossed-ma/index.html');
  await expect(page.locator('#tbl-main')).toBeVisible();
}
const levels = (page, col) => page.evaluate(c => [...new Set(window.__almCrossedMa.input.columns[c].map(String))], col);
const shown = page => page.locator('#almci-body tr td:first-child').allTextContents();

test('the column the user picks is the column left out, not the first one', async ({ page }) => {
  await open(page);
  await page.locator('#almci-col').focus();
  const cols = await page.locator('#almci-col option').allTextContents();
  expect(cols.length).toBeGreaterThan(1);
  for (const col of cols) {
    await page.locator('#almci-col').selectOption(col);
    await page.locator('#almci-run').click();
    await expect(page.locator('#almci-body tr').first()).toBeVisible();
    await expect(page.locator('#almci-col')).toHaveValue(col);
    expect(await shown(page)).toEqual(await levels(page, col));
    await expect(page.locator('#almci-status')).toContainText('"' + col + '"');
  }
});

test('a new fit clears the influence table of the earlier one', async ({ page }) => {
  await open(page);
  await page.locator('#almci-run').click();
  await expect(page.locator('#almci-csv')).toBeEnabled();
  await page.locator('#f-method').selectOption('ML');
  await page.locator('#btn-run').click();
  await expect.poll(() => page.evaluate(() => window.__almCrossedMa && window.__almCrossedMa.fit.method)).toBe('ML');
  await expect(page.locator('#almci-body tr')).toHaveCount(0);
  await expect(page.locator('#almci-csv')).toBeDisabled();
});
