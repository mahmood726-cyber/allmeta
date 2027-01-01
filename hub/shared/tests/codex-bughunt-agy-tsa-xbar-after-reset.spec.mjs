// tsa: after Reset the auto-injected chart bar downloaded the "Enter studies..." placeholder as tsa.svg.
import { test, expect } from '@playwright/test';
test('tsa: chart bar downloads nothing after Reset', async ({ page }) => {
  page.on('dialog', d => d.accept());
  await page.goto('/tsa/index.html');
  await page.locator('#btn-reset').click();
  await expect(page.locator('#svg-host')).toContainText('Enter studies');
  let got = null;
  page.on('download', d => { got = d.suggestedFilename(); });
  const btns = page.locator('.alm-xbar button[data-xfmt="svg"]');
  if (await btns.count()) await btns.first().click({ force: true });
  await page.waitForTimeout(1200);
  expect(got).toBeNull();
});
test('tsa: chart bar still downloads a real plot', async ({ page }) => {
  await page.goto('/tsa/index.html');
  await expect(page.locator('#svg-host svg')).toBeVisible();
  const dl = page.waitForEvent('download', { timeout: 8000 });
  await page.locator('.alm-xbar button[data-xfmt="svg"]').first().click({ force: true });
  expect((await dl).suggestedFilename()).toMatch(/tsa.*\.svg/);
});
