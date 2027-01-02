import { test, expect } from '@playwright/test';

// With no model loaded, Export Results (JSON) downloaded a file of six nulls and the other exports did nothing, silently.
test('HTA: exports with no model loaded say so instead of downloading an empty file', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hta-tutorial-completed', '1'));
  await page.goto('/HTA/');
  await page.waitForTimeout(1200);
  for (let k = 0; k < 4; k++) { if (await page.locator('#welcome-modal.active').count()) await page.click('#welcome-skip'); await page.waitForTimeout(200); }
  await page.evaluate(() => document.querySelector('a[data-section="export"]').click());
  let downloaded = false;
  page.on('download', () => { downloaded = true; });
  await page.evaluate(() => document.getElementById('btn-export-json').click());
  await expect(page.locator('body')).toContainText('No model loaded');
  await page.waitForTimeout(500);
  expect(downloaded).toBe(false);
});
