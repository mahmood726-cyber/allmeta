/** Project workspace: an app whose projects are not in the project file is named on the page. */
import { test, expect } from '@playwright/test';

const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

test('Living Meta projects are not in the project file, and the page says so', async ({ page }) => {
  await page.goto(BASE + '/living-meta/living-meta-complete.html');
  await expect.poll(() => page.evaluate(async () => (await indexedDB.databases()).map(d => d.name))).toContain('living-meta-analysis');
  await page.goto(BASE + '/project/');
  await expect(page.locator('header')).toContainText('except Living Meta');
  await expect(page.locator('header')).toContainText('what the pages have saved in this browser');
  await expect(page.locator('header')).toContainText('Some pages, such as PICO and AMSTAR-2, save nothing');
  await expect(page.locator('header')).not.toContainText('every tool');
  await expect(page.locator('#living-note')).toContainText('Living Meta');
});
