import { test, expect } from '@playwright/test';
// A t statistic from a ~1e-17 SE must not be printed as a 16-digit fixed-decimal number.
test('rve-meta: huge t is bounded; ordinary t keeps 2 decimals', async ({ page }) => {
  await page.goto('/rve-meta/index.html');
  await page.locator('#src').fill('A,0.2,0.01\nA,0.2,0.04\nB,0.2,0.0225\nB,0.2,0.0625');
  await page.locator('#f-names').fill('');
  await page.locator('#btn-run').click();
  const cells = await page.locator('#coef-body tr').first().locator('td').allInnerTexts();
  expect(cells[2]).not.toMatch(/\d{7,}/);
  expect(cells[2]).toMatch(/^\d\.\d{3}e\+\d+$/);
  await page.locator('#btn-example-small').click();
  await page.locator('#btn-run').click();
  const t = (await page.locator('#coef-body tr').first().locator('td').allInnerTexts())[2];
  expect(t).toMatch(/^-?\d+\.\d{2}$/);
});
