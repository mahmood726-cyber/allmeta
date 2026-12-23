// sequential-ma: rows the page cannot read (decimal comma, SE <= 0) must be named on the page, not dropped silently.
import { test, expect } from '@playwright/test';

async function run(page, text) {
  await page.goto('/sequential-ma/index.html');
  await page.locator('#src').fill(text);
  await page.getByRole('button', { name: /^(Run|Compute)/ }).first().click();
}

test('decimal-comma rows are reported, not read as t, z', async ({ page }) => {
  await run(page, '0,5 0,12\n0,3 0,1');
  await expect(page.locator('#skipped-rows')).toContainText('Line 1: decimal comma');
  await expect(page.locator('#skipped-rows')).toContainText('Line 2: decimal comma');
  await expect(page.locator('#overall')).toContainText('No looks to analyse');
});

test('a row with SE = 0 is reported when the other rows are analysed', async ({ page }) => {
  await run(page, '-0.5, 0.2, 100\n-0.4, 0, 200');
  await expect(page.locator('#skipped-rows')).toContainText('Line 2');
});

test('decimal commas beside a whole-number N are reported, not read as y = 0, SE = 5, N = 12', async ({ page }) => {
  await run(page, '-0,5 0,12 300\n-0,4 0,1 600');
  await expect(page.locator('#skipped-rows')).toContainText('Line 1: decimal comma');
  await expect(page.locator('#overall')).toContainText('No looks to analyse');
});

test('ordinary comma-separated whole numbers are still read', async ({ page }) => {
  await run(page, '-1, 1, 100\n-2,1,200');
  await expect(page.locator('#skipped-rows')).toHaveText('');
  await expect(page.locator('#looks tbody tr')).toHaveCount(2);
});
