import { test, expect } from '@playwright/test';

// F13: "Download R script (mvmeta)" was enabled before any meta-regression was fitted and did nothing;
// "Download plot (SVG/PNG)" stayed enabled after Clear and did nothing.
test('multivariate-ma download buttons are disabled when there is nothing to download', async ({ page }) => {
  await page.goto('/multivariate-ma/index.html');
  await page.waitForSelector('#mr-dl-r');
  await page.waitForTimeout(500);
  await expect(page.locator('#mr-dl-r')).toBeDisabled();

  // after a fit the R script button works and downloads a file
  await page.locator('#mr-ex-berkey').click();
  await expect(page.locator('#mr-dl-r')).toBeEnabled();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#mr-dl-r').click()]);
  expect(dl.suggestedFilename()).toBe('multivariate-ma-metaregression.R');

  // loading an example draws the joint plot: the plot buttons are enabled, and a download happens
  await page.locator('#btn-ex-berkey').click();
  await expect(page.locator('#plot-host svg').first()).toBeVisible();
  await expect(page.locator('#btn-plot-svg')).toBeEnabled();
  await expect(page.locator('#btn-plot-png')).toBeEnabled();
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.locator('#btn-plot-svg').click()]);
  expect(dl2.suggestedFilename()).toBe('multivariate-ma-plot.svg');

  // Clear empties the plot: both plot buttons and the R script button go back to disabled
  await page.locator('#btn-clear').click();
  await expect(page.locator('#btn-plot-svg')).toBeDisabled();
  await expect(page.locator('#btn-plot-png')).toBeDisabled();
  await expect(page.locator('#mr-dl-r')).toBeDisabled();
});
