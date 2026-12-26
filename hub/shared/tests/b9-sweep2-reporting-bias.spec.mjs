// B9 browser sweep 2 (25 Dec 2026): reporting-bias missing-study denominator must say when it is computing from an
// impossible count (negative, fractional) or from counts that contradict each other.
import { test, expect } from '@playwright/test';

async function setCounts(page, ident, incl, miss) {
  await page.locator('#n-ident').fill(String(ident));
  await page.locator('#n-incl').fill(String(incl));
  await page.locator('#n-miss').fill(String(miss));
}

test('reporting-bias: defaults give 63.6% and no note', async ({ page }) => {
  await page.goto('/reporting-bias/index.html');
  await expect(page.locator('#denom-out')).toContainText('63.6%');
  await expect(page.locator('#denom-note')).toHaveText('');
});

test('reporting-bias: a negative or fractional count is named and counted as stated', async ({ page }) => {
  await page.goto('/reporting-bias/index.html');
  await setCounts(page, 22, -4, 5);
  await expect(page.locator('#denom-note')).toContainText('"-4" is not a whole number of 0 or more; it is counted as 0');
  await expect(page.locator('#denom-out')).toContainText('0.0%');
  await expect(page.locator('#denom-out')).not.toContainText('-');
  await setCounts(page, 22, 14.7, 5);
  await expect(page.locator('#denom-note')).toContainText('counted as 14');
});

test('reporting-bias: included + unavailable above identified is flagged', async ({ page }) => {
  await page.goto('/reporting-bias/index.html');
  await setCounts(page, 10, 14, 5);
  await expect(page.locator('#denom-note')).toContainText('is more than the 10 studies identified');
  await expect(page.locator('#denom-out')).toContainText('denominator 19');
  await setCounts(page, 22, 14, 5);
  await expect(page.locator('#denom-note')).toHaveText('');
});
