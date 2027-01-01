import { test, expect } from '@playwright/test';
// The rho slider keeps the tipping curves only while every other model input is the one they were computed for.
test('rve-meta: slider keeps tipping curves when only rho moves, clears them after centring changed', async ({ page }) => {
  await page.goto('/rve-meta/index.html');
  await page.locator('#btn-example-small').click();
  await page.locator('#btn-rho-tip').click();
  await expect(page.locator('#rho-tip svg').first()).toBeVisible();
  const paths = () => page.evaluate(() => [...document.querySelectorAll('#rho-tip svg path')].map(e => e.getAttribute('d')).join('|'));
  const before = await paths();
  await page.locator('#rho-slider').fill('0.4');
  await expect(page.locator('#coef-body tr').first()).toBeVisible();
  expect(await paths()).toBe(before);            // rho only: curves kept
  await page.locator('#f-centre').check();
  await page.locator('#rho-slider').fill('0.6');
  await expect(page.locator('#coef-body')).toContainText('effect at predictor means');
  await expect(page.locator('#rho-tip svg')).toHaveCount(0);  // centring changed: old curves cleared
  await expect(page.locator('#rho-tip')).toBeHidden();
});
