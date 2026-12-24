// "Check in R" on the heterogeneity page: the R script is built from the numbers on the page; with ALM_WEBR=1 the
// script is also run in the browser (real WebR, several minutes) and must end MATCH n/n.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto('/heterogeneity/index.html');
  await page.locator('#btn-example').click();
  await expect(page.locator('#rcheck-webr')).toBeVisible();
  return errors;
}

test('the panel offers a download whose script holds the page numbers at full precision', async ({ page }) => {
  const errors = await open(page);
  const mu = await page.evaluate(() => window.__almResults().mu);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#rcheck-dl').click()]);
  const text = fs.readFileSync(await dl.path(), 'utf8');
  expect(dl.suggestedFilename()).toBe('heterogeneity-r-check.R');
  expect(text).toContain(String(mu));
  expect(text).toMatch(/verdict\(\)\s*$/);
  await expect(page.locator('#rcheck-status')).toContainText('R script downloaded');
  expect(errors).toEqual([]);
});

test('with too little data there is nothing to check, said plainly', async ({ page }) => {
  await open(page);
  await page.locator('#f-data').fill('A, -0.2, 0.1\nB, -0.3, 0.1');
  await page.locator('#btn-run').click();
  await page.locator('#rcheck-dl').click();
  await expect(page.locator('#rcheck-status')).toContainText('Nothing to check yet');
});

test('real R in the browser agrees with the page (set ALM_WEBR=1; slow)', async ({ page }) => {
  test.skip(!process.env.ALM_WEBR, 'needs WebR; run with ALM_WEBR=1');
  test.setTimeout(600000);
  await open(page);
  await page.locator('#rcheck-webr').click();
  await expect(page.locator('#rcheck-status')).toContainText(/MATCH \d+\/\d+/, { timeout: 540000 });
  await expect(page.locator('#rcheck-status')).not.toContainText('MISMATCH');
  await expect(page.locator('.alm-parity-badge, [data-parity-badge]').first()).toBeVisible();
});
