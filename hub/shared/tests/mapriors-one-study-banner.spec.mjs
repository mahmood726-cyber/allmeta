// mapriors: with one historical study the conflict banner must not say borrowing is well supported.
import { test, expect } from '@playwright/test';

test('one historical study: banner does not claim consistency', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/mapriors/index.html');
  await page.setInputFiles('#csvFileInput', { name: 'one.csv', mimeType: 'text/csv', buffer: Buffer.from('study,events,n\nA,3,20\n') });
  await page.click('#runBtn');
  const banner = page.locator('#pdcAutoBanner');
  await expect(banner).toBeVisible({ timeout: 60_000 });
  await expect(banner).not.toContainText('Borrowing is well-supported');
  await expect(banner).toContainText('Only one historical study');
});
