/** One unreadable row blocks the analysis on meta-regression and HSROC (as on forest plot, NMA, pub-bias). */
import { test, expect } from '@playwright/test';

test('meta-regression: an unreadable row blocks the fit and says so', async ({ page }) => {
  await page.goto('/meta-regression/index.html');
  await page.waitForTimeout(500);
  await page.locator('#f-data').fill('A,-0.5,0.2,10\nB,-0.4,0.15,\nC,-0.3,0.25,30\nD,-0.1,0.2,40\nE,0.0,0.3,50');
  await page.locator('#btn-run').click();
  await page.waitForTimeout(900);
  const t = await page.locator('body').innerText();
  expect(t).toContain('Analysis blocked');
  expect(t).not.toMatch(/PERMUTATION P/i);
});

test('HSROC: an unreadable row blocks the fit and says so', async ({ page }) => {
  await page.goto('/hsroc/index.html');
  await page.waitForTimeout(500);
  await page.locator('#f-data').fill('S1,45,8,5,92\nS2,-3,12,9,101\nS3,60,15,7,118\nS4,29,5,6,60\nS5,51,20,4,125');
  await page.locator('#f-data').dispatchEvent('input');
  await page.locator('#btn-run').click();
  await page.waitForTimeout(1200);
  const t = await page.locator('body').innerText();
  expect(t).toContain('Analysis blocked');
  expect(t).not.toContain('Pooled Sensitivity');
});
