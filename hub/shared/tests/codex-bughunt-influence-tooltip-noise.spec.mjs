// Index-plot and Baujat point tooltips printed raw floats (1.2500000000000002,
// 0.19999999999999998) while the influence table printed 1.250 / 0.200.
import { test, expect } from '@playwright/test';

test('influence: index-plot and Baujat tooltips carry bounded, readable numbers', async ({ page }) => {
  await page.goto('/influence/index.html');
  await page.locator('#src').fill([0, 1, 2, 3, 4].map(i => `0.2, 0.1, S${i}`).join('\n'));
  await page.locator('#btn-run').click();
  await page.locator('#par-panel summary').click();
  await expect(page.locator('#par-infl-table tbody tr').first()).toBeVisible();
  const titles = await page.locator('#par-panel svg .par-mark > title').allTextContents();
  expect(titles.length).toBeGreaterThan(10);
  const noisy = titles.filter(t => /\d{9,}|\d\.\d*(0000|9999)\d/.test(t));
  expect(noisy, 'tooltips with float noise: ' + noisy.slice(0, 4).join(' | ')).toEqual([]);
  // a value that is exactly representable at 6 significant figures is printed in full, trimmed
  expect(titles.some(t => /: 1\.25$/.test(t) || /: 0\.2$/.test(t))).toBe(true);
});
