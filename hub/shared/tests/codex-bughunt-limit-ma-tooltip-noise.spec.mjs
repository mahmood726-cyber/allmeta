// Axis tick tooltips (<title>) printed the raw float (0.6000000000000001) while the label read 0.6.
import { test, expect } from '@playwright/test';

test('limit-ma: axis tick tooltips match the visible tick labels', async ({ page }) => {
  await page.goto('/limit-ma/index.html');
  await page.locator('#btn-run').click();
  await expect(page.locator('svg [data-limit-tick-label="x"]').first()).toBeVisible();
  for (const axis of ['x', 'y']) {
    const titles = await page.locator(`svg [data-limit-axis="${axis}"] title`).allTextContents();
    const labels = await page.locator(`svg [data-limit-tick-label="${axis}"]`).allTextContents();
    expect(titles.length).toBeGreaterThanOrEqual(4);
    expect(titles).toEqual(labels);
    for (const t of titles) expect(t).not.toMatch(/\d{9,}/);
  }
});
