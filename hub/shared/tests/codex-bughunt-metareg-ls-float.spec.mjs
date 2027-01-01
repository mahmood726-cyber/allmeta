// Meta-regression, location-scale model: a standard error at the boundary (tau2 -> 0) must not be printed
// as a 16-digit exponential such as 3.781316793397812e+32.
import { test, expect } from '@playwright/test';

test('location-scale cards print bounded numbers, never a full-precision exponential', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto('/meta-regression/index.html');
  await page.locator('#btn-example').click();
  await page.locator('#btn-run').click();
  await page.locator('#f-scale').check();
  const text = await page.locator('#stats-wrap').innerText();
  expect(text).toContain('LS');                      // the location-scale cards are on screen
  expect(text).not.toMatch(/\d\.\d{6,}e[+-]?\d+/i);  // no 3.781316793397812e+32
  expect(text).not.toMatch(/\d{13,}/);               // no 13+ digit run
  expect(errors).toEqual([]);
});
