// "Check in R" on the heterogeneity page: the R script is built from the numbers on the page; with ALM_WEBR=1 the
// script is also run in the browser (real WebR, several minutes) and must end MATCH n/n.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto((process.env.ALM_BASE_URL || 'http://localhost:8088') + '/heterogeneity/index.html');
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
  await page.locator('#f-data').fill('A, -0.2, 0.1');
  await page.locator('#btn-run').click();
  await page.locator('#rcheck-dl').click();
  await expect(page.locator('#rcheck-status')).toContainText('Nothing to check yet');
});

test('a completed verdict and badge expire when the actual page is rerun', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => {
    window.AlmWebR.runR = async () => ({ ok: true, stdout: 'MATCH 1/1', versions: {} });
  });
  await page.locator('#rcheck-webr').click();
  await expect(page.locator('.alm-parity-badge')).toHaveAttribute('data-state', 'match');
  await page.locator('#f-data').fill('A, 0.1, 0.1\nB, 0.3, 0.2\nC, -0.1, 0.15');
  await page.locator('#btn-run').click();
  await expect(page.locator('#rcheck-status')).toContainText('out of date');
  await expect(page.locator('#rcheck-out')).toBeEmpty();
  await expect(page.locator('#rcheck-out')).toBeHidden();
  await expect(page.locator('.alm-parity-badge')).toHaveAttribute('data-state', 'none');
  await expect(page.locator('.alm-parity-badge')).toContainText('out of date, re-run Check in R');
  await page.locator('#rcheck-webr').click();
  await expect(page.locator('.alm-parity-badge')).toHaveAttribute('data-state', 'match');
  expect(errors).toEqual([]);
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
