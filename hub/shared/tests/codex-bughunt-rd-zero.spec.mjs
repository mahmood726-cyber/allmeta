// Analyse my data: a tiny nonzero risk difference must not be printed as "-0.0000".
// Comstock 1976 in the BCG example has RD = 27/16913 - 29/17854 = -0.0000279 (not zero).
import { test, expect } from '@playwright/test';

test('RD per-study row never prints a signed zero for a nonzero estimate', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto('/analyse-my-data/index.html');
  await page.locator('#example').selectOption('binary-bcg');
  await page.locator('#mbin').selectOption('RD');
  await page.locator('#go').click();
  const row = page.locator('tr').filter({ has: page.locator('td', { hasText: /^Comstock 1976$/ }) }).first();
  const text = await row.innerText();
  expect(text).not.toMatch(/-0\.0+(?!\d)/);            // no "-0.0000"
  expect(text).toMatch(/-0?\.?0000279|-2\.8e-5|-0\.000028/); // the real value, to 2 significant figures
  expect(errors).toEqual([]);
});
