// Methods and results panel on the forest plot page. Copy to hub/shared/tests/ like sanity.spec.mjs.
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
test('methods and results text follows the pooled row and downloads', async ({ page }) => {
  await page.goto(BASE + '/forest-plot/');
  await page.click('#btn-example');
  const methods = page.locator('#alm-mp-methods'), results = page.locator('#alm-mp-results');
  await expect(methods).toContainText('Paule-Mandel');
  await expect(methods).toContainText('modified Hartung-Knapp');
  await expect(results).toContainText('pooled OR was');
  await expect(page.locator('#alm-mp-missing')).toContainText('sensitivity');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#alm-mp-txt')]);
  expect(dl.suggestedFilename()).toBe('forest-plot-methods-and-results.txt');
});
