// B3 round 3: bayesian-ma. (1) A negative prior SD showed "N(0.00, -1.00²)", no posterior and no message in the warning banner.
// (2) A posterior interval that rounds to zero was written "[-0.000, 0.000]".
import { test, expect } from '@playwright/test';
const go = async (page) => { await page.goto(new URL('/bayesian-ma/', test.info().project.use.baseURL).href); await page.waitForSelector('#stats-wrap'); };
test('negative prior SD is refused with a message', async ({ page }) => {
  await go(page);
  await page.locator('#f-tau0').fill('-1');
  await expect(page.locator('#warn-banner')).toContainText(/prior/i);
  await expect(page.locator('#stats-wrap')).not.toContainText('Posterior mean');
});
test('an interval that rounds to zero has no minus sign', async ({ page }) => {
  await go(page);
  await page.locator('#f-data').fill('A,0,0.1\nB,0,0.1\nC,0,0.1');
  await page.locator('#f-tau0').fill('0.000000001');
  await expect(page.locator('#stats-wrap')).toContainText('Posterior mean');
  await expect(page.locator('#stats-wrap')).not.toContainText('-0.000');
});
