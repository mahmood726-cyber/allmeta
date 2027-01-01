// NMA Pro: changing an analysis option after a run must say the results are from the previous run,
// and the JSON export must not combine the new reference with results fitted against the old one.
import { test, expect } from '@playwright/test';

async function run(page) {
  await page.locator('#runAnalysisBtn').click();
  await page.waitForFunction(() => AppState.results && AppState.ranking && document.getElementById('loadingOverlay')?.style.display !== 'block', null, { timeout: 60_000 });
}

test('changed options flag stale results; reverting clears the flag; a rerun clears it', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html');
  await page.waitForFunction(() => typeof runAnalysis === 'function' && typeof AppState !== 'undefined');
  await run(page);
  const notice = page.locator('#staleResultsNotice');
  await expect(notice).toHaveCount(0);

  await page.selectOption('#estimatorSelect', 'FE');
  await expect(notice).toContainText('estimator');
  await expect(notice).toContainText('previous run');
  await page.selectOption('#estimatorSelect', 'REML');
  await expect(notice).toHaveCount(0);

  await page.selectOption('#estimatorSelect', 'FE');
  await expect(notice).toHaveCount(1);
  await run(page);
  await expect(notice).toHaveCount(0);
});

test('JSON export keeps the reference of the completed fit', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html');
  await page.waitForFunction(() => typeof runAnalysis === 'function' && typeof AppState !== 'undefined');
  await run(page);
  const fitted = await page.evaluate(() => AppState.results.reference);
  const other = fitted === 'TNK' ? 'Abb' : 'TNK';
  await page.locator('#tab-data').click();
  await page.selectOption('#referenceSelect', other);
  await expect(page.locator('#staleResultsNotice')).toContainText('reference');
  await page.locator('#tab-export').click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#exportJsonBtn').click()]);
  const json = JSON.parse(await (await import('node:fs')).promises.readFile(await dl.path(), 'utf8'));
  expect(json.results.reference).toBe(fitted);
  expect(json.options.reference).toBe(fitted);
});
