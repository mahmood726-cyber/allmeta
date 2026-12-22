// "Check in R" on the publication-bias page. With ALM_WEBR=1 the script is run in real WebR and must end MATCH n/n.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto('/pubbias-tests/index.html');
  await page.locator('#btn-run').click();
  await expect(page.locator('#rcheck-webr')).toBeVisible();
  return errors;
}

test('the download holds the page numbers at full precision and ends with a verdict', async ({ page }) => {
  const errors = await open(page);
  const egger = await page.evaluate(() => window._almLastPubbias().egger_b0);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#rcheck-dl').click()]);
  const text = fs.readFileSync(await dl.path(), 'utf8');
  expect(dl.suggestedFilename()).toBe('pubbias-tests-r-check.R');
  expect(text).toContain(String(egger));
  expect(text).toMatch(/verdict\(\)\s*$/);
  expect(errors).toEqual([]);
});

test('with fewer than 5 studies there is nothing to check, said plainly', async ({ page }) => {
  await open(page);
  await page.locator('#src').fill('0.2, 0.1\n0.3, 0.1\n0.1, 0.1');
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
});
