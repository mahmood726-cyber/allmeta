// The Copas page names the point its adjusted estimate comes from, warns when that depends on the starting values,
// and exports an R script of the fit shown. Numbers: see copas/tests/copas-selected-point.test.mjs (R, 27 Dec 2026).
import { test, expect } from '@playwright/test';

test('copas: the example shows its selected point, the sensitivity note and a matching R script', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/copas/index.html');
  await page.waitForFunction(() => { const r = window._almLastCopas && window._almLastCopas(); return r && r.te_adjust !== undefined; });
  const summary = page.locator('main');
  await expect(summary).toContainText('Selected point of the selection model');
  await expect(summary).toContainText('-0.5664');
  await expect(summary).toContainText('0.723 for the most precise one');
  await expect(summary).toContainText('sensitive to the starting values');
  await expect(summary).toContainText(/0\.194/);
  await expect(page.locator('body')).not.toContainText('near-always-published');
  const r = await page.evaluate(() => window._almLastCopas());
  expect(Math.abs(r.te_adjust - 0.174980)).toBeLessThan(1e-6); // the estimate itself has not moved
  expect(Math.abs(r.selected_point.gamma1 - 0.0811)).toBeLessThan(5e-5);
  expect(Math.abs(r.single_start.te_adjust - 0.194493)).toBeLessThan(1e-6);
  await page.locator('details', { has: page.locator('#btn-rscript') }).evaluate(d => { d.open = true; });
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#btn-rscript').click()]);
  expect(download.suggestedFilename()).toBe('copas-fit.R');
  const script = await page.evaluate(() => window.__almCopasRScript());
  expect(script).toContain('page <- list(te = ' + r.te_adjust + ',');
});

test('copas: the R script keeps the page\'s words when there is no selection-adjusted estimate', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/copas/index.html');
  await page.waitForFunction(() => window._almLastCopas && window._almLastCopas());
  await page.locator('#src').fill('0.31, 0.28\n0.31, 0.23\n0.28, 0.24');
  await page.locator('#btn-run').click();
  await expect(page.locator('main')).toContainText('no selection-adjusted estimate');
  await expect(page.locator('main')).toContainText('Estimate at no selection');
  const script = await page.evaluate(() => window.__almCopasRScript());
  expect(script).toMatch(/page <- list\(te = 0\.29937/);
  expect(script).toContain('line_empty = TRUE)');
  expect(script).toContain('no selection-adjusted estimate');
});
