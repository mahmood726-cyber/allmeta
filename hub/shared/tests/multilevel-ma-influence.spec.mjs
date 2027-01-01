// multilevel-ma "leave-one-study-out" panel: rows the page does not use are named, and the table, plot and CSV
// go away when the data box is changed by the page itself (upload, undo, shared link), not only by typing.
import { test, expect } from '@playwright/test';
test.beforeEach(async ({ page }) => { await page.goto('/multilevel-ma/index.html'); });

test('a data change made without an input event clears the panel', async ({ page }) => {
  await page.locator('#infl-run').click();
  await expect(page.locator('#infl-body tr')).toHaveCount(6);
  await page.evaluate(() => { const s = document.getElementById('src'); s.value = s.value.split('\n').slice(0, 8).join('\n'); });
  await expect(page.locator('#infl-body tr')).toHaveCount(0);
  await expect(page.locator('#infl-orchard svg')).toHaveCount(0);
  await expect(page.locator('#infl-csv')).toBeDisabled();
});

test('a line that is not used is named in the status', async ({ page }) => {
  const src = page.locator('#src');
  await src.fill((await src.inputValue()).trim() + '\n9, abc, 0.1, bad row');
  await page.locator('#infl-run').click();
  await expect(page.locator('#infl-body tr')).toHaveCount(6);
  await expect(page.locator('#infl-status')).toContainText('Line 14 is not used');
});
