// Decimal commas with comma separators give four or more fields: "0,5, 1,2" was analysed as y = 0, se = 5, n = 1
// with no message (still the case on main after the refuse-by-line change). A row with a non-empty fourth field is
// refused by line; a trailing comma after three fields is still read.
import { test, expect } from '@playwright/test';

async function run(page, text) {
  await page.goto('/sequential-ma/index.html');
  await page.fill('#src', text);
  await page.click('#btn-run');
}

for (const text of ['0,5, 1,2', '0,5, 1,2, 100', '0.5, 0.2, 100, 7']) {
  test(`more than three fields (${text}): refused by line, not analysed`, async ({ page }) => {
    await run(page, text);
    await expect(page.locator('#overall')).toContainText('Nothing was calculated');
    await expect(page.locator('#overall')).toContainText('line 1');
    await expect(page.locator('#looks tbody tr')).toHaveCount(0);
  });
}

test('a trailing comma after three fields is still read', async ({ page }) => {
  await run(page, '0.5, 0.2, 100,');
  await expect(page.locator('#overall')).not.toContainText('Nothing was calculated');
  await expect(page.locator('#looks tbody tr')).toHaveCount(1);
});
