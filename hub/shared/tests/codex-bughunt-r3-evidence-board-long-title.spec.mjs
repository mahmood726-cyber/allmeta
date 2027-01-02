// A note with a very long unbroken title or source must not push the page wider than a 390 px phone.
import { test, expect } from '@playwright/test';

test('evidence-board: a 300-character unbroken note title does not overflow a phone screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/evidence-board/index.html');
  const long = 'X'.repeat(300);
  await page.locator('#titleInput').fill(long);
  await page.locator('#sourceInput').fill(long);
  await page.locator('#findingInput').fill(long);
  await page.getByRole('button', { name: 'Save Note' }).click();
  await expect(page.getByText(long).first()).toBeVisible();
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(w).toBeLessThanOrEqual(391);
});
