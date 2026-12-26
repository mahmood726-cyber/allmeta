// A refused run (empty or too few studies) must not leave the previous run's numbers on screen.
import { test, expect } from '@playwright/test';

test('gosh-metareg: emptied data clears the summary and plot', async ({ page }) => {
  await page.goto('/gosh-metareg/index.html');
  await page.getByRole('button', { name: /^Compute/ }).click();
  await expect(page.locator('#m-b')).not.toHaveText('—', { timeout: 15000 });
  await page.fill('#src', '');
  await page.getByRole('button', { name: /^Compute/ }).click();
  await expect(page.locator('#m-n')).toHaveText('Need at least 3 studies.');
  await expect(page.locator('#m-b')).toHaveText('—');
  await expect(page.locator('#m-sd')).toHaveText('—');
  await expect(page.locator('#m-sign')).toHaveText('—');
  expect(await page.locator('#plot').evaluate(e => e.children.length)).toBe(0);
});

test('multiplicative-ma: emptied data clears the screen-reader details line', async ({ page }) => {
  await page.goto('/multiplicative-ma/index.html');
  await expect(page.locator('#re-detail-live')).toContainText('Random-effects details', { timeout: 5000 });
  await page.fill('#data', '');
  await expect(page.locator('#re-detail-live')).toHaveText('', { timeout: 5000 });
});
