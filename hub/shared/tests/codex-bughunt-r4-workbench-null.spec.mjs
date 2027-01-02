import { test, expect } from '@playwright/test';

test('workbench: a null value that is not a number is named, not silently ignored', async ({ page }) => {
  await page.goto('/workbench/');
  await page.fill('#f-data', 'a,0.5,0.1\nb,0.6,0.1\nc,0.4,0.2');
  await page.fill('#f-null', '0,5');
  await expect(page.locator('#warn-banner')).toContainText(/null value.*not a number/i);
  await page.fill('#f-null', '0');
  await expect(page.locator('#warn-banner')).not.toContainText(/null value/i);
});
