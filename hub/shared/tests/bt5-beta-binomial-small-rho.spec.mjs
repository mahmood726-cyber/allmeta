// beta-binomial-ma printed every overdispersion below 0.0005 as "0.000 (SE 0.000)". With large arms that is strong
// overdispersion. R (own beta-binomial likelihood, optim) on BIG: rho 8.61e-05, log-lik -37.5354; rho = 0: -66.1155.
import { test, expect } from '@playwright/test';

const fit = async (page, text) => { await page.goto('/beta-binomial-ma/index.html'); await page.locator('#src').fill(text); await page.locator('#btn-run').click(); };
const rhoRow = page => page.locator('tr', { hasText: 'intra-arm correlation' });

test('a small but non-zero rho is not printed as 0.000', async ({ page }) => {
  await fit(page, 'A, 1200, 100000, 1500, 100000\nB, 900, 80000, 1300, 90000\nC, 2000, 200000, 2300, 190000');
  await expect(rhoRow(page)).toContainText('0.000086');
  await expect(rhoRow(page)).not.toContainText('0.000SE');
  await expect(rhoRow(page).locator('td').nth(2)).toHaveText(/^SE 0\.0000\d+$/);
});

test('ordinary and boundary values are printed as before', async ({ page }) => {
  await fit(page, 'A, 1, 20, 9, 30\nB, 14, 40, 2, 25');
  await expect(rhoRow(page).locator('td').nth(1)).toHaveText('0.079');
  await fit(page, 'A, 10, 100, 20, 100\nB, 20, 200, 40, 200\nC, 15, 150, 30, 150');
  await expect(rhoRow(page).locator('td').nth(1)).toHaveText('0 (boundary)');
});
