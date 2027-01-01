// p-curve default example: p-uniform "Test of no effect (one-tailed p)" is ~2e-6 and printed "0.000".
// A p-value is never exactly 0; the tests table above already floors to "< 0.001".
import { test, expect } from '@playwright/test';

test('p-curve: tiny p-uniform p-value is floored, not printed as 0.000', async ({ page }) => {
  await page.goto('/p-curve/index.html');
  const cell = page.locator('#pu-body td[data-q="pu_pval0"]');
  await expect(cell).toBeVisible();
  const raw = await page.evaluate(() => window._almLastPcurve().pu_pval0);
  expect(raw).toBeGreaterThan(0);
  expect(raw).toBeLessThan(0.001);
  const txt = (await cell.innerText()).trim();
  expect(txt).not.toBe('0.000');
  expect(txt).toBe('< 0.001');
});
