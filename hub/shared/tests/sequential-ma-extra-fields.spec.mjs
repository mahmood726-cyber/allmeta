// sequential-ma: a line with more than three values (decimal commas, a thousands separator) used to be read by its
// first three pieces: "0,5, 1,2" became y = 0, se = 5, n = 1. Such a line is refused by its number.
import { test, expect } from '@playwright/test';

async function run(page, text) {
  await page.goto('/sequential-ma/index.html');
  await page.locator('#src').fill(text);
  await page.locator('#btn-run').click();
}

for (const text of ['0,5, 1,2', '0,5, 1,2, 100', '0.5, 0.2, 100, 7', '-0.764204, 0.261630, 1,344']) {
  test(`${text}: refused by line, nothing is calculated`, async ({ page }) => {
    await run(page, text);
    await expect(page.locator('#overall')).toContainText('line 1: more than three values');
    await expect(page.locator('#looks tbody tr')).toHaveCount(0);
  });
}

test('one trailing comma after three values is still read', async ({ page }) => {
  await run(page, '0.5, 0.2, 100,');
  await expect(page.locator('#looks tbody tr')).toHaveCount(1);
});
