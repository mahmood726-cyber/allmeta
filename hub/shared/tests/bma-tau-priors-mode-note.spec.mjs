// bma-tau-priors: the "τ² (post mode)" column is 0.0000 for five of the six priors for every data set, because the density
// of τ² is unbounded at 0 whenever the prior on τ is positive there. Beside six studies from -2 to 3 (SE 0.32) that read
// as "no heterogeneity", and the page did not say otherwise.
import { test, expect } from '@playwright/test';

test('the page says that a zero mode is a property of the prior, not a finding', async ({ page }) => {
  await page.goto('/bma-tau-priors/index.html');
  await page.fill('#src', 'A, -2, 0.1\nB, 0, 0.1\nC, 2, 0.1\nD, 1, 0.1\nE, -1, 0.1\nF, 3, 0.1');
  await page.click('#btn-run');
  const rows = page.locator('#per-model tr');
  await expect(rows).toHaveCount(6);
  await expect(rows.filter({ hasText: '0.5000' }).filter({ hasText: '0.0000' })).toHaveCount(5);
  await expect(rows.filter({ hasText: 'invGamma' })).toContainText('2.3289');
  await expect(page.locator('main')).toContainText('A τ² mode of 0.0000 is not evidence of no heterogeneity');
});
