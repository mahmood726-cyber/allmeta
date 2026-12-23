// dta-glmm latent panel: recognized count headers are accepted; malformed data rows
// are refused with their line named. A valid header must lead to a successful fit.
import { test, expect } from '@playwright/test';

async function run(page, text) {
  await page.goto('/dta-glmm/index.html');
  await expect(page.locator('#lc-data')).toBeAttached();
  await page.locator('#lc-data').fill(text);
  await page.locator('#lc-run').click();
}
const ROWS = ['B, 20, 3, 4, 70', 'C, 15, 6, 5, 80', 'D, 30, 2, 8, 60', 'E, 12, 5, 6, 90'].join('\n');

test('latent class panel: a first data row with bad counts is refused, not dropped as a header', async ({ page }) => {
  await run(page, 'S1, a, b, c, d\n' + ROWS);
  await expect(page.locator('#lc-result')).toContainText(/line 1.*is not a number/);
  expect(await page.evaluate(() => window.__almDtaLatent)).toBeNull();
});

test('latent class panel: a real heading line produces a successful fit', async ({ page }) => {
  await run(page, 'label, y11, y10, y01, y00\n' + ROWS);
  await expect(page.locator('#lc-table')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('#lc-table caption')).toContainText('4 studies');
  expect(await page.evaluate(() => window.__almDtaLatent?.k)).toBe(4);
});
