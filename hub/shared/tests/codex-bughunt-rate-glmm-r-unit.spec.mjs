// The R export of a single rate must carry the reporting unit chosen on the page
// (page: "Rate per 100,000 units"; the script used to print the per-1 rate 0.0206).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

test('rate-glmm R export scales the pooled rate by the selected reporting unit', async ({ page }) => {
  await page.goto('/rate-glmm/index.html');
  await page.locator('#f-example').selectOption('hart1');
  await page.locator('#f-unit').selectOption('100000');
  await page.locator('#btn-run').click();
  await expect(page.locator('#result')).toContainText('per 100,000');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btn-r')]);
  const script = readFileSync(await dl.path(), 'utf8');
  expect(script).toMatch(/predict\(res, transf = function\(x\) exp\(x\) \* 100000\)/);
  expect(script).toMatch(/metarate\([^\n]*irscale = 100000/);
});

test('rate-glmm R export leaves the ratio analysis unscaled', async ({ page }) => {
  await page.goto('/rate-glmm/index.html');
  await page.locator('#f-example').selectOption('hart');
  await page.locator('#f-unit').selectOption('100000');
  await page.locator('#btn-run').click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btn-r')]);
  const script = readFileSync(await dl.path(), 'utf8');
  expect(script).not.toMatch(/irscale/);
  expect(script).toMatch(/predict\(res, transf = exp\)/);
});
