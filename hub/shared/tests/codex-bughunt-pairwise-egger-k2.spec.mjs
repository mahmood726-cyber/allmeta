import { test, expect } from '@playwright/test';

const FILE = '/Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html';

async function run(page, rows) {
  await page.addInitScript(() => localStorage.setItem('truthcert_visited', 'true'));
  page.on('dialog', d => d.dismiss());
  await page.goto(FILE);
  await page.locator('[data-tab="data"]').click();
  await page.evaluate(rows => {
    Object.assign(AppState.settings, { dataType: 'generic', effectMeasure: 'MD', tau2Method: 'DL', hksj: false, bayesian: false });
    document.getElementById('studyTableBody').innerHTML = '';
    rows.forEach(r => addStudyRow(r, false));
    _updateDataSummary(); runAnalysis();
  }, rows);
  await page.waitForFunction(() => !document.getElementById('runAnalysisBtn').classList.contains('btn--loading') && AppState.results);
  await page.evaluate(() => document.querySelector('[data-tab="bias"]').click());
}

test('k=2: Egger is refused on the Bias screen and skipped in the R export', async ({ page }) => {
  await run(page, [{ name: 'a', yi: 0.1, vi: 0.04 }, { name: 'b', yi: 0.5, vi: 0.09 }]);
  const panel = page.locator('#panel-bias');
  await expect(panel).toContainText("Egger's Test");
  const text = await panel.innerText();
  expect(text).not.toMatch(/NaN/);
  expect(text).not.toMatch(/No significant asymmetry/i);
  expect(text).toMatch(/not available.*at least 3 studies/i);
  expect(await panel.locator('.alert--success').count()).toBe(0);
  const r = await page.evaluate(() => generateRCode(AppState.results));
  expect(r).not.toMatch(/egger <- regtest/);
  expect(r).toMatch(/Egger's test needs at least 3 studies/);
});

test('k=3: Egger still computed and exported', async ({ page }) => {
  await run(page, [{ name: 'a', yi: 0.1, vi: 0.04 }, { name: 'b', yi: 0.5, vi: 0.09 }, { name: 'c', yi: 0.3, vi: 0.02 }]);
  const text = await page.locator('#panel-bias').innerText();
  expect(text).not.toMatch(/NaN/);
  const egger = await page.evaluate(() => AppState.results.egger);
  expect(Number.isFinite(egger.p_value)).toBe(true);
  expect(egger.df).toBe(1);
  const r = await page.evaluate(() => generateRCode(AppState.results));
  expect(r).toMatch(/egger <- regtest\(res, model = "lm"\)/);
});
