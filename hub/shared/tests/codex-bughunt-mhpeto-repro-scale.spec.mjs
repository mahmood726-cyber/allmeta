import { test, expect } from '@playwright/test';
// "Reproduce in R" must carry the rate-display scale (irscale) so the R output matches the screen.
test('IRD per 1,000: reproduction code emits irscale = 1000; default scale and IRR do not', async ({ page }) => {
  await page.goto('/mh-peto/index.html');
  await page.click('#mhpt-example');
  await page.selectOption('#mhpt-sm', 'IRD');
  await page.selectOption('#mhpt-scale', '1000');
  await page.click('#mhpt-run');
  await expect(page.locator('#mhpt-status')).toContainText('per 1000 units of person-time');
  await expect(page.locator('#mhpt-rcall')).toContainText('irscale = 1000');
  await page.selectOption('#mhpt-scale', '1'); await page.click('#mhpt-run');
  await expect(page.locator('#mhpt-rcall')).not.toContainText('irscale');
  await page.selectOption('#mhpt-sm', 'IRR'); await page.click('#mhpt-run');
  await expect(page.locator('#mhpt-rcall')).not.toContainText('irscale');
});
