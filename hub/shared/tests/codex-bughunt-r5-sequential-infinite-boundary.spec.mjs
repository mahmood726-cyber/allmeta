import { test, expect } from '@playwright/test';

// A very early look spends no alpha, so its boundary is infinite: the table printed "±—" (a plus-minus sign
// in front of a dash). No boundary must read as a bare dash.
test('sequential-ma: an infinite boundary is a bare dash, not "±—"', async ({ page }) => {
  await page.goto('/sequential-ma/index.html');
  await page.evaluate(() => { document.getElementById('src').value = '0.000001, 0.1\n1, 2.1'; });
  await page.click('#btn-run');
  const first = await page.locator('#looks tbody tr').first().innerText();
  expect(first).not.toContain('±—');
  expect(first).not.toContain('±Infinity');
  await expect(page.locator('#looks tbody tr').nth(1)).toContainText('±1.960');
});
