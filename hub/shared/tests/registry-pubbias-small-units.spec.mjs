// registry-pubbias: effects in small units were printed to 2 decimals, so the verdict claimed a measured bias with
// "shifts the pool from -0.01 to -0.01 (+0.00)". Pools below: Paule-Mandel in R (metafor on 1000 x the data).
import { test, expect } from '@playwright/test';

test('a measured shift in small units is printed with enough decimals', async ({ page }) => {
  await page.goto('/registry-pubbias/index.html');
  await page.fill('#f-pub', 'A, -0.012, 0.002\nB, -0.011, 0.003\nC, -0.013, 0.002');
  await page.fill('#f-ghost', 'G, -0.002, 0.001');
  await page.click('#btn-run');
  const r = page.locator('#result');
  await expect(r).toContainText('from -0.0122 to -0.0092 (+0.0030)');
  await expect(r).not.toContainText('+0.00)');
  // Ordinary effects keep 2 decimals.
  await page.fill('#f-pub', 'A, 0.42, 0.21\nB, 0.3, 0.2');
  await page.fill('#f-ghost', 'G, 0.1, 0.2');
  await page.click('#btn-run');
  await expect(r).toContainText('0.36 [0.07, 0.64]');
});
