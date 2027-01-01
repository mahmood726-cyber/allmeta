// With "Show odds ratios" unticked the studies table shows log odds ratios under a "Median odds ratio" header.
import { test, expect } from '@playwright/test';

test('exact-rare-events: studies-table header follows the odds-ratio / log-odds-ratio switch', async ({ page }) => {
  await page.goto('/exact-rare-events/index.html');
  await page.locator('#btn-run').click();
  const head = page.locator('#tbl-studies thead');
  await expect(head).toContainText('Median odds ratio');
  await expect(head).not.toContainText('log odds');

  await page.locator('#f-exp').uncheck();
  await page.locator('#btn-run').click();
  await expect(page.locator('#tbl-combined')).toContainText('log odds ratio');
  await expect(head).toContainText('Median log odds ratio');
  expect(await head.innerText()).not.toMatch(/Median odds ratio/);
});
