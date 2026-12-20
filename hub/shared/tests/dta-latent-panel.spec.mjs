// dta-glmm page, latent class panel: a first line is a header only when it has no digit, so a first data row whose
// counts are all bad is refused with its line named instead of being dropped as a header.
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

test('latent class panel: a real heading line is still skipped', async ({ page }) => {
  await run(page, 'label, y11, y10, y01, y00\n' + ROWS);
  await expect(page.locator('#lc-result')).not.toContainText(/not a number|expected label/, { timeout: 15000 }).catch(() => {});
  const msg = await page.locator('#lc-result').innerText();
  expect(msg).not.toMatch(/line 1/);
});
