/** After a refused run the living RoB page must not bring back the forecast of the earlier data. */
import { test, expect } from '@playwright/test';
const APP = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '') + '/living-rob-pool/';

test('changing a forecast option after a refused run shows no forecast', async ({ page }) => {
  await page.goto(APP);
  await expect(page.locator('#fc-summary')).toContainText('probability');
  await page.selectOption('#fc-mode', 'threshold');
  await expect(page.locator('#fc-summary')).toContainText('is above');
  await page.fill('#src', 'yi,vi,published_date,rob_history\n-0.30,0.010,2021-01-15,2021-01-15|low\n-0.25,abc,2021-06-01,2021-06-01|low');
  await page.click('#btn-run');
  await expect(page.locator('#series tbody')).toContainText('Not pooled');
  await expect(page.locator('#fc-summary')).toHaveText('');
  await page.selectOption('#fc-mode', 'significance');
  await expect(page.locator('#fc-summary')).toHaveText('');
  await expect(page.locator('#fc-contour tbody tr')).toHaveCount(0);
});
